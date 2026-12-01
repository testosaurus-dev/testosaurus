import type { Env } from './types';
import { CLAIM_REJECTED_PREFIX, CODING_RUN_CLAIMED_DURATION_MS, CODING_WORKFLOW, CodingError, codingGuidance, codingRevision, codingRole, githubRequest, githubToken, loadCodingRun, readBoundedJson, sha256 } from './coding-common';
import type { CodingRunRow } from './coding-common';
import { codingIssueEvidence } from './issue-workflows';

interface GithubOidcHeader {
  alg?: string;
  kid?: string;
}

interface GithubOidcClaims {
  iss: string;
  aud: string;
  exp: number;
  nbf: number;
  run_id: string;
  repository: string;
  repository_id: string;
  sha: string;
  event_name: string;
  ref: string;
  workflow_ref: string;
}

interface GithubJwks {
  keys: (JsonWebKey & { kid?: string })[];
}

interface GithubWorkflowRun {
  display_title: string;
  head_sha: string;
  event: string;
  repository: { id: number; full_name: string };
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (char) => char.charCodeAt(0));
}

async function verifyGithubOidc(token: string, audience: string): Promise<GithubOidcClaims> {
  try {
    if (token.length > 16_384) throw new Error('Too large');
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid JWT');
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as GithubOidcHeader;
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as GithubOidcClaims;
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== 'RS256' || !header.kid || claims.iss !== 'https://token.actions.githubusercontent.com' || claims.aud !== audience || !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.nbf) || claims.nbf > now + 30) throw new Error('Invalid claims');
    const response = await fetch('https://token.actions.githubusercontent.com/.well-known/jwks', { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('Unavailable keys');
    const jwks = await readBoundedJson<GithubJwks>(response, 65_536);
    const jwk = jwks.keys.find((key) => key.kid === header.kid && key.kty === 'RSA');
    if (!jwk) throw new Error('Missing key');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decodeBase64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!valid) throw new Error('Invalid signature');
    return claims;
  } catch {
    throw new CodingError('Invalid GitHub Actions identity token', 401);
  }
}

export async function claimCodingRun(env: Env, id: string, identityToken: string, githubRunId: string) {
  if (!env.APP_BASE_URL) throw new CodingError('APP_BASE_URL is not configured', 503);
  const run = await loadCodingRun(env, id);
  const role = codingRole(run);
  const revision = codingRevision(run);
  const guidance = codingGuidance(run);
  const executionBranch = revision?.headRef ?? role.coding.baseBranch;
  if (run.status !== 'queued' || run.token_hash || Date.parse(run.expires_at) <= Date.now()) throw new CodingError('Coding run is no longer claimable', 409);
  const identity = await verifyGithubOidc(identityToken, new URL(env.APP_BASE_URL).origin);
  if (identity.repository.toLowerCase() !== run.repo.toLowerCase()) throw new CodingError('GitHub workflow does not match this coding run', 403);
  const reject = async (reason: string): Promise<never> => {
    await env.DB.prepare("UPDATE coding_runs SET error = ? WHERE id = ? AND status = 'queued'").bind(`${CLAIM_REJECTED_PREFIX}${reason}`, id).run();
    throw new CodingError('GitHub workflow does not match this coding run', 403);
  };
  const executionRef = `refs/heads/${executionBranch}`;
  if (!/^\d+$/.test(githubRunId) || identity.run_id !== githubRunId) return reject('the GitHub run id does not match the dispatched run');
  if (identity.sha !== run.base_sha) return reject('the workflow ran on a different commit than this run authorized');
  if (identity.event_name !== 'workflow_dispatch') return reject('the workflow was not started by a dispatch');
  if (identity.ref !== executionRef) return reject(`the workflow ran on ${identity.ref} instead of ${executionRef}`);
  if (identity.workflow_ref !== `${identity.repository}/.github/workflows/${CODING_WORKFLOW}@${executionRef}`) return reject('the workflow file is not the installed Testosaurus workflow on the execution branch');
  const workflowRun = await githubRequest<GithubWorkflowRun>(await githubToken(env, run.owner_id), `/repos/${run.repo}/actions/runs/${githubRunId}`);
  if (workflowRun.display_title !== `Testosaurus fix ${run.id}` || workflowRun.head_sha !== run.base_sha || workflowRun.event !== 'workflow_dispatch' || workflowRun.repository.full_name.toLowerCase() !== run.repo.toLowerCase() || String(workflowRun.repository.id) !== identity.repository_id) return reject('the workflow run reported by GitHub does not match this report');
  const report = await codingIssueEvidence(env, run);
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const claimedAt = Date.now();
  const result = await env.DB.prepare("UPDATE coding_runs SET token_hash = ?, github_run_id = ?, status = 'investigating', error = NULL, updated_at = ?, expires_at = ? WHERE id = ? AND status = 'queued' AND token_hash IS NULL AND expires_at > ?").bind(await sha256(token), githubRunId, new Date(claimedAt).toISOString(), new Date(claimedAt + CODING_RUN_CLAIMED_DURATION_MS).toISOString(), id, new Date(claimedAt).toISOString()).run();
  if (result.meta.changes !== 1) throw new CodingError('Coding run was claimed or canceled', 409);
  return {
    token,
    run: {
      id: run.id,
      repo: run.repo,
      baseBranch: role.coding.baseBranch,
      baseSha: run.base_sha,
      model: role.model,
      instructions: role.instructions ?? '',
      allowedPaths: role.coding.allowedPaths,
      testCommands: role.coding.testCommands,
      setupCommand: role.coding.setupCommand,
      maxRunMicros: run.max_run_micros,
      report,
      guidance,
      ...(revision ? { revision: { sourceRunId: revision.sourceRunId, rootRunId: revision.rootRunId, pullRequestNumber: revision.pullRequestNumber, headRef: revision.headRef, feedback: revision.feedback } } : {})
    }
  };
}

export async function authorizeCodingRun(env: Env, id: string, token: string): Promise<CodingRunRow> {
  const run = await loadCodingRun(env, id);
  if (!token || token.length > 256 || !run.token_hash || (await sha256(token)) !== run.token_hash) throw new CodingError('Invalid coding run token', 401);
  if (run.refunded || !['investigating', 'editing', 'testing', 'publishing'].includes(run.status) || Date.parse(run.expires_at) <= Date.now()) throw new CodingError('Coding run is no longer active', 409);
  return run;
}
