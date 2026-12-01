import { Hono } from 'hono';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Auth } from './auth';
import type { Env, SessionVars } from './types';
import { requireOwner, sessionGuard } from './dashboard';
import { findIntegrationConfig } from './db/integrations';
import { decryptSecret, safeParse } from './integrations-shared';
import type { GithubConfig } from './integrations-shared';
import { CODING_RUNNER_PATH, CODING_RUNNER_SHA256 } from './coding-runner-version';

type WorkflowApp = { Bindings: Env; Variables: SessionVars };

export type CodingWorkflowStatus = 'missing' | 'different' | 'outdated' | 'installed';

export interface CodingWorkflowState {
  repository: string;
  defaultBranch: string;
  branch: string;
  path: string;
  status: CodingWorkflowStatus;
  workflow: string;
  htmlUrl: string;
}

export interface GithubContentFile {
  type?: string;
  encoding?: string;
  content?: string;
  size?: number;
  sha?: string;
}

interface GithubRepository {
  default_branch?: string;
  permissions?: { push?: boolean };
}

export const CODING_WORKFLOW_PATH = '.github/workflows/testosaurus-fix.yml';

const CHECKOUT_V6_1_0 = 'actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803';

function workflowOrigin(appBaseUrl: string): string {
  const base = new URL(appBaseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw new Error('APP_BASE_URL must be an HTTPS origin');
  return base.origin;
}

function renderWorkflowV1(origin: string): string {
  return `name: Testosaurus fix
run-name: Testosaurus fix \${{ inputs.run_id }}
on:
  workflow_dispatch:
    inputs:
      run_id:
        description: Testosaurus coding run
        required: true
        type: string
permissions:
  contents: read
  id-token: write
concurrency:
  group: testosaurus-fix-\${{ inputs.run_id }}
  cancel-in-progress: false
jobs:
  fix:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262
        with:
          persist-credentials: false
      - name: Run Testosaurus
        env:
          TESTOSAURUS_URL: ${JSON.stringify(origin)}
          TESTOSAURUS_RUN_ID: \${{ inputs.run_id }}
        run: |
          curl --fail --silent --show-error --proto '=https' --tlsv1.2 "$TESTOSAURUS_URL/coding-runner.mjs" -o "$RUNNER_TEMP/testosaurus-coding-runner.mjs"
          node "$RUNNER_TEMP/testosaurus-coding-runner.mjs"
`;
}

function renderWorkflowV2(origin: string): string {
  return `name: Testosaurus fix
run-name: Testosaurus fix \${{ inputs.run_id }}
on:
  workflow_dispatch:
    inputs:
      run_id:
        description: Testosaurus coding run
        required: true
        type: string
permissions:
  contents: read
  id-token: write
concurrency:
  group: testosaurus-fix-\${{ inputs.run_id }}
  cancel-in-progress: false
jobs:
  fix:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: ${CHECKOUT_V6_1_0}
        with:
          persist-credentials: false
      - name: Run Testosaurus
        env:
          TESTOSAURUS_URL: ${JSON.stringify(origin)}
          TESTOSAURUS_RUN_ID: \${{ inputs.run_id }}
        run: |
          curl --fail --silent --show-error --proto '=https' --tlsv1.2 "$TESTOSAURUS_URL${CODING_RUNNER_PATH}" -o "$RUNNER_TEMP/testosaurus-coding-runner.mjs"
          echo "${CODING_RUNNER_SHA256}  $RUNNER_TEMP/testosaurus-coding-runner.mjs" | sha256sum -c -
          node "$RUNNER_TEMP/testosaurus-coding-runner.mjs"
`;
}

const CODING_WORKFLOW_TEMPLATES: ((origin: string) => string)[] = [renderWorkflowV1, renderWorkflowV2];

function knownCodingWorkflows(appBaseUrl: string): string[] {
  const origin = workflowOrigin(appBaseUrl);
  return CODING_WORKFLOW_TEMPLATES.map((render) => render(origin));
}

export function codingWorkflowTemplate(appBaseUrl: string): string {
  return knownCodingWorkflows(appBaseUrl).at(-1)!;
}

export function isKnownCodingWorkflow(appBaseUrl: string, content: string): boolean {
  return knownCodingWorkflows(appBaseUrl).includes(content);
}

const WORKFLOW_SCOPE_CODE = 'github_workflow_scope';

export class WorkflowError extends Error {
  constructor(message: string, readonly status: ContentfulStatusCode, readonly state?: CodingWorkflowState, readonly code?: string, readonly reconnectUrl?: string) {
    super(message);
  }
}

async function githubRequest(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'Testosaurus', 'x-github-api-version': '2022-11-28' },
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000)
  });
  if (response.status >= 300 && response.status < 400) throw new WorkflowError('GitHub redirected the request. Reconnect the repository and retry.', 502);
  if (response.status === 401 || response.status === 403) throw new WorkflowError('Reconnect GitHub with repository and workflow access, then retry.', 403);
  return response;
}

async function workflowState(env: Env, ownerId: string, projectId: string, branch?: string): Promise<{ state: CodingWorkflowState; token: string; sha: string | undefined; scopes: string[] }> {
  const project = await env.DB.prepare('SELECT github_repo FROM projects WHERE id = ? AND owner_id = ?').bind(projectId, ownerId).first<{ github_repo: string | null }>();
  if (!project) throw new WorkflowError('App not found', 404);
  const repository = project.github_repo ?? '';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new WorkflowError('Connect a GitHub repository to this app first.', 409);
  const row = await findIntegrationConfig(env.DB, ownerId, 'github');
  const config = safeParse<GithubConfig>(row?.config);
  if (!config?.tokenEnc) throw new WorkflowError('Connect GitHub before installing the coding workflow.', 409);
  if (!env.APP_BASE_URL) throw new WorkflowError('APP_BASE_URL is not configured', 503);
  let workflow: string;
  try {
    workflow = codingWorkflowTemplate(env.APP_BASE_URL);
  } catch {
    throw new WorkflowError('APP_BASE_URL must be an HTTPS origin', 503);
  }
  const token = await decryptSecret(config.tokenEnc, env);
  const repoResponse = await githubRequest(token, `/repos/${repository}`);
  if (!repoResponse.ok) throw new WorkflowError('Could not read the GitHub repository', 502);
  const repo = await repoResponse.json<GithubRepository>();
  if (!repo.default_branch) throw new WorkflowError('Repository has no default branch', 409);
  if (repo.permissions?.push === false) throw new WorkflowError('GitHub write access is required to install the workflow.', 403);
  const inspectedBranch = branch ?? repo.default_branch;
  const existingResponse = await githubRequest(token, `/repos/${repository}/contents/${CODING_WORKFLOW_PATH}?ref=${encodeURIComponent(inspectedBranch)}`);
  let status: CodingWorkflowStatus = 'missing';
  let sha: string | undefined;
  if (existingResponse.ok) {
    const existing = await existingResponse.json<GithubContentFile>();
    if (existing.type !== 'file' || existing.encoding !== 'base64' || typeof existing.content !== 'string' || (existing.size ?? 0) > 64 * 1024) status = 'different';
    else {
      const content = atob(existing.content.replace(/\s/g, ''));
      sha = existing.sha;
      status = content === workflow ? 'installed' : isKnownCodingWorkflow(env.APP_BASE_URL, content) ? 'outdated' : 'different';
    }
  } else if (existingResponse.status !== 404) throw new WorkflowError('Could not read the existing GitHub workflow', 502);
  return { sha, state: { repository, defaultBranch: repo.default_branch, branch: inspectedBranch, path: CODING_WORKFLOW_PATH, status, workflow, htmlUrl: `https://github.com/${repository}/blob/${encodeURIComponent(inspectedBranch)}/${CODING_WORKFLOW_PATH}` }, token, scopes: config.scopes ?? [] };
}

async function preview(c: Context<WorkflowApp>) {
  try {
    return c.json(await getCodingWorkflow(c.env, c.get('workspaceId'), c.req.param('id') ?? ''));
  } catch (error) {
    return c.json({ error: error instanceof WorkflowError ? error.message : 'Could not inspect coding workflow' }, error instanceof WorkflowError ? error.status : 502);
  }
}

export async function getCodingWorkflow(env: Env, ownerId: string, projectId: string, branch?: string): Promise<CodingWorkflowState> {
  return (await workflowState(env, ownerId, projectId, branch)).state;
}

export async function installCodingWorkflow(env: Env, ownerId: string, projectId: string): Promise<{ state: CodingWorkflowState; created: boolean }> {
  const { state, token, sha, scopes } = await workflowState(env, ownerId, projectId);
  if (state.status === 'different') throw new WorkflowError('An existing workflow differs. Review it in GitHub; Testosaurus will not overwrite it.', 409, state);
  if (state.status === 'installed') return { state, created: false };
  if (!scopes.includes('workflow')) {
    const reconnectUrl = `${env.APP_BASE_URL}/api/integrations/github/connect?coding=1`;
    throw new WorkflowError(`GitHub was connected without the workflow permission, which installing the coding workflow needs. Reconnect GitHub to allow workflow install: ${reconnectUrl}`, 409, state, WORKFLOW_SCOPE_CODE, reconnectUrl);
  }
  if (state.status === 'outdated' && !sha) throw new WorkflowError('GitHub did not return the existing workflow revision. Retry.', 502, state);
  const update = state.status === 'outdated';
  const saved = await githubRequest(token, `/repos/${state.repository}/contents/${CODING_WORKFLOW_PATH}`, { method: 'PUT', body: JSON.stringify({ message: update ? 'Update Testosaurus coding workflow' : 'Add Testosaurus coding workflow', content: btoa(state.workflow), branch: state.defaultBranch, ...(update ? { sha } : {}) }) });
  if (saved.status === 409 || saved.status === 422) throw new WorkflowError('The repository changed or its branch rules prevented installation. Review GitHub and retry.', 409);
  if (!saved.ok) throw new WorkflowError('Could not install the GitHub workflow', 502);
  return { state: { ...state, status: 'installed' }, created: !update };
}

async function install(c: Context<WorkflowApp>) {
  try {
    const body: unknown = await c.req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length) throw new WorkflowError('Installation accepts an empty object after reviewing the workflow.', 400);
    const result = await installCodingWorkflow(c.env, c.get('workspaceId'), c.req.param('id') ?? '');
    return c.json(result.state, result.created ? 201 : 200);
  } catch (error) {
    return c.json({ ...(error instanceof WorkflowError ? error.state : undefined), ...(error instanceof WorkflowError && error.code ? { code: error.code, reconnectUrl: error.reconnectUrl } : {}), error: error instanceof WorkflowError ? error.message : 'Could not install coding workflow' }, error instanceof WorkflowError ? error.status : 502);
  }
}

export function codingWorkflowRouter(auth?: Auth): Hono<WorkflowApp> {
  const router = new Hono<WorkflowApp>();
  router.use('/projects/:id/coding-workflow', sessionGuard(auth), requireOwner);
  router.get('/projects/:id/coding-workflow', preview);
  router.post('/projects/:id/coding-workflow', install);
  return router;
}
