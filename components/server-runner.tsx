'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Laptop, RefreshCw } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api';
import { confirmDialog, showErrorToast, showSuccessToast } from '@/lib/toast';
import type { ServerView } from '@/lib/types';

const sectionClass = 'bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg';

interface RunnerInfo {
  id: number;
  name: string;
  status: string;
  busy: boolean;
  os: string;
  labels: string[];
}

interface Info {
  target: 'local' | 'github' | 'unknown';
  runners: RunnerInfo[] | null;
  runnersError: string | null;
}

interface TokenResult {
  expiresAt: string;
  version: string;
  commands: { linux: string; macArm: string; macIntel: string; windows: string };
}

type Os = 'linux' | 'macArm' | 'macIntel' | 'windows';
const OS_LABEL: Record<Os, string> = {
  linux: 'Linux',
  macArm: 'macOS (M1/M2/M3)',
  macIntel: 'macOS (Intel)',
  windows: 'Windows',
};

export default function ServerRunnerCard({ server }: { server: ServerView }) {
  const base = `/api/servers/${encodeURIComponent(server.id)}/runner`;
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<'python' | 'nodejs'>(server.runtime === 'nodejs' ? 'nodejs' : 'python');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<TokenResult | null>(null);
  const [os, setOs] = useState<Os>('windows');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo(await apiFetch<Info>(base));
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  async function switchTarget(target: 'local' | 'github') {
    const ok = await confirmDialog({
      title: target === 'local' ? 'Pakai komputer sendiri?' : 'Kembali ke GitHub?',
      text:
        target === 'local'
          ? 'Isi file workflow diganti supaya job jalan di runner komputermu. Runner harus sudah terpasang dan menyala, kalau tidak job menunggu terus.'
          : 'Isi file workflow diganti ke versi GitHub (ubuntu-latest, batas 6 jam per run).',
      confirmText: 'Ganti Workflow',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await apiFetch(base, { method: 'POST', body: JSON.stringify({ action: 'workflow', target, runtime }) });
      showSuccessToast('Workflow diganti', target === 'local' ? 'Sekarang jalan di komputer sendiri.' : 'Sekarang jalan di GitHub.');
      await load();
    } catch (err) {
      showErrorToast('Gagal mengganti workflow', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function makeToken() {
    setBusy(true);
    try {
      setToken(await apiFetch<TokenResult>(base, { method: 'POST', body: JSON.stringify({ action: 'token' }) }));
    } catch (err) {
      showErrorToast('Gagal membuat token runner', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showErrorToast('Tidak bisa menyalin', 'Salin manual dari kotak.');
    }
  }

  const btn =
    'h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50';

  return (
    <section className={sectionClass}>
      <div className="px-4 sm:px-5 min-h-12 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
            Jalankan di Komputer Sendiri
          </h2>
          <p className="text-[11px] text-zinc-500">Bot jalan di komputermu lewat runner GitHub. Tanpa batas 6 jam.</p>
        </div>
        <button type="button" onClick={() => void load()} aria-label="Muat ulang" className={btn}>
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {loadError ? (
          <p className="text-xs text-red-500">{loadError}</p>
        ) : info === null ? (
          <p className="text-xs text-zinc-500">Memuat...</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Laptop className="w-3.5 h-3.5 text-zinc-500" />
              <span className="text-zinc-500">Workflow sekarang:</span>
              <span className="font-mono font-medium">
                {info.target === 'local' ? 'komputer sendiri (self-hosted)' : info.target === 'github' ? 'GitHub (ubuntu-latest)' : 'tidak diketahui'}
              </span>
            </div>

            <div className="rounded border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800">
              {info.runnersError ? (
                <div className="px-3 py-2.5 text-xs text-red-500">{info.runnersError}</div>
              ) : info.runners && info.runners.length > 0 ? (
                info.runners.map((r) => (
                  <div key={r.id} className="h-10 px-3 flex items-center gap-3 text-xs">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${r.status === 'online' ? 'bg-emerald-500' : 'bg-zinc-500'}`}
                    />
                    <span className="font-mono font-medium truncate flex-1">{r.name}</span>
                    <span className="text-[11px] text-zinc-500">{r.os}</span>
                    <span className="text-[11px] text-zinc-500">{r.busy ? 'sibuk' : r.status}</span>
                  </div>
                ))
              ) : (
                <div className="px-3 py-3 text-center text-xs text-zinc-500">Belum ada runner terpasang.</div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={runtime}
                onChange={(e) => setRuntime(e.target.value as 'python' | 'nodejs')}
                aria-label="Bahasa bot"
                className="h-8 px-2 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent text-xs"
              >
                <option value="python">Bot Python</option>
                <option value="nodejs">Bot Node.js</option>
              </select>
              <button type="button" disabled={busy || info.target === 'local'} onClick={() => void switchTarget('local')} className={btn}>
                Pakai komputer sendiri
              </button>
              <button type="button" disabled={busy || info.target === 'github'} onClick={() => void switchTarget('github')} className={btn}>
                Kembali ke GitHub
              </button>
              <button type="button" disabled={busy} onClick={() => void makeToken()} className={btn}>
                Pasang runner baru
              </button>
            </div>

            {token && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(Object.keys(OS_LABEL) as Os[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setOs(k)}
                      className={`h-7 px-2.5 rounded text-[11px] font-medium cursor-pointer ${
                        os === k
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                          : 'border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {OS_LABEL[k]}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <pre className="rounded-md bg-[#09090B] border border-zinc-800 p-3 pr-10 text-[11px] leading-5 font-mono text-zinc-100 overflow-x-auto whitespace-pre">
                    {token.commands[os]}
                  </pre>
                  <button
                    type="button"
                    onClick={() => void copy(token.commands[os])}
                    aria-label="Salin perintah"
                    className="absolute top-2 right-2 w-7 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Token berlaku 1 jam. Windows: jalankan di PowerShell. Runner v{token.version}.
                </p>
              </div>
            )}

            <ul className="text-[11px] leading-relaxed text-zinc-500 list-disc pl-4 space-y-1">
              <li>Komputer harus menyala dan perintah <span className="font-mono">run</span> tetap jalan. Komputer mati = bot berhenti.</li>
              <li>Windows butuh Git for Windows (workflow memakai bash). Python/Node dipasang otomatis oleh workflow.</li>
              <li>Pakai repo <b>private</b>. Runner di repo public bisa menjalankan kode dari fork orang lain.</li>
              <li>Agar runner jalan terus: pasang sebagai service (Linux <span className="font-mono">sudo ./svc.sh install &amp;&amp; sudo ./svc.sh start</span>).</li>
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
