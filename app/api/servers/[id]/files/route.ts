import { NextRequest } from 'next/server';
import { handle, HttpError, readJson } from '@/lib/guards';
import { deleteFile, listContents, putFile } from '@/lib/github';
import { requireServer } from '@/lib/servers';
import type { ServerRecord } from '@/lib/db';
import type { FileContent, FileEntry } from '@/lib/types';
import { cleanRepoPath } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const MAX_UPLOAD_BASE64 = 10 * 1024 * 1024;
const MAX_DELETE_FILES = 50;

function safePath(input: unknown, opts: { allowRoot: boolean }): string {
  const p = cleanRepoPath(input);
  if (p === null) throw new HttpError(400, 'Path tidak valid.');
  if (!opts.allowRoot && p === '') throw new HttpError(400, 'Path wajib diisi.');
  return p;
}

function message(input: unknown, fallback: string): string {
  if (typeof input === 'string' && input.trim()) return input.trim().slice(0, 200);
  return fallback;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  return handle(req, async () => {
    const { id } = await ctx.params;
    const rec = await requireServer(id);
    const path = safePath(req.nextUrl.searchParams.get('path') ?? '', { allowRoot: true });
    const result = await listContents(rec.repo, path, rec.ref);

    if (result.kind === 'dir') {
      const entries: FileEntry[] = result.entries
        .map((e) => ({
          name: e.name,
          path: e.path,
          type: (e.type === 'dir' ? 'dir' : 'file') as 'dir' | 'file',
          size: e.size,
          sha: e.sha,
          url: e.html_url,
        }))
        .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
      return { kind: 'dir' as const, path, entries };
    }

    const f = result.file;
    const hasContent = typeof f.content === 'string' && f.content.length > 0;
    const tooLarge = !hasContent && f.size > 0;
    let content = '';
    let binary = false;
    if (hasContent) {
      const buf = Buffer.from((f.content as string).replace(/\n/g, ''), 'base64');
      binary = buf.subarray(0, 8000).includes(0);
      content = binary ? '' : buf.toString('utf8');
    }
    const file: FileContent = {
      path: f.path,
      name: f.name,
      sha: f.sha,
      size: f.size,
      content,
      binary,
      tooLarge,
      url: f.html_url,
    };
    return { kind: 'file' as const, file };
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return handle(req, async () => {
    const { id } = await ctx.params;
    const rec = await requireServer(id);
    const body = await readJson<{
      kind?: unknown;
      path?: unknown;
      content?: unknown;
      contentBase64?: unknown;
    }>(req);
    const path = safePath(body.path, { allowRoot: false });

    if (body.kind === 'folder') {
      await putFile(rec.repo, `${path}/.gitkeep`, {
        message: `panel: buat folder ${path}`,
        contentBase64: Buffer.from('\n').toString('base64'),
        branch: rec.ref,
      });
      return { ok: true };
    }

    if (body.kind === 'upload') {
      if (typeof body.contentBase64 !== 'string' || body.contentBase64.length === 0) {
        throw new HttpError(400, 'Isi file kosong.');
      }
      if (body.contentBase64.length > MAX_UPLOAD_BASE64) {
        throw new HttpError(413, 'File terlalu besar (maks sekitar 7 MB).');
      }
      const res = await putFile(rec.repo, path, {
        message: `panel: upload ${path}`,
        contentBase64: body.contentBase64,
        branch: rec.ref,
      });
      return { ok: true, sha: res.sha };
    }

    if (body.kind === 'file') {
      const content = typeof body.content === 'string' ? body.content : '';
      const res = await putFile(rec.repo, path, {
        message: `panel: buat ${path}`,
        contentBase64: Buffer.from(content, 'utf8').toString('base64'),
        branch: rec.ref,
      });
      return { ok: true, sha: res.sha };
    }

    throw new HttpError(400, 'Jenis tidak dikenal.');
  });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handle(req, async () => {
    const { id } = await ctx.params;
    const rec = await requireServer(id);
    const body = await readJson<{ path?: unknown; content?: unknown; sha?: unknown; message?: unknown }>(req);
    const path = safePath(body.path, { allowRoot: false });
    if (typeof body.content !== 'string') throw new HttpError(400, 'Isi file wajib berupa teks.');
    if (typeof body.sha !== 'string' || !body.sha) throw new HttpError(400, 'sha file wajib ada.');
    const res = await putFile(rec.repo, path, {
      message: message(body.message, `panel: update ${path}`),
      contentBase64: Buffer.from(body.content, 'utf8').toString('base64'),
      sha: body.sha,
      branch: rec.ref,
    });
    return { ok: true, sha: res.sha };
  });
}

interface FileToDelete {
  path: string;
  sha: string;
}

async function collectFiles(rec: ServerRecord, path: string, out: FileToDelete[]): Promise<void> {
  if (out.length > MAX_DELETE_FILES) return;
  const result = await listContents(rec.repo, path, rec.ref);
  if (result.kind === 'file') {
    out.push({ path: result.file.path, sha: result.file.sha });
    return;
  }
  for (const entry of result.entries) {
    if (entry.type === 'dir') await collectFiles(rec, entry.path, out);
    else out.push({ path: entry.path, sha: entry.sha });
    if (out.length > MAX_DELETE_FILES) return;
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return handle(req, async () => {
    const { id } = await ctx.params;
    const rec = await requireServer(id);
    const body = await readJson<{ items?: unknown }>(req);
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      throw new HttpError(400, 'Daftar item tidak valid.');
    }

    const targets: FileToDelete[] = [];
    for (const raw of body.items as { path?: unknown; type?: unknown; sha?: unknown }[]) {
      const path = safePath(raw?.path, { allowRoot: false });
      if (raw.type === 'dir') {
        await collectFiles(rec, path, targets);
      } else if (typeof raw.sha === 'string' && raw.sha) {
        targets.push({ path, sha: raw.sha });
      } else {
        await collectFiles(rec, path, targets);
      }
    }

    if (targets.length > MAX_DELETE_FILES) {
      throw new HttpError(413, `Terlalu banyak file (maks ${MAX_DELETE_FILES} sekali hapus).`);
    }

    let deleted = 0;
    for (const t of targets) {
      await deleteFile(rec.repo, t.path, {
        message: `panel: hapus ${t.path}`,
        sha: t.sha,
        branch: rec.ref,
      });
      deleted += 1;
    }
    return { ok: true, deleted };
  });
}
