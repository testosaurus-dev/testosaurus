import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { signInThroughUi } from './account-helpers';

const email = 'smoke-agent@testosaurus.local';
const TARGET_ORIGIN = 'https://app.example.com';
const TARGET_HOST = 'app.example.com';
const PROJECT = 'agent-smoke';
const ACCOUNT_ORIGINS_UNSUPPORTED = "Account origins are not supported; add the hostname to the project's allowed addresses";
const BASE = 'http://127.0.0.1:8787';

function ipFor(address: string): string {
  let h = 0;
  for (const ch of address) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `203.0.113.${2 + (h % 249)}`;
}

async function signIn(page: Page): Promise<void> {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ipFor(email) });
  await signInThroughUi(page, email);
}

interface RpcEnvelope {
  result?: { content?: Array<{ type: string; text: string }>; serverInfo?: { name: string } };
  error?: { code: number; message: string };
}

async function rpc(sk: string, method: string, params: unknown): Promise<RpcEnvelope> {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sk}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-03-26'
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
  expect(res.status).toBe(200);
  return (await res.json()) as RpcEnvelope;
}

interface ConfigDocumentShape {
  projects: Array<{ name: string; domains: string[] }>;
}

function toolText(env: RpcEnvelope): string {
  return env.result?.content?.[0]?.text ?? '';
}

test('a fresh agent bootstraps an sk_ key and allows the feedback site through project domains', async ({ page }) => {
  await signIn(page);

  const mint = await page.request.post('/api/management/bootstrap', {
    data: { intent: `enable origin ${TARGET_ORIGIN}` }
  });
  expect(mint.status()).toBe(201);
  const { token, expiresAt } = (await mint.json()) as { token: string; expiresAt: string };
  expect(token).toMatch(/^st_[0-9a-f]{48}$/);
  expect(Number.isNaN(Date.parse(expiresAt))).toBe(false);

  const boot = await page.request.post('/api/v1/bootstrap', {
    headers: { authorization: `Bearer ${token}` }
  });
  expect(boot.status()).toBe(200);
  const bootBody = (await boot.json()) as { key: string; account: Record<string, unknown> };
  expect(bootBody.key).toMatch(/^sk_[0-9a-f]{48}$/);
  expect(bootBody.account).not.toHaveProperty('origins');

  const init = await rpc(bootBody.key, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'smoke-agent', version: '1' }
  });
  expect(init.error).toBeUndefined();
  expect(init.result?.serverInfo?.name).toBe('testosaurus');

  const refused = await rpc(bootBody.key, 'tools/call', { name: 'apply_config', arguments: { config: { version: 1, account: { origins: [TARGET_ORIGIN] } } } });
  expect(refused.error).toBeUndefined();
  expect(toolText(refused)).toBe(ACCOUNT_ORIGINS_UNSUPPORTED);

  const config = { version: 1, projects: [{ name: PROJECT, create: true, domains: [TARGET_HOST] }] };
  const apply = await rpc(bootBody.key, 'tools/call', { name: 'apply_config', arguments: { config } });
  expect(apply.error).toBeUndefined();
  const applied = JSON.parse(toolText(apply)) as { document: ConfigDocumentShape };
  expect(applied.document.projects.find((p) => p.name === PROJECT)?.domains).toEqual([TARGET_HOST]);

  const reapply = await rpc(bootBody.key, 'tools/call', { name: 'apply_config', arguments: { config } });
  expect(reapply.error).toBeUndefined();
  const reapplied = JSON.parse(toolText(reapply)) as { diff: { changed: { projects: unknown[] }; added: string[] } };
  expect(reapplied.diff.changed.projects).toEqual([]);
  expect(reapplied.diff.added).toEqual([]);

  const getCfg = await rpc(bootBody.key, 'tools/call', { name: 'get_config', arguments: {} });
  const got = JSON.parse(toolText(getCfg)) as { etag: string; document: ConfigDocumentShape };
  expect(got.document).not.toHaveProperty('account');
  expect(got.document.projects.find((p) => p.name === PROJECT)?.domains).toEqual([TARGET_HOST]);
  expect(got.etag).toMatch(/^"[0-9a-f]{64}"$/);

  const rest = await page.request.get('/api/v1/config', { headers: { authorization: `Bearer ${bootBody.key}` } });
  expect(rest.status()).toBe(200);
  const restDoc = (await rest.json()) as ConfigDocumentShape;
  expect(restDoc).not.toHaveProperty('account');
  expect(restDoc.projects.find((p) => p.name === PROJECT)?.domains).toEqual([TARGET_HOST]);
});

test('a consumed bootstrap token is rejected and the agent falls back to an existing key', async ({ page }) => {
  await signIn(page);

  const mint = await page.request.post('/api/management/bootstrap', { data: { intent: null } });
  expect(mint.status()).toBe(201);
  const { token } = (await mint.json()) as { token: string };

  const first = await page.request.post('/api/v1/bootstrap', { headers: { authorization: `Bearer ${token}` } });
  expect(first.status()).toBe(200);
  const { key } = (await first.json()) as { key: string };

  const replay = await page.request.post('/api/v1/bootstrap', { headers: { authorization: `Bearer ${token}` } });
  expect(replay.status()).toBe(401);
  expect(await replay.json()).toEqual({ error: 'unauthorized' });

  const getCfg = await rpc(key, 'tools/call', { name: 'get_config', arguments: {} });
  expect(getCfg.error).toBeUndefined();
  const got = JSON.parse(toolText(getCfg)) as { document: ConfigDocumentShape };
  expect(got.document).not.toHaveProperty('account');
  expect(Array.isArray(got.document.projects)).toBe(true);
});
