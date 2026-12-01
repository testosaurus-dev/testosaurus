import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createTestD1, seedUser } from './test-env';
import { createManagementKey } from './db/management-keys';
import { createApp } from './index';
import { encryptSecret } from './integrations-shared';
import { createCodingRevision } from './coding-revisions';
import { CODING_RUNNER_PATH, CODING_RUNNER_SHA256 } from './coding-runner-version';
import { codingWorkflowRouter, codingWorkflowTemplate, getCodingWorkflow, installCodingWorkflow, isKnownCodingWorkflow } from './coding-workflow';
import type { CodingRole } from './coding-common';
import type { Env } from './types';

const ORIGIN = 'https://testosaurus.dev';
const WORKFLOW_PATH = '/repos/owner/repo/contents/.github/workflows/testosaurus-fix.yml';
const HEAD_SHA = 'd'.repeat(40);
const V1_WORKFLOW = `name: Testosaurus fix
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
          TESTOSAURUS_URL: "https://testosaurus.dev"
          TESTOSAURUS_RUN_ID: \${{ inputs.run_id }}
        run: |
          curl --fail --silent --show-error --proto '=https' --tlsv1.2 "$TESTOSAURUS_URL/coding-runner.mjs" -o "$RUNNER_TEMP/testosaurus-coding-runner.mjs"
          node "$RUNNER_TEMP/testosaurus-coding-runner.mjs"
`;

const role = {
  slug: 'fixer',
  label: 'Fixer',
  model: 'alibaba/qwen-3-14b',
  kind: 'coding',
  coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 }
} as CodingRole;

async function sha256Hex(bytes: Uint8Array | string): Promise<string> {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : new Uint8Array(bytes);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fileUrl(relative: string): string {
  return fileURLToPath(new URL(relative, import.meta.url));
}

const v2Workflow = codingWorkflowTemplate(ORIGIN);

describe('workflow templates', () => {
  it('recognises v1 exactly as it was issued and offers a different, current template', () => {
    expect(isKnownCodingWorkflow(ORIGIN, V1_WORKFLOW)).toBe(true);
    expect(isKnownCodingWorkflow(ORIGIN, v2Workflow)).toBe(true);
    expect(v2Workflow).not.toBe(V1_WORKFLOW);
  });

  it('keeps v2 frozen once issued', async () => {
    expect(await sha256Hex(v2Workflow)).toBe('bc03d5fe447ded75317825bf5b8c83f5a5a2d0b245c14973b40e96134d38b09f');
  });

  it('v2 downloads the content-addressed runner and verifies its checksum before running node', () => {
    const runner = `$TESTOSAURUS_URL${CODING_RUNNER_PATH}`;
    expect(CODING_RUNNER_PATH).toBe(`/coding-runner/${CODING_RUNNER_SHA256.slice(0, 12)}.mjs`);
    expect(v2Workflow).toContain(runner);
    expect(v2Workflow).toContain(`echo "${CODING_RUNNER_SHA256}  $RUNNER_TEMP/testosaurus-coding-runner.mjs" | sha256sum -c -`);
    expect(v2Workflow.indexOf('sha256sum -c -')).toBeGreaterThan(v2Workflow.indexOf(runner));
    expect(v2Workflow.indexOf('sha256sum -c -')).toBeLessThan(v2Workflow.indexOf('node "$RUNNER_TEMP'));
  });

  it('v2 pins actions/checkout to a full commit SHA', () => {
    expect(v2Workflow).toMatch(/uses: actions\/checkout@[0-9a-f]{40}\n/);
    expect(v2Workflow).not.toContain('11d5960a326750d5838078e36cf38b85af677262');
  });

  it('the published runner file hashes to the constant', async () => {
    const bytes = await readFile(fileUrl(`../public${CODING_RUNNER_PATH}`));
    expect(await sha256Hex(bytes)).toBe(CODING_RUNNER_SHA256);
  });

  it('serves the content-addressed runner as immutable', async () => {
    const headers = await readFile(fileUrl('../public/_headers'), 'utf8');
    expect(headers).toMatch(/^\/coding-runner\/\*\n {2}Cache-Control: public, max-age=31536000, immutable$/m);
  });

  it('the dogfood workflow equals the current template', async () => {
    expect(await readFile(fileUrl('../../../.github/workflows/testosaurus-fix.yml'), 'utf8')).toBe(codingWorkflowTemplate(ORIGIN));
  });

  it('recognises every issued template and nothing else', () => {
    expect(isKnownCodingWorkflow(ORIGIN, V1_WORKFLOW)).toBe(true);
    expect(isKnownCodingWorkflow(ORIGIN, v2Workflow)).toBe(true);
    expect(isKnownCodingWorkflow(ORIGIN, `${v2Workflow}# edited\n`)).toBe(false);
    expect(isKnownCodingWorkflow('https://staging.example.com', v2Workflow)).toBe(false);
  });

  it('rejects an app base URL that is not an HTTPS origin', () => {
    expect(() => codingWorkflowTemplate('http://testosaurus.dev')).toThrow(/HTTPS origin/);
    expect(() => codingWorkflowTemplate('https://testosaurus.dev/path')).toThrow(/HTTPS origin/);
  });
});

interface Harness {
  db: D1Database;
  env: Env;
  ownerId: string;
  puts: { body: Record<string, unknown> }[];
  setFile: (content: string | null) => void;
}

let harness: Harness;
let remoteFile: string | null;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status });
}

beforeEach(async () => {
  const db = await createTestD1();
  const env = { DB: db, AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop', APP_BASE_URL: ORIGIN, LLM_GATEWAY_KEY: 'gateway-key' } as unknown as Env;
  const ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo, domains, ai_settings) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('project-1', ownerId, 'Project', now, 'owner/repo', 'shop.example.com', JSON.stringify({ roles: [role] })).run();
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(ownerId, 'github', JSON.stringify({ tokenEnc: await encryptSecret('gh-token', env), scopes: ['repo', 'workflow'] }), now).run();
  const puts: Harness['puts'] = [];
  remoteFile = null;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    if (url.pathname === '/repos/owner/repo') return json({ default_branch: 'main', permissions: { push: true } });
    if (url.pathname === WORKFLOW_PATH && method === 'PUT') {
      puts.push({ body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return json({ content: { sha: 'new-sha' } });
    }
    if (url.pathname === WORKFLOW_PATH) {
      if (remoteFile === null) return json({ message: 'Not Found' }, 404);
      return json({ type: 'file', encoding: 'base64', content: btoa(remoteFile), size: remoteFile.length, sha: 'existing-sha' });
    }
    if (url.pathname === '/repos/owner/repo/pulls/7') {
      return json({ number: 7, html_url: 'https://github.com/owner/repo/pull/7', state: 'open', draft: true, merged: false, body: '', head: { ref: 'testosaurus/fix-source', sha: HEAD_SHA, repo: { full_name: 'owner/repo' } }, base: { ref: 'main', repo: { full_name: 'owner/repo' } } });
    }
    throw new Error(`unexpected fetch ${method} ${url.href}`);
  }));
  harness = { db, env, ownerId, puts, setFile: (content) => { remoteFile = content; } };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('workflow status', () => {
  it('reports a missing file', async () => {
    expect((await getCodingWorkflow(harness.env, harness.ownerId, 'project-1')).status).toBe('missing');
  });

  it('reports a v1 file as outdated', async () => {
    harness.setFile(V1_WORKFLOW);
    expect((await getCodingWorkflow(harness.env, harness.ownerId, 'project-1')).status).toBe('outdated');
  });

  it('reports a v2 file as installed', async () => {
    harness.setFile(v2Workflow);
    expect((await getCodingWorkflow(harness.env, harness.ownerId, 'project-1')).status).toBe('installed');
  });

  it('reports a hand-edited file as different', async () => {
    harness.setFile(`${V1_WORKFLOW}      - run: echo extra\n`);
    expect((await getCodingWorkflow(harness.env, harness.ownerId, 'project-1')).status).toBe('different');
  });
});

describe('installCodingWorkflow', () => {
  it('creates a missing file without a sha', async () => {
    const result = await installCodingWorkflow(harness.env, harness.ownerId, 'project-1');
    expect(result.created).toBe(true);
    expect(harness.puts).toHaveLength(1);
    expect(harness.puts[0].body).not.toHaveProperty('sha');
    expect(harness.puts[0].body).toMatchObject({ message: 'Add Testosaurus coding workflow', branch: 'main' });
    expect(atob(String(harness.puts[0].body.content))).toBe(v2Workflow);
  });

  it('overwrites v1 with v2 and sends the existing file sha', async () => {
    harness.setFile(V1_WORKFLOW);
    const result = await installCodingWorkflow(harness.env, harness.ownerId, 'project-1');
    expect(result.created).toBe(false);
    expect(result.state.status).toBe('installed');
    expect(harness.puts).toHaveLength(1);
    expect(harness.puts[0].body).toMatchObject({ sha: 'existing-sha', branch: 'main', message: 'Update Testosaurus coding workflow' });
    expect(atob(String(harness.puts[0].body.content))).toBe(v2Workflow);
  });

  it('refuses to overwrite a different file', async () => {
    harness.setFile(`${V1_WORKFLOW}      - run: echo extra\n`);
    await expect(installCodingWorkflow(harness.env, harness.ownerId, 'project-1')).rejects.toMatchObject({ status: 409 });
    expect(harness.puts).toHaveLength(0);
  });

  it('does nothing for a current file', async () => {
    harness.setFile(v2Workflow);
    expect((await installCodingWorkflow(harness.env, harness.ownerId, 'project-1')).created).toBe(false);
    expect(harness.puts).toHaveLength(0);
  });
});

describe('workflow scope', () => {
  async function connectWith(scopes: string[] | undefined): Promise<void> {
    const config = JSON.stringify({ tokenEnc: await encryptSecret('gh-token', harness.env), ...(scopes ? { scopes } : {}) });
    await harness.db.prepare("UPDATE integrations SET config = ? WHERE owner_id = ? AND kind = 'github'").bind(config, harness.ownerId).run();
  }

  it.each([[['repo']], [undefined]])('refuses to install with the stored scopes %j and writes nothing to GitHub', async (scopes) => {
    await connectWith(scopes);
    await expect(installCodingWorkflow(harness.env, harness.ownerId, 'project-1')).rejects.toMatchObject({
      status: 409,
      code: 'github_workflow_scope',
      reconnectUrl: `${ORIGIN}/api/integrations/github/connect?coding=1`
    });
    expect(harness.puts).toHaveLength(0);
  });

  it('does nothing and does not complain about a missing scope when the current workflow is already installed', async () => {
    await connectWith(['repo']);
    harness.setFile(v2Workflow);
    expect((await installCodingWorkflow(harness.env, harness.ownerId, 'project-1')).created).toBe(false);
    expect(harness.puts).toHaveLength(0);
  });

  it('answers the install request with 409, the code and the reconnect link', async () => {
    await connectWith(['repo']);
    const auth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: harness.ownerId, email: 'owner@example.com' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
    const response = await codingWorkflowRouter(auth).request('/projects/project-1/coding-workflow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, harness.env);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'github_workflow_scope', reconnectUrl: `${ORIGIN}/api/integrations/github/connect?coding=1`, error: expect.stringContaining('workflow') });
    expect(harness.puts).toHaveLength(0);
  });

  it('still previews the workflow without the workflow scope', async () => {
    await connectWith(['repo']);
    expect((await getCodingWorkflow(harness.env, harness.ownerId, 'project-1')).status).toBe('missing');
  });

  it('installs when the workflow scope was granted among others', async () => {
    await connectWith(['repo', 'workflow', 'read:user']);
    expect((await installCodingWorkflow(harness.env, harness.ownerId, 'project-1')).created).toBe(true);
  });
});

describe('revision check', () => {
  beforeEach(async () => {
    const now = new Date().toISOString();
    await harness.db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distilled, created_at) VALUES ('submission-1', 'project-1', 'key', 'raw', '{}', ?, ?)")
      .bind(JSON.stringify({ title: 'Broken', category: 'bug', severity: 'high', summary: 'Broken.', steps: [] }), now).run();
    await harness.db.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, refunded, pull_request_url, created_at, updated_at, expires_at) VALUES ('source', ?, 'project-1', 'submission-1', 'fixer', ?, 'owner/repo', ?, ?, 'completed', 1000000, 1, 'https://github.com/owner/repo/pull/7', ?, ?, ?)")
      .bind(harness.ownerId, JSON.stringify(role), 'a'.repeat(40), now.slice(0, 7), now, now, now).run();
  });

  async function revise(): Promise<string> {
    try {
      await createCodingRevision(harness.env, harness.ownerId, 'source', HEAD_SHA, 'Please rename the helper.');
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  it.each([['v1', V1_WORKFLOW], ['v2', v2Workflow]])('accepts the %s workflow on the draft PR head', async (_version, workflow) => {
    harness.setFile(workflow);
    expect(await revise()).not.toMatch(/workflow/i);
  });

  it('rejects a hand-edited workflow on the draft PR head', async () => {
    harness.setFile(`${v2Workflow}      - run: echo extra\n`);
    expect(await revise()).toMatch(/differs from the trusted Testosaurus workflow/);
  });

  it('rejects a missing workflow on the draft PR head', async () => {
    harness.setFile(null);
    expect(await revise()).toMatch(/trusted coding workflow is missing/);
  });
});

describe('MCP agent operations', () => {
  const allow = { limit: async () => ({ success: true }) };
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' };

  async function tool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const key = await createManagementKey(harness.db, harness.ownerId, 'ci');
    const env = { ...harness.env, SCREENSHOTS: {}, RATE_LIMITER: allow, MINT_LIMITER: allow, BOOTSTRAP_LIMITER: allow, API_V1_LIMITER: allow, MCP_LIMITER: allow, PLAN_PROJECT_LIMIT_FREE: '50' } as unknown as Env;
    const response = await createApp().request('/mcp', { method: 'POST', headers: { ...headers, authorization: `Bearer ${key.key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }, env);
    const body = (await response.json()) as { result: { content: { text: string }[] } };
    const text = body.result.content[0].text;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  interface Readiness {
    ready: boolean;
    blockers: { code: string; message: string; roleSlug?: string }[];
    upgrades: { code: string; message: string; roleSlug?: string }[];
  }

  it('reports an outdated workflow as an upgrade that does not block readiness', async () => {
    harness.setFile(V1_WORKFLOW);
    const readiness = (await tool('get_project_readiness', { projectId: 'project-1' })) as Readiness;
    expect(readiness.upgrades.map((upgrade) => upgrade.code).sort()).toEqual(['coding_workflow_outdated', 'role_workflow_outdated']);
    const codes = readiness.blockers.map((blocker) => blocker.code);
    expect(codes.filter((code) => /workflow/.test(code))).toEqual([]);
    expect(readiness.upgrades.find((upgrade) => upgrade.code === 'role_workflow_outdated')).toMatchObject({ roleSlug: 'fixer', message: expect.stringMatching(/with install_coding_workflow/) });
  });

  it('does not send a role on another branch to install_coding_workflow, which only writes the default branch', async () => {
    await harness.db.prepare("UPDATE projects SET ai_settings = ? WHERE id = 'project-1'").bind(JSON.stringify({ roles: [{ ...role, coding: { ...role.coding, baseBranch: 'release' } }] })).run();
    harness.setFile(V1_WORKFLOW);
    const readiness = (await tool('get_project_readiness', { projectId: 'project-1' })) as Readiness;
    const upgrade = readiness.upgrades.find((item) => item.code === 'role_workflow_outdated')!;
    expect(upgrade.message).toContain('branch release');
    expect(upgrade.message).toMatch(/merging main into it/);
    expect(upgrade.message).not.toContain('install_coding_workflow');
    const projectUpgrade = readiness.upgrades.find((item) => item.code === 'coding_workflow_outdated')!;
    expect(projectUpgrade.message).toMatch(/install_coding_workflow/);
  });

  it('does not report a current workflow', async () => {
    harness.setFile(v2Workflow);
    const readiness = (await tool('get_project_readiness', { projectId: 'project-1' })) as { blockers: { code: string }[] };
    expect(readiness.blockers.map((blocker) => blocker.code).filter((code) => /workflow/.test(code))).toEqual([]);
  });

  it('install_coding_workflow updates an outdated workflow with the existing sha', async () => {
    harness.setFile(V1_WORKFLOW);
    const state = (await tool('install_coding_workflow', { projectId: 'project-1' })) as { status: string };
    expect(state.status).toBe('installed');
    expect(harness.puts[0].body).toMatchObject({ sha: 'existing-sha' });
  });

  it('install_coding_workflow still refuses a differing workflow', async () => {
    harness.setFile(`${V1_WORKFLOW}      - run: echo extra\n`);
    expect(await tool('install_coding_workflow', { projectId: 'project-1' })).toMatch(/differs/);
    expect(harness.puts).toHaveLength(0);
  });
});
