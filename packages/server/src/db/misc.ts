import type { D1Database } from '@cloudflare/workers-types';

export async function logRateLimit(db: D1Database, scope: string, key: string): Promise<void> {
  const createdAt = new Date().toISOString();
  const minuteStart = `${createdAt.slice(0, 16)}:00.000Z`;
  try {
    await db.prepare(
      'INSERT INTO rate_limit_events (id, scope, key, created_at) SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM rate_limit_events WHERE scope = ? AND key = ? AND created_at >= ?)'
    )
      .bind(crypto.randomUUID(), scope, key, createdAt, scope, key, minuteStart)
      .run();
  } catch {
  }
}

export async function listRecentRateLimits(db: D1Database): Promise<Array<{ scope: string; key: string; created_at: string }>> {
  const res = await db.prepare('SELECT scope, key, created_at FROM rate_limit_events ORDER BY created_at DESC LIMIT 20')
    .bind()
    .all();
  return res.results as Array<{ scope: string; key: string; created_at: string }>;
}

export async function healthCheck(db: D1Database): Promise<boolean> {
  try {
    await db.prepare('SELECT 1 AS one').bind().first();
    return true;
  } catch {
    return false;
  }
}

export async function countProjectsForOnboarding(db: D1Database, ownerId: string): Promise<number> {
  const countRes = (await db.prepare('SELECT COUNT(*) AS c FROM projects WHERE owner_id = ?')
    .bind(ownerId)
    .first()) as { c?: unknown } | null;
  return Number(countRes?.c ?? 0);
}
