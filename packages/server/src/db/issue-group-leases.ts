import type { D1Database } from '@cloudflare/workers-types';
import type { IssueLease } from '../issue-group-types';

function leaseDuration(ttlMs: number): number {
  return Math.max(1000, Math.min(300_000, Number.isFinite(ttlMs) ? Math.floor(ttlMs) : 180_000));
}

export async function acquireProjectIssueLease(db: D1Database, projectId: string, ttlMs = 180_000): Promise<IssueLease | null> {
  const token = crypto.randomUUID();
  const expiresAt = Date.now() + leaseDuration(ttlMs);
  const result = await db.prepare(`INSERT INTO issue_group_leases (project_id, token, expires_at)
    SELECT id, ?, ? FROM projects WHERE id = ?
    ON CONFLICT(project_id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at, mutation_token = NULL
    WHERE issue_group_leases.expires_at <= unixepoch('now') * 1000`).bind(token, expiresAt, projectId).run();
  return result.meta.changes ? { projectId, token, expiresAt } : null;
}

export async function assertProjectIssueLease(db: D1Database, lease: IssueLease): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 FROM issue_group_leases WHERE project_id = ? AND token = ? AND expires_at > unixepoch('now') * 1000").bind(lease.projectId, lease.token).first());
}

export async function readProjectIssueLeaseHolder(db: D1Database, projectId: string): Promise<string | null> {
  const row = await db.prepare("SELECT token FROM issue_group_leases WHERE project_id = ? AND expires_at > unixepoch('now') * 1000").bind(projectId).first<{ token: string }>();
  return row?.token ?? null;
}

export async function renewProjectIssueLease(db: D1Database, lease: IssueLease, ttlMs = 180_000): Promise<IssueLease | null> {
  const expiresAt = Date.now() + leaseDuration(ttlMs);
  const result = await db.prepare("UPDATE issue_group_leases SET expires_at = ? WHERE project_id = ? AND token = ? AND expires_at > unixepoch('now') * 1000").bind(expiresAt, lease.projectId, lease.token).run();
  return result.meta.changes ? { ...lease, expiresAt } : null;
}

export async function releaseProjectIssueLease(db: D1Database, lease: IssueLease): Promise<void> {
  await db.prepare('DELETE FROM issue_group_leases WHERE project_id = ? AND token = ?').bind(lease.projectId, lease.token).run();
}
