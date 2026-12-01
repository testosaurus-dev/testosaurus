import type { D1Database } from '@cloudflare/workers-types';

export async function findIntegrationConfig(db: D1Database, ownerId: string, kind: 'github' | 'linear'): Promise<{ config: string } | null> {
  return db.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = ?")
    .bind(ownerId, kind)
    .first() as Promise<{ config: string } | null>;
}

export async function upsertIntegration(db: D1Database, ownerId: string, kind: string, config: string): Promise<void> {
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_id, kind) DO UPDATE SET config = excluded.config, created_at = excluded.created_at')
    .bind(ownerId, kind, config, new Date().toISOString())
    .run();
}

export async function deleteIntegration(db: D1Database, ownerId: string, kind: string): Promise<void> {
  await db.prepare('DELETE FROM integrations WHERE owner_id = ? AND kind = ?')
    .bind(ownerId, kind)
    .run();
}

export async function findLinearConfigForOwner(db: D1Database, ownerId: string): Promise<{ config: string; team_id: string | null } | null> {
  return db.prepare("SELECT i.config, p.linear_team_id AS team_id FROM integrations i LEFT JOIN projects p ON p.owner_id = i.owner_id WHERE i.owner_id = ? AND i.kind = 'linear'")
    .bind(ownerId)
    .first() as Promise<{ config: string; team_id: string | null } | null>;
}

export async function updateLinearConfig(db: D1Database, ownerId: string, config: string): Promise<void> {
  await db.prepare('UPDATE integrations SET config = ? WHERE owner_id = ? AND kind = ?')
    .bind(config, ownerId, 'linear')
    .run();
}

export async function findSubmissionForRaise(db: D1Database, submissionId: string, ownerId: string): Promise<{
  raw: string | null; context: string | null; distilled: string | null;
  status: string | null; raised_ref: string | null; project: string | null;
  github_repo: string | null; github_labels: string | null; linear_team_id: string | null;
} | null> {
  return db.prepare(
    "SELECT submissions.raw, submissions.context, submissions.distilled, submissions.status, submissions.raised_ref, projects.name AS project, projects.github_repo, projects.github_labels, projects.linear_team_id FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?"
  )
    .bind(submissionId, ownerId)
    .first() as Promise<{
    raw: string | null; context: string | null; distilled: string | null;
    status: string | null; raised_ref: string | null; project: string | null;
    github_repo: string | null; github_labels: string | null; linear_team_id: string | null;
  } | null>;
}
