'use client';

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ChevronsRight, ExternalLink, Play, RotateCw, Skull, Square, Trash2 } from 'lucide-react';
import { ApiError, apiFetch, errorMessage } from '@/lib/api';
import { parseLogLine } from '@/lib/console-format';
import { formatDuration, formatShortDuration, timeAgo } from '@/lib/format';
import { statusLabel } from '@/lib/status';
import { confirmDialog, showErrorToast, showInfoToast, showSuccessToast } from '@/lib/toast';
import type { ConsoleSnapshot, PowerAction, RunSummary, ServerStatus, ServerView } from '@/lib/types';
import { usePanel } from './panel-shell';
import { Skeleton } from './skeletons';

const LogLine = memo(function LogLine({ raw }: { raw: string }) {
  const parsed = useMemo(() => parseLogLine(raw), [raw]);
  if (parsed.kind === 'hidden') return null;
  return (
    <div className="font-mono whitespace-pre-wrap break-words min-h-5 text-zinc-200">
      {parsed.time && <span className="text-zinc-600 select-none">[{parsed.time}] </span>}
      {parsed.segments.map((seg, i) => (
        <span key={i} className={seg.className}>
          {seg.text}
        </span>
      ))}
    </div>
  );
});

function useNow(intervalMs: number, enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, enabled]);
  return now;
}

function runDotClass(run: RunSummary): string {
  if (run.status !== 'completed') return 'bg-cyan-400';
  if (run.conclusion === 'success') return 'bg-emerald-500';
  if (run.conclusion === 'failure' || run.conclusion === 'timed_out') return 'bg-red-500';
  return 'bg-zinc-500';
}

function runLabel(run: RunSummary): string {
  if (run.status === 'in_progress') return 'berjalan';
  if (run.status !== 'completed') return 'antre';
  switch (run.conclusion) {
    case 'success':
      return 'selesai';
    case 'failure':
      return 'gagal';
    case 'cancelled':
      return 'dibatalkan';
    case 'timed_out':
      return 'timeout';
    default:
      return run.conclusion ?? 'selesai';
  }
}

const cardClass = 'bg-zinc-50 dark:bg-zinc-900/55 border border-zinc-200 dark:border-zinc-800 rounded-lg';
const statLabel = 'text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate';
const statValue =
  'text-sm sm:text-[15px] font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5 truncate';
const powerBtn =
  'h-8 w-full px-1.5 sm:px-3 rounded text-white font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed';

export default function ServerConsoleTab({ server }: { server: ServerView }) {
  const { upsertServer, refresh } = usePanel();
  const [snap, setSnap] = useState<ConsoleSnapshot | null>(null);
  const [cleared, setCleared] = useState<{ runId: number; count: number } | null>(null);
  const [power, setPower] = useState<PowerAction | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const terminalRef = useRef<HTMLDivElement>(null);
  const fetchNowRef = useRef<() => void>(() => undefined);
  const statusRef = useRef<ServerStatus>(server.status);
  const isAgent = server.mode === 'agent';
  const cursorRef = useRef<{ after: number | null; gen: number | null }>({ after: null, gen: null });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const historyRef = useRef<{ items: string[]; idx: number }>({ items: [], idx: 0 });

  const status: ServerStatus = power ? (power === 'stop' || power === 'kill' ? 'offline' : 'starting') : (snap?.status ?? server.status);
  statusRef.current = snap?.status ?? server.status;

  // polling console
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    cursorRef.current = { after: null, gen: null };

    async function tick() {
      if (!active) return;
      if (!document.hidden) {
        try {
          const url = `/api/servers/${encodeURIComponent(server.id)}/console`;
          if (isAgent) {
            // agent: log dikirim bertahap (hanya baris baru)
            const c = cursorRef.current;
            const qs = c.after !== null && c.gen !== null ? `?after=${c.after}&gen=${c.gen}` : '';
            const data = await apiFetch<ConsoleSnapshot>(url + qs);
            cursorRef.current = { after: data.cursor ?? null, gen: data.gen ?? null };
            if (active) {
              setSnap((prev) =>
                !prev || data.reset ? data : { ...data, lines: [...prev.lines, ...data.lines].slice(-2000) }
              );
            }
          } else {
            const data = await apiFetch<ConsoleSnapshot>(url);
            if (active) setSnap(data);
          }
        } catch (err) {
          if (active && err instanceof ApiError && err.status !== 401) {
            setSnap((prev) =>
              prev
                ? { ...prev, note: err.message }
                : { status: 'error', run: null, lines: [], note: err.message }
            );
          }
        }
      }
      if (!active) return;
      const busy = statusRef.current === 'running' || statusRef.current === 'starting';
      timer = setTimeout(tick, isAgent ? (busy ? 1000 : 3000) : busy ? 5000 : 15000);
    }

    fetchNowRef.current = () => {
      if (timer) clearTimeout(timer);
      void tick();
    };
    void tick();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [server.id, isAgent]);

  const lines = useMemo(() => {
    if (!snap) return [];
    if (cleared && snap.run && cleared.runId === snap.run.id) return snap.lines.slice(cleared.count);
    return snap.lines;
  }, [snap, cleared]);

  useEffect(() => {
    if (autoScroll && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [lines, autoScroll]);

  function handleScroll() {
    const el = terminalRef.current;
    if (!el) return;
    setAutoScroll(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
  }

  function jumpToBottom() {
    setAutoScroll(true);
    if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
  }

  const runPower = useCallback(
    async (action: PowerAction) => {
      if (action === 'kill' || action === 'stop') {
        const ok = await confirmDialog({
          title: action === 'kill' ? 'Kill paksa server?' : 'Hentikan server?',
          text: isAgent
            ? action === 'kill'
              ? 'Proses di komputermu dimatikan paksa. Gunakan hanya kalau Stop tidak berhasil.'
              : 'Proses di komputermu dihentikan. Bot berhenti sampai kamu Start lagi.'
            : action === 'kill'
            ? 'Run di GitHub Actions akan dibatalkan paksa. Gunakan hanya kalau Stop tidak berhasil.'
            : 'Run di GitHub Actions akan dibatalkan. Bot berhenti sampai kamu Start lagi atau cron jalan.',
          confirmText: action === 'kill' ? 'Kill' : 'Stop',
          destructive: true,
        });
        if (!ok) return;
      }
      setPower(action);
      try {
        const res = await apiFetch<{ server: ServerView }>(
          `/api/servers/${encodeURIComponent(server.id)}/power`,
          { method: 'POST', body: JSON.stringify({ action }) }
        );
        upsertServer(res.server);
        showSuccessToast(
          action === 'start' ? 'Start dikirim' : action === 'restart' ? 'Restart dikirim' : 'Stop dikirim',
          action === 'stop' || action === 'kill'
            ? undefined
            : isAgent
            ? 'Agent menyiapkan server di komputermu.'
            : 'Runner GitHub butuh beberapa detik untuk mulai.'
        );
        setTimeout(() => fetchNowRef.current(), isAgent ? 500 : 2500);
      } catch (err) {
        showErrorToast('Aksi gagal', errorMessage(err));
        void refresh();
      } finally {
        setPower(null);
      }
    },
    [server.id, upsertServer, refresh, isAgent]
  );

  async function sendInput(e: React.FormEvent) {
    e.preventDefault();
    if (!isAgent || status !== 'running' || sending) return;
    const text = input;
    setSending(true);
    try {
      await apiFetch(`/api/servers/${encodeURIComponent(server.id)}/stdin`, {
        method: 'POST',
        body: JSON.stringify({ data: text }),
      });
      const h = historyRef.current;
      if (text && h.items[h.items.length - 1] !== text) h.items.push(text);
      h.idx = h.items.length;
      setInput('');
      fetchNowRef.current();
    } catch (err) {
      showErrorToast('Input gagal', errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>) {
    const h = historyRef.current;
    if (e.key === 'ArrowUp' && h.items.length > 0) {
      e.preventDefault();
      h.idx = Math.max(0, h.idx - 1);
      setInput(h.items[h.idx] ?? '');
    } else if (e.key === 'ArrowDown' && h.items.length > 0) {
      e.preventDefault();
      h.idx = Math.min(h.items.length, h.idx + 1);
      setInput(h.items[h.idx] ?? '');
    }
  }

  const active = status === 'running' || status === 'starting';
  const canType = isAgent && status === 'running';
  const canStart = !power && !active;
  const canRestart = !power;
  const canStop = !power && active;
  const canKill = !power && active;

  const run = snap?.run ?? server.run;
  const receivedAtRef = useRef(Date.now());
  const lastServerRef = useRef(server);
  if (lastServerRef.current !== server) {
    lastServerRef.current = server;
    receivedAtRef.current = Date.now();
  }
  // agent: status live dari console, jadi uptime dihitung dari saat status running terlihat
  const liveRunning = isAgent ? status === 'running' : server.status === 'running';
  const now = useNow(1000, liveRunning);
  const runningSinceRef = useRef<number | null>(null);
  if (isAgent) {
    if (!liveRunning) runningSinceRef.current = null;
    else if (runningSinceRef.current === null) {
      runningSinceRef.current = Date.now() - (server.status === 'running' ? server.uptimeSeconds * 1000 : 0);
    }
  }
  const elapsed = server.status === 'running' ? Math.max(0, (now - receivedAtRef.current) / 1000) : 0;
  const uptime = isAgent
    ? runningSinceRef.current === null
      ? 0
      : Math.max(0, (now - runningSinceRef.current) / 1000)
    : server.status === 'running'
    ? server.uptimeSeconds + elapsed
    : 0;
  const remaining =
    server.status === 'running' && server.remainingSeconds !== null
      ? Math.max(0, server.remainingSeconds - elapsed)
      : null;

  const badgeClass =
    status === 'running'
      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
      : status === 'error'
      ? 'bg-red-500/10 text-red-400 border-red-500/25'
      : status === 'starting'
      ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
      : 'bg-zinc-800/80 text-zinc-400 border-zinc-700/80';

  const runs = server.runs;
  const maxDuration = Math.max(1, ...runs.map((r) => r.durationSeconds ?? 0));
  const chartRuns = [...runs].reverse();

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-10">
      <div className={`${cardClass} p-2.5 sm:p-3 grid grid-cols-4 gap-1.5 sm:gap-2 text-[11px] sm:text-xs`}>
        <button
          type="button"
          disabled={!canStart}
          onClick={() => runPower('start')}
          className={`${powerBtn} bg-emerald-600 hover:bg-emerald-700`}
        >
          <Play className="w-3 h-3 shrink-0 fill-white text-white" />
          <span>Start</span>
        </button>
        <button
          type="button"
          disabled={!canRestart}
          onClick={() => runPower('restart')}
          className={`${powerBtn} bg-amber-600 hover:bg-amber-700`}
        >
          <RotateCw className="w-3 h-3 shrink-0" />
          <span>Restart</span>
        </button>
        <button
          type="button"
          disabled={!canStop}
          onClick={() => runPower('stop')}
          className={`${powerBtn} bg-zinc-700 hover:bg-zinc-600`}
        >
          <Square className="w-3 h-3 shrink-0" />
          <span>Stop</span>
        </button>
        <button
          type="button"
          disabled={!canKill}
          onClick={() => runPower('kill')}
          className={`${powerBtn} bg-red-600 hover:bg-red-700`}
          title={isAgent ? 'Matikan paksa proses di komputermu' : 'Batalkan paksa run di GitHub Actions'}
        >
          <Skull className="w-3 h-3 shrink-0" />
          <span>Kill</span>
        </button>
      </div>

      <div className="bg-[#09090B] border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden flex flex-col">
        <div className="px-3 sm:px-4 py-2 bg-[#111114] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 text-xs font-mono">
            <span
              className={`inline-flex items-center font-medium uppercase px-2 py-0.5 rounded text-[11px] border ${badgeClass}`}
            >
              {statusLabel(status)}
            </span>
            {isAgent && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] ${
                  snap?.agentOnline ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${snap?.agentOnline ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
                agent {snap?.agentOnline ? 'online' : 'offline'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 sm:gap-4 text-xs">
            {run && !isAgent && (
              <a
                href={run.url}
                target="_blank"
                rel="noreferrer"
                className="text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1 transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                <span>GitHub</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                if (isAgent) {
                  setSnap((prev) => (prev ? { ...prev, lines: [] } : prev));
                  showInfoToast('Console dibersihkan');
                  return;
                }
                if (snap?.run) {
                  setCleared({ runId: snap.run.id, count: snap.lines.length });
                  showInfoToast('Console dibersihkan');
                }
              }}
              className="text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <div
            ref={terminalRef}
            onScroll={handleScroll}
            className="h-[340px] sm:h-[420px] overflow-y-auto overflow-x-hidden p-3 sm:p-4 font-mono text-[12px] leading-5 space-y-0.5 text-zinc-200 bg-[#09090B]"
          >
            {!snap ? (
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3.5 w-3/4" />
              </div>
            ) : lines.length === 0 ? (
              <div className="font-mono whitespace-pre-wrap break-words min-h-5 text-zinc-500">
                <span className="text-amber-400/90 select-none font-medium">[{isAgent ? 'Agent Daemon' : 'GitHub Daemon'}]: </span>
                <span>
                  {snap.note ??
                    (status === 'running'
                      ? 'Server berjalan, menunggu output...'
                      : status === 'starting'
                      ? 'Menunggu runner GitHub...'
                      : 'Server offline.')}
                </span>
              </div>
            ) : (
              lines.map((raw, i) => <LogLine key={i} raw={raw} />)
            )}
          </div>

          {!autoScroll && lines.length > 0 && (
            <button
              type="button"
              onClick={jumpToBottom}
              aria-label="Scroll console ke bawah"
              className="absolute bottom-3 right-3 h-7 px-2.5 rounded bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 shadow-md cursor-pointer transition-colors"
            >
              <ArrowDown className="w-3 h-3" />
              <span>Scroll to bottom</span>
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => void sendInput(e)}
          className={`border-t border-zinc-800/90 bg-[#0C0C0E] px-3 sm:px-3.5 h-10 flex items-center gap-2 font-mono text-xs ${
            canType ? '' : 'opacity-60 cursor-not-allowed'
          }`}
        >
          <ChevronsRight className={`w-3.5 h-3.5 shrink-0 ${canType ? 'text-emerald-500' : 'text-zinc-600'}`} />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onInputKey}
            disabled={!canType}
            readOnly={sending}
            maxLength={2000}
            autoComplete="off"
            spellCheck={false}
            aria-label="Input a command"
            placeholder={
              !isAgent
                ? 'stdin tidak tersedia di GitHub Actions. Aktifkan Komputer Sendiri di Pengaturan.'
                : canType
                ? 'Ketik input untuk bot lalu tekan Enter'
                : 'Start server dulu untuk mengirim input'
            }
            className={`flex-1 min-w-0 bg-transparent text-zinc-100 placeholder:text-zinc-600 focus:outline-none ${
              canType ? '' : 'cursor-not-allowed'
            }`}
          />
        </form>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
          <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
            <div className={statLabel}>Repo</div>
            <div className={statValue}>
              <a href={server.repoUrl} target="_blank" rel="noreferrer" className="hover:underline">
                {server.repo}
              </a>
            </div>
          </div>
          <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
            <div className={statLabel}>Uptime</div>
            <div className={statValue}>{formatDuration(uptime)}</div>
          </div>
          <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
            <div className={statLabel}>{isAgent ? 'Batas Waktu' : 'Sisa Waktu Job'}</div>
            <div className={statValue}>
              {isAgent ? (
                'Tanpa batas'
              ) : (
                <>
                  {remaining === null ? '—' : formatDuration(remaining)}{' '}
                  <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">/ 6h</span>
                </>
              )}
            </div>
          </div>
          <div className={`${cardClass} px-3.5 py-2.5 min-w-0`}>
            <div className={statLabel}>Run Terakhir</div>
            <div className={statValue}>
              {run ? `#${run.number}` : '—'}{' '}
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{run?.event ?? ''}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className={`${cardClass} p-3.5 sm:p-4 flex flex-col gap-2 min-w-0`}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Durasi Run
            </h3>
            {chartRuns.length === 0 ? (
              <div className="h-28 flex items-center justify-center text-xs text-zinc-500">Belum ada data</div>
            ) : (
              <div className="h-28 flex items-end gap-1.5">
                {chartRuns.map((r) => (
                  <div
                    key={r.id}
                    title={`#${r.number} · ${formatShortDuration(r.durationSeconds)} · ${runLabel(r)}`}
                    className="flex-1 h-full flex items-end"
                  >
                    <div
                      className={`w-full rounded-sm ${runDotClass(r)} opacity-80`}
                      style={{ height: `${Math.max(6, ((r.durationSeconds ?? 0) / maxDuration) * 100)}%` }}
                    />
                  </div>
                ))}
              </div>
            )}
            <div className="text-[11px] text-zinc-500 font-mono">maks {formatShortDuration(maxDuration)}</div>
          </div>

          <div className={`${cardClass} p-3.5 sm:p-4 flex flex-col gap-2 min-w-0 lg:col-span-2`}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Riwayat Run
            </h3>
            {runs.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">Belum pernah dijalankan.</div>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {runs.slice(0, 6).map((r) => (
                  <li key={r.id} className="py-1.5 flex items-center gap-3 text-xs">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${runDotClass(r)}`} />
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono font-medium hover:underline shrink-0"
                    >
                      #{r.number}
                    </a>
                    <span className="text-zinc-500 truncate min-w-0 flex-1">
                      {runLabel(r)} · {r.event}
                    </span>
                    <span className="font-mono text-zinc-500 shrink-0">{formatShortDuration(r.durationSeconds)}</span>
                    <span className="text-zinc-500 shrink-0 hidden sm:inline w-20 text-right">
                      {timeAgo(r.updatedAt ?? r.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
