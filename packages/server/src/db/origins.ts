import type { D1Database } from '@cloudflare/workers-types';

export async function listOrigins(db: D1Database): Promise<string[]> {
  const res = await db.prepare('SELECT origin FROM allowed_origins ORDER BY created_at').bind().all();
  return (res.results as Array<{ origin: unknown }>).map((row) => String(row.origin)).filter(Boolean);
}

export async function addOrigin(db: D1Database, origin: string): Promise<void> {
  await db.prepare('INSERT OR IGNORE INTO allowed_origins (origin, created_at) VALUES (?, ?)')
    .bind(origin, new Date().toISOString())
    .run();
}

export async function removeOrigin(db: D1Database, origin: string): Promise<void> {
  await db.prepare('DELETE FROM allowed_origins WHERE origin = ?')
    .bind(origin)
    .run();
}

export async function listAllOrigins(db: D1Database): Promise<string[]> {
  const res = await db.prepare('SELECT origin FROM allowed_origins').bind().all();
  return (res.results as Array<{ origin: unknown }>).map((row) => String(row.origin)).filter(Boolean);
}
