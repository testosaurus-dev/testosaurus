import type { D1Database } from '@cloudflare/workers-types';

export type RequestMark = { allowed: true } | { allowed: false; retryAfterSeconds: number };

async function recipientHash(recipient: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(recipient.trim().toLowerCase()));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function markRequest(db: D1Database, kind: string, recipient: string, spacingMs: number, now = new Date()): Promise<RequestMark> {
  const hash = await recipientHash(recipient);
  const result = await db.prepare(
    `INSERT INTO email_request_marks (kind, recipient_hash, last_at) VALUES (?, ?, ?)
     ON CONFLICT (kind, recipient_hash) DO UPDATE SET last_at = excluded.last_at WHERE email_request_marks.last_at <= ?`
  )
    .bind(kind, hash, now.toISOString(), new Date(now.getTime() - spacingMs).toISOString())
    .run();
  if ((result.meta?.changes ?? 0) === 1) return { allowed: true };
  const row = await db.prepare('SELECT last_at FROM email_request_marks WHERE kind = ? AND recipient_hash = ?').bind(kind, hash).first<{ last_at: string }>();
  const lastAt = row ? Date.parse(row.last_at) : now.getTime();
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((lastAt + spacingMs - now.getTime()) / 1000)) };
}
