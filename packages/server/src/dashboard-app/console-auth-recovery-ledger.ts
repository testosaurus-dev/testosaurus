import { EMAIL_LINK_TTL_SECONDS, RESET_SPACING_MS } from '../auth-limits';

const RESET_TOKEN_KEY = 'testosaurus.resetToken';
const RESET_REQUESTS_KEY = 'testosaurus.resetRequests';

function readStore(key: string): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(key);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function writeStore(key: string, value: unknown): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

let memoryToken: { token: string; at: number } | null = null;

export function storeResetToken(token: string): void {
  memoryToken = { token, at: Date.now() };
  writeStore(RESET_TOKEN_KEY, memoryToken);
}

export function readResetToken(): string | null {
  const stored = readStore(RESET_TOKEN_KEY) ?? memoryToken;
  if (typeof stored?.token !== 'string' || stored.token === '' || typeof stored.at !== 'number') return null;
  return Date.now() - stored.at < EMAIL_LINK_TTL_SECONDS * 1000 ? stored.token : null;
}

export function clearResetToken(): void {
  memoryToken = null;
  writeStore(RESET_TOKEN_KEY, null);
}

export function lastResetRequest(email: string): number | null {
  const at = readStore(RESET_REQUESTS_KEY)?.[email.toLowerCase()];
  return typeof at === 'number' && Date.now() - at < RESET_SPACING_MS ? at : null;
}

export function noteResetRequest(email: string, at: number): void {
  const recent = Object.entries(readStore(RESET_REQUESTS_KEY) ?? {}).filter(([, value]) => typeof value === 'number' && at - value < RESET_SPACING_MS);
  writeStore(RESET_REQUESTS_KEY, { ...Object.fromEntries(recent), [email.toLowerCase()]: at });
}
