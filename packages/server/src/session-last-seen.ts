import type { D1Database } from '@cloudflare/workers-types';

export const SESSION_SEEN_INTERVAL_MS = 15 * 60 * 1000;

export async function recordSessionSeen(db: D1Database, sessionId: string, now = new Date()): Promise<void> {
  await db.prepare('UPDATE session SET lastSeenAt = ? WHERE id = ? AND (lastSeenAt IS NULL OR lastSeenAt < ?)')
    .bind(now.toISOString(), sessionId, new Date(now.getTime() - SESSION_SEEN_INTERVAL_MS).toISOString())
    .run();
}
