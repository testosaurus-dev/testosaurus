import type { D1Database } from '@cloudflare/workers-types';
import { currentPeriod } from './usage';

export interface TokenInfo {
  projectId: string;
  mode: 'passive' | 'active';
  id: string;
  ownerId: string | null;
  plan: string | null;
  balanceMicros: number;
  submissions: number;
}

export async function resolveTokenProject(db: D1Database, raw: string): Promise<TokenInfo | null> {
  const row = (await db.prepare(
    `SELECT t.id, t.project_id, t.mode,
            u.id AS owner_id, u.plan AS plan,
            COALESCE(bs.balance_micros, 0) AS balance_micros,
            COALESCE(up.submissions, 0) AS submissions
     FROM app_tokens t
     LEFT JOIN projects p ON p.id = t.project_id
     LEFT JOIN user u ON u.id = p.owner_id
     LEFT JOIN billing_state bs ON bs.user_id = u.id
     LEFT JOIN usage_periods up ON up.user_id = u.id AND up.period = ?
     WHERE t.token = ? AND t.revoked_at IS NULL`
  )
    .bind(currentPeriod(), raw)
    .first()) as {
    id: string;
    project_id: string;
    mode: 'passive' | 'active';
    owner_id?: string | null;
    plan?: string | null;
    balance_micros?: unknown;
    submissions?: unknown;
  } | null;
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    mode: row.mode,
    ownerId: row.owner_id ?? null,
    plan: row.plan ?? null,
    balanceMicros: Number(row.balance_micros ?? 0),
    submissions: Number(row.submissions ?? 0)
  };
}

export async function createToken(db: D1Database, projectId: string, token: string, name: string): Promise<{ id: string; name: string; mode: string }> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, projectId, token, name, 'passive', createdAt)
    .run();
  return { id, name, mode: 'passive' };
}

export async function listTokens(db: D1Database, projectId: string, ownerId: string): Promise<Array<{ id: string; name: string; mode: string; token: string; created_at: string; revoked_at: string | null }>> {
  const res = await db.prepare(
    'SELECT t.id, t.name, t.mode, t.token, t.created_at, t.revoked_at FROM app_tokens t JOIN projects p ON p.id = t.project_id WHERE t.project_id = ? AND p.owner_id = ?'
  )
    .bind(projectId, ownerId)
    .all();
  return res.results as Array<{ id: string; name: string; mode: string; token: string; created_at: string; revoked_at: string | null }>;
}

export async function findTokenSubmissionStats(db: D1Database, tokenId: string): Promise<{ count: number; last_used: string | null }> {
  const row = (await db.prepare(
    'SELECT COUNT(*) AS count, MAX(created_at) AS last_used FROM submissions WHERE client_key = ?'
  )
    .bind(tokenId)
    .first()) as { count?: number; last_used?: string | null } | null;
  return { count: Number(row?.count ?? 0), last_used: row?.last_used ?? null };
}

export async function updateToken(db: D1Database, id: string, ownerId: string, sets: string[], args: unknown[]): Promise<boolean> {
  args.push(id, ownerId);
  const res = await db.prepare(
    `UPDATE app_tokens SET ${sets.join(', ')} WHERE id = ? AND project_id IN (SELECT id FROM projects WHERE owner_id = ?)`
  )
    .bind(...args)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function deleteToken(db: D1Database, id: string, ownerId: string): Promise<boolean> {
  const res = await db.prepare(
    'DELETE FROM app_tokens WHERE id = ? AND project_id IN (SELECT id FROM projects WHERE owner_id = ?)'
  )
    .bind(id, ownerId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}
