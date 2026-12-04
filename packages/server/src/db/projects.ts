import type { D1Database } from '@cloudflare/workers-types';
import { originMatchesDomains, parseDomains } from '../config';
import { deleteProjectData } from './project-lifecycle';

export async function checkOwnership(db: D1Database, id: string, ownerId: string): Promise<boolean> {
  const row = await db.prepare('SELECT id FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId).first();
  return row !== null;
}

export async function countProjectsByOwner(db: D1Database, ownerId: string): Promise<number> {
  const row = (await db.prepare('SELECT COUNT(*) AS c FROM projects WHERE owner_id = ?')
    .bind(ownerId)
    .first()) as { c?: unknown } | null;
  return Number(row?.c ?? 0);
}

export async function listProjectsByOwner(db: D1Database, ownerId: string): Promise<Array<{
  id: string; name: string; created_at: string; domains: string | null;
  turnstile_sitekey: string | null; turnstile_source: string | null; turnstile_mode: string | null;
  notify_new: number | null; notify_high_severity: number | null;
  notify_failed_distill: number | null; archived: number | null;
  ai_settings: string | null; distill_enabled: number | null;
  widget_theme: string | null; show_branding: number | null;
  submission_count: number | null; first_submission_at: string | null; first_insight_at: string | null;
  webhook_url: string | null; widget_first_seen_at: string | null; widget_first_seen_host: string | null;
  notify_every_report: number | null; reporter_contact_enabled: number | null; reporter_privacy_url: string | null; reporter_fixed_notice: number | null;
}>> {
  const res = await db.prepare(
    `SELECT projects.id, projects.name, projects.created_at, projects.domains, projects.turnstile_sitekey, projects.turnstile_source, projects.turnstile_mode, projects.notify_new, projects.notify_high_severity, projects.notify_failed_distill, projects.archived, projects.ai_settings, projects.distill_enabled, projects.widget_theme, projects.show_branding, projects.webhook_url, projects.widget_first_seen_at, projects.widget_first_seen_host,
       projects.notify_every_report, projects.reporter_contact_enabled, projects.reporter_privacy_url, projects.reporter_fixed_notice,
       activation.submission_count AS submission_count, activation.first_submission_at AS first_submission_at, activation.first_insight_at AS first_insight_at
     FROM projects
     LEFT JOIN (
       SELECT project, COUNT(*) AS submission_count, MIN(created_at) AS first_submission_at,
         MIN(CASE WHEN distill_state = 'done' THEN created_at END) AS first_insight_at
       FROM submissions
       GROUP BY project
     ) activation ON activation.project = projects.id
     WHERE projects.owner_id = ?`
  )
    .bind(ownerId)
    .all();
  return res.results as Array<{
    id: string; name: string; created_at: string; domains: string | null;
    turnstile_sitekey: string | null; turnstile_source: string | null; turnstile_mode: string | null;
    notify_new: number | null; notify_high_severity: number | null;
    notify_failed_distill: number | null; archived: number | null;
    ai_settings: string | null; distill_enabled: number | null;
    widget_theme: string | null; show_branding: number | null;
    submission_count: number | null; first_submission_at: string | null; first_insight_at: string | null;
    webhook_url: string | null; widget_first_seen_at: string | null; widget_first_seen_host: string | null;
    notify_every_report: number | null; reporter_contact_enabled: number | null; reporter_privacy_url: string | null; reporter_fixed_notice: number | null;
  }>;
}

export async function createProject(db: D1Database, ownerId: string, name: string): Promise<{ id: string; name: string }> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const result = await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM user WHERE id = ?)')
    .bind(id, ownerId, name, createdAt, ownerId)
    .run();
  if (!(result.meta.changes ?? 0)) throw new Error('Account not found.');
  return { id, name };
}

export async function findTurnstileConfig(db: D1Database, id: string, ownerId: string): Promise<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string | null } | null> {
  return db.prepare('SELECT turnstile_sitekey, turnstile_secret, turnstile_source FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first() as Promise<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string | null } | null>;
}

export async function findTurnstileConfigByProject(db: D1Database, projectId: string): Promise<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string | null } | null> {
  return db.prepare('SELECT turnstile_sitekey, turnstile_secret, turnstile_source FROM projects WHERE id = ?')
    .bind(projectId)
    .first() as Promise<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string | null } | null>;
}

export async function findTurnstileSitekey(db: D1Database, id: string, ownerId: string): Promise<string | null> {
  const row = (await db.prepare('SELECT turnstile_sitekey FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first()) as { turnstile_sitekey?: string | null } | null;
  return row?.turnstile_sitekey ?? null;
}

export async function findProjectDomains(db: D1Database, projectId: string): Promise<{ turnstile_secret: string | null; domains: string | null } | null> {
  return db.prepare('SELECT turnstile_secret, domains FROM projects WHERE id = ?')
    .bind(projectId)
    .first() as Promise<{ turnstile_secret: string | null; domains: string | null } | null>;
}

export async function findProjectDomainsById(db: D1Database, id: string, ownerId: string): Promise<{ domains: string | null; turnstile_sitekey: string | null; turnstile_source: string | null } | null> {
  return db.prepare('SELECT domains, turnstile_sitekey, turnstile_source FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first() as Promise<{ domains: string | null; turnstile_sitekey: string | null; turnstile_source: string | null } | null>;
}

export async function updateNotifications(db: D1Database, id: string, ownerId: string, notifyNew: number, notifyHighSeverity: number, notifyFailedDistill: number): Promise<boolean> {
  const res = await db.prepare(
    'UPDATE projects SET notify_new = ?, notify_high_severity = ?, notify_failed_distill = ? WHERE id = ? AND owner_id = ?'
  )
    .bind(notifyNew, notifyHighSeverity, notifyFailedDistill, id, ownerId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function findNotificationSettings(db: D1Database, id: string, ownerId: string): Promise<{ notify_new: number | null; notify_high_severity: number | null; notify_failed_distill: number | null } | null> {
  return db.prepare(
    'SELECT notify_new, notify_high_severity, notify_failed_distill FROM projects WHERE id = ? AND owner_id = ?'
  )
    .bind(id, ownerId)
    .first() as Promise<{ notify_new: number | null; notify_high_severity: number | null; notify_failed_distill: number | null } | null>;
}

export async function updateWebhook(db: D1Database, id: string, ownerId: string, url: string, secret: string): Promise<boolean> {
  const res = await db.prepare('UPDATE projects SET webhook_url = ?, webhook_secret = ? WHERE id = ? AND owner_id = ?')
    .bind(url, secret, id, ownerId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function saveWebhookKeepingSecret(db: D1Database, id: string, ownerId: string, url: string, candidateSecret: string): Promise<{ found: boolean; generated: boolean }> {
  const row = await db.prepare("UPDATE projects SET webhook_url = ?, webhook_secret = COALESCE(NULLIF(webhook_secret, ''), ?) WHERE id = ? AND owner_id = ? RETURNING webhook_secret")
    .bind(url, candidateSecret, id, ownerId)
    .first<{ webhook_secret: string }>();
  return { found: row !== null, generated: row?.webhook_secret === candidateSecret };
}

export async function findWebhookSettings(db: D1Database, id: string, ownerId: string): Promise<{ webhook_url: string | null; webhook_secret: string | null } | null> {
  return db.prepare('SELECT webhook_url, webhook_secret FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first() as Promise<{ webhook_url: string | null; webhook_secret: string | null } | null>;
}

export async function findLinearTeamId(db: D1Database, id: string, ownerId: string): Promise<string | null> {
  const row = (await db.prepare('SELECT linear_team_id FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first()) as { linear_team_id?: string | null } | null;
  return row?.linear_team_id ?? null;
}

export async function updateLinearTeamId(db: D1Database, id: string, ownerId: string, teamId: string): Promise<boolean> {
  const res = await db.prepare('UPDATE projects SET linear_team_id = ? WHERE id = ? AND owner_id = ?')
    .bind(teamId, id, ownerId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function clearLinearTeamId(db: D1Database, id: string, ownerId: string): Promise<void> {
  await db.prepare('UPDATE projects SET linear_team_id = NULL WHERE id = ? AND owner_id = ?').bind(id, ownerId).run();
}

export async function findGithubConfig(db: D1Database, id: string, ownerId: string): Promise<{ github_repo: string | null; github_labels: string | null } | null> {
  return db.prepare('SELECT github_repo, github_labels FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first() as Promise<{ github_repo: string | null; github_labels: string | null } | null>;
}

export async function updateGithubConfig(db: D1Database, id: string, ownerId: string, repo: string, labels: string): Promise<void> {
  await db.prepare('UPDATE projects SET github_repo = ?, github_labels = ? WHERE id = ? AND owner_id = ?')
    .bind(repo, labels, id, ownerId)
    .run();
}

export async function clearGithubConfig(db: D1Database, id: string, ownerId: string): Promise<void> {
  await db.prepare('UPDATE projects SET github_repo = NULL, github_labels = NULL WHERE id = ? AND owner_id = ?').bind(id, ownerId).run();
}

export async function updateTurnstileConfig(db: D1Database, id: string, ownerId: string, sitekey: string, secret: string, source: string): Promise<void> {
  await db.prepare('UPDATE projects SET turnstile_sitekey = ?, turnstile_secret = ?, turnstile_source = ? WHERE id = ? AND owner_id = ?')
    .bind(sitekey, secret, source, id, ownerId)
    .run();
}

export async function updateTurnstileMode(db: D1Database, id: string, ownerId: string, mode: string): Promise<void> {
  await db.prepare('UPDATE projects SET turnstile_mode = ? WHERE id = ? AND owner_id = ?')
    .bind(mode, id, ownerId)
    .run();
}

export async function deleteProject(db: D1Database, id: string, ownerId: string): Promise<boolean> {
  return deleteProjectData(db, id, ownerId);
}

const REJECTION_THROTTLE_MS = 60_000;
const REJECTION_HOST_MAX = 255;

function originHost(origin: string | undefined): string | null {
  if (!origin) return null;
  try {
    return new URL(origin).hostname.slice(0, REJECTION_HOST_MAX) || null;
  } catch {
    return null;
  }
}

export async function recordTokenRejection(db: D1Database, tokenId: string, code: string, origin: string | undefined): Promise<void> {
  const now = Date.now();
  await db.prepare(
    'UPDATE app_tokens SET last_rejection_code = ?, last_rejection_host = ?, last_rejection_at = ? WHERE id = ? AND (last_rejection_at IS NULL OR last_rejection_at < ? OR last_rejection_code IS NOT ?)'
  )
    .bind(code, originHost(origin), new Date(now).toISOString(), tokenId, new Date(now - REJECTION_THROTTLE_MS).toISOString(), code)
    .run();
}

const RECENT_REJECTION_MS = 24 * 60 * 60 * 1000;
const ORIGIN_REJECTION_CODES = ['domain_mismatch', 'cors_origin'] as const;

interface RecentRejection {
  code: (typeof ORIGIN_REJECTION_CODES)[number];
  host: string;
  at: string;
}

interface InstallStatus {
  rejection: { code: string; host: string | null; at: string } | null;
  recentRejection: RecentRejection | null;
  firstReport: { id: string; distillState: string; distillError: string | null } | null;
}

async function findRecentRejection(db: D1Database, projectId: string): Promise<RecentRejection | null> {
  const cutoff = new Date(Date.now() - RECENT_REJECTION_MS).toISOString();
  const [candidates, project] = await Promise.all([
    db.prepare(
      `SELECT last_rejection_code AS code, last_rejection_host AS host, last_rejection_at AS at FROM app_tokens
       WHERE project_id = ? AND revoked_at IS NULL AND last_rejection_code IN (?, ?) AND last_rejection_host IS NOT NULL AND last_rejection_at >= ?
       ORDER BY last_rejection_at DESC`
    )
      .bind(projectId, ...ORIGIN_REJECTION_CODES, cutoff)
      .all<{ code: RecentRejection['code']; host: string; at: string }>(),
    db.prepare('SELECT domains FROM projects WHERE id = ?').bind(projectId).first<{ domains: string | null }>()
  ]);
  const domains = parseDomains(project?.domains);
  const unlisted = candidates.results.find((row) => !originMatchesDomains(`https://${row.host}`, domains));
  return unlisted ? { code: unlisted.code, host: unlisted.host, at: unlisted.at } : null;
}

export async function findInstallStatus(db: D1Database, projectId: string): Promise<InstallStatus> {
  const rejection = (await db.prepare(
    'SELECT last_rejection_code AS code, last_rejection_host AS host, last_rejection_at AS at FROM app_tokens WHERE project_id = ? AND revoked_at IS NULL AND last_rejection_at IS NOT NULL ORDER BY last_rejection_at DESC LIMIT 1'
  )
    .bind(projectId)
    .first()) as { code: string; host: string | null; at: string } | null;
  const report = (await db.prepare(
    `SELECT s.id AS id,
       CASE WHEN g.id IS NULL THEN s.distill_state ELSE g.distill_state END AS distill_state,
       CASE WHEN g.id IS NULL THEN s.distill_error ELSE g.distill_error END AS distill_error
     FROM submissions s LEFT JOIN issue_groups g ON g.id = s.issue_id AND g.project_id = s.project
     WHERE s.project = ? ORDER BY s.created_at ASC, s.id ASC LIMIT 1`
  )
    .bind(projectId)
    .first()) as { id: string; distill_state: string; distill_error: string | null } | null;
  return {
    rejection: rejection ? { code: rejection.code, host: rejection.host ?? null, at: rejection.at } : null,
    recentRejection: await findRecentRejection(db, projectId),
    firstReport: report ? { id: report.id, distillState: report.distill_state, distillError: report.distill_error ?? null } : null
  };
}
