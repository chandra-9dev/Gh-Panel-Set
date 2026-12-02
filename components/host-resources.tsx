'use client';

import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { Skeleton } from './skeletons';
import { usePanel } from './panel-shell';

const cardClass = 'bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg';
const statLabel = 'text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate';
const statValue =
  'text-sm sm:text-[15px] font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5 truncate';

const LIMITS: { label: string; value: string }[] = [
  { label: 'Durasi maksimal satu job', value: '6 jam. Template restart otomatis tiap 6 jam lewat cron.' },
  { label: 'Repo public', value: 'Actions standar gratis, tapi log run bisa dilihat siapa saja.' },
  { label: 'Repo private', value: 'Memakai kuota menit akun (plan Free: 2.000 menit per bulan).' },
  { label: 'Jaringan', value: 'Tanpa IP tetap dan tanpa port publik. Cocok untuk bot Discord/Telegram, bukan web server.' },
  { label: 'Stdin', value: 'Tidak ada. Bot tidak bisa menerima input interaktif dari console.' },
];

export default function HostResourcesView() {
  const { host, refreshHost, servers } = usePanel();
  const [refreshing, setRefreshing] = useState(false);

  async function reload() {
    setRefreshing(true);
    await refreshHost();
    setRefreshing(false);
  }

  const running = servers.filter((s) => s.status === 'running').length;

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-10">
      <div className="flex items-end justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="text-xs font-mono text-zinc-500 uppercase">GitHub · Actions</div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">Resource GitHub</h1>
        </div>
        <button
          type="button"
          onClick={reload}
          disabled={refreshing}
          className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {!host ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : (
        <>
          {host.error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] px-4 py-3 text-xs text-red-500">
              {host.error}
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
            <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
              <div className={statLabel}>Akun GitHub</div>
              <div className={statValue}>
                {host.viewer ? (
                  <a href={host.viewer.url} target="_blank" rel="noreferrer" className="hover:underline">
                    {host.viewer.login}
                  </a>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
              <div className={statLabel}>Server</div>
              <div className={statValue}>
                {running}{' '}
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">/ {host.serverCount} aktif</span>
              </div>
            </div>
            <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
              <div className={statLabel}>Rate Limit API</div>
              <div className={statValue}>
                {host.rate ? host.rate.remaining.toLocaleString('id-ID') : '—'}{' '}
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                  / {host.rate ? host.rate.limit.toLocaleString('id-ID') : '—'}
                </span>
              </div>
            </div>
            <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
              <div className={statLabel}>Reset Rate Limit</div>
              <div className={`${statValue} text-[13px] sm:text-sm`}>{host.rate ? formatDateTime(host.rate.resetAt) : '—'}</div>
            </div>
          </div>

          <div className={`${cardClass} p-3.5 sm:p-4`}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-3">
              Token
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-y-2 gap-x-4 text-xs">
              <dt className="text-zinc-500">API</dt>
              <dd className="font-mono truncate">{host.apiBase}</dd>
              <dt className="text-zinc-500">Scope</dt>
              <dd className="font-mono break-words">
                {host.scopes === null
                  ? 'fine-grained token (scope diatur per repo)'
                  : host.scopes.length > 0
                  ? host.scopes.join(', ')
                  : '—'}
              </dd>
            </dl>
          </div>
        </>
      )}

      <div className={`${cardClass} p-3.5 sm:p-4`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-3">
          Batas GitHub Actions
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-y-2.5 gap-x-4 text-xs">
          {LIMITS.map((item) => (
            <React.Fragment key={item.label}>
              <dt className="text-zinc-500">{item.label}</dt>
              <dd>{item.value}</dd>
            </React.Fragment>
          ))}
        </dl>
        <p className="text-[11px] leading-relaxed text-zinc-500 mt-4">
          Menjalankan server 24/7 lewat Actions bisa melanggar ketentuan GitHub. Pakai secukupnya untuk bot kecil atau
          tes, dan baca ketentuan terbaru GitHub Actions.
        </p>
      </div>
    </div>
  );
}
