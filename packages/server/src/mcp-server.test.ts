import { describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { createManagementKey } from './db/management-keys';
import { createProject } from './db/projects';
import { insertUpload } from './db/storage';
import { addOrigin } from './db/origins';
import { isEmptyDiff, readConfigDocument } from './db/management-config';
import { readConfigEtag } from './management-config';
import type { ConfigDiff } from './db/management-config';
import { createApp } from './index';
import type { Env } from './types';

const allow = { limit: async () => ({ success: true }) };

interface RpcResult {
  status: number;
  headers: Headers;
  body: Record<string, unknown>;
}

async function setup() {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'mcpm@x.test', 'password123', 'MCPM');
  const key = await createManagementKey(db, ownerId, 'ci');
  return { db, ownerId, key };
}

function appEnv(db: Awaited<ReturnType<typeof createTestD1>>, overrides: Record<string, unknown> = {}) {
  return {
    DB: db,
    AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
    APP_BASE_URL: 'http://localhost:8787',
    SCREENSHOTS: {} as Env['SCREENSHOTS'],
    RATE_LIMITER: allow,
    MINT_LIMITER: allow,
    BOOTSTRAP_LIMITER: allow,
    API_V1_LIMITER: allow,
    MCP_LIMITER: allow,
    PLAN_PROJECT_LIMIT_FREE: '50',
    ...overrides
  } as unknown as Env;
}

const MCP_HEADERS = {
  authorization: 'Bearer sk_x',
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
  'mcp-protocol-version': '2025-03-26'
};

async function rpc(
  app: ReturnType<typeof createApp>,
  env: Env,
  key: string,
  method: string,
  params: unknown
): Promise<RpcResult> {
  const res = await app.request(
    '/mcp',
    {
      method: 'POST',
      headers: { ...MCP_HEADERS, authorization: 'Bearer ' + key },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    },
    env
  );
  return { status: res.status, headers: res.headers, body: (await res.json()) as Record<string, unknown> };
}

function toolResultText(body: Record<string, unknown>): string {
  const result = body.result as { content?: Array<{ type: string; text: string }> };
  return result?.content?.[0]?.text ?? '';
}

async function applyConfig(app: ReturnType<typeof createApp>, env: Env, key: string, config: unknown, expectedEtag?: string) {
  const params: Record<string, unknown> = { config };
  if (expectedEtag !== undefined) params.expectedEtag = expectedEtag;
  return rpc(app, env, key, 'tools/call', { name: 'apply_config', arguments: params });
}

describe('mcp streamable http transport', () => {
  it('imports and instantiates the SDK transport; a reused stateless transport throws', async () => {
    const { WebStandardStreamableHTTPServerTransport } = await import(
      '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
    );
    const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');
    const t1 = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    const server = new McpServer({ name: 'smoke', version: '0.0.1' });
    await server.connect(t1);
    const init = new Request('http://x/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } }
      })
    });
    const res = await t1.handleRequest(init);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ jsonrpc: '2.0', id: 1 });
    const again = new Request('http://x/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {}
      })
    });
    await expect(t1.handleRequest(again)).rejects.toThrow(/Stateless transport cannot be reused/);
  });
});

describe('mcp /mcp route', () => {
  it('401 without a bearer key on POST and GET, with the -32001 JSON-RPC body', async () => {
    const { db } = await setup();
    const app = createApp();
    const env = appEnv(db);
    const post = await app.request(
      '/mcp',
      { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' },
      env
    );
    expect(post.status).toBe(401);
    expect(await post.json()).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'unauthorized' } });
    expect(post.headers.get('access-control-allow-origin')).toBeNull();
    const get = await app.request('/mcp', {}, env);
    expect(get.status).toBe(401);
    expect(await get.json()).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'unauthorized' } });
  });

  it('GET /mcp with a valid key returns 405 with no CORS headers', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const res = await app.request('/mcp', { headers: { authorization: 'Bearer ' + key.key, origin: 'https://evil.example' } }, appEnv(db));
    expect(res.status).toBe(405);
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method Not Allowed' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('initialize with a valid key succeeds and advertises tools', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const { status, body } = await rpc(app, appEnv(db), key.key, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'ci', version: '1' }
    });
    expect(status).toBe(200);
    const result = body.result as { protocolVersion: string; capabilities: { tools: unknown }; serverInfo: { name: string } };
    expect(result.protocolVersion).toBe('2025-03-26');
    expect(result.capabilities.tools).toBeDefined();
    expect(result.serverInfo.name).toBe('testosaurus');
  });

  it('tools/list descriptions say access key and never management key', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const { body } = await rpc(app, appEnv(db), key.key, 'tools/list', {});
    const tools = (body.result as { tools: Array<{ name: string; description: string }> }).tools;
    const description = (name: string): string => tools.find((t) => t.name === name)?.description ?? '';
    expect(description('save_issue_guidance')).toContain('access key');
    expect(description('record_fix')).toContain('access key');
    for (const tool of tools) expect(tool.description).not.toContain('management key');
  });

  it('tools/list exposes exactly the tools with required inputs on argument-taking tools', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const { status, body } = await rpc(app, appEnv(db), key.key, 'tools/list', {});
    expect(status).toBe(200);
    const tools = (body.result as { tools: Array<{ name: string; inputSchema: { required?: string[] } }> }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      'list_projects',
      'get_config',
      'apply_config',
      'list_storage',
      'delete_storage_object',
      'clear_project_storage',
      'list_reports',
      'get_report',
      'get_asset',
      'get_project_readiness',
      'get_coding_roles',
      'upsert_coding_role',
      'get_coding_workflow',
      'install_coding_workflow',
      'list_coding_runs',
      'get_coding_run',
      'start_coding_run',
      'cancel_coding_run',
      'get_coding_revision',
      'revise_coding_run',
      'get_issue_guidance',
      'save_issue_guidance',
      'get_issue_agent_prompt',
      'list_issues',
      'get_issue',
      'merge_issues',
      'split_issue',
      'update_issue_status',
      'redistill_issue',
      'reconcile_issue_link',
      'record_fix'
    ]);
    const applyTool = tools.find((t) => t.name === 'apply_config');
    expect(applyTool?.inputSchema.required).toContain('config');
    const deleteTool = tools.find((t) => t.name === 'delete_storage_object');
    expect(deleteTool?.inputSchema.required).toContain('ref');
    const clearTool = tools.find((t) => t.name === 'clear_project_storage');
    expect(clearTool?.inputSchema.required).toContain('project');
  });

  it('two sequential stateless requests with the same id do not collide', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const env = appEnv(db);
    const first = await rpc(app, env, key.key, 'tools/list', {});
    const second = await rpc(app, env, key.key, 'tools/list', {});
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(JSON.stringify(first.body)).toBe(JSON.stringify(second.body));
  });

  it('tools/call list_projects returns id, name, host-normalized domains, tokenCount, distillEnabled', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await db.prepare('UPDATE projects SET domains = ?, distill_enabled = ? WHERE id = ?').bind('https://a.example, https://b.example', 0, project.id).run();
    const app = createApp();
    const { status, body } = await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'list_projects', arguments: {} });
    expect(status).toBe(200);
    const parsed = JSON.parse(toolResultText(body)) as { projects: Array<{ id: string; name: string; domains: string[]; tokenCount: number; distillEnabled: boolean }> };
    expect(parsed.projects).toEqual([
      { id: project.id, name: 'app', domains: ['a.example', 'b.example'], tokenCount: 0, distillEnabled: false }
    ]);
  });

  it('tools/call get_config returns {etag, document} with the current optimistic-concurrency tag', async () => {
    const { db, key, ownerId } = await setup();
    await addOrigin(db, 'https://mcp-origin.example');
    await createProject(db, ownerId, 'app');
    const app = createApp();
    const { status, body } = await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'get_config', arguments: {} });
    expect(status).toBe(200);
    const result = JSON.parse(toolResultText(body)) as { etag: string; document: Record<string, unknown> };
    expect(result.document).toEqual(await readConfigDocument(db, ownerId));
    expect(result.document).not.toHaveProperty('account');
    expect(toolResultText(body)).not.toContain('mcp-origin.example');
    expect(result.etag).toBe((await readConfigEtag(db, ownerId)).etag);
  });

  it('tools/call without the optional arguments key succeeds for zero-arg tools', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const app = createApp();
    const env = appEnv(db);
    const projects = await rpc(app, env, key.key, 'tools/call', { name: 'list_projects' });
    expect(projects.status).toBe(200);
    const parsed = JSON.parse(toolResultText(projects.body)) as {
      projects: Array<{ id: string; name: string; domains: string[]; tokenCount: number; distillEnabled: boolean }>;
    };
    expect(parsed.projects).toEqual([{ id: project.id, name: 'app', domains: [], tokenCount: 0, distillEnabled: true }]);
    const config = await rpc(app, env, key.key, 'tools/call', { name: 'get_config' });
    expect(config.status).toBe(200);
    expect(JSON.parse(toolResultText(config.body))).toHaveProperty('etag');
    expect(JSON.parse(toolResultText(config.body))).toHaveProperty('document');
    const storage = await rpc(app, env, key.key, 'tools/call', { name: 'list_storage' });
    expect(storage.status).toBe(200);
    expect(JSON.parse(toolResultText(storage.body))).toHaveProperty('usedBytes');
    expect(JSON.parse(toolResultText(storage.body))).toHaveProperty('objects');
  });

  it('tools/call apply_config applies, audits an mcp.apply row, and converges on re-apply', async () => {
    const { db, key, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const app = createApp();
    const env = appEnv(db);
    const config = { version: 1, projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] };
    const first = await applyConfig(app, env, key.key, config);
    expect(first.status).toBe(200);
    const firstResult = first.body.result as { content: Array<{ type: string; text: string }>; isError?: boolean };
    expect(firstResult.isError).toBeUndefined();
    const firstText = JSON.parse(firstResult.content[0].text) as { diff: ConfigDiff; minted: ConfigDiff['minted']; document: unknown; etag: string };
    expect(firstText.diff.changed.projects[0]).toMatchObject({ name: 'app', tokensAdded: ['prod'] });
    expect(firstText.minted).toHaveLength(1);
    expect(firstText.document).toEqual(await readConfigDocument(db, ownerId));
    expect(firstText.etag).toBe((await readConfigEtag(db, ownerId)).etag);
    const audit = (await db.prepare(
      "SELECT key_id, action, target, payload_json FROM management_audit WHERE action = 'mcp.apply' ORDER BY created_at DESC LIMIT 1"
    ).bind().first()) as { key_id: string; action: string; target: string; payload_json: string };
    expect(audit.key_id).toBe(key.id);
    expect(audit.action).toBe('mcp.apply');
    expect(audit.target).toBe('config');
    const payload = JSON.parse(audit.payload_json) as { changed: unknown; added: unknown; removed: unknown; minted: Array<{ name: string }> };
    expect(payload.changed).toBeDefined();
    expect(payload.added).toBeDefined();
    expect(payload.removed).toBeDefined();
    expect(payload.minted).toEqual([{ name: 'prod' }]);
    expect(audit.payload_json).not.toContain(firstText.minted[0].token);
    const replay = await applyConfig(app, env, key.key, config);
    const replayText = JSON.parse(toolResultText(replay.body)) as { diff: ConfigDiff };
    expect(isEmptyDiff(replayText.diff)).toBe(true);
  });

  it('mints pk_ exactly once in apply_config; follow-up get_config and list_projects never leak it', async () => {
    const { db, key, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const app = createApp();
    const env = appEnv(db);
    const applied = await applyConfig(app, env, key.key, { version: 1, projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] });
    const appliedText = JSON.parse(toolResultText(applied.body)) as { minted: Array<{ name: string; token: string }> };
    expect(appliedText.minted).toHaveLength(1);
    expect(appliedText.minted[0].token).toMatch(/^pk_[0-9a-f]{48}$/);
    const configRes = await rpc(app, env, key.key, 'tools/call', { name: 'get_config', arguments: {} });
    expect(JSON.stringify(configRes.body)).not.toContain(appliedText.minted[0].token);
    const projectsRes = await rpc(app, env, key.key, 'tools/call', { name: 'list_projects', arguments: {} });
    expect(JSON.stringify(projectsRes.body)).not.toContain(appliedText.minted[0].token);
    expect(toolResultText(projectsRes.body)).toContain('"tokenCount":1');
  });

  it('apply_config with one new token keeps the installed Web application token and applies get_config back unchanged', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind('installed', project.id, 'pk_installed', 'Web application', 'active', new Date().toISOString()).run();
    await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind('unnamed', project.id, 'pk_unnamed', '', 'passive', new Date().toISOString()).run();
    await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('old', project.id, 'pk_old', 'old', 'passive', new Date().toISOString(), new Date().toISOString()).run();
    const app = createApp();
    const env = appEnv(db);
    const current = await rpc(app, env, key.key, 'tools/call', { name: 'get_config' });
    const { etag, document } = JSON.parse(toolResultText(current.body)) as { etag: string; document: unknown };
    const same = await applyConfig(app, env, key.key, document, etag);
    expect(isEmptyDiff((JSON.parse(toolResultText(same.body)) as { diff: ConfigDiff }).diff)).toBe(true);
    const added = await applyConfig(app, env, key.key, { version: 1, projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] });
    const addedText = JSON.parse(toolResultText(added.body)) as { diff: ConfigDiff; document: { projects: Array<{ tokens: Array<{ name: string; revoked: boolean }> }> } };
    expect(addedText.diff.minted.map((m) => m.name)).toEqual(['prod']);
    expect(addedText.diff.changed.projects[0].tokensRemoved).toEqual([]);
    expect(addedText.document.projects[0].tokens.filter((t) => !t.revoked).map((t) => t.name).sort()).toEqual(['', 'Web application', 'prod']);
    expect((await db.prepare("SELECT token FROM app_tokens WHERE id = 'installed'").first<{ token: string }>())?.token).toBe('pk_installed');
  });

  it('stale expectedEtag rejects with the 412-equivalent error and the current etag from get_config applies', async () => {
    const { db, key, ownerId } = await setup();
    const app = createApp();
    const env = appEnv(db);
    const config = { version: 1, projects: [{ name: 'app', create: true }] };
    const current = await rpc(app, env, key.key, 'tools/call', { name: 'get_config' });
    const { etag } = JSON.parse(toolResultText(current.body)) as { etag: string };
    const stale = await applyConfig(app, env, key.key, config, '"deadbeef"');
    expect(stale.status).toBe(200);
    const staleResult = stale.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(staleResult.isError).toBe(true);
    expect(staleResult.content[0].text).toBe('etag mismatch');
    const rejected = (await db.prepare(
      "SELECT payload_json FROM management_audit WHERE action = 'apply.rejected' ORDER BY created_at DESC LIMIT 1"
    ).bind().first()) as { payload_json: string };
    expect(JSON.parse(rejected.payload_json)).toEqual({ reason: 'etag mismatch' });
    const fresh = await applyConfig(app, env, key.key, config, etag);
    const freshText = JSON.parse(toolResultText(fresh.body)) as { diff: ConfigDiff; document: { projects: Array<{ name: string }> }; etag: string };
    expect(freshText.diff.added).toEqual(['project:app']);
    expect(freshText.document.projects.map((p) => p.name)).toEqual(['app']);
    expect(freshText.etag).toBe((await readConfigEtag(db, ownerId)).etag);
  });

  it('get_config carries fixMerges and apply_config sets and refuses it', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const app = createApp();
    const env = appEnv(db);
    const read = await rpc(app, env, key.key, 'tools/call', { name: 'get_config', arguments: {} });
    const doc = JSON.parse(toolResultText(read.body)) as { document: { projects: Array<{ fixMerges: unknown }> } };
    expect(doc.document.projects[0].fixMerges).toEqual({ detect: true, markShipped: false });
    const set = await applyConfig(app, env, key.key, { version: 1, projects: [{ id: project.id, name: 'app', fixMerges: { markShipped: true } }] });
    expect((set.body.result as { isError?: boolean }).isError).toBeUndefined();
    expect(await db.prepare('SELECT mark_shipped_on_merge AS m FROM projects WHERE id = ?').bind(project.id).first()).toEqual({ m: 1 });
    const refused = await applyConfig(app, env, key.key, { version: 1, projects: [{ id: project.id, name: 'app', fixMerges: { detect: false } }] });
    const result = refused.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('fixMerges.markShipped needs fixMerges.detect');
    expect(await db.prepare('SELECT merge_detection AS d, mark_shipped_on_merge AS m FROM projects WHERE id = ?').bind(project.id).first()).toEqual({ d: 1, m: 1 });
    const readonly = await createManagementKey(db, ownerId, 'reader', true);
    const denied = await applyConfig(app, env, readonly.key, { version: 1, projects: [{ id: project.id, name: 'app', fixMerges: { markShipped: false } }] });
    const deniedResult = denied.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(deniedResult.isError).toBe(true);
    expect(deniedResult.content[0].text).toBe('readonly key');
    expect(await db.prepare('SELECT mark_shipped_on_merge AS m FROM projects WHERE id = ?').bind(project.id).first()).toEqual({ m: 1 });
  });

  it('apply_config with account origins returns the unsupported error and writes nothing', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const res = await applyConfig(app, appEnv(db), key.key, { version: 1, account: { origins: ['https://app.example.com'] } });
    const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Account origins are not supported; add the hostname to the project's allowed addresses");
    expect((await db.prepare('SELECT COUNT(*) AS c FROM allowed_origins').bind().first())?.c).toBe(0);
  });

  it('get_project_readiness requires domains and never reads or reports account origins', async () => {
    const { db, key, ownerId } = await setup();
    await addOrigin(db, 'https://other-tenant.example');
    await addOrigin(db, '*');
    const withDomains = await createProject(db, ownerId, 'web');
    await db.prepare('UPDATE projects SET domains = ? WHERE id = ?').bind('app.example.com', withDomains.id).run();
    const withoutDomains = await createProject(db, ownerId, 'bare');
    const app = createApp();
    const env = appEnv(db);
    const readiness = async (projectId: string) => {
      const { status, body } = await rpc(app, env, key.key, 'tools/call', { name: 'get_project_readiness', arguments: { projectId } });
      expect(status).toBe(200);
      const text = toolResultText(body);
      expect(text).not.toContain('other-tenant.example');
      const parsed = JSON.parse(text) as { domains: string[]; blockers: Array<{ code: string }> };
      expect(parsed).not.toHaveProperty('allowedOrigins');
      return { domains: parsed.domains, codes: parsed.blockers.map((b) => b.code) };
    };
    const ready = await readiness(withDomains.id);
    expect(ready.domains).toEqual(['app.example.com']);
    expect(ready.codes).not.toContain('origins_missing');
    expect(ready.codes).not.toContain('domains_missing');
    const bare = await readiness(withoutDomains.id);
    expect(bare.codes).toContain('domains_missing');
    expect(bare.codes).not.toContain('origins_missing');
  });

  it('get_project_readiness treats an auto project as configured exactly when its platform widget exists', async () => {
    const { db, key, ownerId } = await setup();
    const auto = await createProject(db, ownerId, 'auto');
    await db.prepare('UPDATE projects SET domains = ?, turnstile_mode = ? WHERE id = ?').bind('app.example.com', 'managed', auto.id).run();
    const byok = await createProject(db, ownerId, 'byok');
    await db.prepare("UPDATE projects SET turnstile_source = 'byok', turnstile_sitekey = ?, turnstile_secret = ? WHERE id = ?").bind('0x4AAAAAAABYOKKEY0000000', 'byok-secret', byok.id).run();
    const app = createApp();
    const widgets = JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: 'a' }, managed: { sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: 'b' } });
    const readiness = async (projectId: string, env: Env) => {
      const { body } = await rpc(app, env, key.key, 'tools/call', { name: 'get_project_readiness', arguments: { projectId } });
      const parsed = JSON.parse(toolResultText(body)) as { widget: { turnstileConfigured: boolean }; blockers: Array<{ code: string }> };
      return { configured: parsed.widget.turnstileConfigured, codes: parsed.blockers.map((b) => b.code) };
    };
    const configured = await readiness(auto.id, appEnv(db, { TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: widgets }));
    expect(configured.configured).toBe(true);
    expect(configured.codes).not.toContain('turnstile_not_configured');
    const development = await readiness(auto.id, appEnv(db));
    expect(development.codes).not.toContain('turnstile_not_configured');
    const missing = await readiness(auto.id, appEnv(db, { TURNSTILE_API_TOKEN: 'token' }));
    expect(missing.configured).toBe(false);
    expect(missing.codes).toContain('turnstile_not_configured');
    const own = await readiness(byok.id, appEnv(db, { TURNSTILE_API_TOKEN: 'token' }));
    expect(own.codes).not.toContain('turnstile_not_configured');
  });

  it('malformed apply_config arguments return the -32602 invalid params error', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const missing = await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'apply_config', arguments: {} });
    const missingResult = missing.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(missingResult.isError).toBe(true);
    expect(missingResult.content[0].text).toContain('-32602');
    const typed = await rpc(app, appEnv(db), key.key, 'tools/call', {
      name: 'apply_config',
      arguments: { config: 'not-an-object' }
    });
    const typedResult = typed.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(typedResult.isError).toBe(true);
    expect(typedResult.content[0].text).toContain('-32602');
  });

  it('a schema-invalid document returns the REST-equivalent 422 error message', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const res = await applyConfig(app, appEnv(db), key.key, { version: 2 });
    const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('unsupported version');
  });

  it('rate limits the per-key bucket at 120/min with 429', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const env = appEnv(db, { MCP_LIMITER: { limit: async () => ({ success: false }) } });
    const res = await app.request(
      '/mcp',
      {
        method: 'POST',
        headers: { ...MCP_HEADERS, authorization: 'Bearer ' + key.key },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      },
      env
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'rate limited' } });
  });
});

describe('mcp report tools', () => {
  async function seedReport(
    db: Awaited<ReturnType<typeof createTestD1>>,
    projectId: string,
    id: string,
    createdAt: string,
    opts: { distilled?: Record<string, unknown>; status?: string; context?: Record<string, unknown>; raw?: string } = {}
  ): Promise<void> {
    await db.prepare(
      'INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(
        id,
        projectId,
        't1',
        opts.raw ?? `raw ${id}`,
        JSON.stringify(opts.context ?? {}),
        opts.distilled ? JSON.stringify(opts.distilled) : null,
        opts.distilled ? 'done' : 'skipped',
        opts.status ?? 'new',
        createdAt
      )
      .run();
  }

  const distilled = (over: Partial<Record<string, unknown>> = {}): Record<string, unknown> => ({
    title: `Title`,
    category: 'bug',
    severity: 'high',
    summary: 'A summary',
    steps: ['step one'],
    ...over
  });

  async function auditRows(db: Awaited<ReturnType<typeof createTestD1>>, action: string): Promise<Array<{ key_id: string; target: string; payload_json: string }>> {
    const res = (await db.prepare('SELECT key_id, target, payload_json FROM management_audit WHERE action = ? ORDER BY created_at')
      .bind(action)
      .all()) as { results: Array<{ key_id: string; target: string; payload_json: string }> };
    return res.results;
  }

  it('list_reports pages 25 reports with limit 20 via keyset cursor, newest first, without overlap', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    for (let i = 0; i < 25; i++) {
      await seedReport(db, project.id, `r${String(i).padStart(2, '0')}`, new Date(Date.UTC(2026, 7, 1, 0, i)).toISOString(), { distilled: distilled() });
    }
    const app = createApp();
    const env = appEnv(db);
    const page1 = await rpc(app, env, key.key, 'tools/call', { name: 'list_reports', arguments: { limit: 20 } });
    expect(page1.status).toBe(200);
    const p1 = JSON.parse(toolResultText(page1.body)) as { reports: Array<{ id: string; createdAt: string }>; nextCursor: string | null };
    expect(p1.reports).toHaveLength(20);
    expect(p1.reports[0].id).toBe('r24');
    expect(p1.reports[19].id).toBe('r05');
    expect(p1.nextCursor).not.toBeNull();
    const page2 = await rpc(app, env, key.key, 'tools/call', { name: 'list_reports', arguments: { limit: 20, cursor: p1.nextCursor } });
    const p2 = JSON.parse(toolResultText(page2.body)) as { reports: Array<{ id: string }>; nextCursor: string | null };
    expect(p2.reports.map((r) => r.id)).toEqual(['r04', 'r03', 'r02', 'r01', 'r00']);
    expect(p2.nextCursor).toBeNull();
    const ids = new Set([...p1.reports.map((r) => r.id), ...p2.reports.map((r) => r.id)]);
    expect(ids.size).toBe(25);
  });

  it('list_reports filters by project, status, severity, and since, and clamps limit', async () => {
    const { db, key, ownerId } = await setup();
    const app = await createProject(db, ownerId, 'app');
    const web = await createProject(db, ownerId, 'web');
    await seedReport(db, app.id, 'a1', '2026-08-01T10:00:00.000Z', { distilled: distilled({ severity: 'low' }) });
    await seedReport(db, app.id, 'a2', '2026-08-02T10:00:00.000Z', { distilled: distilled({ severity: 'critical' }), status: 'resolved' });
    await seedReport(db, web.id, 'w1', '2026-08-03T10:00:00.000Z', { distilled: distilled({ severity: 'critical' }) });
    await seedReport(db, app.id, 'a3', '2026-08-04T10:00:00.000Z', { distilled: distilled({ severity: 'critical' }) });
    const appObj = createApp();
    const env = appEnv(db);
    const call = async (args: Record<string, unknown>) => {
      const res = await rpc(appObj, env, key.key, 'tools/call', { name: 'list_reports', arguments: args });
      return JSON.parse(toolResultText(res.body)) as { reports: Array<{ id: string }> };
    };
    expect((await call({ project: app.id })).reports.map((r) => r.id)).toEqual(['a3', 'a2', 'a1']);
    expect((await call({ status: 'resolved' })).reports.map((r) => r.id)).toEqual(['a2']);
    expect((await call({ severity: 'critical' })).reports.map((r) => r.id)).toEqual(['a3', 'w1', 'a2']);
    expect((await call({ since: '2026-08-03T00:00:00.000Z' })).reports.map((r) => r.id)).toEqual(['a3', 'w1']);
    expect((await call({ since: '2026-08-03T10:00:00Z' })).reports.map((r) => r.id)).toEqual(['a3', 'w1']);
    const clampedLow = await call({ limit: 0 });
    expect(clampedLow.reports).toHaveLength(1);
  });

  it('list_reports scopes to the key owner and exposes distilled-null rows with attachment flags', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await seedReport(db, project.id, 'raw1', '2026-08-01T10:00:00.000Z', {
      context: { screenshotRef: 'shots/app/s.png' }
    });
    const otherId = await seedUser(db, 'mcp-reports-other@x.test', 'password123', 'OTHER');
    const otherProject = await createProject(db, otherId, 'other');
    await seedReport(db, otherProject.id, 'hidden1', '2026-08-02T10:00:00.000Z', { distilled: distilled() });
    const app = createApp();
    const parsed = JSON.parse(toolResultText((await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'list_reports', arguments: {} })).body)) as {
      reports: Array<{
        id: string;
        projectId: string;
        projectName: string;
        status: string;
        category: string | null;
        severity: string | null;
        untrusted_visitor_content: { title: string | null; summary: string | null };
        hasScreenshot: boolean;
        hasReplay: boolean;
      }>;
      nextCursor: string | null;
    };
    expect(parsed.reports.map((r) => r.id)).toEqual(['raw1']);
    const row = parsed.reports[0];
    expect(row.projectId).toBe(project.id);
    expect(row.projectName).toBe('app');
    expect(row.status).toBe('new');
    expect(row.category).toBeNull();
    expect(row.severity).toBeNull();
    expect(row.untrusted_visitor_content).toEqual({ title: null, summary: null });
    expect(row.hasScreenshot).toBe(true);
    expect(row.hasReplay).toBe(false);
    expect(JSON.stringify(parsed)).not.toContain('hidden1');
  });

  it('list_reports resolves a project name to its id and rejects an unknown or ambiguous one', async () => {
    const { db, key, ownerId } = await setup();
    const app = await createProject(db, ownerId, 'app');
    const web = await createProject(db, ownerId, 'web');
    await createProject(db, ownerId, 'twin');
    const twin = await createProject(db, ownerId, 'twin');
    await seedReport(db, app.id, 'a1', '2026-08-01T10:00:00.000Z', { distilled: distilled() });
    await seedReport(db, web.id, 'w1', '2026-08-02T10:00:00.000Z', { distilled: distilled() });
    const appObj = createApp();
    const env = appEnv(db);
    const ids = async (project: string) => {
      const res = await rpc(appObj, env, key.key, 'tools/call', { name: 'list_reports', arguments: { project } });
      const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
      return { isError: result.isError === true, text: result.content[0].text };
    };
    const byName = await ids('web');
    expect(byName.isError).toBe(false);
    expect((JSON.parse(byName.text) as { reports: Array<{ id: string; projectId: string }> }).reports).toMatchObject([{ id: 'w1', projectId: web.id }]);
    expect((JSON.parse((await ids(app.id)).text) as { reports: Array<{ id: string }> }).reports.map((r) => r.id)).toEqual(['a1']);
    const unknown = await ids('nope');
    expect(unknown).toEqual({ isError: true, text: 'unknown project; use an id from list_projects' });
    const ambiguous = await ids('twin');
    expect(ambiguous.isError).toBe(true);
    expect(ambiguous.text).toContain('ambiguous project name');
    expect(ambiguous.text).toContain(twin.id);
  });

  it('list_reports and list_issues return a tool error for an invalid status, severity or since instead of an empty list', async () => {
    const { db, key } = await setup();
    const appObj = createApp();
    const env = appEnv(db);
    const cases: Array<[string, Record<string, unknown>]> = [
      ['list_reports', { status: 'open' }],
      ['list_reports', { severity: 'urgent' }],
      ['list_reports', { since: 'yesterday' }],
      ['list_issues', { status: 'open' }],
      ['list_issues', { severity: 'urgent' }],
      ['list_issues', { project: 'ghost' }]
    ];
    for (const [name, args] of cases) {
      const res = await rpc(appObj, env, key.key, 'tools/call', { name, arguments: args });
      const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
      expect(result.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
      expect(result.content[0].text, `${name} ${JSON.stringify(args)}`).not.toBe('{"reports":[],"nextCursor":null}');
    }
  });

  it('list_issues resolves a project name to its id', async () => {
    const { db, key, ownerId } = await setup();
    const web = await createProject(db, ownerId, 'web');
    await seedReport(db, web.id, 'w1', '2026-08-02T10:00:00.000Z', { distilled: distilled() });
    const res = await rpc(createApp(), appEnv(db), key.key, 'tools/call', { name: 'list_issues', arguments: { project: 'web' } });
    const parsed = JSON.parse(toolResultText(res.body)) as { items: Array<{ id: string; projectId: string }> };
    expect(parsed.items).toMatchObject([{ id: 'w1', projectId: web.id }]);
  });

  it('list_reports rejects an invalid cursor with a tool error', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const res = await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'list_reports', arguments: { cursor: 'not-a-cursor' } });
    const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('invalid cursor');
  });

  it('list_reports and get_report write audit rows with the key id and filters', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await seedReport(db, project.id, 'r1', '2026-08-01T10:00:00.000Z', { distilled: distilled() });
    const app = createApp();
    const env = appEnv(db);
    await rpc(app, env, key.key, 'tools/call', { name: 'list_reports', arguments: { severity: 'high', limit: 5 } });
    await rpc(app, env, key.key, 'tools/call', { name: 'get_report', arguments: { id: 'r1' } });
    const listed = await auditRows(db, 'mcp.reports.list');
    expect(listed).toHaveLength(1);
    expect(listed[0].key_id).toBe(key.id);
    expect(JSON.parse(listed[0].payload_json)).toEqual({ severity: 'high', limit: 5, cursor: null });
    const got = await auditRows(db, 'mcp.report.get');
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ key_id: key.id, target: 'r1' });
    expect(JSON.parse(got[0].payload_json)).toEqual({});
  });

  it('get_report returns the full record with raw text, stored context, distilled fields, and attachment refs', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await seedReport(db, project.id, 'r1', '2026-08-01T10:00:00.000Z', {
      distilled: distilled({ suggested_cause: 'a cause', provider: 'openai' }),
      context: {
        url: 'https://app.example/checkout',
        title: 'Checkout',
        userAgent: 'ua',
        viewport: { width: 1280, height: 720 },
        language: 'en',
        console: [],
        screenshotRef: 'shots/app/s.png',
        replayRef: 'replays/app/r.json'
      }
    });
    const app = createApp();
    const parsed = JSON.parse(toolResultText((await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'get_report', arguments: { id: 'r1' } })).body)) as {
      id: string;
      projectId: string;
      projectName: string;
      createdAt: string;
      status: string;
      distillState: string;
      untrusted_visitor_content: { notice: string; raw: string; context: Record<string, unknown>; distilled: Record<string, unknown> | null };
      attachments: Array<{ ref: string; kind: string }>;
    };
    expect(parsed).toMatchObject({ id: 'r1', projectId: project.id, projectName: 'app', status: 'new', distillState: 'done' });
    expect(parsed.untrusted_visitor_content.raw).toBe('raw r1');
    expect((parsed.untrusted_visitor_content.context as { url: string }).url).toBe('https://app.example/checkout');
    expect(parsed.untrusted_visitor_content.distilled).toMatchObject({ title: 'Title', severity: 'high', suggested_cause: 'a cause' });
    expect(parsed.attachments).toEqual([
      { ref: 'shots/app/s.png', kind: 'screenshot' },
      { ref: 'replays/app/r.json', kind: 'replay' }
    ]);
  });

  it('get_report errors on unknown and foreign ids without leaking data', async () => {
    const { db, key } = await setup();
    const otherId = await seedUser(db, 'mcp-getreport-other@x.test', 'password123', 'OTHER');
    const otherProject = await createProject(db, otherId, 'other');
    await seedReport(db, otherProject.id, 'foreign1', '2026-08-01T10:00:00.000Z', { distilled: distilled() });
    const app = createApp();
    const env = appEnv(db);
    for (const id of ['ghost', 'foreign1']) {
      const res = await rpc(app, env, key.key, 'tools/call', { name: 'get_report', arguments: { id } });
      const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe('report not found');
    }
    const audits = await auditRows(db, 'mcp.report.get');
    expect(audits.map((a) => a.target)).toEqual(['ghost', 'foreign1']);
    expect(JSON.stringify(audits)).not.toContain('raw foreign1');
  });
});

describe('mcp get_asset tool', () => {
  function r2Mock() {
    return {
      get: vi.fn().mockResolvedValue({ body: 'bytes' }),
      delete: vi.fn().mockResolvedValue(undefined)
    };
  }

  async function auditRows(db: Awaited<ReturnType<typeof createTestD1>>, action: string): Promise<Array<{ key_id: string; target: string; payload_json: string }>> {
    const res = (await db.prepare('SELECT key_id, target, payload_json FROM management_audit WHERE action = ? ORDER BY created_at')
      .bind(action)
      .all()) as { results: Array<{ key_id: string; target: string; payload_json: string }> };
    return res.results;
  }

  it('returns a 15-minute token URL for an owned ref and the URL serves the object', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 100);
    const r2 = r2Mock();
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: r2 as unknown as Env['SCREENSHOTS'] });
    const res = await rpc(app, env, key.key, 'tools/call', { name: 'get_asset', arguments: { ref: 'shots/app/a.png' } });
    expect(res.status).toBe(200);
    const parsed = JSON.parse(toolResultText(res.body)) as { url: string; expiresAt: string };
    expect(parsed.url).toContain('/api/v1/assets/shots/app/a.png?token=');
    expect(new Date(parsed.expiresAt).getTime()).toBeGreaterThan(Date.now() + 14 * 60 * 1000);
    const assetUrl = new URL(parsed.url);
    const asset = await app.request(assetUrl.pathname + assetUrl.search, {}, env);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toBe('image/png');
    expect(await asset.text()).toBe('bytes');
    expect(r2.get).toHaveBeenCalledWith('shots/app/a.png');
    const audits = await auditRows(db, 'mcp.asset.get');
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ key_id: key.id, target: 'shots/app/a.png' });
  });

  it('errors on foreign and unknown refs without issuing a URL', async () => {
    const { db, key } = await setup();
    const otherId = await seedUser(db, 'mcp-asset-other@x.test', 'password123', 'OTHER');
    const otherProject = await createProject(db, otherId, 'other');
    await insertUpload(db, 'shots/other/owned.png', otherProject.id, 'screenshot', 100);
    const r2 = r2Mock();
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: r2 as unknown as Env['SCREENSHOTS'] });
    for (const ref of ['shots/other/owned.png', 'ghost/x.png']) {
      const res = await rpc(app, env, key.key, 'tools/call', { name: 'get_asset', arguments: { ref } });
      const result = res.body.result as { isError?: boolean; content: Array<{ text: string }> };
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe('asset not found');
    }
    expect(r2.get).not.toHaveBeenCalled();
    const audits = await auditRows(db, 'mcp.asset.get');
    expect(audits.map((a) => JSON.parse(a.payload_json).reason)).toEqual(['not found', 'not found']);
  });

  it('rejects the asset URL with 403 for a wrong or expired token', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 100);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: r2GetOnly() as unknown as Env['SCREENSHOTS'] });
    const bad = await app.request('/api/v1/assets/shots/app/a.png?token=1.deadbeef', {}, env);
    expect(bad.status).toBe(403);
    const none = await app.request('/api/v1/assets/shots/app/a.png', {}, env);
    expect(none.status).toBe(403);
  });

  function r2GetOnly() {
    return { get: vi.fn().mockResolvedValue({ body: 'bytes' }) };
  }
});

describe('readonly management keys', () => {
  async function setupReadonly() {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mcpro@x.test', 'password123', 'MCPRO');
    const key = await createManagementKey(db, ownerId, 'agent', true);
    return { db, ownerId, key };
  }

  it('mutating tools return "readonly key" and audit key.readonly_denied for each denied call', async () => {
    const { db, key, ownerId } = await setupReadonly();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 100);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const apply = await rpc(app, env, key.key, 'tools/call', { name: 'apply_config', arguments: { config: { version: 1 } } });
    expect(apply.status).toBe(200);
    const applyResult = apply.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(applyResult.isError).toBe(true);
    expect(applyResult.content[0].text).toBe('readonly key');
    const delRes = await rpc(app, env, key.key, 'tools/call', { name: 'delete_storage_object', arguments: { ref: 'shots/app/a.png' } });
    const delResult = delRes.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(delResult.isError).toBe(true);
    expect(delResult.content[0].text).toBe('readonly key');
    const clear = await rpc(app, env, key.key, 'tools/call', { name: 'clear_project_storage', arguments: { project: 'app' } });
    const clearResult = clear.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(clearResult.isError).toBe(true);
    expect(clearResult.content[0].text).toBe('readonly key');
    expect(del).not.toHaveBeenCalled();
    const rows = (await db.prepare(
      "SELECT key_id, action, target FROM management_audit WHERE action = 'key.readonly_denied' ORDER BY created_at"
    ).bind().all()) as { results: Array<{ key_id: string; action: string; target: string }> };
    expect(rows.results.map((r) => r.target)).toEqual(['apply_config', 'delete_storage_object', 'clear_project_storage']);
    expect(rows.results.every((r) => r.key_id === key.id)).toBe(true);
    expect((await db.prepare('SELECT ref FROM uploads').bind().all()).results).toHaveLength(1);
  });

  it('read tools stay available for a readonly key', async () => {
    const { db, key, ownerId } = await setupReadonly();
    await createProject(db, ownerId, 'app');
    const app = createApp();
    const env = appEnv(db);
    const projects = await rpc(app, env, key.key, 'tools/call', { name: 'list_projects', arguments: {} });
    expect(projects.status).toBe(200);
    const parsed = JSON.parse(toolResultText(projects.body)) as { projects: Array<{ name: string }> };
    expect(parsed.projects.map((p) => p.name)).toEqual(['app']);
    const config = await rpc(app, env, key.key, 'tools/call', { name: 'get_config', arguments: {} });
    expect(config.status).toBe(200);
    expect(JSON.parse(toolResultText(config.body))).toHaveProperty('etag');
  });
});

describe('mcp storage tools', () => {
  async function addSubmission(
    db: Awaited<ReturnType<typeof createTestD1>>,
    projectId: string,
    id: string,
    context: Record<string, unknown>
  ): Promise<void> {
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, projectId, 't1', 'raw', JSON.stringify(context), new Date().toISOString())
      .run();
  }

  async function auditRow(db: Awaited<ReturnType<typeof createTestD1>>, action: string): Promise<{ key_id: string; action: string; target: string; payload_json: string } | null> {
    return (await db.prepare(
      'SELECT key_id, action, target, payload_json FROM management_audit WHERE action = ? ORDER BY created_at DESC LIMIT 1'
    ).bind(action).first()) as { key_id: string; action: string; target: string; payload_json: string } | null;
  }

  it('tools/call list_storage returns usage, quota, and owner-scoped objects sorted size DESC', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/small.png', project.id, 'screenshot', 100);
    await insertUpload(db, 'replays/app/big.json', project.id, 'replay', 9000);
    const otherId = await seedUser(db, 'mcp-other@x.test', 'password123', 'OTHER');
    const otherProject = await createProject(db, otherId, 'other');
    await insertUpload(db, 'shots/other/hidden.png', otherProject.id, 'screenshot', 999_999);
    const app = createApp();
    const { status, body } = await rpc(app, appEnv(db), key.key, 'tools/call', { name: 'list_storage', arguments: {} });
    expect(status).toBe(200);
    const parsed = JSON.parse(toolResultText(body)) as {
      usedBytes: number;
      objectCount: number;
      quotaBytes: number;
      truncated: boolean;
      objects: Array<{ ref: string; project: string; projectName: string; kind: string; size: number }>;
    };
    expect(parsed.usedBytes).toBe(9100);
    expect(parsed.objectCount).toBe(2);
    expect(parsed.quotaBytes).toBe(1024 * 1024 * 1024);
    expect(parsed.truncated).toBe(false);
    expect(parsed.objects.map((o) => o.ref)).toEqual(['replays/app/big.json', 'shots/app/small.png']);
    expect(parsed.objects[0]).toMatchObject({ project: project.id, projectName: 'app', kind: 'replay', size: 9000 });
    expect(JSON.stringify(parsed)).not.toContain('other');
  });

  it('tools/call delete_storage_object deletes the R2 object and the row and audits with the key id', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    await db.prepare('UPDATE uploads SET created_at = ?').bind(new Date(Date.now() - 72 * 3_600_000).toISOString()).run();
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const { status, body } = await rpc(app, env, key.key, 'tools/call', {
      name: 'delete_storage_object',
      arguments: { ref: 'shots/app/a.png' }
    });
    expect(status).toBe(200);
    const result = body.result as { isError?: boolean; content: Array<{ type: string; text: string }> };
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toEqual({ ok: true });
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('shots/app/a.png');
    const rows = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(rows.results).toEqual([]);
    const audit = await auditRow(db, 'storage.object_deleted');
    expect(audit).toMatchObject({ key_id: key.id, action: 'storage.object_deleted', target: 'shots/app/a.png' });
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({});
  });

  it('tools/call delete_storage_object errors on unknown and foreign refs without deleting', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    const otherId = await seedUser(db, 'mcp-other2@x.test', 'password123', 'OTHER2');
    const otherProject = await createProject(db, otherId, 'other');
    await insertUpload(db, 'shots/other/owned.png', otherProject.id, 'screenshot', 9000);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const foreign = await rpc(app, env, key.key, 'tools/call', {
      name: 'delete_storage_object',
      arguments: { ref: 'shots/other/owned.png' }
    });
    const foreignResult = foreign.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(foreignResult.isError).toBe(true);
    expect(foreignResult.content[0].text).toBe('object not found');
    const unknown = await rpc(app, env, key.key, 'tools/call', {
      name: 'delete_storage_object',
      arguments: { ref: 'ghost/x.png' }
    });
    const unknownResult = unknown.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(unknownResult.isError).toBe(true);
    expect(unknownResult.content[0].text).toBe('object not found');
    expect(del).not.toHaveBeenCalled();
    const audit = (await db.prepare(
      "SELECT key_id, action, target, payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'shots/other/owned.png'"
    ).bind().first()) as { key_id: string; action: string; target: string; payload_json: string } | null;
    expect(audit).toMatchObject({ key_id: key.id, action: 'storage.apply.rejected', target: 'shots/other/owned.png' });
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({ reason: 'not found' });
  });

  it('tools/call clear_project_storage clears refs, uploads, and submissions for one named project and audits', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    await insertUpload(db, 'shots/app/orphan.png', project.id, 'screenshot', 1000);
    await addSubmission(db, project.id, 's1', { screenshotRef: 'shots/app/a.png', replayRef: 'shots/app/ghost.png' });
    const otherId = await seedUser(db, 'mcp-other3@x.test', 'password123', 'OTHER3');
    const otherProject = await createProject(db, otherId, 'other');
    await insertUpload(db, 'shots/other/keep.png', otherProject.id, 'screenshot', 999_000);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const { status, body } = await rpc(app, env, key.key, 'tools/call', {
      name: 'clear_project_storage',
      arguments: { project: 'app' }
    });
    expect(status).toBe(200);
    const result = body.result as { isError?: boolean; content: Array<{ type: string; text: string }> };
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toEqual({ ok: true, deletedObjects: 3, deletedSubmissions: 1 });
    for (const ref of ['shots/app/a.png', 'shots/app/orphan.png', 'shots/app/ghost.png']) {
      expect(del).toHaveBeenCalledWith(ref);
    }
    const uploads = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(uploads.results.map((r) => r.ref)).toEqual(['shots/other/keep.png']);
    const submissions = (await db.prepare('SELECT id FROM submissions').bind().all()) as { results: Array<{ id: string }> };
    expect(submissions.results.map((r) => r.id)).toEqual([]);
    const audit = await auditRow(db, 'storage.cleared');
    expect(audit).toMatchObject({ key_id: key.id, action: 'storage.cleared', target: 'app' });
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({ deletedObjects: 3, deletedSubmissions: 1 });
  });

  it('tools/call clear_project_storage errors on unknown and foreign projects and audits the rejection', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const otherId = await seedUser(db, 'mcp-other4@x.test', 'password123', 'OTHER4');
    const otherProject = await createProject(db, otherId, 'other');
    await insertUpload(db, 'shots/other/owned.png', otherProject.id, 'screenshot', 9000);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const unknown = await rpc(app, env, key.key, 'tools/call', {
      name: 'clear_project_storage',
      arguments: { project: 'nope' }
    });
    const unknownResult = unknown.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(unknownResult.isError).toBe(true);
    expect(unknownResult.content[0].text).toBe('project not found');
    const foreign = await rpc(app, env, key.key, 'tools/call', {
      name: 'clear_project_storage',
      arguments: { project: 'other' }
    });
    const foreignResult = foreign.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(foreignResult.isError).toBe(true);
    expect(foreignResult.content[0].text).toBe('project not found');
    expect(del).not.toHaveBeenCalled();
    const audit = (await db.prepare(
      "SELECT payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'nope'"
    ).bind().first()) as { payload_json: string } | null;
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({ reason: 'project not found' });
  });

  it('tools/call clear_project_storage errors on a duplicate project name without deleting', async () => {
    const { db, key, ownerId } = await setup();
    await createProject(db, ownerId, 'dup');
    const dup = await createProject(db, ownerId, 'dup');
    await insertUpload(db, 'shots/dup/a.png', dup.id, 'screenshot', 5000);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const { status, body } = await rpc(app, env, key.key, 'tools/call', {
      name: 'clear_project_storage',
      arguments: { project: 'dup' }
    });
    expect(status).toBe(200);
    const result = body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('duplicate project name');
    expect(del).not.toHaveBeenCalled();
    const uploads = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(uploads.results.map((r) => r.ref)).toEqual(['shots/dup/a.png']);
    const audit = (await db.prepare(
      "SELECT payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'dup'"
    ).bind().first()) as { payload_json: string } | null;
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({ reason: 'duplicate project name' });
  });

  it('tools/call delete_storage_object and clear_project_storage reject missing required arguments with -32602', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const env = appEnv(db);
    const del = await rpc(app, env, key.key, 'tools/call', { name: 'delete_storage_object', arguments: {} });
    const delResult = del.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(delResult.isError).toBe(true);
    expect(delResult.content[0].text).toContain('-32602');
    const clear = await rpc(app, env, key.key, 'tools/call', { name: 'clear_project_storage', arguments: {} });
    const clearResult = clear.body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(clearResult.isError).toBe(true);
    expect(clearResult.content[0].text).toContain('-32602');
  });
});
