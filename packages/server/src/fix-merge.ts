import type { D1PreparedStatement } from '@cloudflare/workers-types';
import type { Env } from './types';
import { githubConditionalGet, githubToken } from './coding-common';
import type { GithubConditionalResponse } from './coding-common';
import {
  dueFixMergeChecks,
  enrolFixMergeChecks,
  progressStatement,
  rateLimitStatement,
  reconnectNoticeStatement,
  reportsInFamily,
  rescheduleStatement,
  settleStatement,
  shippedOnMergeStatements,
  stopStatement
} from './db/fix-merge-checks';
import type { DueFixMergeCheck, FixMergeSettlement } from './db/fix-merge-checks';
import {
  FIX_MERGE_BACKOFF,
  FIX_MERGE_NOTES,
  FIX_MERGE_NOT_FOUND_LIMIT,
  FIX_MERGE_PR_URL,
  FIX_MERGE_RATE_LIMIT_FALLBACK_MS,
  FIX_MERGE_RECONNECT_NOTICE_MS,
  FIX_MERGE_STOP_AGE_MS,
  FIX_MERGE_TICK_BUDGET
} from './fix-merge-types';
import { logError, logFailure } from './log';

const RECONNECT_ERROR = 'reconnect GitHub';
const LINK_IDS_MAX = 10;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 307, 308]);

type RowResult = 'next' | 'unauthorized' | 'limited';

interface Tick {
  env: Env;
  now: number;
  nowIso: string;
  statements: { used: number };
}

type Json = Record<string, unknown>;

function take(tick: Tick, count: number): boolean {
  if (tick.statements.used + count > FIX_MERGE_TICK_BUDGET.d1Statements) return false;
  tick.statements.used += count;
  return true;
}

function asObject(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

function pullRequestParts(url: string): { repo: string; number: string } | null {
  const match = FIX_MERGE_PR_URL.exec(url);
  return match ? { repo: `${match[1]}/${match[2]}`.toLowerCase(), number: match[3] } : null;
}

function samePullRequestUrl(left: string, right: string): boolean {
  const a = pullRequestParts(left);
  const b = pullRequestParts(right);
  return a !== null && b !== null && a.repo === b.repo && a.number === b.number;
}

function nextCheckAt(now: number, createdAt: string): string {
  const age = now - Date.parse(createdAt);
  const step = FIX_MERGE_BACKOFF.find((candidate) => age < candidate.untilAgeMs) ?? FIX_MERGE_BACKOFF[FIX_MERGE_BACKOFF.length - 1];
  return new Date(now + step.everyMs).toISOString();
}

function reportIdsIn(env: Env, text: string): string[] {
  if (!env.APP_BASE_URL) return [];
  const prefix = `${env.APP_BASE_URL.replace(/\/+$/, '')}/dashboard/`;
  const ids = new Set<string>();
  for (const link of text.match(/https?:\/\/[^\s)<>\]"'`]+/g) ?? []) {
    if (!link.startsWith(prefix)) continue;
    try {
      const id = new URL(link).searchParams.get('id');
      if (id) ids.add(id);
    } catch {
      continue;
    }
    if (ids.size >= LINK_IDS_MAX) break;
  }
  return [...ids];
}

async function pathAHeadLinked(tick: Tick, row: DueFixMergeCheck, headRef: string, body: string): Promise<boolean> {
  const ids = [row.issue_id, row.root_id];
  const lowerRef = headRef.toLowerCase();
  if (ids.some((id) => id.length >= 8 && lowerRef.startsWith(`testosaurus/${id.slice(0, 8).toLowerCase()}`))) return true;
  if (ids.some((id) => body.includes(id))) return true;
  const reportIds = reportIdsIn(tick.env, body);
  if (!reportIds.length) return false;
  if (!take(tick, 1)) throw new Error('statement budget exhausted');
  return reportsInFamily(tick.env.DB, row.root_id, reportIds);
}

async function judge(env: Env, row: DueFixMergeCheck, raw: unknown, tick: Tick): Promise<FixMergeSettlement> {
  let repoId: number | null = null;
  const settlement = (outcome: FixMergeSettlement['outcome'], fields: Partial<FixMergeSettlement> = {}): FixMergeSettlement => ({ outcome, repoId, baseRef: null, mergedAt: null, mergeCommitSha: null, etag: null, lastError: null, notFound: 0, ...fields });
  const pullRequest = asObject(raw);
  const base = asObject(pullRequest?.base);
  const baseRepo = asObject(base?.repo);
  const head = asObject(pullRequest?.head);
  if (!pullRequest || !base || !baseRepo || !head) return settlement('unlinked');
  const pathB = row.coding_run_id !== null;
  if (pullRequest.number !== row.pr_number || typeof pullRequest.html_url !== 'string' || !samePullRequestUrl(pullRequest.html_url, row.pr_url)) return settlement('unlinked');
  const baseRepoId = baseRepo.id;
  if (typeof baseRepoId !== 'number' || !Number.isSafeInteger(baseRepoId)) return settlement('unlinked');
  if (row.repo_id === null) {
    if (typeof baseRepo.full_name !== 'string' || baseRepo.full_name.toLowerCase() !== row.repo.toLowerCase()) return settlement('unlinked', { lastError: FIX_MERGE_NOTES.renamed });
    repoId = baseRepoId;
  } else if (baseRepoId !== row.repo_id) {
    return settlement('unlinked', { lastError: FIX_MERGE_NOTES.renamed });
  }
  const headRepo = asObject(head.repo);
  if (!headRepo || headRepo.id !== baseRepoId) return settlement('unlinked');
  const baseRef = typeof base.ref === 'string' ? base.ref : null;
  if (pullRequest.state === 'closed' && pullRequest.merged !== true) return settlement('closed', { baseRef });
  if (pullRequest.state !== 'closed' || pullRequest.merged !== true || typeof pullRequest.merged_at !== 'string' || !Number.isFinite(Date.parse(pullRequest.merged_at))) return settlement('open');
  const mergedAtMs = Date.parse(pullRequest.merged_at);
  const mergedAt = new Date(mergedAtMs).toISOString();
  if (pathB && (row.run_id === null || typeof row.run_base_branch !== 'string')) return settlement('unlinked');
  const expectedBase = pathB ? row.run_base_branch : baseRepo.default_branch;
  if (baseRef === null || typeof expectedBase !== 'string' || baseRef !== expectedBase) return settlement('wrong_base', { baseRef });
  const headRef = typeof head.ref === 'string' ? head.ref : '';
  if (pathB) {
    if (headRef !== `testosaurus/fix-${row.coding_run_id}`) return settlement('unlinked');
  } else {
    if (!(await pathAHeadLinked(tick, row, headRef, typeof pullRequest.body === 'string' ? pullRequest.body : ''))) return settlement('unlinked');
    if (!(mergedAtMs > Date.parse(row.fix_created_at))) return settlement('merged_before_record');
  }
  const sha = typeof pullRequest.merge_commit_sha === 'string' && /^[0-9a-f]{40}$/.test(pullRequest.merge_commit_sha) ? pullRequest.merge_commit_sha : null;
  return settlement('merged', { baseRef, mergedAt, mergeCommitSha: sha });
}

function rateLimitUntil(headers: Headers, now: number): number {
  const retryAfter = Number(headers.get('retry-after'));
  if (headers.get('retry-after') !== null && Number.isFinite(retryAfter) && retryAfter > 0) return now + retryAfter * 1000;
  const reset = Number(headers.get('x-ratelimit-reset'));
  if (headers.get('x-ratelimit-reset') !== null && Number.isFinite(reset) && reset * 1000 > now) return reset * 1000;
  return now + FIX_MERGE_RATE_LIMIT_FALLBACK_MS;
}

function isRateLimited(response: GithubConditionalResponse<unknown>): boolean {
  if (response.status === 429) return true;
  return response.status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.get('retry-after') !== null);
}

async function reconnect(tick: Tick, ownerId: string, rows: DueFixMergeCheck[]): Promise<void> {
  if (!take(tick, rows.length + 1)) return;
  const { env, now, nowIso } = tick;
  await env.DB.batch([
    ...rows.map((row) => rescheduleStatement(env.DB, row, { nextCheckAt: nextCheckAt(now, row.created_at), lastError: RECONNECT_ERROR, now: nowIso })),
    reconnectNoticeStatement(env.DB, ownerId, nowIso, new Date(now - FIX_MERGE_RECONNECT_NOTICE_MS).toISOString())
  ]);
}

async function write(tick: Tick, row: DueFixMergeCheck, statements: D1PreparedStatement[]): Promise<boolean> {
  if (!take(tick, statements.length)) {
    logFailure('fix_merge.budget', { fixId: row.fix_id });
    return false;
  }
  await tick.env.DB.batch(statements);
  return true;
}

async function checkRow(tick: Tick, row: DueFixMergeCheck, token: string): Promise<RowResult> {
  const { env, now, nowIso } = tick;
  let response: GithubConditionalResponse<unknown>;
  try {
    response = await githubConditionalGet<unknown>(token, `/repos/${row.repo}/pulls/${row.pr_number}`, row.etag);
  } catch (error) {
    logError('fix_merge.request', error, { fixId: row.fix_id });
    await write(tick, row, [progressStatement(env.DB, row, { nextCheckAt: nextCheckAt(now, row.created_at), lastError: 'github unreachable', notFound: row.not_found, etag: row.etag, repoId: null, now: nowIso })]);
    return 'next';
  }
  const progress = (lastError: string | null, notFound: number, etag: string | null, repoId: number | null = null) => progressStatement(env.DB, row, { nextCheckAt: nextCheckAt(now, row.created_at), lastError, notFound, etag, repoId, now: nowIso });
  const { status } = response;
  if (status === 401) return 'unauthorized';
  if (isRateLimited(response)) {
    await write(tick, row, [rateLimitStatement(env.DB, row.owner_id, new Date(rateLimitUntil(response.headers, now)).toISOString())]);
    return 'limited';
  }
  if (status === 304) {
    await write(tick, row, [progress(null, 0, row.etag)]);
    return 'next';
  }
  if (status === 404) {
    const notFound = row.not_found + 1;
    const statement = notFound >= FIX_MERGE_NOT_FOUND_LIMIT
      ? settleStatement(env.DB, row, { outcome: 'gone', repoId: null, baseRef: null, mergedAt: null, mergeCommitSha: null, etag: row.etag, lastError: 'github 404', notFound }, nowIso)
      : progress('github 404', notFound, row.etag);
    return (await write(tick, row, [statement])) ? 'next' : 'limited';
  }
  if (REDIRECT_STATUSES.has(status)) {
    const moved = settleStatement(env.DB, row, { outcome: 'unlinked', repoId: null, baseRef: null, mergedAt: null, mergeCommitSha: null, etag: row.etag, lastError: FIX_MERGE_NOTES.renamed, notFound: 0 }, nowIso);
    return (await write(tick, row, [moved])) ? 'next' : 'limited';
  }
  if (status !== 200) {
    logFailure('fix_merge.request', { fixId: row.fix_id, status });
    await write(tick, row, [progress(`github ${status}`, row.not_found, row.etag)]);
    return 'next';
  }
  const decision = await judge(env, row, response.body, tick);
  if (decision.outcome === 'open') {
    await write(tick, row, [progress(null, 0, response.etag, decision.repoId)]);
    return 'next';
  }
  const settled = { ...decision, etag: response.etag };
  const statements = [settleStatement(env.DB, row, settled, nowIso)];
  if (decision.outcome === 'merged') statements.push(...shippedOnMergeStatements(env.DB, row, decision.baseRef!, nowIso));
  return (await write(tick, row, statements)) ? 'next' : 'limited';
}

async function checkOwner(tick: Tick, rows: DueFixMergeCheck[]): Promise<void> {
  const { env, now, nowIso } = tick;
  const live: DueFixMergeCheck[] = [];
  for (const row of rows) {
    if (now - Date.parse(row.created_at) < FIX_MERGE_STOP_AGE_MS) {
      live.push(row);
      continue;
    }
    try {
      if (take(tick, 1)) await env.DB.batch([stopStatement(env.DB, row, FIX_MERGE_NOTES.stopped, nowIso)]);
    } catch (error) {
      logError('fix_merge.row', error, { fixId: row.fix_id });
    }
  }
  if (!live.length) return;
  const ownerId = live[0].owner_id;
  let token: string;
  try {
    if (!take(tick, 1)) return;
    token = await githubToken(env, ownerId);
  } catch (error) {
    logError('fix_merge.token', error, { ownerId });
    await reconnect(tick, ownerId, live);
    return;
  }
  for (const [index, row] of live.entries()) {
    let result: RowResult = 'next';
    try {
      result = await checkRow(tick, row, token);
    } catch (error) {
      logError('fix_merge.row', error, { fixId: row.fix_id });
    }
    if (result === 'unauthorized') {
      await reconnect(tick, ownerId, live.slice(index));
      return;
    }
    if (result === 'limited') return;
  }
}

async function runPool<T>(items: T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        await work(item);
      } catch (error) {
        logError('fix_merge.owner', error);
      }
    }
  });
  await Promise.all(lanes);
}

export async function checkFixMerges(env: Env): Promise<void> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const tick: Tick = { env, now, nowIso, statements: { used: 3 } };
  await enrolFixMergeChecks(env.DB, nowIso, FIX_MERGE_TICK_BUDGET.enrolRows);
  const due = await dueFixMergeChecks(env.DB, nowIso, FIX_MERGE_TICK_BUDGET.githubCalls);
  const byOwner = new Map<string, DueFixMergeCheck[]>();
  for (const row of due) byOwner.set(row.owner_id, [...(byOwner.get(row.owner_id) ?? []), row]);
  await runPool([...byOwner.values()], FIX_MERGE_TICK_BUDGET.githubConcurrency, (rows) => checkOwner(tick, rows));
}
