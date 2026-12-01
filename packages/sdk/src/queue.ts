import type { SubmitPayload } from '@testosaurus/shared';
import type { Transport } from './transport';
import { classifyRejection } from './transport';

const KEY = 'testosaurus:pending';
const MAX = 5;
const MAX_VERIFICATION_ATTEMPTS = 3;

export type QueuedPayload = SubmitPayload & { verificationAttempts?: number };

export interface FlushResult {
  ok: number;
  failed: number;
}

let flushing: Promise<FlushResult> | null = null;
let liveSubmits = 0;

export function holdFlush(): () => void {
  liveSubmits += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    liveSubmits -= 1;
  };
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function persist(items: QueuedPayload[]): boolean {
  try {
    if (items.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function itemKey(item: QueuedPayload): string {
  return item.clientSubmissionId ?? JSON.stringify(item);
}

export function enqueue(payload: SubmitPayload): number {
  const items = [...readQueue(), payload].slice(-MAX);
  return persist(items) ? items.length : 0;
}

export function readQueue(): QueuedPayload[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is QueuedPayload => typeof item === 'object' && item !== null) : [];
  } catch {
    return [];
  }
}

async function runFlush(transport: Transport, getToken: () => Promise<string | null>, reset: () => void): Promise<FlushResult> {
  const items = isOffline() ? [] : readQueue();
  let ok = 0;
  let failed = 0;
  const remaining: QueuedPayload[] = [];
  for (const item of items) {
    if (liveSubmits > 0) {
      remaining.push(item);
      continue;
    }
    const { verificationAttempts = 0, ...payload } = item;
    try {
      reset();
      const token = await getToken();
      if (!token) {
        failed += 1;
        remaining.push(item);
        continue;
      }
      await transport.submit(payload, token);
      ok += 1;
    } catch (err) {
      failed += 1;
      const kind = classifyRejection(err);
      if (kind === 'quota' || kind === 'invalid') {
        warnDropped(err);
      } else if (kind === 'verification') {
        if (verificationAttempts + 1 >= MAX_VERIFICATION_ATTEMPTS) warnDropped(err);
        else remaining.push({ ...item, verificationAttempts: verificationAttempts + 1 });
      } else {
        remaining.push(item);
      }
    }
  }
  if (items.length > 0) {
    const handled = new Set(items.map(itemKey));
    const arrivals = readQueue().filter((item) => !handled.has(itemKey(item)));
    persist([...remaining, ...arrivals].slice(-MAX));
  }
  return { ok, failed };
}

function warnDropped(err: unknown): void {
  const { status, code } = err as { status?: number; code?: string };
  console.warn('[testosaurus] queued report dropped', status, code, err);
}

export function flushQueue(transport: Transport, getToken: () => Promise<string | null>, reset: () => void): Promise<FlushResult> {
  flushing ??= runFlush(transport, getToken, reset).finally(() => {
    flushing = null;
  });
  return flushing;
}
