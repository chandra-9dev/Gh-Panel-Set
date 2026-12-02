'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Cpu,
  FolderOpen,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  Server,
  Settings,
  Shield,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { PANEL_NAME } from '@/lib/brand';
import { saveThemeMode, useThemeMode } from '@/lib/theme';
import { showInfoToast, Toaster } from '@/lib/toast';
import type { HostInfo, PanelUser, ServerView } from '@/lib/types';
import CreateServerModal from './create-server-modal';

export type ServerTab = 'console' | 'files' | 'settings';

interface PanelContextValue {
  user: PanelUser;
  servers: ServerView[];
  loadingData: boolean;
  host: HostInfo | null;
  refresh: () => Promise<void>;
  refreshHost: () => Promise<void>;
  openCreateModal: () => void;
  upsertServer: (server: ServerView) => void;
  removeServer: (id: string) => void;
}

const PanelContext = createContext<PanelContextValue | null>(null);

export function usePanel(): PanelContextValue {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error('usePanel harus dipakai di dalam PanelShell');
  return ctx;
}

const navItemBase = 'w-full h-9 px-3 rounded text-xs font-medium flex items-center gap-2.5 transition-colors';
const navActive = 'bg-zinc-900 dark:bg-zinc-800 text-white dark:text-zinc-100';
const navIdle =
  'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-200';

export default function PanelShell({
  user,
  children,
}: {
  user: PanelUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const themeMode = useThemeMode();

  const [servers, setServers] = useState<ServerView[]>([]);
  const [host, setHost] = useState<HostInfo | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const busyRef = useRef(false);

  const serverMatch = pathname.match(/^\/server\/([^/]+?)(?:\/(files|settings))?\/?$/);
  const activeServerId = serverMatch ? decodeURIComponent(serverMatch[1]) : null;
  const activeServerTab: ServerTab =
    serverMatch?.[2] === 'files' ? 'files' : serverMatch?.[2] === 'settings' ? 'settings' : 'console';
  const isHostRoute = pathname === '/host' || pathname.startsWith('/host/');
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  const goLogin = useCallback(() => {
    const next = pathname && pathname !== '/' ? `?next=${encodeURIComponent(pathname)}` : '';
    router.replace(`/login${next}`);
  }, [pathname, router]);

  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const res = await apiFetch<{ servers: ServerView[] }>('/api/servers');
      setServers(res.servers);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) goLogin();
    } finally {
      busyRef.current = false;
      setLoadingData(false);
    }
  }, [goLogin]);

  const refreshHost = useCallback(async () => {
    try {
      const res = await apiFetch<{ host: HostInfo }>('/api/host');
      setHost(res.host);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) goLogin();
    }
  }, [goLogin]);

  useEffect(() => {
    void refresh();
    void refreshHost();
  }, [refresh, refreshHost]);

  useEffect(() => {
    const interval = activeServerId ? 6000 : 10000;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, interval);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [activeServerId, refresh]);

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // tetap keluar
    }
    showInfoToast('Berhasil keluar');
    router.replace('/login');
  }, [router]);

  const upsertServer = useCallback((server: ServerView) => {
    setServers((prev) => {
      const idx = prev.findIndex((s) => s.id === server.id);
      if (idx === -1) return [server, ...prev];
      const next = [...prev];
      next[idx] = server;
      return next;
    });
  }, []);

  const removeServer = useCallback((id: string) => {
    setServers((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const openCreateModal = useCallback(() => setCreateOpen(true), []);

  const activeServer = useMemo(
    () => (activeServerId ? servers.find((s) => s.id === activeServerId) || null : null),
    [servers, activeServerId]
  );

  const contextValue = useMemo<PanelContextValue>(
    () => ({
      user,
      servers,
      loadingData,
      host,
      refresh,
      refreshHost,
      openCreateModal,
      upsertServer,
      removeServer,
    }),
    [user, servers, loadingData, host, refresh, refreshHost, openCreateModal, upsertServer, removeServer]
  );

  const encodedServerId = activeServerId ? encodeURIComponent(activeServerId) : '';
  const serverTabs: {
    id: ServerTab;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = activeServerId
    ? [
        { id: 'console', href: `/server/${encodedServerId}`, label: 'Console', icon: Terminal },
        { id: 'files', href: `/server/${encodedServerId}/files`, label: 'File Manager', icon: FolderOpen },
        { id: 'settings', href: `/server/${encodedServerId}/settings`, label: 'Pengaturan', icon: Settings },
      ]
    : [];
  const activeTabLabel = serverTabs.find((t) => t.id === activeServerTab)?.label || 'Console';

  return (
    <PanelContext.Provider value={contextValue}>
      <div className="min-h-screen bg-white dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100 flex overflow-x-clip">
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside
          className={`fixed lg:sticky lg:top-0 inset-y-0 left-0 z-50 w-60 shrink-0 lg:h-screen bg-zinc-50 dark:bg-[#0C0C0E] border-r border-zinc-200 dark:border-zinc-800 flex flex-col transition-transform duration-150 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="h-14 px-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <Link
              href="/"
              onClick={() => setMobileNavOpen(false)}
              className="text-sm font-bold tracking-tight uppercase cursor-pointer"
            >
              {PANEL_NAME}
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup menu"
              className="lg:hidden w-8 h-8 rounded flex items-center justify-center text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-6 overflow-y-auto" aria-label="Navigasi utama">
            <div className="space-y-1">
              <div className="px-3 pb-2 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                Navigasi Utama
              </div>
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className={`${navItemBase} ${!activeServerId && !isHostRoute && !isAdminRoute ? navActive : navIdle}`}
              >
                <Server className="w-4 h-4 shrink-0" />
                <span>Daftar Server</span>
              </Link>
              <Link
                href="/host"
                onClick={() => setMobileNavOpen(false)}
                className={`${navItemBase} ${!activeServerId && isHostRoute ? navActive : navIdle}`}
              >
                <Cpu className="w-4 h-4 shrink-0" />
                <span>Resource GitHub</span>
              </Link>
              {user.role === 'admin' && (
                <Link
                  href="/admin"
                  onClick={() => setMobileNavOpen(false)}
                  className={`${navItemBase} ${!activeServerId && isAdminRoute ? navActive : navIdle}`}
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>Kelola User</span>
                </Link>
              )}
            </div>

            {activeServerId && (
              <div className="space-y-1 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <div className="px-3 pb-2 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase truncate">
                  Server: {activeServer ? activeServer.name : activeServerId}
                </div>
                {serverTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <Link
                      key={tab.id}
                      href={tab.href}
                      onClick={() => setMobileNavOpen(false)}
                      className={`${navItemBase} ${activeServerTab === tab.id ? navActive : navIdle}`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tab.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </nav>

          <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <div
              role="radiogroup"
              aria-label="Pilih tema tampilan"
              className="grid grid-cols-3 gap-1 p-1 rounded bg-zinc-200/60 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800"
            >
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = themeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`Tema ${opt.label}`}
                    title={opt.label}
                    onClick={() => saveThemeMode(opt.id)}
                    className={`h-7 rounded flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0 flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={user.avatar} alt="" className="w-7 h-7 rounded-full shrink-0 bg-zinc-200 dark:bg-zinc-800" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                    <span className="truncate">{user.name}</span>
                    {user.role === 'admin' && (
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                        admin
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate font-mono">github.com/{user.login}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Keluar dari akun"
                title="Keluar"
                className="w-8 h-8 rounded flex items-center justify-center text-zinc-500 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-14 border-b border-zinc-200 dark:border-zinc-800 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Buka menu"
                className="lg:hidden w-8 h-8 rounded bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>

              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 sm:gap-2 text-xs min-w-0">
                <Link
                  href="/"
                  className={`text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                    activeServerId ? 'hidden sm:inline' : ''
                  }`}
                >
                  Panel
                </Link>
                <span className={`text-zinc-400 shrink-0 ${activeServerId ? 'hidden sm:inline' : ''}`}>/</span>
                {activeServerId ? (
                  <>
                    <Link
                      href={`/server/${encodedServerId}`}
                      className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline truncate max-w-[130px] sm:max-w-xs"
                    >
                      {activeServer ? activeServer.name : activeServerId}
                    </Link>
                    <span className="text-zinc-400 shrink-0">/</span>
                    <span className="text-zinc-600 dark:text-zinc-400 whitespace-nowrap shrink-0">
                      {activeTabLabel}
                    </span>
                  </>
                ) : isAdminRoute ? (
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap truncate">
                    Kelola User
                  </span>
                ) : isHostRoute ? (
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap truncate">
                    Resource GitHub
                  </span>
                ) : (
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap truncate">
                    Daftar Server
                  </span>
                )}
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeServerId ? (
                <Link
                  href="/"
                  className="h-8 px-2.5 sm:px-3 rounded bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Semua Server</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="h-8 px-2.5 sm:px-3.5 rounded bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Buat Server</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-6xl w-full mx-auto">{children}</main>
        </div>

        <CreateServerModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => {
            upsertServer(created);
            setCreateOpen(false);
            router.push(`/server/${encodeURIComponent(created.id)}${created.mode === 'agent' ? '/settings' : ''}`);
          }}
        />
        <Toaster />
      </div>
    </PanelContext.Provider>
  );
}
