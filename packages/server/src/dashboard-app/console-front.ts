import type { AccountAccessResponse } from './access-api';

export interface FrontDoorSession {
  id: string;
  email: string;
}

export interface FrontDoorLife {
  signal: AbortSignal;
  isLive(): boolean;
  fail(): void;
}

export interface ConsoleAuthHost extends FrontDoorLife {
  restart(): void;
}

export interface ConsoleSignedInHost extends FrontDoorLife {
  session: FrontDoorSession;
  access: AccountAccessResponse | null;
  restart(): void;
}

export type LinkMarker = 'verify' | 'reset';

export type QueuedToastTone = 'done' | 'agent' | 'error';

export interface QueuedToast {
  message: string;
  tone: QueuedToastTone;
}

export const LINK_PARAM = 'link';
export const SIGNED_OUT_PARAM = 'signed-out';
export const QUEUED_TOAST_KEY = 'testosaurus.queuedToast';

let linkMarker: LinkMarker | null = null;
let sessionEnded = false;

function markerOf(pair: string): string {
  const equals = pair.indexOf('=');
  return equals < 0 ? '' : pair.slice(equals + 1);
}

function nameOf(pair: string): string {
  const equals = pair.indexOf('=');
  return equals < 0 ? pair : pair.slice(0, equals);
}

export function captureLinkMarker(): void {
  const { pathname, search, hash } = window.location;
  if (search.length < 2) return;
  const pairs = search.slice(1).split('&');
  const found = pairs.filter((pair) => nameOf(pair) === LINK_PARAM);
  if (found.length === 0) return;
  const value = markerOf(found[0]);
  linkMarker = value === 'verify' || value === 'reset' ? value : null;
  const kept = pairs.filter((pair) => nameOf(pair) !== LINK_PARAM);
  window.history.replaceState(window.history.state, '', `${pathname}${kept.length > 0 ? `?${kept.join('&')}` : ''}${hash}`);
}

export function takeLinkMarker(): LinkMarker | null {
  const marker = linkMarker;
  linkMarker = null;
  return marker;
}

export function markSessionEnded(): void {
  sessionEnded = true;
}

export function takeSessionEnded(): boolean {
  const ended = sessionEnded;
  sessionEnded = false;
  return ended;
}

export function queueConsoleToast(message: string, tone: QueuedToastTone): void {
  try {
    sessionStorage.setItem(QUEUED_TOAST_KEY, JSON.stringify({ message, tone }));
  } catch {
    return;
  }
}

export function takeQueuedConsoleToast(): QueuedToast | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(QUEUED_TOAST_KEY);
    sessionStorage.removeItem(QUEUED_TOAST_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<QueuedToast>;
    if (typeof parsed.message !== 'string') return null;
    if (parsed.tone !== 'done' && parsed.tone !== 'agent' && parsed.tone !== 'error') return null;
    return { message: parsed.message, tone: parsed.tone };
  } catch {
    return null;
  }
}
