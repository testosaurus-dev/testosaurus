import type { D1Database } from '@cloudflare/workers-types';

export type EmailWindow = 'day' | 'hour' | { minutes: number };

const MINUTE_MS = 60_000;

function windowMs(window: EmailWindow): number {
  if (window === 'day') return 1440 * MINUTE_MS;
  if (window === 'hour') return 60 * MINUTE_MS;
  if (!Number.isSafeInteger(window.minutes) || window.minutes < 1 || (1440 % window.minutes !== 0 && window.minutes % 1440 !== 0)) throw new RangeError('minutes must divide a day or be whole days');
  return window.minutes * MINUTE_MS;
}

function windowStart(window: EmailWindow, now: Date): Date {
  const size = windowMs(window);
  return new Date(Math.floor(now.getTime() / size) * size);
}

function bucketFor(window: EmailWindow, now: Date): string {
  const iso = windowStart(window, now).toISOString();
  if (window === 'day') return iso.slice(0, 10);
  if (window === 'hour') return iso.slice(0, 13);
  return iso.slice(0, 16);
}

export function windowEndsAt(window: EmailWindow, now = new Date()): Date {
  return new Date(windowStart(window, now).getTime() + windowMs(window));
}

async function recipientHash(recipient: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(recipient.trim().toLowerCase()));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function allowEmail(db: D1Database, kind: string, recipient: string, limit: number, window: EmailWindow, now = new Date()): Promise<boolean> {
  if (!Number.isSafeInteger(limit) || limit < 1) return false;
  const result = await db.prepare(
    `INSERT INTO email_sends (kind, recipient_hash, bucket, count) VALUES (?, ?, ?, 1)
     ON CONFLICT (kind, recipient_hash, bucket) DO UPDATE SET count = email_sends.count + 1 WHERE email_sends.count < ?`
  )
    .bind(kind, await recipientHash(recipient), bucketFor(window, now), limit)
    .run();
  return (result.meta?.changes ?? 0) === 1;
}

export async function countEmail(db: D1Database, kind: string, recipient: string, window: EmailWindow, now = new Date()): Promise<number> {
  const row = await db.prepare(
    `INSERT INTO email_sends (kind, recipient_hash, bucket, count) VALUES (?, ?, ?, 1)
     ON CONFLICT (kind, recipient_hash, bucket) DO UPDATE SET count = email_sends.count + 1 RETURNING count`
  )
    .bind(kind, await recipientHash(recipient), bucketFor(window, now))
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function refundEmail(db: D1Database, kind: string, recipient: string, window: EmailWindow, now = new Date()): Promise<void> {
  await db.prepare('UPDATE email_sends SET count = count - 1 WHERE kind = ? AND recipient_hash = ? AND bucket = ? AND count > 0')
    .bind(kind, await recipientHash(recipient), bucketFor(window, now))
    .run();
}
