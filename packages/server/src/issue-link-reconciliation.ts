import { CodingError, githubRequest, githubToken, readBoundedJson } from './coding-common';
import { acquireProjectIssueLease, getIssueGroup, releaseProjectIssueLease } from './db/issue-groups';
import type { IssueLinkProvider } from './db/issue-groups';
import { runIssueMutation } from './db/issue-group-internals';
import { getLinearAccessToken, safeParse } from './integrations-shared';
import type { LinearConfig } from './integrations-shared';
import type { Env } from './types';

export interface VerifiedTrackerIssue {
  url: string;
  externalId: string;
}

export interface ReconciledIssueLink {
  ok: true;
  url: string;
}

export interface DiscardedIssueLink {
  ok: true;
}

const CREATING_GRACE_MS = 2 * 60 * 1000;
const DISCARDED_LINK_ERROR = 'Marked as not created by the owner';

interface GithubExistingIssue {
  number: number;
  html_url: string;
  pull_request?: unknown;
}

interface LinearExistingIssueResponse {
  data?: { issue?: { id: string; identifier: string; url: string; team?: { id: string } | null } | null };
  errors?: unknown[];
}

function parseTrackerUrl(provider: IssueLinkProvider, destination: string, url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new CodingError('Enter a valid existing issue URL');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) throw new CodingError('Enter a plain HTTPS issue URL without credentials or query parameters');
  if (provider === 'github') {
    const match = parsed.pathname.match(/^\/([^/]+\/[^/]+)\/issues\/([1-9]\d*)\/?$/);
    if (parsed.hostname !== 'github.com' || !match || match[1].toLowerCase() !== destination.toLowerCase() || !Number.isSafeInteger(Number(match[2]))) throw new CodingError('The GitHub issue URL must belong to this repository');
    return match[2];
  }
  const match = parsed.pathname.match(/^\/[^/]+\/issue\/([A-Za-z][A-Za-z0-9_]*-[1-9]\d*)(?:\/[^/]*)?\/?$/);
  if (parsed.hostname !== 'linear.app' || !match) throw new CodingError('Enter an existing Linear issue URL');
  return match[1];
}

async function verifyExistingIssue(env: Env, ownerId: string, provider: IssueLinkProvider, destination: string, url: string): Promise<VerifiedTrackerIssue> {
  const identifier = parseTrackerUrl(provider, destination, url);
  if (provider === 'github') {
    const existing = await githubRequest<GithubExistingIssue>(await githubToken(env, ownerId), `/repos/${destination}/issues/${identifier}`);
    if (existing.pull_request || String(existing.number) !== identifier || parseTrackerUrl(provider, destination, existing.html_url) !== identifier) throw new CodingError('The existing GitHub item must be an issue in the selected repository', 409);
    return { url: existing.html_url, externalId: String(existing.number) };
  }
  const integration = await env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'linear'").bind(ownerId).first<{ config: string }>();
  const config = safeParse<LinearConfig>(integration?.config);
  if (!config) throw new CodingError('Connect Linear before reconciling an issue');
  const token = await getLinearAccessToken(env, ownerId, config);
  const response = await fetch('https://api.linear.app/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'query ExistingIssue($id: String!) { issue(id: $id) { id identifier url team { id } } }', variables: { id: identifier } }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new CodingError('Could not inspect the existing Linear issue', 502);
  const data = await readBoundedJson<LinearExistingIssueResponse>(response, 65536);
  const existing = data.data?.issue;
  if (data.errors?.length || !existing || existing.team?.id !== destination || existing.identifier.toLowerCase() !== identifier.toLowerCase() || parseTrackerUrl(provider, destination, existing.url).toLowerCase() !== identifier.toLowerCase()) throw new CodingError('The existing Linear issue must belong to the selected team', 409);
  return { url: existing.url, externalId: existing.id };
}

export async function reconcileIssueLink(env: Env, ownerId: string, issueId: string, provider: IssueLinkProvider, destination: string, url: string): Promise<ReconciledIssueLink> {
  const issue = await getIssueGroup(env.DB, issueId, ownerId);
  if (!issue) throw new CodingError('Issue not found', 404);
  const link = await env.DB.prepare("SELECT issue_id,claim_token FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND state IN ('creating','uncertain')").bind(issueId, provider, destination).first<{ issue_id: string; claim_token: string | null }>();
  if (!link) throw new CodingError('There is no interrupted tracker request to reconcile for this destination', 409);
  const existing = await verifyExistingIssue(env, ownerId, provider, destination, url);
  const lease = await acquireProjectIssueLease(env.DB, issue.project_id, 30_000);
  if (!lease) throw new CodingError('This app is being analyzed or changed. Retry shortly.', 409);
  try {
    const applied = await runIssueMutation(
      env.DB,
      lease,
      "EXISTS (SELECT 1 FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND claim_token = ? AND state IN ('creating','uncertain')) AND EXISTS (SELECT 1 FROM issue_groups g JOIN projects p ON p.id = g.project_id WHERE g.id = ? AND p.owner_id = ?)",
      [link.issue_id, provider, destination, link.claim_token, issue.id, ownerId],
      (fence) => [
        env.DB.prepare(`UPDATE issue_links SET state = 'created',url = ?,external_id = ?,error = NULL,updated_at = ? WHERE issue_id = ? AND provider = ? AND destination = ? AND ${fence.sql}`).bind(existing.url, existing.externalId, new Date().toISOString(), link.issue_id, provider, destination, ...fence.values),
        env.DB.prepare(`UPDATE issue_groups SET status = 'raised',revision = revision + 1 WHERE id = ? AND revision = ? AND status NOT IN ('resolved','dismissed','closed') AND ${fence.sql}`).bind(issue.id, issue.revision, ...fence.values),
        env.DB.prepare(`UPDATE submissions SET status = (SELECT status FROM issue_groups WHERE id = ?),raised_ref = COALESCE(raised_ref, ?) WHERE issue_id = ? AND ${fence.sql}`).bind(issue.id, existing.url, issue.id, ...fence.values)
      ]
    );
    if (!applied) throw new CodingError('The tracker link changed. Refresh before reconciling again.', 409);
    return { ok: true, url: existing.url };
  } finally {
    await releaseProjectIssueLease(env.DB, lease);
  }
}

export async function discardIssueLink(env: Env, ownerId: string, issueId: string, provider: IssueLinkProvider, destination: string): Promise<DiscardedIssueLink> {
  const issue = await getIssueGroup(env.DB, issueId, ownerId);
  if (!issue) throw new CodingError('Issue not found', 404);
  const link = await env.DB.prepare("SELECT claim_token,state,updated_at FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND state IN ('creating','uncertain')").bind(issue.id, provider, destination).first<{ claim_token: string | null; state: string; updated_at: string }>();
  if (!link) throw new CodingError('There is no interrupted tracker request to discard for this destination', 409);
  const staleBefore = new Date(Date.now() - CREATING_GRACE_MS).toISOString();
  if (link.state === 'creating' && link.updated_at > staleBefore) throw new CodingError('The tracker request may still be running. Wait two minutes before marking it as not created.', 409);
  const lease = await acquireProjectIssueLease(env.DB, issue.project_id, 30_000);
  if (!lease) throw new CodingError('This app is being analyzed or changed. Retry shortly.', 409);
  try {
    const applied = await runIssueMutation(
      env.DB,
      lease,
      "EXISTS (SELECT 1 FROM issue_links WHERE issue_id = ? AND provider = ? AND destination = ? AND claim_token IS ? AND (state = 'uncertain' OR (state = 'creating' AND updated_at <= ?))) AND EXISTS (SELECT 1 FROM issue_groups g JOIN projects p ON p.id = g.project_id WHERE g.id = ? AND p.owner_id = ?)",
      [issue.id, provider, destination, link.claim_token, staleBefore, issue.id, ownerId],
      (fence) => [
        env.DB.prepare(`UPDATE issue_links SET state = 'failed',error = ?,updated_at = ? WHERE issue_id = ? AND provider = ? AND destination = ? AND ${fence.sql}`).bind(DISCARDED_LINK_ERROR, new Date().toISOString(), issue.id, provider, destination, ...fence.values)
      ]
    );
    if (!applied) throw new CodingError('The tracker link changed. Refresh before trying again.', 409);
    return { ok: true };
  } finally {
    await releaseProjectIssueLease(env.DB, lease);
  }
}
