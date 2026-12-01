import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Env } from './types';
import { decryptSecret, safeParse } from './integrations-shared';
import type { GithubConfig } from './integrations-shared';
import { codingFundingRefundStatements } from './ai-funding';
import type { FundingAllocation } from './ai-funding';
import type { AiFundingSource } from './account-access';
import type { IssueGuidanceSnapshot } from './issue-guidance';
import type { AiRoleSettings, CodingSettings } from './project-settings';
import { FIX_BRIDGE_COMMAND_MAX, FIX_BRIDGE_SUMMARY, FIX_BRIDGE_TESTS_MAX } from './fix-merge-types';

export const CODING_WORKFLOW = 'testosaurus-fix.yml';
export const CODING_RUN_DURATION_MS = 15 * 60 * 1000;
export const CODING_RUN_CLAIMED_DURATION_MS = 18 * 60 * 1000;

export type CodingRunStatus = 'queued' | 'investigating' | 'editing' | 'testing' | 'publishing' | 'completed' | 'failed' | 'canceled';

export type CodingSettlementStatus = 'completed' | 'failed' | 'canceled';

export interface CodingRunRow {
  id: string;
  owner_id: string;
  project_id: string;
  submission_id: string;
  issue_id: string | null;
  role_slug: string;
  role_json: string;
  repo: string;
  base_sha: string;
  period: string;
  status: CodingRunStatus;
  max_run_micros: number;
  spent_micros: number;
  refunded: number;
  token_hash: string | null;
  github_run_id: string | null;
  inflight_request: string | null;
  inflight_micros: number;
  pull_request_url: string | null;
  summary: string | null;
  tests_json: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
  revision_json: string | null;
  publication_sha: string | null;
  publication_attempted: number;
  funding_source: AiFundingSource;
  settlement_token: string | null;
  funding_allocations_json: string;
  guidance_snapshot_json: string | null;
}

export type CodingRole = AiRoleSettings & { kind: 'coding'; coding: CodingSettings };

export interface CodingRevision {
  sourceRunId: string;
  rootRunId: string;
  pullRequestNumber: number;
  headRef: string;
  feedback: string;
}

export interface CodingTestResult {
  command: string;
  exitCode: number;
  output: string;
}

export interface PublicCodingRun {
  id: string;
  submissionId: string;
  projectId: string;
  issueId: string | null;
  roleSlug: string;
  repo: string;
  status: CodingRunStatus;
  maxRunMicros: number;
  spentMicros: number;
  fundingSource: AiFundingSource;
  fundingAllocations: FundingAllocation[];
  pullRequestUrl: string | null;
  summary: string | null;
  tests: CodingTestResult[];
  error: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  githubRunId: string | null;
  settlementPending: boolean;
  revisionOf: string | null;
  reviewFeedback: string | null;
  guidance: IssueGuidanceSnapshot | null;
}

export type GithubRequestMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export class CodingError extends Error {
  constructor(message: string, readonly status: ContentfulStatusCode = 400) {
    super(message);
  }
}

export class CodingGithubError extends CodingError {
  constructor(readonly upstreamStatus: number) {
    super(`GitHub request failed (${upstreamStatus})`, 502);
  }
}

export function codingRole(run: CodingRunRow): CodingRole {
  return JSON.parse(run.role_json) as CodingRole;
}

export function codingRevision(run: CodingRunRow): CodingRevision | null {
  if (!run.revision_json) return null;
  const revision = JSON.parse(run.revision_json) as CodingRevision | null;
  if (!revision || typeof revision !== 'object' || Array.isArray(revision) || typeof revision.sourceRunId !== 'string' || typeof revision.rootRunId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(revision.sourceRunId) || !/^[A-Za-z0-9_-]{1,100}$/.test(revision.rootRunId) || !Number.isSafeInteger(revision.pullRequestNumber) || revision.pullRequestNumber < 1 || revision.headRef !== `testosaurus/fix-${revision.rootRunId}` || typeof revision.feedback !== 'string' || !revision.feedback.trim() || revision.feedback !== revision.feedback.trim() || revision.feedback.length > 4000) throw new CodingError('Invalid stored revision', 409);
  return { sourceRunId: revision.sourceRunId, rootRunId: revision.rootRunId, pullRequestNumber: revision.pullRequestNumber, headRef: revision.headRef, feedback: revision.feedback };
}

export function codingGuidance(run: CodingRunRow): IssueGuidanceSnapshot | null {
  if (!run.guidance_snapshot_json) return null;
  try {
    const guidance = JSON.parse(run.guidance_snapshot_json) as IssueGuidanceSnapshot | null;
    if (!guidance || typeof guidance !== 'object' || Array.isArray(guidance) || typeof guidance.issueId !== 'string' || !guidance.issueId || guidance.issueId.length > 100 || guidance.issueId !== run.issue_id || !Number.isSafeInteger(guidance.revision) || guidance.revision < 0 || typeof guidance.body !== 'string' || guidance.body !== guidance.body.trim() || guidance.body.length > 4000) throw new Error();
    const author = guidance.author;
    if (guidance.revision === 0 ? guidance.body !== '' || author !== null || guidance.createdAt !== null : !author || !['user', 'agent'].includes(author.kind) || typeof author.id !== 'string' || !author.id || author.id.length > 100 || typeof author.label !== 'string' || !author.label || author.label.length > 200 || typeof guidance.createdAt !== 'string' || !Number.isFinite(Date.parse(guidance.createdAt))) throw new Error();
    return { issueId: guidance.issueId, revision: guidance.revision, body: guidance.body, author: author ? { kind: author.kind, id: author.id, label: author.label } : null, createdAt: guidance.createdAt };
  } catch {
    throw new CodingError('Invalid captured developer guidance', 409);
  }
}

export function parseExpectedGuidanceRevision(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new CodingError('expectedGuidanceRevision must be a nonnegative integer');
  return value;
}

export function parseExpectedGuidanceIssueId(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.length > 100) throw new CodingError('expectedGuidanceIssueId must identify the saved guidance issue');
  return value;
}

export function publicCodingRun(run: CodingRunRow): PublicCodingRun {
  const revision = codingRevision(run);
  return {
    id: run.id,
    submissionId: run.submission_id,
    projectId: run.project_id,
    issueId: run.issue_id,
    roleSlug: run.role_slug,
    repo: run.repo,
    status: run.status,
    maxRunMicros: run.max_run_micros,
    spentMicros: run.spent_micros,
    fundingSource: run.funding_source,
    fundingAllocations: JSON.parse(run.funding_allocations_json) as FundingAllocation[],
    pullRequestUrl: run.pull_request_url,
    summary: run.summary,
    tests: run.tests_json ? (JSON.parse(run.tests_json) as CodingTestResult[]) : [],
    error: run.error,
    createdAt: run.created_at,
    updatedAt: run.updated_at,
    expiresAt: run.expires_at,
    githubRunId: run.github_run_id,
    settlementPending: run.status === 'canceled' && run.refunded === 0,
    revisionOf: revision?.sourceRunId ?? null,
    reviewFeedback: revision?.feedback ?? null,
    guidance: codingGuidance(run)
  };
}

export async function readBoundedJson<T = unknown>(response: Response, maxBytes = 262_144): Promise<T> {
  if (!response.body) throw new CodingError('Empty upstream response', 502);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new CodingError('Response exceeds the size limit', 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    throw new CodingError('Invalid JSON response', 502);
  }
}

export async function githubToken(env: Env, ownerId: string): Promise<string> {
  const row = await env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'github'").bind(ownerId).first<{ config: string }>();
  const config = safeParse<GithubConfig>(row?.config);
  if (!config?.tokenEnc) throw new CodingError('Connect GitHub before proposing a fix');
  try {
    return await decryptSecret(config.tokenEnc, env);
  } catch {
    throw new CodingError('Reconnect GitHub before proposing a fix');
  }
}

function githubHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'testosaurus', 'X-GitHub-Api-Version': '2022-11-28', 'content-type': 'application/json' };
}

export async function githubRequest<T = unknown>(token: string, path: string, method: GithubRequestMethod = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: githubHeaders(token),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new CodingGithubError(response.status);
  if (response.status === 204) return undefined as T;
  return readBoundedJson<T>(response, 1_048_576);
}

export interface GithubConditionalResponse<T> {
  status: number;
  etag: string | null;
  headers: Headers;
  body: T | null;
}

export async function githubConditionalGet<T = unknown>(token: string, path: string, etag: string | null): Promise<GithubConditionalResponse<T>> {
  const response = await fetch(`https://api.github.com${path}`, {
    method: 'GET',
    headers: { ...githubHeaders(token), ...(etag ? { 'If-None-Match': etag } : {}) },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000)
  });
  const result = { status: response.status, etag: response.headers.get('etag'), headers: response.headers };
  if (response.status !== 200) {
    await response.body?.cancel();
    return { ...result, body: null };
  }
  return { ...result, body: await readBoundedJson<T>(response, 1_048_576) };
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function loadCodingRun(env: Env, id: string): Promise<CodingRunRow> {
  const row = await env.DB.prepare('SELECT * FROM coding_runs WHERE id = ?').bind(id).first<CodingRunRow>();
  if (!row) throw new CodingError('Coding run not found', 404);
  return row;
}

const BRIDGE_TESTS_SQL = `(SELECT json_group_array(json_object('command', substr(json_extract(t.value, '$.command'), 1, ${FIX_BRIDGE_COMMAND_MAX}), 'passed', json(CASE WHEN json_extract(t.value, '$.exitCode') = 0 THEN 'true' ELSE 'false' END)))
    FROM json_each(CASE WHEN json_valid(r.tests_json) THEN CASE WHEN json_type(r.tests_json) = 'array' THEN r.tests_json ELSE '[]' END ELSE '[]' END) t
    WHERE t.key < ${FIX_BRIDGE_TESTS_MAX} AND t.type = 'object' AND json_type(t.value, '$.command') = 'text')`;

const BRIDGE_FIX_SQL = `INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id)
  SELECT ?, COALESCE(g.merged_into_id, g.id), r.owner_id, r.project_id, NULL, NULL, 'proposed', ?, r.pull_request_url, NULL, ${BRIDGE_TESTS_SQL}, ?, 'coding_run', r.id
  FROM coding_runs r
  JOIN issue_groups g ON g.id = r.issue_id AND g.project_id = r.project_id
  JOIN projects p ON p.id = r.project_id
  JOIN user u ON u.id = r.owner_id
  WHERE r.id = ? AND r.settlement_token = ? AND r.status = 'completed' AND r.pull_request_url IS NOT NULL AND r.revision_json IS NULL
    AND NOT EXISTS (SELECT 1 FROM coding_runs o WHERE o.pull_request_url = r.pull_request_url AND (o.created_at < r.created_at OR (o.created_at = r.created_at AND o.id < r.id)))
    AND NOT EXISTS (SELECT 1 FROM issue_fixes f WHERE f.coding_run_id = r.id AND f.state = 'proposed')`;

export async function settleCodingRun(env: Env, id: string, status: CodingSettlementStatus, error: string | null = null): Promise<void> {
  const now = new Date().toISOString();
  const settlement = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("UPDATE coding_runs SET status = CASE WHEN status = 'canceled' THEN status ELSE ? END, error = COALESCE(?, error), token_hash = NULL, refunded = 1, settlement_token = ?, updated_at = ? WHERE id = ? AND refunded = 0 AND inflight_request IS NULL").bind(status, error, settlement, now, id),
    ...codingFundingRefundStatements(env.DB, id, settlement, now),
    env.DB.prepare("UPDATE coding_calls SET response_json = '{}' WHERE run_id = ? AND EXISTS (SELECT 1 FROM coding_runs WHERE id = ? AND settlement_token = ?)").bind(id, id, settlement),
    env.DB.prepare(BRIDGE_FIX_SQL).bind(crypto.randomUUID(), FIX_BRIDGE_SUMMARY, now, id, settlement)
  ]);
}

export const CLAIM_REJECTED_PREFIX = 'The GitHub runner was rejected: ';

const UNCLAIMED_EXPIRED_ERROR = 'GitHub did not start the runner within 15 minutes; unverified requests were not charged';
const CLAIMED_EXPIRED_ERROR = 'The coding run ran out of time 18 minutes after the runner started; unverified requests were not charged';
const REVISION_RECOVERY_WINDOW_MS = 24 * 60 * 60 * 1000;
const UNCONFIRMED_REVISION_ERROR = 'GitHub could not confirm whether the revision commit was pushed; check the draft PR manually';

export async function expireCodingRuns(env: Env): Promise<void> {
  const now = new Date();
  const staleRequestBefore = new Date(now.getTime() - 120_000).toISOString();
  const recoveryWindowStart = new Date(now.getTime() - REVISION_RECOVERY_WINDOW_MS).toISOString();
  const rows = await env.DB.prepare("SELECT * FROM coding_runs WHERE refunded = 0 AND (expires_at < ? OR (status = 'canceled' AND updated_at <= ?)) ORDER BY (status = 'publishing' AND publication_attempted = 1 AND revision_json IS NOT NULL AND expires_at >= ?), expires_at LIMIT 100").bind(now.toISOString(), staleRequestBefore, recoveryWindowStart).all<CodingRunRow>();
  for (const row of rows.results) {
    if (row.inflight_request && Date.parse(row.updated_at) > now.getTime() - 120_000) continue;
    let unconfirmedRevision = false;
    if (row.status === 'publishing') {
      if (Date.parse(row.updated_at) > now.getTime() - 180_000) continue;
      try {
        const { recoverPublishedCodingRun } = await import('./coding-publish');
        if (await recoverPublishedCodingRun(env, row)) continue;
      } catch {
        if (row.revision_json && row.publication_attempted) {
          if (row.expires_at >= recoveryWindowStart) continue;
          unconfirmedRevision = true;
        }
      }
    }
    const expired = await env.DB.prepare("UPDATE coding_runs SET status = CASE WHEN status = 'canceled' THEN status ELSE 'failed' END, token_hash = NULL, inflight_request = NULL, inflight_micros = 0 WHERE id = ? AND refunded = 0 AND updated_at = ?").bind(row.id, row.updated_at).run();
    if (expired.meta.changes !== 1) continue;
    const rejected = row.status === 'queued' && row.error?.startsWith(CLAIM_REJECTED_PREFIX);
    const expiredError = row.status === 'queued' ? UNCLAIMED_EXPIRED_ERROR : CLAIMED_EXPIRED_ERROR;
    await settleCodingRun(env, row.id, row.status === 'canceled' ? 'canceled' : 'failed', row.status === 'canceled' ? 'The coding run was canceled; unverified requests were not charged' : unconfirmedRevision ? UNCONFIRMED_REVISION_ERROR : rejected ? `${row.error}. ${expiredError}` : expiredError);
  }
}
