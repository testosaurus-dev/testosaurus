import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Auth } from './auth';
import type { Env, SessionVars } from './types';
import { requireOwner, sessionGuard } from './dashboard';
import { findModel } from '@testosaurus/shared';
import { gatewayApiKey } from './config';
import { InvalidProjectSettingsError, parseProjectSettings } from './project-settings';
import type { AiCategory, AiSettings } from './project-settings';
import { CODING_RUN_DURATION_MS, CODING_WORKFLOW, CodingError, CodingGithubError, githubRequest, githubToken, loadCodingRun, parseExpectedGuidanceIssueId, parseExpectedGuidanceRevision, publicCodingRun, readBoundedJson, settleCodingRun } from './coding-common';
import type { CodingRevision, CodingRole, CodingRunRow } from './coding-common';
import { createCodingRevision, getCodingRevision } from './coding-revisions';
import { findIssueCodingRun, issueFamilySql, IssueWorkflowBusyError, listSubmissionCodingRuns, withSubmissionIssue } from './issue-workflows';
import { runIssueMutation } from './db/issue-group-internals';
import { resolveAccountAccess } from './account-access';
import { billingMode } from './billing-mode';
import { fundingDebitStatements, fundingPlan } from './ai-funding';
import type { FundingPolicy } from './ai-funding';
import { getIssueGuidanceSnapshot } from './issue-guidance';
import { getIssueForSubmission } from './db/issue-groups';
import { effectiveTurnstileKeys, isTurnstileTestKey } from './provision';

type CodingApp = { Bindings: Env; Variables: SessionVars };

const AUTOMATIC_RUNS_PER_PROJECT_PER_DAY = 3;
const STALE_ANALYSIS_MESSAGE = 'New evidence on this issue is still being analyzed. Propose a fix after the updated analysis finishes.';

export interface CodingRunTargetRow {
  id: string;
  owner_id: string;
  github_repo: string | null;
  ai_settings: string | null;
  archived: number;
  distilled: string | null;
}

export interface CodingRunTarget {
  target: CodingRunTargetRow;
  role: CodingRole;
  repo: string;
}

export interface ReserveCodingRunOptions {
  ownerId: string;
  projectId: string;
  submissionId: string;
  role: CodingRole;
  repo: string;
  baseSha: string;
  dispatchRef: string;
  token: string;
  automatic?: boolean;
  revision?: CodingRevision;
  pullRequestUrl?: string;
  expectedGuidanceRevision?: number;
  expectedGuidanceIssueId?: string;
}

export async function codingRunTarget(env: Env, ownerId: string, submissionId: string, roleSlug: string): Promise<CodingRunTarget> {
  const target = await env.DB.prepare('SELECT projects.id, projects.owner_id, projects.github_repo, projects.ai_settings, projects.archived, COALESCE(issue_groups.distilled, submissions.distilled) AS distilled FROM submissions JOIN projects ON projects.id = submissions.project LEFT JOIN issue_groups ON issue_groups.id = submissions.issue_id WHERE submissions.id = ? AND projects.owner_id = ?').bind(submissionId, ownerId).first<CodingRunTargetRow>();
  if (!target) throw new CodingError('Report not found', 404);
  let appUrl: URL;
  try {
    appUrl = new URL(env.APP_BASE_URL ?? '');
  } catch {
    throw new CodingError('A public APP_BASE_URL is required', 503);
  }
  if (appUrl.protocol !== 'https:' || appUrl.username || appUrl.password || appUrl.hostname === 'localhost') throw new CodingError('A public HTTPS APP_BASE_URL is required', 503);
  if (target.archived) throw new CodingError('Unarchive the app before proposing a fix');
  if (!target.distilled) throw new CodingError('Distill the report before proposing a fix');
  let ai: AiSettings | null | undefined;
  try {
    ai = parseProjectSettings({ aiSettings: target.ai_settings ? JSON.parse(target.ai_settings) : {} }).aiSettings;
  } catch (error) {
    if (error instanceof InvalidProjectSettingsError) throw new CodingError(`Fix the coding role in AI settings before proposing a fix: ${error.message}`, 409);
    throw error;
  }
  const selected = ai?.roles?.find((role) => role.slug === roleSlug);
  if (selected?.kind !== 'coding' || !selected.coding) throw new CodingError('Select a configured coding role');
  const role = selected as CodingRole;
  if (!findModel(role.model) || !gatewayApiKey(env)) throw new CodingError('AI Gateway is not configured for this model', 503);
  const repo = target.github_repo;
  if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new CodingError('Choose the app’s GitHub repository first');
  return { target, role, repo };
}

export async function createCodingRun(env: Env, ownerId: string, submissionId: string, roleSlug: string, automatic = false, expectedGuidanceRevision?: number, expectedGuidanceIssueId?: string): Promise<CodingRunRow> {
  parseExpectedGuidanceRevision(expectedGuidanceRevision);
  parseExpectedGuidanceIssueId(expectedGuidanceIssueId);
  const { target, role, repo } = await codingRunTarget(env, ownerId, submissionId, roleSlug);
  if (automatic) {
    const previous = await findIssueCodingRun(env, ownerId, submissionId, roleSlug);
    if (previous) return previous;
  }
  const token = await githubToken(env, ownerId);
  const branch = await githubRequest<{ sha: string }>(token, `/repos/${repo}/commits/${encodeURIComponent(role.coding.baseBranch)}`);
  if (!/^[a-f0-9]{40}$/.test(branch.sha)) throw new CodingError('GitHub returned an invalid base commit', 502);
  try {
    await githubRequest(token, `/repos/${repo}/contents/.github/workflows/${CODING_WORKFLOW}?ref=${encodeURIComponent(role.coding.baseBranch)}`);
  } catch (error) {
    if (error instanceof CodingGithubError && error.upstreamStatus === 404) throw new CodingError(`Install the coding workflow on branch ${role.coding.baseBranch} in AI settings before proposing a fix`, 409);
    throw error;
  }
  return reserveCodingRun(env, { ownerId, projectId: target.id, submissionId, role, repo, baseSha: branch.sha, dispatchRef: role.coding.baseBranch, token, automatic, expectedGuidanceRevision, expectedGuidanceIssueId });
}

export async function reserveCodingRun(env: Env, options: ReserveCodingRunOptions): Promise<CodingRunRow> {
  const { ownerId, projectId, submissionId, role, repo, baseSha, dispatchRef, token, automatic = false, revision, pullRequestUrl } = options;
  const expectedGuidanceRevision = parseExpectedGuidanceRevision(options.expectedGuidanceRevision);
  const expectedGuidanceIssueId = parseExpectedGuidanceIssueId(options.expectedGuidanceIssueId);
  const currentIssue = await getIssueForSubmission(env.DB, submissionId, ownerId);
  if (expectedGuidanceRevision !== undefined || expectedGuidanceIssueId !== undefined) {
    const currentRevision = currentIssue ? (await getIssueGuidanceSnapshot(env.DB, currentIssue.id)).revision : 0;
    if ((expectedGuidanceRevision !== undefined && currentRevision !== expectedGuidanceRevision) || (expectedGuidanceIssueId !== undefined && currentIssue?.id !== expectedGuidanceIssueId)) throw new CodingError('Developer guidance changed. Refresh the saved guidance before starting this run.', 409);
  }
  if (currentIssue && !(currentIssue.distill_state === 'done' && currentIssue.analyzed_evidence_revision >= currentIssue.evidence_revision)) throw new CodingError(STALE_ANALYSIS_MESSAGE, 409);
  const access = await resolveAccountAccess(env.DB, ownerId);
  const id = crypto.randomUUID();
  const now = new Date();
  const period = now.toISOString().slice(0, 7);
  const time = now.toISOString();
  const policy: FundingPolicy = { ownerId, period, acceptedAt: time, includedMicros: 0, internal: access.internal, sponsored: access.aiFundingSource === 'sponsored', sponsoredExpiresAt: access.expiresAt, commercial: access.purchasesAllowed && billingMode(env) !== 'beta' };
  const funding = await fundingPlan(env.DB, policy, role.coding.maxRunMicros, true);
  if (funding.fundedMicros === 0 && !policy.internal && !policy.sponsored && billingMode(env) === 'beta') throw new CodingError('Available promotional credit, beta access or internal funding is required for coding during beta. Historical test credit cannot fund new runs.', 403);
  if (funding.fundedMicros < role.coding.maxRunMicros) throw new CodingError('Available credit cannot cover this role’s run budget. Add credit under settings → billing & usage.', 409);
  const reserved = await withSubmissionIssue(env, ownerId, submissionId, async (issue, lease) => {
    if (issue.project_id !== projectId || !issue.distilled) throw new CodingError('Distill the shared issue before proposing a fix', 409);
    if (automatic) {
      const previous = await findIssueCodingRun(env, ownerId, submissionId, role.slug);
      if (previous) return previous;
    }
    const guidance = await getIssueGuidanceSnapshot(env.DB, issue.id);
    if ((expectedGuidanceRevision !== undefined && guidance.revision !== expectedGuidanceRevision) || (expectedGuidanceIssueId !== undefined && guidance.issueId !== expectedGuidanceIssueId)) throw new CodingError('Developer guidance changed. Refresh the saved guidance before starting this run.', 409);
    const applied = await runIssueMutation(
      env.DB,
      lease,
      `EXISTS (SELECT 1 FROM submissions s JOIN issue_groups g ON g.id = s.issue_id JOIN projects p ON p.id = g.project_id WHERE s.id = ? AND g.id = ? AND g.project_id = ? AND g.merged_into_id IS NULL AND p.owner_id = ? AND g.distill_state = 'done' AND g.analyzed_evidence_revision >= g.evidence_revision AND (? = 0 OR g.status NOT IN ('resolved','dismissed','closed')))
      AND ${funding.fence.sql}
      AND (SELECT COALESCE(SUM(CASE WHEN refunded = 0 THEN max_run_micros ELSE spent_micros END),0) FROM coding_runs WHERE owner_id = ? AND project_id = ? AND role_slug = ? AND period = ?) + ? <= ?
      AND NOT EXISTS(SELECT 1 FROM coding_runs WHERE (issue_id IN (${issueFamilySql}) OR submission_id IN (SELECT id FROM submissions WHERE issue_id = ?)) AND role_slug = ? AND (refunded = 0 OR ? = 1))
      AND (? = 0 OR (SELECT COUNT(*) FROM coding_runs WHERE project_id = ? AND created_at > ?) < ?)`,
      [submissionId, issue.id, projectId, ownerId, automatic ? 1 : 0, ...funding.fence.values, ownerId, projectId, role.slug, period, role.coding.maxRunMicros, role.coding.maxMonthlyMicros, projectId, issue.id, issue.id, issue.id, role.slug, automatic ? 1 : 0, automatic ? 1 : 0, projectId, dailyWindowStart(now), AUTOMATIC_RUNS_PER_PROJECT_PER_DAY],
      (fence) => [
        env.DB.prepare(`INSERT INTO coding_runs (id,owner_id,project_id,submission_id,issue_id,role_slug,role_json,repo,base_sha,period,max_run_micros,created_at,updated_at,expires_at,revision_json,pull_request_url,funding_source,funding_allocations_json,guidance_snapshot_json)
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql}`).bind(id, ownerId, projectId, submissionId, issue.id, role.slug, JSON.stringify(role), repo, baseSha, period, role.coding.maxRunMicros, time, time, new Date(now.getTime() + CODING_RUN_DURATION_MS).toISOString(), revision ? JSON.stringify(revision) : null, pullRequestUrl ?? null, access.aiFundingSource, JSON.stringify(funding.allocations), JSON.stringify(guidance), ...fence.values),
        ...fundingDebitStatements(env.DB, ownerId, { sql: '(SELECT funding_allocations_json FROM coding_runs WHERE id = ?)', values: [id] }, true, now, `coding:${id}`)
      ]
    );
    if (!applied) {
      if (automatic && (await recentRunCount(env, projectId)) >= AUTOMATIC_RUNS_PER_PROJECT_PER_DAY) throw new CodingError(`This app already started ${AUTOMATIC_RUNS_PER_PROJECT_PER_DAY} coding runs in the last 24 hours; automatic runs wait until that clears`, 409);
      throw new CodingError('An active run, changed issue or the available/monthly budget prevents this run', 409);
    }
    return loadCodingRun(env, id);
  });
  if (reserved.id !== id) return reserved;
  try {
    await githubRequest(token, `/repos/${repo}/actions/workflows/${CODING_WORKFLOW}/dispatches`, 'POST', { ref: dispatchRef, inputs: { run_id: id } });
  } catch (error) {
    await settleCodingRun(env, id, 'failed', error instanceof Error ? error.message : 'GitHub dispatch failed');
    throw error;
  }
  return loadCodingRun(env, id);
}

export async function cancelCodingRun(env: Env, ownerId: string, id: string): Promise<CodingRunRow> {
  const run = await loadCodingRun(env, id);
  if (run.owner_id !== ownerId) throw new CodingError('Coding run not found', 404);
  if (run.refunded) return run;
  const now = new Date();
  const cancel = await env.DB.prepare("UPDATE coding_runs SET status = 'canceled', token_hash = NULL, updated_at = ? WHERE id = ? AND refunded = 0 AND (status != 'publishing' OR (updated_at <= ? AND expires_at < ?))").bind(now.toISOString(), id, new Date(now.getTime() - 180_000).toISOString(), now.toISOString()).run();
  if (cancel.meta.changes !== 1) throw new CodingError('The draft PR is being published; the run can no longer be canceled', 409);
  await settleCodingRun(env, id, 'canceled');
  if (run.github_run_id) {
    try {
      await githubRequest(await githubToken(env, ownerId), `/repos/${run.repo}/actions/runs/${run.github_run_id}/cancel`, 'POST');
    } catch {}
  }
  return loadCodingRun(env, id);
}

export async function startAutomaticCodingRuns(env: Env, submissionId: string): Promise<void> {
  const target = await env.DB.prepare('SELECT projects.id AS project_id, projects.owner_id, projects.ai_settings, projects.turnstile_source, projects.turnstile_sitekey, projects.turnstile_secret, projects.turnstile_mode, COALESCE(issue_groups.distilled, submissions.distilled) AS distilled FROM submissions JOIN projects ON projects.id = submissions.project LEFT JOIN issue_groups ON issue_groups.id = submissions.issue_id WHERE submissions.id = ?').bind(submissionId).first<{ project_id: string; owner_id: string; ai_settings: string | null; turnstile_source: string | null; turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_mode: string | null; distilled: string | null }>();
  if (!target?.distilled || !target.ai_settings) return;
  const report = JSON.parse(target.distilled) as { category?: AiCategory };
  const settings = JSON.parse(target.ai_settings) as AiSettings;
  const keys = effectiveTurnstileKeys(env, target);
  const testKeys = !keys || isTurnstileTestKey(keys.sitekey) || isTurnstileTestKey(keys.secret);
  for (const role of settings.roles ?? []) {
    if (role.kind !== 'coding' || !report.category || !role.coding?.autoCategories?.includes(report.category)) continue;
    const capped = testKeys ? 'turnstile_test_keys' : (await recentRunCount(env, target.project_id)) >= AUTOMATIC_RUNS_PER_PROJECT_PER_DAY ? 'daily_limit' : null;
    if (capped) {
      console.error(JSON.stringify({ event: 'coding.auto_start_capped', submissionId, role: role.slug, reason: capped }));
      continue;
    }
    try {
      await createCodingRun(env, target.owner_id, submissionId, role.slug, true);
    } catch (error) {
      if (error instanceof IssueWorkflowBusyError) throw error;
      console.error(JSON.stringify({ event: 'coding.auto_start_failed', submissionId, role: role.slug, error: error instanceof Error ? error.message : 'Unknown failure' }));
    }
  }
}

function dailyWindowStart(now: Date): string {
  return new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
}

async function recentRunCount(env: Env, projectId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM coding_runs WHERE project_id = ? AND created_at > ?').bind(projectId, dailyWindowStart(new Date())).first<{ count: number }>();
  return row?.count ?? 0;
}

function mountCodingRunRoutes(r: Hono<CodingApp>) {
  r.get('/submissions/:id/coding-runs', async (c) => {
    const owned = await c.env.DB.prepare('SELECT projects.ai_settings FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?').bind(c.req.param('id'), c.get('workspaceId')).first<{ ai_settings: string | null }>();
    if (!owned) return c.json({ error: 'Report not found' }, 404);
    const runs = await listSubmissionCodingRuns(c.env, c.get('workspaceId'), c.req.param('id'));
    const settings = owned.ai_settings ? (JSON.parse(owned.ai_settings) as AiSettings) : null;
    const roles = (settings?.roles ?? []).filter((role) => role.kind === 'coding').map((role) => ({ slug: role.slug, label: role.label, model: role.model, baseBranch: role.coding?.baseBranch, maxRunMicros: role.coding?.maxRunMicros ?? 0 }));
    const issue = await getIssueForSubmission(c.env.DB, c.req.param('id'), c.get('workspaceId'));
    const analysis = issue ? { distillState: issue.distill_state, evidenceRevision: issue.evidence_revision, analyzedEvidenceRevision: issue.analyzed_evidence_revision } : null;
    return c.json({ runs: runs.map(publicCodingRun), roles, canManage: c.get('workspaceRole') === 'owner', analysis });
  });
  r.post('/submissions/:id/coding-runs', requireOwner, async (c) => {
    try {
      const body = await readBoundedJson<Record<string, unknown>>(new Response(c.req.raw.body), 4096);
      if (typeof body.roleSlug !== 'string') throw new CodingError('roleSlug is required');
      return c.json({ run: publicCodingRun(await createCodingRun(c.env, c.get('workspaceId'), c.req.param('id') ?? '', body.roleSlug, false, parseExpectedGuidanceRevision(body.expectedGuidanceRevision), parseExpectedGuidanceIssueId(body.expectedGuidanceIssueId))) }, 201);
    } catch (error) {
      return codingRouteError(c, error);
    }
  });
  r.get('/coding-runs/:id', async (c) => {
    try {
      const run = await loadCodingRun(c.env, c.req.param('id'));
      if (run.owner_id !== c.get('workspaceId')) throw new CodingError('Coding run not found', 404);
      return c.json({ run: publicCodingRun(run) });
    } catch (error) {
      return codingRouteError(c, error);
    }
  });
  r.post('/coding-runs/:id/cancel', requireOwner, async (c) => {
    try {
      return c.json({ run: publicCodingRun(await cancelCodingRun(c.env, c.get('workspaceId'), c.req.param('id') ?? '')) });
    } catch (error) {
      return codingRouteError(c, error);
    }
  });
  r.get('/coding-runs/:id/revision', requireOwner, async (c) => {
    try {
      return c.json(await getCodingRevision(c.env, c.get('workspaceId'), c.req.param('id') ?? ''));
    } catch (error) {
      return codingRouteError(c, error);
    }
  });
  r.post('/coding-runs/:id/revision', requireOwner, async (c) => {
    try {
      const body = await readBoundedJson<Record<string, unknown>>(new Response(c.req.raw.body), 20_000);
      if (typeof body.expectedHeadSha !== 'string' || typeof body.feedback !== 'string') throw new CodingError('expectedHeadSha and feedback are required');
      return c.json({ run: publicCodingRun(await createCodingRevision(c.env, c.get('workspaceId'), c.req.param('id') ?? '', body.expectedHeadSha, body.feedback, parseExpectedGuidanceRevision(body.expectedGuidanceRevision), parseExpectedGuidanceIssueId(body.expectedGuidanceIssueId))) }, 201);
    } catch (error) {
      return codingRouteError(c, error);
    }
  });
}

export function codingRoutes(auth?: Auth): Hono<CodingApp> {
  const r = new Hono<CodingApp>();
  r.use('/submissions/:id/coding-runs', sessionGuard(auth));
  r.use('/coding-runs/*', sessionGuard(auth));
  mountCodingRunRoutes(r);
  return r;
}

export function codingRouteError(c: Context, error: unknown) {
  if (error instanceof CodingError) return c.json({ error: error.message }, error.status);
  console.error(JSON.stringify({ event: 'coding.error', error: error instanceof Error ? error.message : 'Unknown error' }));
  return c.json({ error: 'Coding run could not be completed' }, 502);
}
