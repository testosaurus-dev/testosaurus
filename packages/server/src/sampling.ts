import type { D1Database } from '@cloudflare/workers-types';
import { putSample } from './db/metering';

export async function sampleAllWorkspaces(db: D1Database, now: Date = new Date()): Promise<number> {
  const day = now.toISOString().slice(0, 10);
  let written = 0;
  const storage = (await db.prepare(
    'SELECT p.owner_id AS ownerId, COALESCE(SUM(u.size), 0) AS bytes FROM uploads u JOIN projects p ON p.id = u.project GROUP BY p.owner_id'
  ).all()) as { results: Array<{ ownerId: string; bytes?: unknown }> };
  for (const row of storage.results) {
    await putSample(db, row.ownerId, 'storage', day, Number(row.bytes ?? 0));
    written += 1;
  }
  const seats = (await db.prepare(
    "SELECT m.owner_id AS ownerId, COUNT(*) AS members FROM workspace_members m WHERE m.status = 'active' GROUP BY m.owner_id"
  ).all()) as { results: Array<{ ownerId: string; members?: unknown }> };
  const membersByOwner = new Map(seats.results.map((row) => [row.ownerId, Number(row.members ?? 0)]));
  const users = (await db.prepare('SELECT id FROM user').all()) as { results: Array<{ id: string }> };
  for (const user of users.results) {
    await putSample(db, user.id, 'seats', day, (membersByOwner.get(user.id) ?? 0) + 1);
    written += 1;
  }
  return written;
}
