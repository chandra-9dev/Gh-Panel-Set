'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { confirmDialog, promptDialog, showErrorToast, showSuccessToast } from '@/lib/toast';
import type { FileContent, FileEntry, ServerView } from '@/lib/types';
import { Skeleton } from './skeletons';

type DirResponse = { kind: 'dir'; path: string; entries: FileEntry[] };
type FileResponse = { kind: 'file'; file: FileContent };

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function joinPath(base: string, name: string): string {
  const clean = name.replace(/^\/+|\/+$/g, '');
  return base ? `${base}/${clean}` : clean;
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  });
}

function RowMenu({
  entry,
  onOpen,
  onDelete,
}: {
  entry: FileEntry;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const itemClass =
    'w-full h-8 px-3 text-xs text-left flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={`Menu ${entry.name}`}
        onClick={() => setOpen((v) => !v)}
        className="w-7 h-7 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-20 w-44 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141920] shadow-lg">
          <button
            type="button"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              onOpen();
            }}
          >
            {entry.type === 'dir' ? <Folder className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
            <span>{entry.type === 'dir' ? 'Buka' : 'Edit'}</span>
          </button>
          <a href={entry.url} target="_blank" rel="noreferrer" className={itemClass} onClick={() => setOpen(false)}>
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka di GitHub</span>
          </a>
          <button
            type="button"
            className={`${itemClass} text-red-500`}
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus</span>
          </button>
        </div>
      )}
    </div>
  );
}

interface EditorState {
  file: FileContent;
  draft: string;
  saving: boolean;
  restart: boolean;
}

export default function ServerFilesTab({ server }: { server: ServerView }) {
  const base = `/api/servers/${encodeURIComponent(server.id)}`;
  const [path, setPath] = useState('');
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [busy, setBusy] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const loadDir = useCallback(
    async (p: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<DirResponse | FileResponse>(`${base}/files?path=${encodeURIComponent(p)}`);
        if (res.kind === 'dir') {
          setEntries(res.entries);
          setPath(res.path);
          setSelected(new Set());
        } else {
          setEditor({ file: res.file, draft: res.file.content, saving: false, restart: false });
        }
      } catch (err) {
        setError(errorMessage(err));
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [base]
  );

  useEffect(() => {
    void loadDir('');
  }, [loadDir]);

  async function openEntry(entry: FileEntry) {
    if (entry.type === 'dir') {
      await loadDir(entry.path);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<FileResponse>(`${base}/files?path=${encodeURIComponent(entry.path)}`);
      setEditor({ file: res.file, draft: res.file.content, saving: false, restart: false });
    } catch (err) {
      showErrorToast('Gagal membuka file', errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function closeEditor() {
    if (editor && editor.draft !== editor.file.content) {
      const ok = await confirmDialog({
        title: 'Buang perubahan?',
        text: 'Perubahan yang belum disimpan akan hilang.',
        confirmText: 'Buang',
        destructive: true,
      });
      if (!ok) return;
    }
    setEditor(null);
  }

  async function saveEditor() {
    if (!editor || editor.saving) return;
    setEditor({ ...editor, saving: true });
    try {
      const res = await apiFetch<{ sha: string }>(`${base}/files`, {
        method: 'PUT',
        body: JSON.stringify({ path: editor.file.path, content: editor.draft, sha: editor.file.sha }),
      });
      const updated: FileContent = {
        ...editor.file,
        content: editor.draft,
        sha: res.sha,
        size: new Blob([editor.draft]).size,
      };
      setEditor((cur) => (cur ? { ...cur, file: updated, saving: false } : cur));
      showSuccessToast('File disimpan', 'Commit dibuat di GitHub.');
      if (editor.restart) {
        try {
          await apiFetch(`${base}/power`, { method: 'POST', body: JSON.stringify({ action: 'restart' }) });
          showSuccessToast('Restart dikirim');
        } catch (err) {
          showErrorToast('Restart gagal', errorMessage(err));
        }
      }
    } catch (err) {
      setEditor((cur) => (cur ? { ...cur, saving: false } : cur));
      showErrorToast('Gagal menyimpan', errorMessage(err));
    }
  }

  async function createFile() {
    const name = await promptDialog({
      title: 'File Baru',
      label: 'Nama file',
      placeholder: 'contoh: config.json',
    });
    if (!name) return;
    setBusy(true);
    try {
      await apiFetch(`${base}/files`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'file', path: joinPath(path, name), content: '' }),
      });
      showSuccessToast('File dibuat', name);
      await loadDir(path);
    } catch (err) {
      showErrorToast('Gagal membuat file', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function createFolder() {
    const name = await promptDialog({
      title: 'Folder Baru',
      label: 'Nama folder',
      placeholder: 'contoh: src',
    });
    if (!name) return;
    setBusy(true);
    try {
      await apiFetch(`${base}/files`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'folder', path: joinPath(path, name) }),
      });
      showSuccessToast('Folder dibuat', 'GitHub menyimpan folder lewat file .gitkeep.');
      await loadDir(path);
    } catch (err) {
      showErrorToast('Gagal membuat folder', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    let ok = 0;
    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) {
        showErrorToast('File terlalu besar', `${file.name} (maks 5 MB)`);
        continue;
      }
      try {
        const contentBase64 = await readAsBase64(file);
        await apiFetch(`${base}/files`, {
          method: 'POST',
          body: JSON.stringify({ kind: 'upload', path: joinPath(path, file.name), contentBase64 }),
        });
        ok += 1;
      } catch (err) {
        showErrorToast(`Gagal upload ${file.name}`, errorMessage(err));
      }
    }
    if (ok > 0) showSuccessToast('Upload selesai', `${ok} file`);
    await loadDir(path);
    setBusy(false);
  }

  async function deleteEntries(items: FileEntry[]) {
    if (items.length === 0) return;
    const ok = await confirmDialog({
      title: items.length === 1 ? `Hapus ${items[0].name}?` : `Hapus ${items.length} item?`,
      text: 'Setiap file dihapus lewat commit di GitHub. Folder dihapus beserta isinya (maks 50 file).',
      confirmText: 'Hapus',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ deleted: number }>(`${base}/files`, {
        method: 'DELETE',
        body: JSON.stringify({ items: items.map((i) => ({ path: i.path, type: i.type, sha: i.sha })) }),
      });
      showSuccessToast('Terhapus', `${res.deleted} file`);
      await loadDir(path);
    } catch (err) {
      showErrorToast('Gagal menghapus', errorMessage(err));
      await loadDir(path);
    } finally {
      setBusy(false);
    }
  }

  function toggle(p: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  }

  const segments = path ? path.split('/') : [];

  // ---------- editor ----------
  if (editor) {
    const { file, draft } = editor;
    const dirty = draft !== file.content;
    const lineCount = Math.max(1, draft.split('\n').length);
    const unsupported = file.binary || file.tooLarge;

    return (
      <div className="space-y-3 max-w-5xl mx-auto pb-10">
        <div className="bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <FileText className="w-4 h-4 text-zinc-500 shrink-0" />
            <span className="font-mono text-xs truncate">{file.path}</span>
            {dirty && <span className="text-[10px] font-mono text-amber-500 shrink-0">● belum disimpan</span>}
          </div>
          <div className="flex items-center gap-2">
            {!unsupported && (
              <label className="hidden sm:flex items-center gap-1.5 text-[11px] text-zinc-500 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={editor.restart}
                  onChange={(e) => setEditor({ ...editor, restart: e.target.checked })}
                  className="accent-zinc-500"
                />
                Restart setelah simpan
              </label>
            )}
            {!unsupported && (
              <button
                type="button"
                onClick={saveEditor}
                disabled={!dirty || editor.saving}
                className="h-8 px-3 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{editor.saving ? 'Menyimpan...' : 'Simpan'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeEditor}
              className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Tutup</span>
            </button>
          </div>
        </div>

        {unsupported ? (
          <div className="py-16 px-4 rounded-lg border border-zinc-200 dark:border-zinc-800 text-center space-y-2 bg-zinc-50/40 dark:bg-zinc-900/20">
            <div className="text-sm font-semibold">
              {file.binary ? 'File biner tidak bisa diedit' : 'File terlalu besar untuk diedit'}
            </div>
            <p className="text-xs text-zinc-500">
              {formatBytes(file.size)} ·{' '}
              <a href={file.url} target="_blank" rel="noreferrer" className="underline">
                buka di GitHub
              </a>
            </p>
          </div>
        ) : (
          <div className="bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden flex">
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="select-none overflow-hidden py-3 pl-3 pr-2 text-right font-mono text-[12px] leading-5 text-zinc-600 bg-[#0C0C0E] border-r border-zinc-800 h-[460px]"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={draft}
              spellCheck={false}
              wrap="off"
              onChange={(e) => setEditor({ ...editor, draft: e.target.value })}
              onScroll={(e) => {
                if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  void saveEditor();
                  return;
                }
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const indent = file.name.endsWith('.py') ? '    ' : '  ';
                  const start = el.selectionStart;
                  const end = el.selectionEnd;
                  const next = draft.slice(0, start) + indent + draft.slice(end);
                  setEditor({ ...editor, draft: next });
                  requestAnimationFrame(() => {
                    el.selectionStart = el.selectionEnd = start + indent.length;
                  });
                }
              }}
              className="flex-1 min-w-0 h-[460px] resize-none bg-transparent text-zinc-100 p-3 font-mono text-[12px] leading-5 whitespace-pre overflow-auto focus:outline-none"
            />
          </div>
        )}
        <p className="text-[11px] text-zinc-500">
          Menyimpan membuat commit di branch <span className="font-mono">{server.ref}</span>. Ctrl+S untuk simpan.
        </p>
      </div>
    );
  }

  // ---------- daftar ----------
  const allSelected = entries !== null && entries.length > 0 && selected.size === entries.length;

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-24">
      <div className="bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 min-w-0 font-mono text-xs">
          {path && (
            <button
              type="button"
              aria-label="Naik satu folder"
              onClick={() => void loadDir(segments.slice(0, -1).join('/'))}
              className="w-6 h-6 mr-1 rounded flex items-center justify-center text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadDir('')}
            className={`hover:underline cursor-pointer ${path ? 'text-zinc-500' : 'font-semibold'}`}
          >
            /
          </button>
          {segments.map((seg, i) => (
            <React.Fragment key={i}>
              <button
                type="button"
                onClick={() => void loadDir(segments.slice(0, i + 1).join('/'))}
                className={`hover:underline cursor-pointer truncate ${
                  i === segments.length - 1 ? 'font-semibold' : 'text-zinc-500'
                }`}
              >
                {seg}
              </button>
              {i < segments.length - 1 && <span className="text-zinc-500">/</span>}
            </React.Fragment>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void loadDir(path)}
            disabled={loading}
            aria-label="Muat ulang"
            className="h-8 w-8 rounded border border-zinc-300 dark:border-zinc-700 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={createFile}
            disabled={busy}
            className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <FilePlus className="w-3.5 h-3.5" />
            <span>File Baru</span>
          </button>
          <button
            type="button"
            onClick={createFolder}
            disabled={busy}
            className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Folder Baru</span>
          </button>
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            disabled={busy}
            className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
          <input ref={uploadRef} type="file" multiple onChange={handleUpload} className="hidden" />
        </div>
      </div>

      <div className="bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg">
        <div className="h-10 px-4 flex items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500">
          <input
            type="checkbox"
            aria-label="Pilih semua"
            checked={allSelected}
            disabled={!entries || entries.length === 0}
            onChange={() =>
              setSelected(allSelected || !entries ? new Set() : new Set(entries.map((e) => e.path)))
            }
            className="w-3.5 h-3.5 accent-zinc-500"
          />
          <span>{entries ? `${entries.length} item` : 'Memuat...'}</span>
        </div>

        {loading && entries === null ? (
          <div className="p-4 space-y-3">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
          </div>
        ) : error ? (
          <div className="py-10 px-4 text-center text-xs text-red-500">{error}</div>
        ) : entries && entries.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-zinc-500">Folder kosong.</div>
        ) : (
          entries?.map((entry) => (
            <div
              key={entry.path}
              className="h-[53px] px-4 flex items-center gap-3 border-b last:border-b-0 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100/60 dark:hover:bg-zinc-900/60"
            >
              <input
                type="checkbox"
                aria-label={`Pilih ${entry.name}`}
                checked={selected.has(entry.path)}
                onChange={() => toggle(entry.path)}
                className="w-3.5 h-3.5 accent-zinc-500"
              />
              {entry.type === 'dir' ? (
                <Folder className="w-4 h-4 text-zinc-500 shrink-0" />
              ) : (
                <FileText className="w-4 h-4 text-zinc-500 shrink-0" />
              )}
              <button
                type="button"
                onClick={() => void openEntry(entry)}
                className="font-mono text-xs flex-1 min-w-0 text-left truncate hover:underline cursor-pointer"
              >
                {entry.name}
              </button>
              {entry.type === 'file' && (
                <span className="text-[11px] font-mono text-zinc-500 shrink-0">{formatBytes(entry.size)}</span>
              )}
              <RowMenu entry={entry} onOpen={() => void openEntry(entry)} onDelete={() => void deleteEntries([entry])} />
            </div>
          ))
        )}
      </div>

      {selected.size > 0 && entries && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 h-11 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141920] shadow-xl text-xs">
          <span className="font-medium">{selected.size} dipilih</span>
          <button
            type="button"
            onClick={() => void deleteEntries(entries.filter((e) => selected.has(e.path)))}
            className="h-7 px-3 rounded bg-red-600 hover:bg-red-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus</span>
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="h-7 px-2 rounded text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
          >
            Batal
          </button>
        </div>
      )}
    </div>
  );
}
