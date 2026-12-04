import type { Env } from './types';
import { ownerHasAiFunds } from './ai-funding';
import { minimumAnalysisCeilingMicros } from './distill-pipeline';
import { acquireProjectIssueLease, releaseProjectIssueLease } from './db/issue-group-leases';
import { runIssueMutation } from './db/issue-group-internals';
import { logError } from './log';
import { resolveAccountAccess } from './account-access';
import { countUsageEvents } from './db/metering';
import { currentPeriod } from './db/usage';
import { RESOURCES_BY_ID, UNLIMITED, includedFor } from './monetization';
import type { IssueLease } from './issue-group-types';

const CREDIT_SKIP = 'ai_credit_exhausted';
const REPORT_CAP_SKIP = 'ai_report_cap';
const DAILY_CAP_SKIP = 'ai_daily_cap';
const REQUEUE_LIMIT = 200;
const CAP_OWNER_LIMIT = 500;

interface OwnerGates {
  credit?: string[];
  reportCap?: string[];
}

interface SkippedIssue {
  id: string;
  project_id: string;
  representative_submission_id: string | null;
}

interface Representative {
  id: string;
  raw: string;
  context: string;
}

async function skippedIssues(env: Env, codes: string[], ownerId: string | null, gates?: OwnerGates): Promise<SkippedIssue[]> {
  const marks = codes.map(() => '?').join(',');
  const gated: Array<[string, string[] | undefined]> = [[CREDIT_SKIP, gates?.credit], [REPORT_CAP_SKIP, gates?.reportCap]];
  const active = gated.filter((entry): entry is [string, string[]] => entry[1] !== undefined);
  const gateFilter = active.map(() => ' AND (g.distill_error != ? OR p.owner_id IN (SELECT value FROM json_each(?)))').join('');
  const rows = await env.DB.prepare(
    `SELECT id, project_id, representative_submission_id FROM (
       SELECT g.id, g.project_id, g.representative_submission_id, ROW_NUMBER() OVER (PARTITION BY p.owner_id ORDER BY g.last_seen_at DESC, g.id) AS turn
       FROM issue_groups g JOIN projects p ON p.id = g.project_id
       WHERE g.merged_into_id IS NULL AND g.distill_state = 'skipped' AND g.distill_error IN (${marks})${ownerId === null ? '' : ' AND p.owner_id = ?'}${gateFilter}
     ) ORDER BY turn, project_id LIMIT ?`
  )
    .bind(...codes, ...(ownerId === null ? [] : [ownerId]), ...active.flatMap(([code, owners]) => [code, JSON.stringify(owners)]), REQUEUE_LIMIT)
    .all<SkippedIssue>();
  return rows.results;
}

async function creditSkippedOwnersWithFunds(env: Env): Promise<string[]> {
  const owners = await env.DB.prepare(
    `SELECT p.owner_id AS owner_id FROM issue_groups g JOIN projects p ON p.id = g.project_id
     WHERE g.merged_into_id IS NULL AND g.distill_state = 'skipped' AND g.distill_error = ? AND p.owner_id IS NOT NULL
     GROUP BY p.owner_id ORDER BY MAX(g.last_seen_at) DESC, p.owner_id LIMIT ?`
  )
    .bind(CREDIT_SKIP, REQUEUE_LIMIT)
    .all<{ owner_id: string }>();
  const funded: string[] = [];
  const required = minimumAnalysisCeilingMicros(env);
  for (const { owner_id: ownerId } of owners.results) {
    try {
      if (await ownerHasAiFunds(env, ownerId, required)) funded.push(ownerId);
    } catch (err) {
      logError('skipped_requeue.funds_check_failed', err, { ownerId });
    }
  }
  return funded;
}

async function reportCapSkippedOwnersWithRoom(env: Env): Promise<string[]> {
  const owners = await env.DB.prepare(
    `SELECT p.owner_id AS owner_id FROM issue_groups g JOIN projects p ON p.id = g.project_id
     WHERE g.merged_into_id IS NULL AND g.distill_state = 'skipped' AND g.distill_error = ? AND p.owner_id IS NOT NULL
     GROUP BY p.owner_id ORDER BY MIN(g.last_seen_at), p.owner_id LIMIT ?`
  )
    .bind(REPORT_CAP_SKIP, CAP_OWNER_LIMIT)
    .all<{ owner_id: string }>();
  const secrets = env as unknown as Record<string, string | undefined>;
  const period = currentPeriod();
  const withRoom: string[] = [];
  for (const { owner_id: ownerId } of owners.results) {
    try {
      const allowance = includedFor(secrets, RESOURCES_BY_ID.ai_reports, (await resolveAccountAccess(env.DB, ownerId)).effectivePlan);
      if (allowance === UNLIMITED || (await countUsageEvents(env.DB, ownerId, period, 'ai_reports')) < allowance) withRoom.push(ownerId);
    } catch (err) {
      logError('skipped_requeue.report_cap_check_failed', err, { ownerId });
    }
  }
  return withRoom;
}

async function requeueIssue(env: Env, projectId: string, issue: SkippedIssue, codes: string[], lease: IssueLease): Promise<boolean> {
  if (!issue.representative_submission_id) return false;
  const representative = await env.DB.prepare('SELECT id, raw, context FROM submissions WHERE id = ? AND issue_id = ?').bind(issue.representative_submission_id, issue.id).first<Representative>();
  if (!representative) return false;
  await env.DISTILL_QUEUE.send({ id: representative.id, raw: representative.raw, context: JSON.parse(representative.context) });
  const marks = codes.map(() => '?').join(',');
  await runIssueMutation(
    env.DB,
    lease,
    `EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND project_id = ? AND merged_into_id IS NULL AND distill_state = 'skipped' AND distill_error IN (${marks}))`,
    [issue.id, projectId, ...codes],
    (fence) => [
      env.DB.prepare(`UPDATE issue_groups SET distill_state = 'pending', distill_error = NULL, queued_evidence_revision = evidence_revision WHERE id = ? AND ${fence.sql}`).bind(issue.id, ...fence.values),
      env.DB.prepare(`UPDATE submissions SET distill_state = 'pending', distill_error = NULL WHERE issue_id = ? AND ${fence.sql}`).bind(issue.id, ...fence.values)
    ]
  );
  return true;
}

async function requeueProject(env: Env, projectId: string, issues: SkippedIssue[], codes: string[]): Promise<number> {
  const lease = await acquireProjectIssueLease(env.DB, projectId);
  if (!lease) return 0;
  let queued = 0;
  try {
    for (const issue of issues) {
      try {
        if (await requeueIssue(env, projectId, issue, codes, lease)) queued += 1;
      } catch (err) {
        logError('skipped_requeue.issue_failed', err, { projectId });
      }
    }
  } finally {
    await releaseProjectIssueLease(env.DB, lease);
  }
  return queued;
}

async function requeue(env: Env, codes: string[], ownerId: string | null, gates?: OwnerGates): Promise<number> {
  const byProject = new Map<string, SkippedIssue[]>();
  for (const issue of await skippedIssues(env, codes, ownerId, gates)) byProject.set(issue.project_id, [...(byProject.get(issue.project_id) ?? []), issue]);
  let queued = 0;
  for (const [projectId, issues] of byProject) queued += await requeueProject(env, projectId, issues, codes);
  return queued;
}

export function requeueSkippedIssues(env: Env, ownerId: string): Promise<number> {
  return requeue(env, [CREDIT_SKIP, DAILY_CAP_SKIP], ownerId);
}

export async function requeueAfterCredit(env: Env, ownerId: string): Promise<void> {
  try {
    await requeueSkippedIssues(env, ownerId);
  } catch (err) {
    logError('skipped_requeue.failed', err);
  }
}

export async function requeueRolledOverSkippedIssues(env: Env, now = new Date()): Promise<number> {
  const codes = [CREDIT_SKIP, REPORT_CAP_SKIP, DAILY_CAP_SKIP];
  if (now.getUTCDate() === 1) return requeue(env, codes, null);
  return requeue(env, codes, null, { credit: await creditSkippedOwnersWithFunds(env), reportCap: await reportCapSkippedOwnersWithRoom(env) });
}
