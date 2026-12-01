export type ConnectClient = 'claude-code' | 'codex' | 'cursor' | 'other';

export interface ConnectRequest {
  code: string | null;
  agent: ConnectClient | null;
}

export const CONNECT_REQUEST_DOMAIN_MAX = 10;
export const CONNECT_DOMAIN_LIMIT = 20;

const STORAGE_KEY = 'testosaurus.connect';
const CLIENTS: ConnectClient[] = ['claude-code', 'codex', 'cursor', 'other'];
const AGENT_NAMES: Record<ConnectClient, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  other: 'your coding agent'
};
const FALLBACK_AGENT_NAME = 'your coding agent';
const USER_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{8}$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

let unsaved: ConnectRequest | null = null;

export function normalizeUserCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s\-–]/g, '');
  return USER_CODE.test(code) ? code : null;
}

export function formatUserCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function toClient(value: unknown): ConnectClient | null {
  return typeof value === 'string' && (CLIENTS as string[]).includes(value) ? (value as ConnectClient) : null;
}

export function agentName(agent: string | null | undefined): string {
  const client = toClient(agent);
  return client ? AGENT_NAMES[client] : FALLBACK_AGENT_NAME;
}

function persist(request: ConnectRequest): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(request));
    unsaved = null;
  } catch {
    unsaved = request;
  }
}

function readStored(): ConnectRequest | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return unsaved;
  }
  if (raw === null) return unsaved;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const { code, agent } = parsed as { code?: unknown; agent?: unknown };
    return { code: typeof code === 'string' ? normalizeUserCode(code) : null, agent: toClient(agent) };
  } catch {
    return null;
  }
}

export function captureConnectRequest(): ConnectRequest | null {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('connect')) return readStored();
  const raw = url.searchParams.get('connect') ?? '';
  const request: ConnectRequest = { code: raw ? normalizeUserCode(raw) : null, agent: toClient(url.searchParams.get('agent')) };
  persist(request);
  url.searchParams.delete('connect');
  url.searchParams.delete('agent');
  window.history.replaceState(window.history.state, '', url.toString());
  return request;
}

export function readConnectRequest(): ConnectRequest | null {
  return readStored();
}

export function storeConnectCode(code: string | null): void {
  const current = readStored();
  persist({ code, agent: current?.agent ?? null });
}

export function clearConnectRequest(): void {
  unsaved = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function isHost(host: string): boolean {
  if (host === 'localhost' || IPV4.test(host)) return true;
  return host.length <= 253 && host.split('.').every((label) => LABEL.test(label));
}

export function normalizeConnectDomain(raw: string): string | null {
  const entry = raw.trim();
  if (!entry || entry === '*' || /[\s\u0000-\u001F\u007F-\u009F]/.test(entry)) return null;
  let url: URL;
  try {
    url = new URL(entry.includes('://') ? entry : `http://${entry}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return isHost(host) ? host : null;
}
