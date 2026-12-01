import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { CodingError } from './coding-common';
import { getIssueGroup } from './db/issue-groups';
import type { IssueGroup, IssueLease, IssueLink, IssueLinkProvider } from './db/issue-groups';
import { runIssueMutation } from './db/issue-group-internals';
import { issueFamilySql, withSubmissionIssue } from './issue-workflows';
import type { Env } from './types';
export { reconcileIssueLink } from './issue-link-reconciliation';

export type TrackerIssueResult =
  | { ok: true; url: string; externalId?: string }
  | { ok: false; error: string; uncertain: boolean };

type SharedTrackerIssueResult =
  | { ok: true; url: string; externalId?: string; status: string }
  | { ok: false; error: string; uncertain: boolean };

export interface IssueLinkRecord extends IssueLink {
  createdAt: string;
  updatedAt: string;
}

interface IssueLinkClaim {
  issue: IssueGroup;
  provider: IssueLinkProvider;
  destination: string;
  token: string;
}

interface ExistingIssueLink {
  existing: string;
  status: string;
}

const LINK_MUTATION_CONDITION = 'EXISTS (SELECT 1 FROM submissions s JOIN issue_groups g ON g.id = s.issue_id WHERE s.id = ? AND g.id = ? AND g.project_id = ? AND g.merged_into_id IS NULL)';
const RAISED_REF_CANDIDATES = 50;

function validCreatedUrl(provider: IssueLinkProvider, destination: string, url: unknown): boolean {
  if (typeof url !== 'string' || url.length > 2000) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) return false;
    if (provider === 'github') {
      const match = parsed.pathname.match(/^\/([^/]+\/[^/]+)\/issues\/([1-9]\d*)\/?$/);
      return parsed.hostname === 'github.com' && !!match && match[1].toLowerCase() === destination.toLowerCase();
    }
    return parsed.hostname === 'linear.app' && /^\/[^/]+\/issue\/[A-Za-z][A-Za-z0-9_]*-[1-9]\d*(?:\/[^/]*)?\/?$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

function sameDestination(provider: IssueLinkProvider, stored: string, destination: string): boolean {
  return provider === 'github' ? stored.toLowerCase() === destination.toLowerCase() : stored === destination;
}

async function listIssueLinks(db: D1Database, issueId: string, ownerId: string): Promise<IssueLinkRecord[]> {
  const issue = await getIssueGroup(db, issueId, ownerId);
  if (!issue) return [];
  const rows = await db.prepare(`SELECT issue_id AS issueId,provider,destination,state,url,error,created_at AS createdAt,updated_at AS updatedAt FROM issue_links WHERE issue_id IN (${issueFamilySql}) ORDER BY created_at,provider,destination`).bind(issue.project_id, issue.id, issue.id).all<IssueLinkRecord>();
  return rows.results;
}

async function raisedRefInIssueFamily(db: D1Database, issue: IssueGroup, provider: IssueLinkProvider, destination: string): Promise<string | null> {
  const rows = await db.prepare(`SELECT raised_ref FROM submissions WHERE raised_ref IS NOT NULL AND issue_id IN (${issueFamilySql}) ORDER BY id = ? DESC,created_at,id LIMIT ?`)
    .bind(issue.project_id, issue.id, issue.id, issue.representative_submission_id, RAISED_REF_CANDIDATES)
    .all<{ raised_ref: string }>();
  return rows.results.find((row) => validCreatedUrl(provider, destination, row.raised_ref))?.raised_ref ?? null;
}

async function adoptRaisedRef(env: Env, lease: IssueLease, issue: IssueGroup, submissionId: string, provider: IssueLinkProvider, destination: string, url: string): Promise<void> {
  const now = new Date().toISOString();
  const applied = await runIssueMutation(
    env.DB,
    lease,
    LINK_MUTATION_CONDITION,
    [submissionId, issue.id, issue.project_id],
    (fence) => [env.DB.prepare(`INSERT INTO issue_links(issue_id,provider,destination,state,url,created_at,updated_at)
      SELECT ?,?,?,'created',?,?,? WHERE ${fence.sql}
      ON CONFLICT(issue_id,provider,destination) DO UPDATE SET state = 'created',url = excluded.url,claim_token = NULL,error = NULL,updated_at = excluded.updated_at WHERE issue_links.state = 'failed'`).bind(issue.id, provider, destination, url, now, now, ...fence.values)]
  );
  if (!applied || !(await env.DB.prepare("SELECT 1 FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND state = 'created' AND url = ?").bind(issue.id, provider, destination, url).first())) throw new CodingError('Issue changed. Refresh and retry.', 409);
}

async function settleExistingLink(env: Env, lease: IssueLease, issue: IssueGroup, submissionId: string, url: string): Promise<ExistingIssueLink> {
  await runIssueMutation(
    env.DB,
    lease,
    LINK_MUTATION_CONDITION,
    [submissionId, issue.id, issue.project_id],
    (fence) => [
      env.DB.prepare(`UPDATE issue_groups SET status = 'raised',revision = revision + 1 WHERE id = ? AND status = 'new' AND ${fence.sql}`).bind(issue.id, ...fence.values),
      env.DB.prepare(`UPDATE submissions SET status = (SELECT status FROM issue_groups WHERE id = ?),raised_ref = COALESCE(raised_ref, ?) WHERE issue_id = ? AND ${fence.sql}`).bind(issue.id, url, issue.id, ...fence.values)
    ]
  );
  return { existing: url, status: await currentIssueStatus(env.DB, issue) };
}

async function currentIssueStatus(db: D1Database, issue: IssueGroup): Promise<string> {
  return (await db.prepare('SELECT status FROM issue_groups WHERE id = ?').bind(issue.id).first<{ status: string }>())?.status ?? issue.status;
}

async function claimIssueLink(env: Env, ownerId: string, submissionId: string, provider: IssueLinkProvider, destination: string): Promise<IssueLinkClaim | ExistingIssueLink> {
  return withSubmissionIssue(env, ownerId, submissionId, async (issue, lease): Promise<IssueLinkClaim | ExistingIssueLink> => {
    const links = (await listIssueLinks(env.DB, issue.id, ownerId)).filter((link) => link.provider === provider && sameDestination(provider, link.destination, destination));
    const existing = links.find((link) => link.state === 'created' && link.url);
    if (existing?.url) return settleExistingLink(env, lease, issue, submissionId, existing.url);
    const pending = links.find((link) => link.state === 'creating' || link.state === 'uncertain');
    if (pending) throw new CodingError(pending.state === 'uncertain' ? 'The tracker may already have created this issue. Check the tracker and reconcile the existing link before retrying.' : 'Issue creation is already in progress. If the request was interrupted, check the tracker before retrying.', 409);
    const raisedRef = await raisedRefInIssueFamily(env.DB, issue, provider, destination);
    if (raisedRef) {
      await adoptRaisedRef(env, lease, issue, submissionId, provider, destination, raisedRef);
      return settleExistingLink(env, lease, issue, submissionId, raisedRef);
    }
    const token = crypto.randomUUID();
    const now = new Date().toISOString();
    const applied = await runIssueMutation(
      env.DB,
      lease,
      LINK_MUTATION_CONDITION,
      [submissionId, issue.id, issue.project_id],
      (fence) => [env.DB.prepare(`INSERT INTO issue_links(issue_id,provider,destination,state,claim_token,created_at,updated_at)
        SELECT ?,?,?,'creating',?,?,? WHERE ${fence.sql}
        ON CONFLICT(issue_id,provider,destination) DO UPDATE SET state = 'creating',claim_token = excluded.claim_token,error = NULL,updated_at = excluded.updated_at WHERE issue_links.state = 'failed'`).bind(issue.id, provider, destination, token, now, now, ...fence.values)]
    );
    if (!applied || !(await env.DB.prepare('SELECT 1 FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND claim_token = ? AND state = ?').bind(issue.id, provider, destination, token, 'creating').first())) throw new CodingError('Issue changed. Refresh and retry.', 409);
    return { issue, provider, destination, token };
  });
}

async function finishIssueLink(env: Env, claim: IssueLinkClaim, result: TrackerIssueResult): Promise<void> {
  const state = result.ok ? 'created' : result.uncertain ? 'uncertain' : 'failed';
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [env.DB.prepare('UPDATE issue_links SET state = ?,url = ?,external_id = ?,error = ?,updated_at = ? WHERE issue_id = ? AND provider = ? AND destination = ? AND claim_token = ? AND state = ?').bind(state, result.ok ? result.url : null, result.ok ? result.externalId ?? null : null, result.ok ? null : result.error.slice(0, 2000), now, claim.issue.id, claim.provider, claim.destination, claim.token, 'creating')];
  if (result.ok) {
    const completed = "EXISTS (SELECT 1 FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND claim_token = ? AND state = 'created')";
    const values = [claim.issue.id, claim.provider, claim.destination, claim.token];
    statements.push(env.DB.prepare(`UPDATE issue_groups SET status = 'raised',revision = revision + 1 WHERE id = ? AND status NOT IN ('resolved','dismissed','closed') AND ${completed}`).bind(claim.issue.id, ...values));
    statements.push(env.DB.prepare(`UPDATE submissions SET status = (SELECT status FROM issue_groups WHERE id = ?),raised_ref = COALESCE(raised_ref, ?) WHERE issue_id = ? AND ${completed}`).bind(claim.issue.id, result.url, claim.issue.id, ...values));
  }
  await env.DB.batch(statements);
}

export async function createSharedTrackerIssue(
  env: Env,
  ownerId: string,
  submissionId: string,
  provider: IssueLinkProvider,
  destination: string,
  create: (issue: IssueGroup) => Promise<TrackerIssueResult>
): Promise<SharedTrackerIssueResult> {
  const claim = await claimIssueLink(env, ownerId, submissionId, provider, destination);
  if ('existing' in claim) return { ok: true, url: claim.existing, status: claim.status };
  let result: TrackerIssueResult;
  try {
    result = await create(claim.issue);
  } catch {
    result = { ok: false, error: 'The tracker request was interrupted and may have created an issue.', uncertain: true };
  }
  if (result.ok && !validCreatedUrl(provider, destination, result.url)) result = { ok: false, error: 'The tracker returned an invalid issue link and may have created an issue.', uncertain: true };
  await finishIssueLink(env, claim, result);
  return result.ok ? { ...result, status: await currentIssueStatus(env.DB, claim.issue) } : result;
}
