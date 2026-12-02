'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Laptop } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { confirmDialog, showErrorToast, showSuccessToast } from '@/lib/toast';
import type { AgentInfo, ServerView } from '@/lib/types';
import { usePanel } from './panel-shell';

const sectionClass = 'bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg';
const btn =
  'h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50';

interface Info {
  mode: 'actions' | 'agent';
  agent: AgentInfo;
  token: string | null;
}

function CodeBlock({ text, label, copyText }: { text: string; label: string; copyText?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText ?? text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showErrorToast('Tidak bisa menyalin', 'Salin manual dari kotak.');
    }
  }
  return (
    <div className="space-y-1">
      {label && <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">{label}</div>}
      <div className="relative">
        <pre className="rounded-md bg-[#09090B] border border-zinc-800 p-3 pr-10 text-[11px] leading-5 font-mono text-zinc-100 overflow-x-auto whitespace-pre">
          {text}
        </pre>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Salin"
          className="absolute top-2 right-2 w-7 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}

export default function ServerAgentCard({ server }: { server: ServerView }) {
  const { upsertServer } = usePanel();
  const base = `/api/servers/${encodeURIComponent(server.id)}/agent`;
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [origin, setOrigin] = useState('https://alamat-panel');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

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
    const t = setInterval(() => {
      if (!document.hidden) void load();
    }, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function act(action: 'enable' | 'token' | 'disable') {
    if (action === 'enable') {
      const ok = await confirmDialog({
        title: 'Pakai komputer sendiri?',
        text: 'Server ini akan jalan lewat agent di komputermu, bukan GitHub Actions. Kamu dapat token agent dan perintah untuk menjalankannya.',
        confirmText: 'Aktifkan',
      });
      if (!ok) return;
    }
    if (action === 'token') {
      const ok = await confirmDialog({
        title: 'Buat token baru?',
        text: 'Token lama langsung tidak berlaku. Agent yang sedang jalan akan putus sampai kamu pakai token baru.',
        confirmText: 'Buat Token Baru',
        destructive: true,
      });
      if (!ok) return;
    }
    if (action === 'disable') {
      const ok = await confirmDialog({
        title: 'Kembali ke GitHub Actions?',
        text: 'Server tidak lagi menerima perintah dari agent. Proses yang masih jalan di komputermu tidak dihentikan otomatis.',
        confirmText: 'Kembali ke Actions',
        destructive: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ server: ServerView }>(base, { method: 'POST', body: JSON.stringify({ action }) });
      upsertServer(res.server);
      showSuccessToast(
        action === 'enable' ? 'Mode komputer sendiri aktif' : action === 'token' ? 'Token baru dibuat' : 'Kembali ke GitHub Actions'
      );
      await load();
    } catch (err) {
      showErrorToast('Gagal', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const isAgent = info?.mode === 'agent';
  const token = info?.token ?? '';
  const releaseUrl = process.env.NEXT_PUBLIC_AGENT_URL || '';
  const agentUrl = releaseUrl || `${origin}/agent.mjs`;
  const download = `node -e "fetch('${agentUrl}').then(r=>r.text()).then(t=>require('fs').writeFileSync('agent.mjs',t))"`;
  const run = `node agent.mjs --panel ${origin} --token ${token}`;
  const a = info?.agent;

  return (
    <section className={sectionClass}>
      <div className="px-4 sm:px-5 min-h-12 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
            Agent Komputer Sendiri
          </h2>
          <p className="text-[11px] text-zinc-500">
            Bot jalan di komputermu, panel tetap di hosting. Ada input stdin dan tanpa batas 6 jam.
          </p>
        </div>
        {isAgent && (
          <span
            className={`inline-flex items-center gap-1.5 font-medium uppercase px-2 py-0.5 rounded text-[11px] border ${
              a?.online
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                : 'bg-zinc-800/80 text-zinc-400 border-zinc-700/80'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${a?.online ? 'bg-emerald-500' : 'bg-zinc-500'}`} />
            {a?.online ? 'Online' : 'Offline'}
          </span>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {loadError ? (
          <p className="text-xs text-red-500">{loadError}</p>
        ) : info === null ? (
          <p className="text-xs text-zinc-500">Memuat...</p>
        ) : !isAgent ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs">
              <Laptop className="w-3.5 h-3.5 text-zinc-500" />
              <span className="text-zinc-500">Server ini jalan di</span>
              <span className="font-mono font-medium">GitHub Actions</span>
            </div>
            <button type="button" disabled={busy} onClick={() => void act('enable')} className={btn}>
              Pakai komputer sendiri
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
              <span>
                Komputer: <span className="font-mono text-zinc-700 dark:text-zinc-300">{a?.host ?? '—'}</span>
              </span>
              <span>
                OS: <span className="font-mono text-zinc-700 dark:text-zinc-300">{a?.platform ?? '—'}</span>
              </span>
              <span>
                Agent: <span className="font-mono text-zinc-700 dark:text-zinc-300">{a?.version ? `v${a.version}` : '—'}</span>
              </span>
              <span>Terakhir terlihat: {timeAgo(a?.lastSeenAt)}</span>
            </div>

            <ol className="text-[11px] leading-relaxed text-zinc-500 list-decimal pl-4 space-y-1">
              <li>
                Pasang <b>Node.js 18+</b> dan <b>Git</b> di komputermu.
              </li>
              <li>Buka terminal di folder kosong, jalankan perintah unduh lalu perintah jalan di bawah.</li>
              <li>Biarkan terminal tetap terbuka. Setelah status Online, klik Start di Console.</li>
            </ol>

            <CodeBlock label="1. Unduh agent (sekali)" text={download} />
            {releaseUrl && (
              <p className="text-[11px] text-zinc-500 -mt-2">
                Diunduh dari GitHub Release. Bisa juga manual:{' '}
                <a href={releaseUrl} className="underline" target="_blank" rel="noreferrer">
                  agent.mjs
                </a>
                . Kalau gagal, ganti alamat dengan <span className="font-mono">{origin}/agent.mjs</span>.
              </p>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">2. Jalankan agent</div>
                <button
                  type="button"
                  onClick={() => setReveal((v) => !v)}
                  className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  {reveal ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {reveal ? 'Sembunyikan token' : 'Tampilkan token'}
                </button>
              </div>
              <CodeBlock
                label=""
                text={reveal ? run : `node agent.mjs --panel ${origin} --token ${token.slice(0, 6)}••••••••`}
                copyText={run}
              />
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                3. Rahasia bot (opsional) — buat file <span className="font-mono">agent.env</span> di folder yang sama
              </div>
              <pre className="rounded-md bg-[#09090B] border border-zinc-800 p-3 text-[11px] leading-5 font-mono text-zinc-100 overflow-x-auto">
                {'TOKEN=token-bot-kamu\n# GH_TOKEN=token-github   (hanya kalau repo private)'}
              </pre>
            </div>

            <ul className="text-[11px] leading-relaxed text-zinc-500 list-disc pl-4 space-y-1">
              <li>
                Saat Start, agent ambil kode dari repo (<span className="font-mono">git clone/pull</span> ke folder{' '}
                <span className="font-mono">./bot</span>), pasang paket, lalu jalankan Startup Command.
              </li>
              <li>Edit file di tab File Manager, simpan, lalu Restart. Agent tarik versi terbaru.</li>
              <li>
                Token ini memberi kuasa menjalankan perintah di komputermu. Jangan dibagikan. Siapa pun yang menguasai panel juga
                bisa menyuruh agent menjalankan perintah, jadi jaga akun GitHub dan hosting panel.
              </li>
            </ul>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy} onClick={() => void act('token')} className={btn}>
                Buat token baru
              </button>
              <button type="button" disabled={busy} onClick={() => void act('disable')} className={btn}>
                Kembali ke GitHub Actions
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
