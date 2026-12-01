import { apiFetch } from './http';
import { agoText, shortDate } from './console-issue-model';

export interface DeviceSession {
  id: string;
  current: boolean;
  userAgent: string | null;
  createdAt: string;
  lastRefreshedAt: string;
  lastSeenAt: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export function fetchSessions(): Promise<{ items: DeviceSession[] }> {
  return apiFetch('/api/account/sessions');
}

export async function revokeSession(id: string): Promise<void> {
  await apiFetch(`/api/account/sessions/${encodeURIComponent(id)}`, undefined, { method: 'DELETE' });
}

function browserOf(agent: string): string | null {
  if (/\b(?:Edg|EdgA|EdgiOS|Edge)\//.test(agent)) return 'Edge';
  if (/\b(?:OPR|OPT)\/|Opera/.test(agent)) return 'Opera';
  if (/\bFirefox\/|\bFxiOS\//.test(agent)) return 'Firefox';
  if (/\bChrome\/|\bCriOS\//.test(agent)) return 'Chrome';
  if (/\bSafari\//.test(agent)) return 'Safari';
  return null;
}

function systemOf(agent: string): string | null {
  if (/iPhone|iPad|iPod/.test(agent)) return 'iOS';
  if (/Android/.test(agent)) return 'Android';
  if (/Windows/.test(agent)) return 'Windows';
  if (/Macintosh|Mac OS X/.test(agent)) return 'macOS';
  if (/Linux|X11|CrOS/.test(agent)) return 'Linux';
  return null;
}

export function describeDevice(userAgent: string | null): string {
  const agent = userAgent?.trim() ?? '';
  if (agent === '') return 'unknown browser';
  const browser = browserOf(agent);
  const system = systemOf(agent);
  if (browser === null && system === null) return 'unknown browser';
  if (browser === null) return `Other browser on ${system}`;
  if (system === null) return browser;
  return `${browser} on ${system}`;
}

export function deviceNote(session: DeviceSession, nowMs: number): string {
  if (session.current) return 'this device';
  const seen = session.lastSeenAt === null ? Number.NaN : Date.parse(session.lastSeenAt);
  if (Number.isFinite(seen)) return nowMs - seen < MINUTE_MS ? 'active just now' : `active ${agoText(session.lastSeenAt!, nowMs)}`;
  const refreshed = Date.parse(session.lastRefreshedAt);
  if (Number.isFinite(refreshed) && nowMs - refreshed < DAY_MS) return 'active in the last day';
  return `signed in ${shortDate(session.createdAt)}`;
}
