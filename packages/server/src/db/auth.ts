import type { D1Database } from '@cloudflare/workers-types';

export async function findInviteByCode(db: D1Database, code: string): Promise<{ used_by: string | null; expires_at: string | null } | null> {
  return db.prepare('SELECT used_by, expires_at FROM invites WHERE code = ?')
    .bind(code)
    .first() as Promise<{ used_by: string | null; expires_at: string | null } | null>;
}

export async function consumeInvite(db: D1Database, code: string, userId: string): Promise<boolean> {
  const res = await db.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL')
    .bind(userId, new Date().toISOString(), code)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function createInvite(db: D1Database, createdBy: string, code: string, expiresAt?: string): Promise<void> {
  await db.prepare('INSERT INTO invites (code, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(code, createdBy, new Date().toISOString(), expiresAt ?? null)
    .run();
}

export async function findAccountForDeletion(db: D1Database, userId: string): Promise<{ id: string } | null> {
  return db.prepare('SELECT id FROM user WHERE id = ?')
    .bind(userId)
    .first() as Promise<{ id: string } | null>;
}

export async function findProjectsForDeletion(db: D1Database, userId: string): Promise<Array<{ id: string }>> {
  const res = await db.prepare('SELECT id FROM projects WHERE owner_id = ?')
    .bind(userId)
    .all();
  return res.results as Array<{ id: string }>;
}

export async function findUploadsForDeletion(db: D1Database, projectIds: string[]): Promise<Array<{ ref: string }>> {
  if (projectIds.length === 0) return [];
  const placeholders = projectIds.map(() => '?').join(',');
  const res = await db.prepare(`SELECT ref FROM uploads WHERE project IN (${placeholders})`)
    .bind(...projectIds)
    .all();
  return res.results as Array<{ ref: string }>;
}

export async function findTurnstileSitekeyForDeletion(db: D1Database, projectId: string): Promise<string | null> {
  const widget = (await db.prepare('SELECT turnstile_sitekey FROM projects WHERE id = ?')
    .bind(projectId)
    .first()) as { turnstile_sitekey?: string | null } | null;
  return widget?.turnstile_sitekey ?? null;
}

export async function deleteAccountData(db: D1Database, userId: string, projectIds: string[]): Promise<void> {
  if (projectIds.length > 0) {
    const placeholders = projectIds.map(() => '?').join(',');
    await db.prepare(`DELETE FROM app_tokens WHERE project_id IN (${placeholders})`).bind(...projectIds).run();
    await db.prepare(`DELETE FROM submissions WHERE project IN (${placeholders})`).bind(...projectIds).run();
    await db.prepare(`DELETE FROM uploads WHERE project IN (${placeholders})`).bind(...projectIds).run();
    await db.prepare('DELETE FROM projects WHERE owner_id = ?').bind(userId).run();
  }
  await db.prepare('DELETE FROM invites WHERE created_by = ? OR used_by = ?').bind(userId, userId).run();
  await db.prepare('DELETE FROM user WHERE id = ?').bind(userId).run();
}
