import type { D1Database } from '@cloudflare/workers-types';

export interface ProjectExportRow {
  id: string;
  name: string;
  created_at: string;
  domains: string | null;
  archived: number | null;
  ai_settings: string | null;
  distill_enabled: number | null;
  show_branding: number | null;
  widget_theme: string | null;
  webhook_url: string | null;
  notify_new: number | null;
  notify_high_severity: number | null;
  notify_failed_distill: number | null;
  turnstile_sitekey: string | null;
  turnstile_source: string | null;
  turnstile_mode: string | null;
  github_repo: string | null;
  github_labels: string | null;
  linear_team_id: string | null;
  merge_detection: number | null;
  mark_shipped_on_merge: number | null;
}

export async function findProjectForExport(db: D1Database, id: string, ownerId: string): Promise<ProjectExportRow | null> {
  const row = await db.prepare(
    `SELECT id, name, created_at, domains, archived, ai_settings, distill_enabled, show_branding, widget_theme,
            webhook_url, notify_new, notify_high_severity, notify_failed_distill,
            turnstile_sitekey, turnstile_source, turnstile_mode, github_repo, github_labels, linear_team_id,
            merge_detection, mark_shipped_on_merge
     FROM projects WHERE id = ? AND owner_id = ?`
  )
    .bind(id, ownerId)
    .first();
  return (row ?? null) as ProjectExportRow | null;
}

export interface SubmissionExportRow {
  id: string;
  client_key: string;
  raw: string;
  context: string | null;
  distilled: string | null;
  distill_state: string | null;
  distill_error: string | null;
  status: string;
  raised_ref: string | null;
  created_at: string;
}

export async function listSubmissionsForExport(db: D1Database, projectId: string): Promise<SubmissionExportRow[]> {
  const res = await db.prepare(
    `SELECT id, client_key, raw, context, distilled, distill_state, distill_error, status, raised_ref, created_at
     FROM submissions WHERE project = ? ORDER BY created_at ASC`
  )
    .bind(projectId)
    .all();
  return res.results as unknown as SubmissionExportRow[];
}

export interface UploadExportRow {
  ref: string;
  kind: string;
  size: number;
  submission_id: string | null;
  created_at: string;
}

export async function listUploadsForExport(db: D1Database, projectId: string): Promise<UploadExportRow[]> {
  const res = await db.prepare(
    'SELECT ref, kind, size, submission_id, created_at FROM uploads WHERE project = ? ORDER BY created_at ASC'
  )
    .bind(projectId)
    .all();
  return res.results as unknown as UploadExportRow[];
}
