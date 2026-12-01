import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { ContextSnapshot, DistilledReport } from '@testosaurus/shared';
import type { AiSettings } from '../project-settings';
import { productionWidgetEvidenceStatement } from './referrals';

export type SubmissionWidgetEvidence = Omit<Parameters<typeof productionWidgetEvidenceStatement>[1], 'projectId' | 'submissionId'>;

export interface NewSubmission {
  id: string;
  project: string;
  clientKey: string;
  raw: string;
  context: ContextSnapshot;
  distilled?: DistilledReport | null;
  widgetEvidence?: SubmissionWidgetEvidence;
  clientSubmissionId?: string;
  uploadRefs?: string[];
}

export interface SubmissionMeter {
  ownerId: string;
  plan: string;
  period: string;
  overage: boolean;
  allowance: number | null;
}

type SubmissionInsertResult =
  | { status: 'inserted' }
  | { status: 'duplicate'; id: string }
  | { status: 'over_allowance' }
  | { status: 'project_missing' };

export interface SubmissionListItem {
  id: string;
  project: string;
  created_at: string;
  status: string;
  distill_state: string;
  raised_ref: string | null;
  console_issue: number;
  category: unknown;
  severity: unknown;
  title: unknown;
}

export interface SubmissionDetail {
  id: string;
  project: string;
  project_name: string;
  client_key: string;
  raw: string;
  context: string;
  distilled: string | null;
  distill_state: string;
  distill_error: string | null;
  status: string;
  raised_ref: string | null;
  created_at: string;
  issue_id: string | null;
  grouping_locked: number;
  grouping_reason: string | null;
  possible_issue_id: string | null;
}

export interface SubmissionRedistill {
  id: string;
  raw: string;
  context: string;
}

export interface CategoryCount { category: string; c: number }
export interface SeverityCount { severity: string; c: number }
export interface ProjectCount { project: string; c: number }

export async function findSubmissionIdByClientId(db: D1Database, project: string, clientSubmissionId: string): Promise<string | null> {
  const row = (await db.prepare('SELECT id FROM submissions WHERE project = ? AND client_submission_id = ?')
    .bind(project, clientSubmissionId)
    .first()) as { id?: string } | null;
  return row?.id ?? null;
}

export async function findStoredUploadRefs(db: D1Database, project: string, clientSubmissionId: string, refs: string[]): Promise<string[]> {
  if (refs.length === 0) return [];
  const res = await db.prepare(`SELECT ref FROM uploads WHERE project = ? AND client_submission_id = ? AND submission_id IS NULL AND ref IN (${refs.map(() => '?').join(', ')})`)
    .bind(project, clientSubmissionId, ...refs)
    .all();
  return (res.results as Array<{ ref: string }>).map((row) => row.ref);
}

export async function countClientSubmissionsSince(db: D1Database, clientKey: string, since: string): Promise<number> {
  const row = (await db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE client_key = ? AND created_at >= ?')
    .bind(clientKey, since)
    .first()) as { c?: unknown } | null;
  return Number(row?.c ?? 0);
}

export async function countClientSubmissionsBetween(db: D1Database, clientKey: string, from: string, until: string): Promise<number> {
  const row = (await db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE client_key = ? AND created_at >= ? AND created_at < ?')
    .bind(clientKey, from, until)
    .first()) as { c?: unknown } | null;
  return Number(row?.c ?? 0);
}

export async function markSubmissionAnalysisFailed(db: D1Database, id: string, error: string): Promise<void> {
  await db.prepare("UPDATE submissions SET distill_state = 'failed', distill_error = ? WHERE id = ?")
    .bind(error, id)
    .run();
}

async function explainRefusedInsert(db: D1Database, sub: NewSubmission, guarded: boolean): Promise<SubmissionInsertResult> {
  if (sub.clientSubmissionId) {
    const existing = await findSubmissionIdByClientId(db, sub.project, sub.clientSubmissionId);
    if (existing) return { status: 'duplicate', id: existing };
  }
  const project = await db.prepare('SELECT 1 AS found FROM projects WHERE id = ?').bind(sub.project).first();
  return project && guarded ? { status: 'over_allowance' } : { status: 'project_missing' };
}

export async function insertSubmission(db: D1Database, sub: NewSubmission, meter?: SubmissionMeter | null): Promise<SubmissionInsertResult> {
  const allowanceGuard = meter && !meter.overage && meter.allowance !== null ? { ownerId: meter.ownerId, period: meter.period, allowance: meter.allowance } : null;
  const statement = db.prepare(
    `INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at, client_submission_id) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ?)${
      allowanceGuard ? ' AND COALESCE((SELECT submissions FROM usage_periods WHERE user_id = ? AND period = ?), 0) < ?' : ''
    } ON CONFLICT DO NOTHING`
  )
    .bind(
      sub.id,
      sub.project,
      sub.clientKey,
      sub.raw,
      JSON.stringify(sub.context),
      sub.distilled ? JSON.stringify(sub.distilled) : null,
      'pending',
      new Date().toISOString(),
      sub.clientSubmissionId ?? null,
      sub.project,
      ...(allowanceGuard ? [allowanceGuard.ownerId, allowanceGuard.period, allowanceGuard.allowance] : [])
    );
  const additional: D1PreparedStatement[] = [
    ...(meter
      ? [
          db.prepare(`INSERT INTO usage_periods(user_id,period,plan,submissions,overage_submissions)
      SELECT ?,?,?,1,? WHERE EXISTS (SELECT 1 FROM submissions WHERE id = ? AND project = ?)
      ON CONFLICT(user_id,period) DO UPDATE SET submissions = usage_periods.submissions + 1,
        overage_submissions = usage_periods.overage_submissions + excluded.overage_submissions,plan = excluded.plan`)
            .bind(meter.ownerId, meter.period, meter.plan, Number(meter.overage), sub.id, sub.project)
        ]
      : []),
    ...(sub.widgetEvidence ? [productionWidgetEvidenceStatement(db, { ...sub.widgetEvidence, projectId: sub.project, submissionId: sub.id })] : []),
    ...(sub.uploadRefs ?? []).map((ref) =>
      db.prepare('UPDATE uploads SET submission_id = ?, visitor_key = NULL WHERE ref = ? AND project = ? AND EXISTS (SELECT 1 FROM submissions WHERE id = ? AND project = ?)')
        .bind(sub.id, ref, sub.project, sub.id, sub.project)
    )
  ];
  const result = additional.length ? (await db.batch([statement, ...additional]))[0] : await statement.run();
  if ((result.meta.changes ?? 0) > 0) return { status: 'inserted' };
  return explainRefusedInsert(db, sub, allowanceGuard !== null);
}

export interface DistillSettings {
  aiSettings: AiSettings | null;
  distillEnabled: boolean;
  plan: string | null;
  ownerId: string | null;
}

function parseAiSettings(raw: string | null | undefined): AiSettings | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as AiSettings) : null;
  } catch {
    return null;
  }
}

export async function findDistillSettings(db: D1Database, id: string): Promise<DistillSettings | null> {
  const row = (await db.prepare(
    'SELECT p.ai_settings AS ai_settings, p.distill_enabled AS distill_enabled, u.plan AS plan, u.id AS owner_id FROM submissions s JOIN projects p ON p.id = s.project JOIN user u ON u.id = p.owner_id WHERE s.id = ?'
  )
    .bind(id)
    .first()) as { ai_settings?: string | null; distill_enabled?: number | null; plan?: string | null; owner_id?: string | null } | null;
  if (!row) return null;
  return {
    aiSettings: parseAiSettings(row.ai_settings),
    distillEnabled: Number(row.distill_enabled ?? 1) === 1,
    plan: row.plan ?? null,
    ownerId: row.owner_id ?? null
  };
}

export async function findSubmissionDetail(db: D1Database, id: string, ownerId: string): Promise<SubmissionDetail | null> {
  return db.prepare(
    'SELECT submissions.*, projects.name AS project_name FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?'
  )
    .bind(id, ownerId)
    .first() as Promise<SubmissionDetail | null>;
}

export async function findSubmissionRedistill(db: D1Database, id: string, ownerId: string): Promise<SubmissionRedistill | null> {
  return db.prepare(
    'SELECT id, raw, context FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?'
  )
    .bind(id, ownerId)
    .first() as Promise<SubmissionRedistill | null>;
}

export async function resetDistillState(db: D1Database, id: string): Promise<void> {
  await db.prepare("UPDATE submissions SET distill_state = 'pending', distill_error = NULL WHERE id = ?")
    .bind(id)
    .run();
}

export async function findRaisedRef(db: D1Database, id: string, ownerId: string): Promise<string | null> {
  const row = (await db.prepare(
    'SELECT raised_ref FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?'
  )
    .bind(id, ownerId)
    .first()) as { raised_ref?: string | null } | null;
  return row?.raised_ref ?? null;
}

export async function updateSubmissionStatus(db: D1Database, id: string, ownerId: string, status: string, raisedRef: string | null): Promise<boolean> {
  const res = await db.prepare(
    'UPDATE submissions SET status = ?, raised_ref = ? WHERE id = ? AND project IN (SELECT id FROM projects WHERE owner_id = ?)'
  )
    .bind(status, raisedRef, id, ownerId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function findSubmissionContext(db: D1Database, id: string, ownerId: string): Promise<{ id: string; context: string } | null> {
  return db.prepare(
    'SELECT id, context FROM submissions WHERE id = ? AND project IN (SELECT id FROM projects WHERE owner_id = ?)'
  )
    .bind(id, ownerId)
    .first() as Promise<{ id: string; context: string } | null>;
}

export async function deleteSubmission(db: D1Database, id: string, ownerId: string): Promise<void> {
  await db.prepare('DELETE FROM submissions WHERE id = ? AND project IN (SELECT id FROM projects WHERE owner_id = ?)')
    .bind(id, ownerId)
    .run();
}

export async function findContextRef(db: D1Database, id: string, ownerId: string, field: 'screenshotRef' | 'replayRef'): Promise<string | null> {
  const row = (await db.prepare(
    `SELECT json_extract(context, '$.${field}') AS ref FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?`
  )
    .bind(id, ownerId)
    .first()) as { ref?: string | null } | null;
  return row?.ref ?? null;
}

export async function raiseSubmission(db: D1Database, submissionId: string, ownerId: string, url: string): Promise<void> {
  await db.prepare("UPDATE submissions SET status = 'raised', raised_ref = ? WHERE id = ? AND project IN (SELECT id FROM projects WHERE owner_id = ?)")
    .bind(url, submissionId, ownerId)
    .run();
}

export async function deleteUploadByRef(db: D1Database, ref: string): Promise<void> {
  await db.prepare('DELETE FROM uploads WHERE ref = ?').bind(ref).run();
}

export async function findWebhookConfig(db: D1Database, submissionId: string): Promise<{ webhook_url: string | null; webhook_secret: string | null; notify_new: number | null } | null> {
  return db.prepare(
    'SELECT p.webhook_url, p.webhook_secret, p.notify_new FROM submissions s JOIN projects p ON p.id = s.project WHERE s.id = ?'
  )
    .bind(submissionId)
    .first() as Promise<{ webhook_url: string | null; webhook_secret: string | null; notify_new: number | null } | null>;
}

export interface AlertOwnerRow {
  owner_email: string | null;
  project_id: string;
  project_name: string | null;
  notify_high_severity: number | null;
}

export async function findOwnerForAlert(db: D1Database, submissionId: string): Promise<AlertOwnerRow | null> {
  return db.prepare(
    'SELECT u.email AS owner_email, p.id AS project_id, p.name AS project_name, p.notify_high_severity FROM submissions s JOIN projects p ON p.id = s.project JOIN user u ON u.id = p.owner_id WHERE s.id = ? AND u.emailVerified = 1'
  )
    .bind(submissionId)
    .first() as Promise<AlertOwnerRow | null>;
}

export async function findSubmissionOwner(db: D1Database, id: string): Promise<{ ownerId: string; projectId: string } | null> {
  const row = (await db.prepare(
    'SELECT u.id AS owner_id, s.project AS project_id FROM submissions s JOIN projects p ON p.id = s.project JOIN user u ON u.id = p.owner_id WHERE s.id = ?'
  )
    .bind(id)
    .first()) as { owner_id?: string | null; project_id?: string | null } | null;
  if (!row?.owner_id) return null;
  return { ownerId: row.owner_id, projectId: row.project_id ?? '' };
}

export async function findNotifyFailedDistill(db: D1Database, id: string): Promise<{ notify_failed_distill: number | null } | null> {
  return db.prepare(
    'SELECT p.notify_failed_distill FROM submissions s JOIN projects p ON p.id = s.project WHERE s.id = ?'
  )
    .bind(id)
    .first() as Promise<{ notify_failed_distill: number | null } | null>;
}

export interface ReportListFilters {
  project?: string;
  status?: string;
  severity?: string;
  since?: string;
}

export interface McpReportRow {
  id: string;
  project_id: string;
  project_name: string;
  created_at: string;
  status: string;
  issue_id: string | null;
  issue_revision: number | null;
  report_count: number;
  category: string | null;
  severity: string | null;
  title: string | null;
  summary: string | null;
  has_screenshot: number;
  has_replay: number;
}

export async function listReportsForOwner(
  db: D1Database,
  ownerId: string,
  filters: ReportListFilters,
  cursor: { createdAt: string; id: string } | null,
  limit: number
): Promise<McpReportRow[]> {
  const distilled = 'CASE WHEN issue_groups.id IS NULL THEN submissions.distilled ELSE issue_groups.distilled END';
  const status = 'CASE WHEN issue_groups.id IS NULL THEN submissions.status ELSE issue_groups.status END';
  const clauses = ['projects.owner_id = ?'];
  const args: unknown[] = [ownerId];
  if (filters.project) {
    clauses.push('submissions.project = ?');
    args.push(filters.project);
  }
  if (filters.status) {
    clauses.push(`${status} = ?`);
    args.push(filters.status);
  }
  if (filters.severity) {
    clauses.push(`json_extract(${distilled}, '$.severity') = ?`);
    args.push(filters.severity);
  }
  if (filters.since) {
    clauses.push('submissions.created_at >= ?');
    args.push(filters.since);
  }
  if (cursor) {
    clauses.push('(submissions.created_at < ? OR (submissions.created_at = ? AND submissions.id < ?))');
    args.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }
  const res = await db.prepare(
    `SELECT submissions.id, submissions.project AS project_id, projects.name AS project_name,
       submissions.created_at, ${status} AS status,
       issue_groups.id AS issue_id,issue_groups.revision AS issue_revision,
       CASE WHEN issue_groups.id IS NULL THEN 1 ELSE (SELECT COUNT(*) FROM submissions occurrence WHERE occurrence.issue_id = issue_groups.id) END AS report_count,
       json_extract(${distilled}, '$.category') AS category,
       json_extract(${distilled}, '$.severity') AS severity,
       json_extract(${distilled}, '$.title') AS title,
       json_extract(${distilled}, '$.summary') AS summary,
       CASE WHEN json_extract(submissions.context, '$.screenshotRef') IS NOT NULL THEN 1 ELSE 0 END AS has_screenshot,
       CASE WHEN json_extract(submissions.context, '$.replayRef') IS NOT NULL THEN 1 ELSE 0 END AS has_replay
     FROM submissions JOIN projects ON projects.id = submissions.project
     LEFT JOIN issue_groups ON issue_groups.id = submissions.issue_id AND issue_groups.project_id = submissions.project
     WHERE ${clauses.join(' AND ')}
     ORDER BY submissions.created_at DESC, submissions.id DESC LIMIT ?`
  )
    .bind(...args, limit)
    .all();
  return res.results as unknown as McpReportRow[];
}
