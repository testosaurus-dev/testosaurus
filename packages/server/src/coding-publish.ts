import type { Env } from './types';
import { safeCodingPath } from './project-settings';
import { CodingError, CodingGithubError, codingRevision, codingRole, githubRequest, githubToken, loadCodingRun, settleCodingRun } from './coding-common';
import type { CodingRole, CodingRunRow, CodingTestResult } from './coding-common';
import { getRevisionPullRequest } from './coding-revisions';
import type { GithubPullRequest } from './coding-revisions';
import { clean, fenced, neutralize } from './markdown-safety';

export interface CodingFileChange {
  path: string;
  content: string | null;
}

export interface CodingCompletion {
  status: 'completed' | 'failed';
  summary: string;
  files: CodingFileChange[];
  tests: CodingTestResult[];
}

interface GithubTreeEntry {
  path: string;
  mode: string;
  type: string;
  sha: string;
}

interface GithubTreeChange {
  path: string;
  mode: string;
  type: 'blob';
  sha?: null;
  content?: string;
}

interface GithubComparison {
  status: string;
  merge_base_commit?: { sha?: string } | null;
}

const CI_SKIPPED_NOTE = 'CI was skipped for this AI commit ([skip ci]). After reviewing the diff, push a commit to this branch to run your checks.';
const DEPENDENCY_FILE = /^(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|\.npmrc|\.yarnrc|\.yarnrc\.yml|\.pnpmfile\.cjs|bun\.lockb?|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|pipfile|pipfile\.lock|setup\.py|setup\.cfg)$/i;

function pullRequestTitle(distilled: string | null | undefined, summary: string): string {
  const normalize = (value: string) => value.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim();
  try {
    const report = JSON.parse(distilled ?? 'null') as { title?: unknown } | null;
    if (typeof report?.title === 'string') {
      const title = normalize(report.title);
      if (title && title.length <= 200) return `Fix: ${title}`;
    }
  } catch {}
  const firstLine = summary.split(/[\r\n]+/).map(normalize).find(Boolean) ?? '';
  if (firstLine && firstLine.length <= 200) return `Fix: ${firstLine}`;
  const boundary = firstLine.lastIndexOf(' ', 197);
  return boundary > 0 ? `Fix: ${firstLine.slice(0, boundary)}…` : 'Fix: Reported issue';
}

function relatedIssueSection(reference: string | null | undefined): string {
  if (!reference || !(/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/issues\/[1-9]\d*$/.test(reference) || /^https:\/\/linear\.app\/[A-Za-z0-9_-]+\/issue\/[A-Za-z][A-Za-z0-9]*-[1-9]\d*(?:\/[A-Za-z0-9_%~-]+)?$/.test(reference))) return '';
  if (new URL(reference).href !== reference) return '';
  return `

## Related issue

${reference}`;
}

export function validateCodingCompletion(value: unknown, role: CodingRole): CodingCompletion {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CodingError('Invalid completion');
  const raw = value as Record<string, unknown>;
  if (raw.status !== 'completed' && raw.status !== 'failed') throw new CodingError('Invalid completion status');
  if (typeof raw.summary !== 'string' || raw.summary.trim().length < 1 || raw.summary.length > 4000) throw new CodingError('Completion summary is required and must be at most 4000 characters');
  if (!Array.isArray(raw.files) || raw.files.length > 20 || (raw.status === 'completed' && raw.files.length === 0)) throw new CodingError('Proposed changes must include 1 to 20 files');
  let bytes = 0;
  const paths = new Set<string>();
  const files = raw.files.map((value: unknown): CodingFileChange => {
    if (!value || typeof value !== 'object') throw new CodingError('Invalid file change');
    const file = value as Record<string, unknown>;
    if (typeof file.path !== 'string' || !safeCodingPath(file.path) || !role.coding.allowedPaths.some((prefix) => file.path === prefix || (typeof file.path === 'string' && file.path.startsWith(`${prefix}/`)))) throw new CodingError('Changed file is outside the allowed path scope');
    if (role.coding.setupCommand?.trim() && DEPENDENCY_FILE.test(file.path.slice(file.path.lastIndexOf('/') + 1))) throw new CodingError('Dependency files cannot be changed while a setup command runs with network access');
    if (paths.has(file.path)) throw new CodingError('Duplicate changed path');
    paths.add(file.path);
    if (file.content !== null && typeof file.content !== 'string') throw new CodingError('File content must be text or null');
    const size = new TextEncoder().encode(file.content ?? '').byteLength;
    if (size > 65_536 || (typeof file.content === 'string' && file.content.includes('\0'))) throw new CodingError('File exceeds the text size limit');
    bytes += size;
    if (bytes > 262_144) throw new CodingError('Changes exceed the total size limit');
    return { path: file.path, content: file.content };
  });
  if (!Array.isArray(raw.tests) || raw.tests.length > 5) throw new CodingError('Invalid tests');
  const tests = raw.tests.map((value: unknown): CodingTestResult => {
    if (!value || typeof value !== 'object') throw new CodingError('Invalid tests');
    const test = value as Record<string, unknown>;
    if (typeof test.command !== 'string' || !role.coding.testCommands.includes(test.command) || !Number.isInteger(test.exitCode) || typeof test.output !== 'string' || test.output.length > 16_000) throw new CodingError('Invalid tests');
    return { command: test.command, exitCode: Number(test.exitCode), output: test.output };
  });
  if (raw.status === 'completed' && (tests.length !== role.coding.testCommands.length || tests.some((test) => test.exitCode !== 0) || role.coding.testCommands.some((command) => tests.filter((test) => test.command === command).length !== 1))) throw new CodingError('All configured tests must pass before publishing a draft PR');
  return { status: raw.status, summary: raw.summary.trim(), files, tests };
}

async function pathEntry(token: string, repo: string, rootSha: string, path: string, trees: Map<string, GithubTreeEntry[]>, refreshLease: () => Promise<void>): Promise<GithubTreeEntry | null> {
  let treeSha = rootSha;
  const parts = path.split('/');
  for (let i = 0; i < parts.length; i++) {
    let entries = trees.get(treeSha);
    if (!entries) {
      await refreshLease();
      const tree = await githubRequest<{ truncated?: boolean; tree?: GithubTreeEntry[] }>(token, `/repos/${repo}/git/trees/${treeSha}`);
      if (tree.truncated || !Array.isArray(tree.tree)) throw new CodingError('Repository tree is too large to verify', 422);
      entries = tree.tree;
      trees.set(treeSha, entries);
    }
    const entry = entries.find((candidate) => candidate.path === parts[i]);
    if (!entry) return null;
    if (i === parts.length - 1) return entry;
    if (entry.type !== 'tree') throw new CodingError('Cannot change files through a symbolic link or non-directory path', 422);
    treeSha = entry.sha;
  }
  return null;
}

function validationEntry(test: CodingTestResult): string {
  return `${fenced(test.command)}

Exit ${test.exitCode}

${fenced(clean(test.output).slice(-1500))}`;
}

function revisionEvidence(run: CodingRunRow): string {
  const revision = codingRevision(run)!;
  const tests = (run.tests_json ? (JSON.parse(run.tests_json) as CodingTestResult[]) : []).map((test) => validationEntry(test)).join('\n\n');
  return `<!-- testosaurus-revision:${run.id} -->

## Review revision

${fenced(run.summary ?? 'Address review feedback.')}

### Requested changes

${fenced(revision.feedback)}

### Validation

${tests}

AI cost: EUR ${(run.spent_micros / 1_000_000).toFixed(6)} (catalog token cost plus 5%).

${CI_SKIPPED_NOTE}`;
}

function revisionBody(pr: GithubPullRequest, run: CodingRunRow): string {
  const body = pr.body ?? '';
  if (body.includes(`<!-- testosaurus-revision:${run.id} -->`)) return body;
  const updated = `${body}${body ? '\n\n' : ''}${revisionEvidence(run)}`;
  if (updated.length > 65_536) throw new CodingError('The draft PR body has no room for revision evidence', 409);
  return updated;
}

async function recoverRevision(env: Env, run: CodingRunRow): Promise<boolean> {
  if (!run.publication_sha || !/^[a-f0-9]{40}$/.test(run.publication_sha)) return false;
  const token = await githubToken(env, run.owner_id);
  const pr = await getRevisionPullRequest(env, run, token, false);
  if (pr.head.sha !== run.publication_sha) {
    const comparison = await githubRequest<GithubComparison>(token, `/repos/${run.repo}/compare/${run.publication_sha}...${pr.head.sha}`);
    const mergeBase = comparison.merge_base_commit?.sha;
    if (!mergeBase || !/^[a-f0-9]{40}$/.test(mergeBase)) throw new CodingError('GitHub did not confirm the revision commit ancestry', 502);
    if (['behind', 'diverged'].includes(comparison.status) && mergeBase !== run.publication_sha) return false;
    if (!['ahead', 'identical'].includes(comparison.status) || mergeBase !== run.publication_sha) throw new CodingError('GitHub did not confirm the revision commit ancestry', 502);
  }
  let warning: string | null = null;
  if (pr.state === 'open' && pr.draft === true && pr.merged === false) {
    try {
      const body = revisionBody(pr, run);
      if (body !== (pr.body ?? '')) await githubRequest(token, `/repos/${run.repo}/pulls/${pr.number}`, 'PATCH', { body });
    } catch {
      warning = 'The revision commit was published, but its PR evidence could not be updated. Review the tests in the run history.';
    }
  }
  await env.DB.prepare('UPDATE coding_runs SET pull_request_url = ?, error = ? WHERE id = ?').bind(pr.html_url, warning, run.id).run();
  await settleCodingRun(env, run.id, 'completed', warning);
  return true;
}

export async function recoverPublishedCodingRun(env: Env, run: CodingRunRow): Promise<boolean> {
  if (codingRevision(run)) return recoverRevision(env, run);
  const role = codingRole(run);
  const owner = run.repo.split('/')[0];
  const branch = `testosaurus/fix-${run.id}`;
  const prs = await githubRequest<{ html_url?: string }[]>(await githubToken(env, run.owner_id), `/repos/${run.repo}/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}&base=${encodeURIComponent(role.coding.baseBranch)}`);
  if (!prs[0]?.html_url) return false;
  await env.DB.prepare('UPDATE coding_runs SET pull_request_url = ? WHERE id = ?').bind(prs[0].html_url, run.id).run();
  await settleCodingRun(env, run.id, 'completed');
  return true;
}

export async function completeCodingRun(env: Env, id: string, raw: unknown): Promise<CodingRunRow> {
  const run = await loadCodingRun(env, id);
  const role = codingRole(run);
  const result = validateCodingCompletion(raw, role);
  if (run.refunded || run.status === 'canceled') throw new CodingError('Coding run is no longer active', 409);
  if (run.status === 'publishing') {
    if (await recoverPublishedCodingRun(env, run)) return loadCodingRun(env, id);
    throw new CodingError('Draft PR publication is already in progress', 409);
  }
  if (run.inflight_request) throw new CodingError('Wait for the current model request to finish', 409);
  if (result.status === 'failed') {
    const failed = await env.DB.prepare("UPDATE coding_runs SET status = 'failed', token_hash = NULL, summary = ?, tests_json = ? WHERE id = ? AND refunded = 0 AND status IN ('investigating','editing','testing') AND inflight_request IS NULL").bind(result.summary, JSON.stringify(result.tests), id).run();
    if (failed.meta.changes !== 1) throw new CodingError('Coding run was canceled or publication has started', 409);
    await settleCodingRun(env, id, 'failed', result.summary);
    return loadCodingRun(env, id);
  }
  const claim = await env.DB.prepare("UPDATE coding_runs SET status = 'publishing', summary = ?, tests_json = ?, updated_at = ? WHERE id = ? AND refunded = 0 AND status IN ('investigating','editing','testing') AND inflight_request IS NULL AND expires_at > ?").bind(result.summary, JSON.stringify(result.tests), new Date().toISOString(), id, new Date().toISOString()).run();
  if (claim.meta.changes !== 1) throw new CodingError('Coding run was canceled, expired or already publishing', 409);
  const refreshLease = async () => {
    const now = new Date();
    const live = await env.DB.prepare("UPDATE coding_runs SET updated_at = ? WHERE id = ? AND status = 'publishing' AND refunded = 0 AND updated_at > ?").bind(now.toISOString(), id, new Date(now.getTime() - 180_000).toISOString()).run();
    if (live.meta.changes !== 1) throw new CodingError('Draft publication lease expired', 409);
  };
  let revisionWriteUncertain = false;
  try {
    const report = await env.DB.prepare('SELECT distilled,raised_ref FROM submissions WHERE id = ? AND project = ?').bind(run.submission_id, run.project_id).first<{ distilled: string | null; raised_ref: string | null }>();
    const token = await githubToken(env, run.owner_id);
    const base = await githubRequest<{ tree: { sha: string } }>(token, `/repos/${run.repo}/git/commits/${run.base_sha}`);
    const trees = new Map<string, GithubTreeEntry[]>();
    const changes: GithubTreeChange[] = [];
    for (const file of result.files) {
      const original = await pathEntry(token, run.repo, base.tree.sha, file.path, trees, refreshLease);
      if (original && (original.type !== 'blob' || !['100644', '100755'].includes(original.mode))) throw new CodingError('Only regular text files can be changed', 422);
      if (file.content === null && !original) throw new CodingError('Cannot delete a file absent from the base commit', 422);
      changes.push({ path: file.path, mode: original?.mode ?? '100644', type: 'blob', ...(file.content === null ? { sha: null } : { content: file.content }) });
    }
    await refreshLease();
    const tree = await githubRequest<{ sha: string }>(token, `/repos/${run.repo}/git/trees`, 'POST', { base_tree: base.tree.sha, tree: changes });
    if (tree.sha === base.tree.sha) throw new CodingError('The proposed fix does not change any files', 422);
    await refreshLease();
    const commit = await githubRequest<{ sha: string }>(token, `/repos/${run.repo}/git/commits`, 'POST', { message: `Propose fix for Testosaurus report ${run.submission_id}\n\n[skip ci]`, tree: tree.sha, parents: [run.base_sha] });
    if (codingRevision(run)) {
      if (!/^[a-f0-9]{40}$/.test(commit.sha)) throw new CodingError('GitHub returned an invalid revision commit', 502);
      await env.DB.prepare("UPDATE coding_runs SET publication_sha = ? WHERE id = ? AND status = 'publishing' AND refunded = 0").bind(commit.sha, id).run();
      await refreshLease();
      const pr = await getRevisionPullRequest(env, run, token);
      if (pr.head.sha !== run.base_sha) throw new CodingError('The draft PR head changed while the revision was running', 409);
      revisionBody(pr, await loadCodingRun(env, id));
      await refreshLease();
      const attempted = await env.DB.prepare("UPDATE coding_runs SET publication_attempted = 1 WHERE id = ? AND status = 'publishing' AND refunded = 0").bind(id).run();
      if (attempted.meta.changes !== 1) throw new CodingError('Draft publication lease expired', 409);
      revisionWriteUncertain = true;
      try {
        await githubRequest(token, `/repos/${run.repo}/git/refs/heads/${pr.head.ref.split('/').map(encodeURIComponent).join('/')}`, 'PATCH', { sha: commit.sha, force: false });
      } catch (error) {
        if (error instanceof CodingGithubError && [400, 401, 403, 404, 409, 422, 429].includes(error.upstreamStatus)) revisionWriteUncertain = false;
        throw error;
      }
      if (!(await recoverPublishedCodingRun(env, await loadCodingRun(env, id)))) throw new CodingError('GitHub did not confirm the revision commit on the draft PR', 502);
      return loadCodingRun(env, id);
    }
    const branch = `testosaurus/fix-${run.id}`;
    await refreshLease();
    await githubRequest(token, `/repos/${run.repo}/git/refs`, 'POST', { ref: `refs/heads/${branch}`, sha: commit.sha });
    const tests = result.tests.map((test) => validationEntry(test)).join('\n\n');
    const reportUrl = `${env.APP_BASE_URL}/dashboard/?id=${encodeURIComponent(run.submission_id)}`;
    const body = `${neutralize(clean(result.summary))}

## Validation

${tests}

## Original report

${reportUrl}${relatedIssueSection(report?.raised_ref)}

AI-proposed change using ${role.model}. Review the diff and test evidence before merging. AI cost: EUR ${(run.spent_micros / 1_000_000).toFixed(6)} (catalog token cost plus 5%).

${CI_SKIPPED_NOTE}`;
    await refreshLease();
    const pr = await githubRequest<{ html_url?: string; draft?: boolean }>(token, `/repos/${run.repo}/pulls`, 'POST', { title: pullRequestTitle(report?.distilled, result.summary), body, head: branch, base: role.coding.baseBranch, draft: true });
    if (!pr.html_url || pr.draft !== true) throw new CodingError('GitHub did not confirm a draft pull request', 502);
    await env.DB.prepare('UPDATE coding_runs SET pull_request_url = ? WHERE id = ?').bind(pr.html_url, id).run();
    await settleCodingRun(env, id, 'completed');
  } catch (error) {
    try {
      if (await recoverPublishedCodingRun(env, await loadCodingRun(env, id))) return loadCodingRun(env, id);
    } catch {}
    if (revisionWriteUncertain) {
      await env.DB.prepare("UPDATE coding_runs SET error = ? WHERE id = ? AND status = 'publishing' AND refunded = 0").bind('Awaiting GitHub confirmation of the revision commit. The run will reconcile automatically; do not start a duplicate revision.', id).run();
      throw error;
    }
    await settleCodingRun(env, id, 'failed', error instanceof Error ? error.message : 'Draft PR publication failed');
    throw error;
  }
  return loadCodingRun(env, id);
}
