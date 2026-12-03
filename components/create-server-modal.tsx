'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api';
import { showErrorToast, showSuccessToast } from '@/lib/toast';
import type { ServerView } from '@/lib/types';
import { Dialog, SegmentedControl } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (server: ServerView) => void;
}

type Mode = 'create' | 'link';
type Runtime = 'nodejs' | 'python' | 'rust';

const RUNTIMES: { id: Runtime; name: string; desc: string; mark: string; color: string }[] = [
  { id: 'nodejs', name: 'Node.js', desc: 'Bot Discord, API', mark: 'JS', color: '#5fa04e' },
  { id: 'python', name: 'Python', desc: 'Bot dan skrip', mark: 'Py', color: '#4b8bbe' },
  { id: 'rust', name: 'Rust', desc: 'Binary terkompilasi', mark: 'Rs', color: '#ce422b' },
];
type RunOn = 'actions' | 'agent';

const inputClass =
  'w-full h-10 px-3.5 rounded-item bg-fill border border-transparent text-[14px] text-text-primary placeholder:text-text-tertiary transition-colors duration-200 focus:outline-none focus:bg-fill-hover';
const labelClass = 'block text-[12px] font-medium text-text-secondary';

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
    <SegmentedControl
      stretch
      ariaLabel={label}
      value={value}
      onChange={onChange}
      options={options.map((o) => ({ value: o.id, label: o.label }))}
    />
  );
}

export default function CreateServerModal({ open, onClose, onCreated }: Props) {
  const [mode, setMode] = useState<Mode>('create');
  const [runOn, setRunOn] = useState<RunOn>('actions');
  const [name, setName] = useState('');
  const [repoName, setRepoName] = useState('');
  const [runtime, setRuntime] = useState<Runtime>('python');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [repo, setRepo] = useState('');
  const [workflow, setWorkflow] = useState('vps.yml');
  const [ref, setRef] = useState('');
  const [loading, setLoading] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setTimeout(() => nameRef.current?.focus(), 30);
  }, [open]);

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
    <Dialog open={open} onOpenChange={(o) => !o && !loading && onClose()} maxWidth={560} zIndex={60} labelledBy="create-server-title" className="overflow-y-auto">
        <div className="flex items-center justify-between px-5 h-12 border-b border-border-alpha-14">
          <h2 id="create-server-title" className="text-[15px] font-semibold tracking-tight">Buat Server</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Tutup"
            className="w-8 h-8 -mr-2 rounded-control flex items-center justify-center text-text-secondary hover:bg-fill-hover transition-colors"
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
            <p className="text-[11px] leading-relaxed text-text-tertiary">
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
              <div className="space-y-2">
                <span className="block text-[10px] font-semibold tracking-widest text-text-tertiary">RUNTIME</span>
                <p className="text-[11px] leading-relaxed text-text-tertiary">
                  Pilih bahasa yang dipakai kodemu. Bisa diganti nanti di pengaturan server.
                </p>
                <div role="radiogroup" aria-label="Runtime" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {RUNTIMES.map((r) => {
                    const active = runtime === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setRuntime(r.id)}
                        className={`flex items-center gap-2.5 p-3 rounded-item border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-accent-primary bg-fill-hover'
                            : 'border-border-alpha-14 bg-fill-subtle hover:bg-fill'
                        }`}
                      >
                        <span
                          className="w-8 h-8 rounded-control shrink-0 flex items-center justify-center text-[11px] font-bold"
                          style={{ color: r.color, background: `${r.color}22` }}
                        >
                          {r.mark}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12px] font-semibold text-text-primary truncate">{r.name}</span>
                          <span className="block text-[10px] text-text-tertiary leading-tight">{r.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="srv-repo-name" className={labelClass}>
                  Nama Repo <span className="text-text-tertiary font-normal">(opsional)</span>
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
                <p className="text-[11px] leading-relaxed text-text-tertiary">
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
              <p className={`text-[11px] leading-relaxed text-text-tertiary ${runOn === 'agent' ? 'hidden' : ''}`}>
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
              className="h-8 px-3 rounded-control bg-border-alpha-14 text-text-primary text-xs font-medium hover:bg-border-alpha-33 active:scale-[0.96] transition-[background-color,transform] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-8 px-4 rounded-control bg-btn-primary-bg text-btn-primary-text text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Memproses...' : 'Buat Server'}
            </button>
          </div>
        </form>
    </Dialog>
  );
}
