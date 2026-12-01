import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { PASSWORD, clientIpFor, newVisitor, openVerificationLink, registerVerifiedVisitor, uniqueAddress, verificationMail } from './account-helpers';
import { expect, test } from './console-bf-test';
import { fillSignIn, fillSignUpCanvas, frontHeading } from './console-auth-helpers';
import { inboxHeading } from './console-auth-inbox-helpers';
import { barLocators } from './console-connect-helpers';
import { stateHeading } from './console-connect-result-helpers';
import { consoleReady, createApp, gotoConsole } from './console-helpers';
import { waitForMail } from './mail';
import { agentConnectedSubject } from './mail-subjects';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

const BASE = 'http://127.0.0.1:8787';
const CONNECT_DOC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'docs', 'connect.md');
const LOOP_TIMEOUT_MS = 45_000;
const USER_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

interface Answer {
  status: number;
  raw: string;
  body: Record<string, any>;
}

interface Started {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

interface Agent {
  home: string;
  ip: string;
  started: Started;
}

function curlJson(path: string, payload: unknown, ip: string): Answer {
  const output = execFileSync(
    'curl',
    ['-sS', '-X', 'POST', `${BASE}${path}`, '-H', 'Content-Type: application/json', '-H', `cf-connecting-ip: ${ip}`, '--data-binary', '@-', '-w', '\n%{http_code}'],
    { input: JSON.stringify(payload), encoding: 'utf8' }
  );
  const split = output.lastIndexOf('\n');
  const raw = output.slice(0, split);
  return { status: Number(output.slice(split + 1)), raw, body: JSON.parse(raw) as Record<string, any> };
}

function poll(agent: Agent): Answer {
  return curlJson('/api/v1/connect/token', { device_code: agent.started.device_code }, agent.ip);
}

function waitLoopScript(): string {
  const doc = readFileSync(CONNECT_DOC, 'utf8');
  const block = /<!-- smoke:wait -->\s*```sh\n([\s\S]*?)\n```\s*<!-- \/smoke:wait -->/.exec(doc);
  if (!block) throw new Error('connect.md has no smoke:wait block');
  return block[1];
}

function startAgent(label: string, app: { name: string; framework: string; domains: string[] }, deviceName = 'smoke-box'): Agent {
  const ip = clientIpFor(`agent-${label}-${Date.now()}`);
  const home = mkdtempSync(join(tmpdir(), 'testosaurus-connect-smoke-'));
  const folder = join(home, '.cache', 'testosaurus-connect');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const answer = curlJson('/api/v1/connect', { client: 'claude-code', device_name: deviceName, app }, ip);
  expect(answer.status).toBe(200);
  writeFileSync(join(folder, 'start.json'), answer.raw, { mode: 0o600 });
  return { home, ip, started: answer.body as Started };
}

function runWaitLoop(agent: Agent): { finished: Promise<string>; stop: () => void } {
  const child: ChildProcess = spawn('sh', ['-c', waitLoopScript()], {
    env: { PATH: process.env.PATH, HOME: agent.home, TESTOSAURUS_CONNECT_HOST: BASE },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  let errors = '';
  child.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr?.on('data', (chunk: Buffer) => { errors += chunk.toString(); });
  const finished = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the wait loop printed nothing within ${LOOP_TIMEOUT_MS} ms`)), LOOP_TIMEOUT_MS);
    child.once('close', () => {
      clearTimeout(timer);
      if (errors.trim() !== '') reject(new Error(`the wait loop wrote to stderr: ${errors.replace(/sk_[0-9a-f]{48}/g, 'sk_…')}`));
      else resolve(output.trim());
    });
  });
  return { finished, stop: () => { child.kill('SIGTERM'); } };
}

function cleanup(agent: Agent): void {
  rmSync(agent.home, { recursive: true, force: true });
}

async function rpc(key: string, method: string, params: unknown): Promise<{ result?: { content?: Array<{ text: string }> }; error?: unknown }> {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { result?: { content?: Array<{ text: string }> }; error?: unknown };
}

function approvalHeading(page: Page, agentName = 'Claude Code') {
  return stateHeading(page, new RegExp(`^allow ${agentName} to connect\\?$`, 'i'));
}

async function startFree(page: Page): Promise<void> {
  await page.getByRole('link', { name: /start free/i }).or(page.getByRole('button', { name: /start free/i })).first().click({ timeout: SERVER_STEP_TIMEOUT_MS });
}

test('a new account approves a new project and the agent collects its Triage key once', async ({ browser }) => {
  test.setTimeout(150_000);
  const agent = startAgent('new', { name: 'smoke-app', framework: 'vite', domains: ['localhost', 'smoke-app.example'] });
  const { started } = agent;
  const loop = runWaitLoop(agent);
  const visitor = await newVisitor(browser, uniqueAddress('connect'));
  const { page, address } = visitor;
  try {
    expect(started.device_code).toMatch(/^dc_[0-9a-f]{48}$/);
    expect(started.user_code).toMatch(USER_CODE);
    expect(started.verification_uri).toBe(`${BASE}/connect`);
    expect(started.verification_uri_complete).toBe(`${BASE}/connect?code=${started.user_code}&agent=claude-code`);
    expect(started.expires_in).toBe(900);
    expect(started.interval).toBe(5);

    const waiting = poll(agent);
    expect(waiting.status).toBe(400);
    expect(waiting.body.error).toBe('authorization_pending');

    await page.goto(started.verification_uri_complete);
    await expect(frontHeading(page)).toHaveText('›sign in to approve', { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxl-promise')).toHaveText('Claude Code is waiting to connect. Sign in to the account it should use.');
    await startFree(page);

    const since = Date.now();
    await fillSignUpCanvas(page, 'Connect Smoke', address, PASSWORD);
    await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxv-connect')).toContainText('Claude Code keeps waiting in your terminal.');

    await openVerificationLink(page, await verificationMail(address, since));
    await expect(approvalHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxn-code')).toHaveText(started.user_code);
    await expect(page.locator('input[name="cxn-app"]:checked')).toHaveValue('create');
    await expect(page.locator('#cxn-new-name')).toHaveValue('smoke-app');
    const domains = page.locator('input[name="cxn-host"]');
    await expect(domains).toHaveCount(2);
    await expect(domains.nth(0)).toBeChecked();
    await expect(domains.nth(1)).toBeChecked();

    await barLocators(page).allow.click();
    await expect(stateHeading(page, 'approved')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(stateHeading(page, 'claude code is connected')).toBeVisible({ timeout: 30_000 });

    expect(await loop.finished).toBe('connected');
    const folder = join(agent.home, '.cache', 'testosaurus-connect');
    const publicJson = readFileSync(join(folder, 'public.json'), 'utf8');
    const key = readFileSync(join(folder, 'key.txt'), 'utf8').trim();
    expect(publicJson).not.toMatch(/sk_[0-9a-f]{16}/);
    expect(key).toMatch(/^sk_[0-9a-f]{48}$/);
    expect(statSync(join(folder, 'key.txt')).mode & 0o077).toBe(0);
    const result = JSON.parse(publicJson) as { project: { name: string; created: boolean; domains: string[] }; management_key: { key: string; scope: string; name: string }; widget: { app_token: string } };
    expect(result.project).toMatchObject({ name: 'smoke-app', created: true, domains: ['localhost', 'smoke-app.example'] });
    expect(result.management_key).toMatchObject({ key: 'saved in key.txt', scope: 'triage', name: 'Claude Code on smoke-box · smoke-app' });
    expect(result.widget.app_token).toMatch(/^pk_[0-9a-f]{48}$/);

    const listed = await rpc(key, 'tools/call', { name: 'list_projects', arguments: {} });
    const projects = (JSON.parse(listed.result?.content?.[0]?.text ?? '{}') as { projects: Array<{ id: string; name: string; domains: string[] }> }).projects;
    expect(projects.find((project) => project.name === 'smoke-app')?.domains).toEqual(['localhost', 'smoke-app.example']);
    const refused = await rpc(key, 'tools/call', { name: 'apply_config', arguments: { config: { version: 1, projects: [{ name: 'smoke-app', domains: ['localhost'] }] } } });
    expect(refused.result?.content?.[0]?.text).toBe('readonly key');

    const again = poll(agent);
    expect(again.status).toBe(400);
    expect(again.body.error).toBe('invalid_grant');

    const notice = await waitForMail({ to: address, after: since, subject: agentConnectedSubject('Claude Code') });
    expect(notice.text).toContain('Claude Code on smoke-box · smoke-app');

    await page.getByRole('button', { name: 'Open the inbox', exact: true }).click();
    await consoleReady(page);
    await gotoConsole(page, { view: 'settings', section: 'agent', project: projects.find((project) => project.name === 'smoke-app')?.id });
    const row = page.locator('tr[data-key]').filter({ has: page.getByRole('button', { name: 'revoke Claude Code on smoke-box · smoke-app', exact: true }) });
    await expect(row).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(row).toContainText('connected from smoke-app');
    await expect(row).toContainText('triage key');
  } finally {
    loop.stop();
    cleanup(agent);
    await visitor.context.close();
  }
});

test('an existing Free account with its one project gets that project and the new domain', async ({ browser }) => {
  test.setTimeout(120_000);
  const visitor = await registerVerifiedVisitor(browser, 'connect-free');
  const { page, address } = visitor;
  const agent = startAgent('free', { name: 'second-app', framework: 'html', domains: ['new.example'] });
  try {
    const project = await createApp(page, 'old-project');
    const patched = await page.request.patch(`/api/projects/${project.id}`, { data: { domains: 'old.example' } });
    expect(patched.status()).toBe(200);

    await visitor.context.clearCookies();
    await page.goto(agent.started.verification_uri_complete);
    await expect(frontHeading(page)).toHaveText('›sign in to approve', { timeout: SERVER_STEP_TIMEOUT_MS });
    await fillSignIn(page, address, PASSWORD);

    await expect(approvalHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxn-plan')).toHaveText('Your Free plan includes one app, so Claude Code will use “old-project” and add the addresses below to it.');
    await barLocators(page).allow.click();
    await expect(stateHeading(page, 'approved')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });

    const result = poll(agent);
    expect(result.status).toBe(200);
    expect(result.body.project).toMatchObject({ id: project.id, name: 'old-project', created: false, domains: ['old.example', 'new.example'] });
    expect(result.body.management_key.scope).toBe('triage');
  } finally {
    cleanup(agent);
    await visitor.context.close();
  }
});

test('denying the request tells the agent access_denied and changes nothing', async ({ browser }) => {
  test.setTimeout(90_000);
  const visitor = await registerVerifiedVisitor(browser, 'connect-deny');
  const { page } = visitor;
  const agent = startAgent('deny', { name: 'denied-app', framework: 'next-app', domains: ['localhost'] });
  const loop = runWaitLoop(agent);
  try {
    await page.goto(agent.started.verification_uri_complete);
    await expect(approvalHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await barLocators(page).deny.click();
    await expect(stateHeading(page, 'request denied')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    expect(await loop.finished).toBe('access_denied');
    const projects = (await (await page.request.get('/api/projects')).json()) as { items: Array<{ name: string }> };
    expect(projects.items.map((item) => item.name)).not.toContain('denied-app');
  } finally {
    loop.stop();
    cleanup(agent);
    await visitor.context.close();
  }
});

test('confirming the email in another tab shows the approval screen in both tabs', async ({ browser }) => {
  test.setTimeout(120_000);
  const visitor = await newVisitor(browser, uniqueAddress('connect-tabs'));
  const pageA = visitor.page;
  const pageB = await visitor.context.newPage();
  const agent = startAgent('tabs', { name: 'tabs-app', framework: 'vite', domains: ['localhost'] });
  try {
    await pageA.goto(agent.started.verification_uri_complete);
    await expect(frontHeading(pageA)).toHaveText('›sign in to approve', { timeout: SERVER_STEP_TIMEOUT_MS });
    await startFree(pageA);
    const since = Date.now();
    await fillSignUpCanvas(pageA, 'Connect Tabs', visitor.address, PASSWORD);
    await expect(inboxHeading(pageA)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });

    await openVerificationLink(pageB, await verificationMail(visitor.address, since));
    await expect(approvalHeading(pageB)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });

    await pageA.bringToFront();
    await pageA.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(approvalHeading(pageA)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });

    await pageB.bringToFront();
    await barLocators(pageB).allow.click();
    await expect(stateHeading(pageB, 'approved')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });

    await pageA.reload();
    await expect(stateHeading(pageA, 'approved')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  } finally {
    cleanup(agent);
    await visitor.context.close();
  }
});
