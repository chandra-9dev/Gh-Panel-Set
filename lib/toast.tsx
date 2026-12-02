'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';

type ToastKind = 'success' | 'info' | 'error';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  text?: string;
}

type DialogState =
  | {
      type: 'confirm';
      title: string;
      text: string;
      confirmText: string;
      cancelText: string;
      destructive: boolean;
      resolve: (value: boolean) => void;
    }
  | {
      type: 'prompt';
      title: string;
      label: string;
      placeholder: string;
      initial: string;
      confirmText: string;
      resolve: (value: string | null) => void;
    };

interface Snapshot {
  toasts: ToastItem[];
  dialog: DialogState | null;
}

let state: Snapshot = { toasts: [], dialog: null };
let counter = 0;
const listeners = new Set<() => void>();
const EMPTY: Snapshot = { toasts: [], dialog: null };

function emit(next: Snapshot) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function push(kind: ToastKind, title: string, text?: string) {
  const id = ++counter;
  emit({ ...state, toasts: [...state.toasts.slice(-3), { id, kind, title, text }] });
  const ttl = kind === 'error' ? 4200 : 2600;
  setTimeout(() => {
    emit({ ...state, toasts: state.toasts.filter((t) => t.id !== id) });
  }, ttl);
}

export const showSuccessToast = (title: string, text?: string) => push('success', title, text);
export const showInfoToast = (title: string, text?: string) => push('info', title, text);
export const showErrorToast = (title: string, text?: string) => push('error', title, text);

export function confirmDialog(opts: {
  title: string;
  text: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    emit({
      ...state,
      dialog: {
        type: 'confirm',
        title: opts.title,
        text: opts.text,
        confirmText: opts.confirmText ?? 'Konfirmasi',
        cancelText: opts.cancelText ?? 'Batal',
        destructive: Boolean(opts.destructive),
        resolve,
      },
    });
  });
}

export function promptDialog(opts: {
  title: string;
  label: string;
  placeholder?: string;
  initial?: string;
  confirmText?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    emit({
      ...state,
      dialog: {
        type: 'prompt',
        title: opts.title,
        label: opts.label,
        placeholder: opts.placeholder ?? '',
        initial: opts.initial ?? '',
        confirmText: opts.confirmText ?? 'Buat',
        resolve,
      },
    });
  });
}

function closeDialog() {
  emit({ ...state, dialog: null });
}

function PromptBody({
  dialog,
}: {
  dialog: Extract<DialogState, { type: 'prompt' }>;
}) {
  const [value, setValue] = useState(dialog.initial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    dialog.resolve(v);
    closeDialog();
  }

  function cancel() {
    dialog.resolve(null);
    closeDialog();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold tracking-tight">{dialog.title}</h2>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="prompt-input" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {dialog.label}
        </label>
        <input
          id="prompt-input"
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={dialog.placeholder}
          autoComplete="off"
          spellCheck={false}
          className="w-full h-9 px-3 rounded-md bg-transparent border border-zinc-300 dark:border-zinc-700 text-sm font-mono focus:outline-none focus:border-zinc-950 dark:focus:border-zinc-400"
        />
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={cancel}
          className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={!value.trim()}
          className="h-8 px-3.5 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium disabled:opacity-40 cursor-pointer"
        >
          {dialog.confirmText}
        </button>
      </div>
    </form>
  );
}

export function Toaster() {
  const snap = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  const { toasts, dialog } = snap;

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dialog.type === 'confirm') dialog.resolve(false);
        else dialog.resolve(null);
        closeDialog();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog]);

  return (
    <>
      <div className="fixed top-3 right-3 z-[100] flex flex-col gap-2 pointer-events-none" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? XCircle : Info;
          const color =
            t.kind === 'success' ? 'text-emerald-500' : t.kind === 'error' ? 'text-red-500' : 'text-sky-500';
          return (
            <div
              key={t.id}
              className="toast-in pointer-events-auto max-w-[360px] min-w-[240px] rounded-[0.55rem] border border-zinc-200 dark:border-[#344050] bg-white dark:bg-[#1b222c] text-zinc-900 dark:text-zinc-100 shadow-[0_12px_28px_-8px_rgba(0,0,0,0.4)] px-3.5 py-2.5 flex items-start gap-2.5"
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold tracking-tight break-words">{t.title}</div>
                {t.text && (
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 break-words">{t.text}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {dialog && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => {
              if (dialog.type === 'confirm') dialog.resolve(false);
              else dialog.resolve(null);
              closeDialog();
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="toast-in relative w-full max-w-sm rounded-[0.65rem] border border-zinc-200 dark:border-[#2c3746] bg-white dark:bg-[#141920] text-zinc-900 dark:text-zinc-100 p-5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.6)]"
          >
            {dialog.type === 'confirm' ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <h2 className="text-sm font-semibold tracking-tight">{dialog.title}</h2>
                  <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{dialog.text}</p>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      dialog.resolve(false);
                      closeDialog();
                    }}
                    className="h-8 px-3 rounded border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    {dialog.cancelText}
                  </button>
                  <button
                    type="button"
                    autoFocus
                    onClick={() => {
                      dialog.resolve(true);
                      closeDialog();
                    }}
                    className={`h-8 px-3.5 rounded text-white text-xs font-medium cursor-pointer ${
                      dialog.destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-cyan-600 hover:bg-cyan-700'
                    }`}
                  >
                    {dialog.confirmText}
                  </button>
                </div>
              </div>
            ) : (
              <PromptBody dialog={dialog} />
            )}
          </div>
        </div>
      )}
    </>
  );
}
