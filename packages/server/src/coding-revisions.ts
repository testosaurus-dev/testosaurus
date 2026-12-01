import type { Env } from './types';
import { CodingError, CodingGithubError, codingRevision, codingRole, githubRequest, githubToken, loadCodingRun, parseExpectedGuidanceIssueId, parseExpectedGuidanceRevision } from './coding-common';
import type { CodingRevision, CodingRunRow } from './coding-common';
import { codingRunTarget, reserveCodingRun } from './coding-runs';
import { CODING_WORKFLOW_PATH, isKnownCodingWorkflow } from './coding-workflow';
import type { GithubContentFile } from './coding-workflow';

interface GithubPullRequestRef {
  ref: string;
  sha: string;
  repo: { full_name: string } | null;
}

export interface GithubPullRequest {
  number: number;
  html_url: string;
  state: string;
  draft?: boolean;
  merged?: boolean;
  body?: string | null;
  head: GithubPullRequestRef;
  base: GithubPullRequestRef;
}

export interface CodingRevisionPreview {
  runId: string;
  pullRequestUrl: string;
  headSha: string;
  roleSlug: string;
  maxRunMicros: number;
}

async function revisionLineage(env: Env, source: CodingRunRow): Promise<{ root: CodingRunRow; number: number; headRef: string }> {
  const revision = codingRevision(source);
  const root = revision ? await loadCodingRun(env, revision.rootRunId) : source;
  if (revision) {
    const predecessor = await loadCodingRun(env, revision.sourceRunId);
    if (predecessor.owner_id !== source.owner_id || predecessor.project_id !== source.project_id || predecessor.submission_id !== source.submission_id || predecessor.role_slug !== source.role_slug || predecessor.repo !== source.repo || predecessor.status !== 'completed' || predecessor.refunded !== 1 || predecessor.pull_request_url !== source.pull_request_url || (codingRevision(predecessor)?.rootRunId ?? predecessor.id) !== root.id) throw new CodingError('The revision does not match its source proposal', 409);
  }
  if (root.owner_id !== source.owner_id || root.project_id !== source.project_id || root.submission_id !== source.submission_id || root.role_slug !== source.role_slug || root.repo !== source.repo || root.status !== 'completed' || root.refunded !== 1 || root.revision_json || root.pull_request_url !== source.pull_request_url || codingRole(root).coding.baseBranch !== codingRole(source).coding.baseBranch) throw new CodingError('The draft PR does not match its original proposal', 409);
  const prefix = `https://github.com/${source.repo}/pull/`;
  const suffix = source.pull_request_url?.startsWith(prefix) ? source.pull_request_url.slice(prefix.length) : '';
  const number = /^[1-9]\d*$/.test(suffix) ? Number(suffix) : 0;
  if (!Number.isSafeInteger(number) || number < 1 || (revision && revision.pullRequestNumber !== number)) throw new CodingError('The source run has no valid Testosaurus draft PR', 409);
  return { root, number, headRef: `testosaurus/fix-${root.id}` };
}

export async function getRevisionPullRequest(env: Env, run: CodingRunRow, token: string, requireDraft = true): Promise<GithubPullRequest> {
  const { number, headRef } = await revisionLineage(env, run);
  const pr = await githubRequest<GithubPullRequest>(token, `/repos/${run.repo}/pulls/${number}`);
  if (pr.number !== number || pr.html_url !== run.pull_request_url || pr.head?.repo?.full_name !== run.repo || pr.base?.repo?.full_name !== run.repo || pr.head.ref !== headRef || pr.base.ref !== codingRole(run).coding.baseBranch || !/^[a-f0-9]{40}$/.test(pr.head.sha)) throw new CodingError('The pull request no longer matches the original Testosaurus proposal', 409);
  if (requireDraft && (pr.state !== 'open' || pr.draft !== true || pr.merged !== false)) throw new CodingError('Only an open, unmerged draft pull request can be revised', 409);
  return pr;
}

async function inspectRevision(env: Env, ownerId: string, runId: string) {
  const source = await loadCodingRun(env, runId);
  if (source.owner_id !== ownerId) throw new CodingError('Coding run not found', 404);
  if (source.status !== 'completed' || source.refunded !== 1 || source.inflight_request) throw new CodingError('Only a completed and settled proposal can be revised', 409);
  const { target, role, repo } = await codingRunTarget(env, ownerId, source.submission_id, source.role_slug);
  if (target.id !== source.project_id || repo !== source.repo || role.coding.baseBranch !== codingRole(source).coding.baseBranch) throw new CodingError('The app’s repository or role destination changed after this proposal', 409);
  const token = await githubToken(env, ownerId);
  const pr = await getRevisionPullRequest(env, source, token);
  return { source, target, role, repo, token, pr };
}

export async function getCodingRevision(env: Env, ownerId: string, runId: string): Promise<CodingRevisionPreview> {
  const { source, role, pr } = await inspectRevision(env, ownerId, runId);
  return { runId: source.id, pullRequestUrl: pr.html_url, headSha: pr.head.sha, roleSlug: role.slug, maxRunMicros: role.coding.maxRunMicros };
}

export async function createCodingRevision(env: Env, ownerId: string, runId: string, expectedHeadSha: string, feedback: string, expectedGuidanceRevision?: number, expectedGuidanceIssueId?: string): Promise<CodingRunRow> {
  parseExpectedGuidanceRevision(expectedGuidanceRevision);
  parseExpectedGuidanceIssueId(expectedGuidanceIssueId);
  if (typeof feedback !== 'string' || !feedback.trim() || feedback.trim().length > 4000) throw new CodingError('Review feedback must contain 1 to 4000 characters');
  if (!/^[a-f0-9]{40}$/.test(expectedHeadSha)) throw new CodingError('expectedHeadSha must be the inspected 40-character commit SHA');
  const { source, target, role, repo, token, pr } = await inspectRevision(env, ownerId, runId);
  if (pr.head.sha !== expectedHeadSha) throw new CodingError('The draft PR head changed; inspect it again before revising', 409);
  let workflow: GithubContentFile;
  try {
    workflow = await githubRequest<GithubContentFile>(token, `/repos/${repo}/contents/${CODING_WORKFLOW_PATH}?ref=${expectedHeadSha}`);
  } catch (error) {
    if (error instanceof CodingGithubError && error.upstreamStatus === 404) throw new CodingError('The trusted coding workflow is missing from this draft PR head', 409);
    throw error;
  }
  let exactWorkflow = false;
  try {
    exactWorkflow = workflow.type === 'file' && workflow.encoding === 'base64' && typeof workflow.content === 'string' && (workflow.size ?? 0) <= 65_536 && isKnownCodingWorkflow(env.APP_BASE_URL ?? '', atob(workflow.content.replace(/\s/g, '')));
  } catch {}
  if (!exactWorkflow) throw new CodingError('The coding workflow at this draft PR head differs from the trusted Testosaurus workflow', 409);
  const revision: CodingRevision = { sourceRunId: source.id, rootRunId: codingRevision(source)?.rootRunId ?? source.id, pullRequestNumber: pr.number, headRef: pr.head.ref, feedback: feedback.trim() };
  return reserveCodingRun(env, { ownerId, projectId: target.id, submissionId: source.submission_id, role, repo, baseSha: expectedHeadSha, dispatchRef: pr.head.ref, token, revision, pullRequestUrl: pr.html_url, expectedGuidanceRevision, expectedGuidanceIssueId });
}
