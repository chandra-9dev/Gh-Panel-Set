'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api';
import { showErrorToast, showSuccessToast } from '@/lib/toast';
import type { ServerView } from '@/lib/types';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (server: ServerView) => void;
}

type Mode = 'create' | 'link';
type RunOn = 'actions' | 'agent';

const inputClass =
  'w-full h-9 px-3 rounded-md bg-transparent border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-zinc-950 dark:focus:border-zinc-400';
const labelClass = 'block text-xs font-medium text-zinc-700 dark:text-zinc-300';

function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string }[];
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`flex-1 h-7 px-3 text-xs font-medium rounded transition-colors cursor-pointer ${
            value === o.id
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function CreateServerModal({ open, onClose, onCreated }: Props) {
  const [mode, setMode] = useState<Mode>('create');
  const [runOn, setRunOn] = useState<RunOn>('actions');
  const [name, setName] = useState('');
  const [repoName, setRepoName] = useState('');
  const [runtime, setRuntime] = useState<'python' | 'nodejs'>('python');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [repo, setRepo] = useState('');
  const [workflow, setWorkflow] = useState('vps.yml');
  const [ref, setRef] = useState('');
  const [loading, setLoading] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setTimeout(() => nameRef.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onClose]);

  if (!open) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const payload =
        mode === 'create'
          ? {
              mode,
              name,
              runOn,
              repoName: repoName.trim() || undefined,
              runtime,
              isPrivate: visibility === 'private',
            }
          : { mode, runOn, name, repo, workflow, ref: ref.trim() || undefined };
      const res = await apiFetch<{ server: ServerView }>('/api/servers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showSuccessToast('Server dibuat', runOn === 'agent' ? 'Sambungkan agent di Pengaturan.' : res.server.name);
      setName('');
      setRepoName('');
      setRepo('');
      setRef('');
      onCreated(res.server);
    } catch (err) {
      showErrorToast('Gagal membuat server', errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={() => !loading && onClose()} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buat server"
        className="relative w-full max-w-md max-h-[92vh] overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0C0C0E] shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 h-12 border-b border-zinc-200 dark:border-zinc-800">
          <h2 className="text-sm font-semibold tracking-tight">Buat Server</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Tutup"
            className="w-8 h-8 -mr-2 rounded flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4">
          <Segmented
            label="Mode"
            value={mode}
            onChange={setMode}
            options={[
              { id: 'create', label: 'Repo Baru' },
              { id: 'link', label: 'Hubungkan Repo' },
            ]}
          />

          <div className="space-y-1.5">
            <span className={labelClass}>Jalankan di</span>
            <Segmented
              label="Jalankan di"
              value={runOn}
              onChange={setRunOn}
              options={[
                { id: 'actions', label: 'GitHub Actions' },
                { id: 'agent', label: 'Komputer Sendiri' },
              ]}
            />
            <p className="text-[11px] leading-relaxed text-zinc-500">
              {runOn === 'agent'
                ? 'Bot jalan di komputermu lewat agent kecil yang sambung ke panel. Ada input stdin, tanpa batas 6 jam. Komputer harus menyala.'
                : 'Bot jalan di server GitHub Actions. Batas 6 jam per run, tidak ada stdin.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="srv-name" className={labelClass}>
              Nama Server
            </label>
            <input
              id="srv-name"
              ref={nameRef}
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="bot-discord"
              className={inputClass}
            />
          </div>

          {mode === 'create' ? (
            <>
              <div className="space-y-1.5">
                <span className={labelClass}>Runtime</span>
                <Segmented
                  label="Runtime"
                  value={runtime}
                  onChange={setRuntime}
                  options={[
                    { id: 'python', label: 'Python' },
                    { id: 'nodejs', label: 'Node.js' },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="srv-repo-name" className={labelClass}>
                  Nama Repo <span className="text-zinc-500 font-normal">(opsional)</span>
                </label>
                <input
                  id="srv-repo-name"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="otomatis dari nama server"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="space-y-1.5">
                <span className={labelClass}>Privasi Repo</span>
                <Segmented
                  label="Privasi"
                  value={visibility}
                  onChange={setVisibility}
                  options={[
                    { id: 'private', label: 'Private' },
                    { id: 'public', label: 'Public' },
                  ]}
                />
                <p className="text-[11px] leading-relaxed text-zinc-500">
                  {visibility === 'public'
                    ? runOn === 'agent'
                      ? 'Repo public: kodenya bisa dilihat siapa saja.'
                      : 'Repo public: log Actions bisa dilihat siapa saja. Jangan print token ke log.'
                    : runOn === 'agent'
                    ? 'Repo private. Agent perlu GH_TOKEN untuk clone.'
                    : 'Repo private memakai kuota menit Actions akunmu.'}{' '}
                  Repo dibuat di akun pemilik token, lengkap dengan workflow dan contoh bot.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="srv-repo" className={labelClass}>
                  Repo
                </label>
                <input
                  id="srv-repo"
                  required
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="owner/nama-repo"
                  spellCheck={false}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className={runOn === 'agent' ? 'hidden' : 'grid grid-cols-2 gap-3'}>
                <div className="space-y-1.5">
                  <label htmlFor="srv-workflow" className={labelClass}>
                    File Workflow
                  </label>
                  <input
                    id="srv-workflow"
                    required
                    value={workflow}
                    onChange={(e) => setWorkflow(e.target.value)}
                    spellCheck={false}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="srv-ref" className={labelClass}>
                    Branch
                  </label>
                  <input
                    id="srv-ref"
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    placeholder="otomatis"
                    spellCheck={false}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              {runOn === 'agent' && (
                <div className="space-y-1.5">
                  <label htmlFor="srv-ref-agent" className={labelClass}>
                    Branch
                  </label>
                  <input
                    id="srv-ref-agent"
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    placeholder="otomatis"
                    spellCheck={false}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              )}
              <p className={`text-[11px] leading-relaxed text-zinc-500 ${runOn === 'agent' ? 'hidden' : ''}`}>
                Workflow harus punya trigger <span className="font-mono">workflow_dispatch</span> supaya tombol Start
                bisa menjalankannya.
              </p>
            </>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-8 px-4 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Memproses...' : 'Buat Server'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
