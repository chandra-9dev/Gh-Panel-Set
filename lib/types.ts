export type ServerStatus = 'running' | 'starting' | 'offline' | 'error';
export type Runtime = 'python' | 'nodejs' | 'other';
export type PowerAction = 'start' | 'restart' | 'stop' | 'kill';

export interface RunSummary {
  id: number;
  number: number;
  status: string;
  conclusion: string | null;
  event: string;
  title: string;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string | null;
  url: string;
  durationSeconds: number | null;
}

export interface ServerView {
  id: string;
  name: string;
  repo: string;
  workflow: string;
  ref: string;
  startCmd: string | null;
  runtime: Runtime;
  language: string | null;
  isPrivate: boolean | null;
  repoUrl: string;
  status: ServerStatus;
  run: RunSummary | null;
  runs: RunSummary[];
  uptimeSeconds: number;
  remainingSeconds: number | null;
  error: string | null;
}

export interface FileEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size: number;
  sha: string;
  url: string;
}

export interface FileContent {
  path: string;
  name: string;
  sha: string;
  size: number;
  content: string;
  binary: boolean;
  tooLarge: boolean;
  url: string;
}

export interface ConsoleSnapshot {
  status: ServerStatus;
  run: RunSummary | null;
  lines: string[];
  note: string | null;
}

export interface SecretInfo {
  name: string;
  updatedAt: string;
}

export interface HostInfo {
  viewer: { login: string; name: string | null; url: string } | null;
  scopes: string[] | null;
  rate: { limit: number; remaining: number; resetAt: string } | null;
  apiBase: string;
  serverCount: number;
  error: string | null;
}

export interface PanelUser {
  name: string;
  login: string;
  avatar: string;
  role: 'admin' | 'user';
}
