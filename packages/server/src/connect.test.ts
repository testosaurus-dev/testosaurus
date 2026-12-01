import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSnippet } from '@testosaurus/shared';
import { BASE, SECRET, USERS, VERSION, createKit } from './connect-test-kit';
import type { ConnectKit } from './connect-test-kit';
import { createManagementKey, hashKey, listManagementKeys } from './db/management-keys';
import { managementKeyItem } from './management-keys';
import { approveConnectRequest, findByDeviceCode, findByUserCode } from './db/connect-requests';
import type { ApproveInput, ConnectRequest } from './db/connect-requests';
import { hashUserCode } from './connect-codes';

interface StartAnswer {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

interface Connected {
  status: string;
  account: { email: string; plan: string };
  project: { id: string; name: string; created: boolean; domains: string[]; dashboard_url: string };
  widget: { endpoint: string; app_token: string; script_url: string; snippet: string };
  management_key: { key: string; id: string; name: string; scope: string };
  mcp: { url: string };
  docs: string;
}

const START = { client: 'claude-code', device_name: 'dev-laptop', app: { name: 'my-app', framework: 'next-app', domains: ['localhost', 'app.example.com'] } };

let kit: ConnectKit;

beforeAll(async () => {
  kit = await createKit();
});

beforeEach(async () => {
  await kit.reset();
});

afterAll(async () => {
  await kit.settle();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function start(body: unknown = START, request: { ip?: string; cf?: { country?: string; city?: string }; headers?: Record<string, string> } = {}): Promise<StartAnswer> {
  const res = await kit.agent('/api/v1/connect', { json: body, ...request });
  expect(res.status).toBe(200);
  const answer = (await res.json()) as StartAnswer;
  await kit.settle();
  return answer;
}

async function stored(answer: StartAnswer): Promise<ConnectRequest> {
  return (await findByDeviceCode(kit.db, answer.device_code))!;
}

async function approve(request: ConnectRequest, overrides: Partial<ApproveInput> = {}): Promise<string> {
  const result = await approveConnectRequest(kit.db, {
    requestId: request.id,
    ownerId: USERS.owner.id,
    project: { kind: 'create', name: request.appName ?? 'My app' },
    domains: request.domains,
    approvedDomains: request.domains,
    projectLimit: 5,
    approver: { country: 'RO', city: 'Bucharest' },
    now: new Date(),
    ...overrides
  });
  if (!result.ok) throw new Error(`approval failed: ${result.reason}`);
  return result.projectId;
}

async function approved(body: unknown = START, request: { cf?: { country?: string; city?: string } } = {}) {
  const answer = await start(body, request);
  const row = await stored(answer);
  const projectId = await approve(row);
  return { answer, row, projectId };
}

function poll(deviceCode: string, request: { ip?: string; cf?: { country?: string; city?: string } } = {}): Promise<Response> {
  return kit.agent('/api/v1/connect/token', { json: { device_code: deviceCode }, ...request });
}

async function count(table: string, where = '1 = 1', ...binds: unknown[]): Promise<number> {
  return ((await kit.db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`).bind(...binds).first()) as { c: number }).c;
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });
}

async function withFile<T>(text: string, use: (path: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'connect-'));
  try {
    const path = join(directory, 'answer.json');
    await writeFile(path, text);
    return await use(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('POST /api/v1/connect', () => {
  it('answers the device-flow body with links on the platform origin', async () => {
    const res = await kit.agent('/api/v1/connect', { json: START });
    expect(res.status).toBe(200);
    const body = (await res.json()) as StartAnswer;
    expect(Object.keys(body)).toEqual(['device_code', 'user_code', 'verification_uri', 'verification_uri_complete', 'expires_in', 'interval']);
    expect(body.device_code).toMatch(/^dc_[0-9a-f]{48}$/);
    expect(body.user_code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
    expect(body.verification_uri).toBe(`${BASE}/connect`);
    expect(body.verification_uri_complete).toBe(`${BASE}/connect?code=${body.user_code}&agent=claude-code`);
    expect(body.expires_in).toBe(900);
    expect(body.interval).toBe(5);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('answers compact one-line JSON', async () => {
    const res = await kit.agent('/api/v1/connect', { json: START });
    const text = await res.text();
    expect(text).not.toMatch(/[\r\n]/);
    expect(text).toMatch(/^\{"device_code":"dc_[0-9a-f]{48}","user_code":"/);
  });

  it('gives the lines connect.md reads with grep a stable shape', async () => {
    const res = await kit.agent('/api/v1/connect', { json: START });
    const text = await res.text();
    const lines = await withFile(text, (path) => run('grep', ['-oE', '"(user_code|verification_uri_complete|expires_in|error|error_description)":("[^"]*"|[0-9]+)', path]));
    expect(lines.trim().split('\n')).toEqual([
      expect.stringMatching(/^"user_code":"[A-Z]{4}-[A-Z]{4}"$/),
      expect.stringMatching(/^"verification_uri_complete":"http:\/\/localhost:8787\/connect\?code=[A-Z]{4}-[A-Z]{4}&agent=claude-code"$/),
      '"expires_in":900'
    ]);
    const device = await withFile(text, (path) => run('sed', ['-n', 's/.*"device_code":"\\(dc_[0-9a-f]*\\)".*/\\1/p', path]));
    expect(device.trim()).toMatch(/^dc_[0-9a-f]{48}$/);
    const interval = await withFile(text, (path) => run('sed', ['-n', 's/.*"interval":\\([0-9]*\\).*/\\1/p', path]));
    expect(interval.trim()).toBe('5');
  });

  it('stores only hashes, the cleaned fields and the requester location from the edge', async () => {
    const answer = await start(START, { cf: { country: 'RO', city: 'Bucharest' } });
    const row = (await kit.db.prepare('SELECT * FROM connect_requests').first()) as Record<string, unknown>;
    expect(row).toMatchObject({
      device_code_hash: await hashKey(answer.device_code),
      user_code_hash: await hashUserCode(SECRET, answer.user_code.replace('-', '')),
      status: 'pending',
      client: 'claude-code',
      device_name: 'dev-laptop',
      app_name: 'my-app',
      framework: 'next-app',
      domains_json: '["localhost","app.example.com"]',
      requester_country: 'RO',
      requester_city: 'Bucharest'
    });
    const everything = JSON.stringify(row);
    expect(everything).not.toContain(answer.device_code);
    expect(everything).not.toContain(answer.user_code.replace('-', ''));
    expect(everything).not.toContain(answer.user_code);
    expect((await findByUserCode(kit.db, SECRET, answer.user_code.replace('-', '')))?.id).toBe(row.id);
  });

  it('stores no location when the edge sends none', async () => {
    await start();
    expect(await kit.db.prepare('SELECT requester_country, requester_city FROM connect_requests').first()).toEqual({ requester_country: null, requester_city: null });
  });

  it('keeps a two-letter country and the Tor marker, and drops the unknown-country placeholder', async () => {
    await start(START, { cf: { country: 'XX', city: 'Nowhere' } });
    await start(START, { cf: { country: 'T1' } });
    await start(START, { cf: { country: 'ro', city: '' } });
    await start(START, { cf: { country: 'T2', city: '' } });
    await start(START, { cf: { country: 'DE', city: 'Berlin' } });
    const rows = (await kit.db.prepare('SELECT requester_country AS country, requester_city AS city FROM connect_requests ORDER BY rowid').all()).results;
    expect(rows).toEqual([
      { country: null, city: 'Nowhere' },
      { country: 'T1', city: null },
      { country: null, city: null },
      { country: null, city: null },
      { country: 'DE', city: 'Berlin' }
    ]);
  });

  it('records connect_started without a user and runs the cleanup after answering', async () => {
    await kit.db.prepare("INSERT INTO connect_requests (id, device_code_hash, user_code_hash, client, status, created_at, expires_at) VALUES ('old', 'd-old', 'u-old', 'codex', 'pending', '2026-01-01T00:00:00.000Z', '2026-01-01T00:15:00.000Z')").run();
    const answer = await start();
    const row = await stored(answer);
    const event = (await kit.db.prepare("SELECT user_id, project_id, meta_json FROM activation_events WHERE event = 'connect_started'").first()) as { user_id: string | null; project_id: string | null; meta_json: string };
    expect(event.user_id).toBeNull();
    expect(event.project_id).toBeNull();
    expect(JSON.parse(event.meta_json)).toEqual({ requestId: row.id, client: 'claude-code', framework: 'next-app', domainsCount: 2 });
    expect(await count('connect_requests', "id = 'old'")).toBe(0);
    expect(await count('connect_requests')).toBe(1);
  });

  it('cleans free text and caps its length', async () => {
    const answer = await start({
      client: 'codex',
      device_name: `  dev\u202E\u0000-lap\u0007   top ${'x'.repeat(60)}`,
      app: { name: `\u2066my\u2069   app ${'y'.repeat(100)}`, framework: 'vite', domains: ['localhost'] }
    });
    const row = await stored(answer);
    expect(row.deviceName).toBe(`dev-lap top ${'x'.repeat(28)}`);
    expect(row.deviceName).toHaveLength(40);
    expect(row.appName).toBe(`my app ${'y'.repeat(53)}`);
    expect(row.appName).toHaveLength(60);
  });

  it('stores nothing for empty or missing optional fields', async () => {
    const answer = await start({ client: 'other', device_name: ' \u0000 ', app: { name: '', framework: null } });
    expect(await stored(answer)).toMatchObject({ client: 'other', deviceName: null, appName: null, framework: null, domains: [] });
    const minimal = await start({ client: 'cursor' });
    expect(await stored(minimal)).toMatchObject({ client: 'cursor', deviceName: null, appName: null, framework: null, domains: [] });
    expect(minimal.verification_uri_complete).toBe(`${BASE}/connect?code=${minimal.user_code}&agent=cursor`);
  });

  it('normalises domains, removes duplicates and ignores unknown fields', async () => {
    const answer = await start({ client: 'claude-code', extra: 'ignored', app: { name: 'a', extra: 1, domains: ['LOCALHOST', 'https://App.Example.com/path', 'app.example.com', '127.0.0.1'] } });
    expect((await stored(answer)).domains).toEqual(['localhost', 'app.example.com', '127.0.0.1']);
  });

  it('accepts every client and framework the code knows', async () => {
    for (const client of ['claude-code', 'codex', 'cursor', 'other']) {
      for (const framework of ['next-app', 'next-pages', 'vite', 'html', 'other']) {
        const res = await kit.agent('/api/v1/connect', { json: { client, app: { framework } } });
        expect(res.status, `${client} ${framework}`).toBe(200);
      }
    }
  });

  const rejected: Array<[string, unknown, string]> = [
    ['no client', {}, 'client: must be one of claude-code, codex, cursor, other.'],
    ['an unknown client', { client: 'vim' }, 'client: must be one of claude-code, codex, cursor, other.'],
    ['a client that is not a string', { client: 7 }, 'client: must be one of claude-code, codex, cursor, other.'],
    ['a device name that is not a string', { client: 'codex', device_name: 5 }, 'device_name: must be a string.'],
    ['an app that is not an object', { client: 'codex', app: 'my-app' }, 'app: must be an object.'],
    ['an app name that is not a string', { client: 'codex', app: { name: [] } }, 'app.name: must be a string.'],
    ['an unknown framework', { client: 'codex', app: { framework: 'svelte' } }, 'app.framework: must be one of next-app, next-pages, vite, html, other.'],
    ['domains that are not a list', { client: 'codex', app: { domains: 'localhost' } }, 'app.domains: must be a list of hostnames.'],
    ['eleven domains', { client: 'codex', app: { domains: Array.from({ length: 11 }, (_, index) => `d${index}.example.com`) } }, 'app.domains: at most 10 hosts.'],
    ['a domain that is not a string', { client: 'codex', app: { domains: ['localhost', 4] } }, 'app.domains[1]: must be a string.'],
    ['a wildcard', { client: 'codex', app: { domains: ['*'] } }, 'app.domains[0]: * is not a valid host. Hosts only, no port or path, no wildcards.'],
    ['a wildcard subdomain', { client: 'codex', app: { domains: ['localhost', '*.vercel.app'] } }, 'app.domains[1]: *.vercel.app is not a valid host. Hosts only, no port or path, no wildcards.'],
    ['a port without a host', { client: 'codex', app: { domains: [':3000'] } }, 'app.domains[0]: :3000 is not a valid host. Hosts only, no port or path, no wildcards.'],
    ['an empty domain', { client: 'codex', app: { domains: [''] } }, 'app.domains[0]: An empty entry is not a valid host. Hosts only, no port or path, no wildcards.'],
    ['a body that is not an object', ['codex'], 'The request body must be a JSON object.'],
    ['a null body', null, 'The request body must be a JSON object.']
  ];

  it.each(rejected)('answers 400 naming the field for %s', async (_name, body, description) => {
    const res = await kit.agent('/api/v1/connect', { json: body });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request', error_description: description });
    expect(await count('connect_requests')).toBe(0);
    expect(kit.limiters.bootstrap.keys).toEqual([]);
  });

  it('answers 400 for text that is not JSON', async () => {
    const res = await kit.agent('/api/v1/connect', { method: 'POST', body: 'client=codex', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request', error_description: 'The request body must be a JSON object.' });
  });

  it('never puts a double quote inside error_description, even when the agent sent one', async () => {
    const res = await kit.agent('/api/v1/connect', { json: { client: 'codex', app: { domains: ['"quoted\\".example.com\n'] } } });
    expect(res.status).toBe(400);
    const text = await res.text();
    const description = (JSON.parse(text) as { error_description: string }).error_description;
    expect(description).toBe('app.domains[0]: \'quoted/\'.example.com is not a valid host. Hosts only, no port or path, no wildcards.');
    expect(description).not.toContain('"');
    const matched = await withFile(text, (path) => run('grep', ['-oE', '"error_description":"[^"]*"', path]));
    expect(matched.trim()).toBe(`"error_description":"${description}"`);
  });

  it('refuses a body above 4 KB', async () => {
    const res = await kit.agent('/api/v1/connect', { json: { client: 'codex', app: { name: 'x'.repeat(5000) } } });
    expect(res.status).toBe(413);
    expect(await count('connect_requests')).toBe(0);
  });

  it('limits starts per client address and answers 429 with Retry-After', async () => {
    const ok = await kit.agent('/api/v1/connect', { json: START, ip: '203.0.113.9' });
    expect(ok.status).toBe(200);
    kit.limiters.bootstrap.ok = false;
    const res = await kit.agent('/api/v1/connect', { json: START, ip: '203.0.113.9' });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect(kit.limiters.bootstrap.keys).toEqual(['connect-start:203.0.113.9', 'connect-start:203.0.113.9']);
    expect(await count('connect_requests')).toBe(1);
  });

  it('keys the limit on the /64 for IPv6 clients', async () => {
    await kit.agent('/api/v1/connect', { json: START, ip: '2001:db8:1:2:aaaa:bbbb:cccc:dddd' });
    expect(kit.limiters.bootstrap.keys).toEqual(['connect-start:2001:db8:1:2::/64']);
  });

  async function fillPending(total: number): Promise<void> {
    await kit.db.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO connect_requests (id, device_code_hash, user_code_hash, client, status, created_at, expires_at)
       SELECT 'bulk-' || i, 'bulk-device-' || i, 'bulk-user-' || i, 'codex', 'pending', ?, ? FROM n`
    )
      .bind(total, new Date().toISOString(), new Date(Date.now() + 600_000).toISOString())
      .run();
  }

  it('answers 503 once 5,000 requests are pending, and accepts one fewer', async () => {
    await fillPending(4999);
    expect((await kit.agent('/api/v1/connect', { json: START })).status).toBe(200);
    await kit.settle();
    const res = await kit.agent('/api/v1/connect', { json: START });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'temporarily_unavailable' });
    expect(await count('connect_requests')).toBe(5000);
  });

  it('does not count expired or decided requests against the cap', async () => {
    await fillPending(4999);
    await kit.db.prepare("UPDATE connect_requests SET status = 'denied' WHERE id LIKE 'bulk-1%'").run();
    expect((await kit.agent('/api/v1/connect', { json: START })).status).toBe(200);
    expect((await kit.agent('/api/v1/connect', { json: START })).status).toBe(200);
  });

  it('answers 404 and stores nothing while the flag is not on', async () => {
    for (const flag of [undefined, '', 'off', 'ON', 'true']) {
      await kit.reset({ CONNECT_FLOW: flag });
      const res = await kit.agent('/api/v1/connect', { json: START });
      expect(res.status, String(flag)).toBe(404);
      expect(await res.json()).toEqual({ error: 'not found' });
    }
    expect(await count('connect_requests')).toBe(0);
  });

  it('never writes a request body to the logs', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => undefined));
    const secretName = 'logging-canary-device';
    const answer = await start({ client: 'codex', device_name: secretName, app: { name: 'canary-app', domains: ['canary.example.com'] } });
    await kit.agent('/api/v1/connect', { json: { client: 'nope', device_name: secretName } });
    await poll(answer.device_code);
    await kit.settle();
    const logged = spies.flatMap((spy) => spy.mock.calls.map((call) => JSON.stringify(call))).join('\n');
    expect(logged).not.toContain(secretName);
    expect(logged).not.toContain('canary');
    expect(logged).not.toContain(answer.device_code);
    expect(logged).not.toContain(answer.user_code);
  });

  it('does not answer GET', async () => {
    const res = await kit.agent('/api/v1/connect');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/connect/token', () => {
  it('answers authorization_pending while the human has not decided', async () => {
    const answer = await start();
    const res = await poll(answer.device_code);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'authorization_pending', error_description: 'Waiting for approval in the browser.' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('pragma')).toBe('no-cache');
    expect(kit.limiters.rate.keys).toEqual([`connect-poll:${await hashKey(answer.device_code)}`]);
  });

  it('answers slow_down with a ten-second interval when the code is polled too fast', async () => {
    const answer = await start();
    kit.limiters.rate.ok = false;
    const res = await poll(answer.device_code);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'slow_down', interval: 10 });
  });

  it('answers slow_down instead of the key, and consumes nothing, when the limiter fails', async () => {
    const { answer } = await approved();
    kit.limiters.rate.ok = false;
    const res = await poll(answer.device_code);
    expect(await res.json()).toEqual({ error: 'slow_down', interval: 10 });
    expect(await count('management_keys')).toBe(0);
    kit.limiters.rate.ok = true;
    expect((await poll(answer.device_code)).status).toBe(200);
  });

  it('answers access_denied after a deny', async () => {
    const answer = await start();
    await kit.db.prepare("UPDATE connect_requests SET status = 'denied', owner_id = ? WHERE device_code_hash = ?").bind(USERS.owner.id, await hashKey(answer.device_code)).run();
    const res = await poll(answer.device_code);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'access_denied' });
  });

  it('answers expired_token for a pending or an approved request past its expiry', async () => {
    const pending = await start();
    await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE device_code_hash = ?").bind(await hashKey(pending.device_code)).run();
    expect(await (await poll(pending.device_code)).json()).toEqual({ error: 'expired_token' });
    const { answer } = await approved();
    await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE device_code_hash = ?").bind(await hashKey(answer.device_code)).run();
    const res = await poll(answer.device_code);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'expired_token' });
    expect(await count('management_keys')).toBe(0);
  });

  it('answers invalid_grant for an unknown code and counts it against the address', async () => {
    const res = await poll('dc_' + 'a'.repeat(48), { ip: '198.51.100.4' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_grant', error_description: 'Unknown device_code.' });
    expect(kit.limiters.rate.keys).toEqual(['connect-miss:198.51.100.4']);
  });

  it('answers 429 with Retry-After when one address keeps guessing', async () => {
    kit.limiters.rate.ok = false;
    const res = await poll('dc_' + 'b'.repeat(48), { ip: '198.51.100.4' });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(await res.json()).toEqual({ error: 'rate_limited' });
  });

  it('does not touch the per-address miss limit for a known code', async () => {
    const answer = await start();
    await poll(answer.device_code, { ip: '198.51.100.4' });
    expect(kit.limiters.rate.keys.some((key) => key.startsWith('connect-miss:'))).toBe(false);
  });

  it.each([
    ['no device code', {}],
    ['a device code that is not a string', { device_code: 5 }],
    ['a short device code', { device_code: 'dc_abc' }],
    ['uppercase hex', { device_code: 'dc_' + 'A'.repeat(48) }],
    ['the wrong prefix', { device_code: 'sk_' + 'a'.repeat(48) }],
    ['trailing text', { device_code: 'dc_' + 'a'.repeat(48) + '\n' }],
    ['a body that is not an object', 'dc_' + 'a'.repeat(48)]
  ])('answers invalid_request for %s', async (_name, body) => {
    const res = await kit.agent('/api/v1/connect/token', { json: body });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
    expect(kit.limiters.rate.keys).toEqual([]);
  });

  it('answers invalid_request for text that is not JSON', async () => {
    const res = await kit.agent('/api/v1/connect/token', { method: 'POST', body: 'device_code=x', headers: { 'content-type': 'text/plain' } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
  });

  it('refuses a body above 4 KB', async () => {
    const res = await kit.agent('/api/v1/connect/token', { json: { device_code: 'dc_' + 'a'.repeat(48), pad: 'x'.repeat(5000) } });
    expect(res.status).toBe(413);
  });

  it('answers 404 while the flag is not on', async () => {
    const answer = await start();
    await kit.reset({ CONNECT_FLOW: 'off' });
    const res = await poll(answer.device_code);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found' });
  });

  it('delivers the project, the public token, the snippet and a Triage key, once', async () => {
    const { answer, row, projectId } = await approved(START, { cf: { country: 'RO', city: 'Bucharest' } });
    const res = await poll(answer.device_code, { cf: { country: 'DE', city: 'Berlin' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('pragma')).toBe('no-cache');
    const text = await res.text();
    expect(text).not.toMatch(/[\r\n]/);
    const body = JSON.parse(text) as Connected;
    const appToken = (await kit.db.prepare('SELECT token FROM app_tokens WHERE project_id = ?').bind(projectId).first<{ token: string }>())!.token;
    expect(Object.keys(body)).toEqual(['status', 'account', 'project', 'widget', 'management_key', 'mcp', 'docs']);
    expect(body.status).toBe('connected');
    expect(body.account).toEqual({ email: 'owner@example.com', plan: 'Free' });
    expect(body.project).toEqual({ id: projectId, name: 'my-app', created: true, domains: ['localhost', 'app.example.com'], dashboard_url: `${BASE}/dashboard/?project=${projectId}` });
    expect(body.widget.endpoint).toBe(BASE);
    expect(body.widget.app_token).toBe(appToken);
    expect(body.widget.app_token).toMatch(/^pk_[0-9a-f]{48}$/);
    expect(body.widget.script_url).toBe(`${BASE}${VERSION.url}`);
    expect(body.widget.snippet).toBe(installSnippet(BASE, body.widget.script_url, appToken));
    expect(body.widget.snippet).toContain(body.widget.script_url);
    expect(body.widget.snippet).toContain(appToken);
    expect(body.management_key.key).toMatch(/^sk_[0-9a-f]{48}$/);
    expect(body.management_key.scope).toBe('triage');
    expect(body.management_key.name).toBe('Claude Code on dev-laptop · my-app');
    expect(body.mcp).toEqual({ url: `${BASE}/mcp` });
    expect(body.docs).toBe(`${BASE}/docs/connect.md`);
    const keyRow = (await kit.db.prepare('SELECT * FROM management_keys WHERE id = ?').bind(body.management_key.id).first()) as Record<string, unknown>;
    expect(keyRow).toMatchObject({ owner_id: USERS.owner.id, readonly: 1, scope: 'triage', key_hash: await hashKey(body.management_key.key) });
    expect(await kit.db.prepare('SELECT status, key_id, consumer_country, consumer_city FROM connect_requests WHERE id = ?').bind(row.id).first()).toEqual({ status: 'consumed', key_id: body.management_key.id, consumer_country: 'DE', consumer_city: 'Berlin' });
  });

  it('reports a project that already existed as not created', async () => {
    const answer = await start({ ...START, app: { ...START.app, name: 'shop' } });
    const row = await stored(answer);
    await kit.db.prepare("INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES ('p-existing', ?, 'shop', ?, 'shop.example.com')").bind(USERS.owner.id, new Date().toISOString()).run();
    await kit.db.prepare("INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES ('t-existing', 'p-existing', 'pk_existing', 'Web', 'passive', ?)").bind(new Date().toISOString()).run();
    await approve(row, { project: { kind: 'existing', id: 'p-existing', storedDomains: 'shop.example.com' }, domains: ['shop.example.com', 'localhost', 'app.example.com'] });
    const body = (await (await poll(answer.device_code)).json()) as Connected;
    expect(body.project).toEqual({ id: 'p-existing', name: 'shop', created: false, domains: ['shop.example.com', 'localhost', 'app.example.com'], dashboard_url: `${BASE}/dashboard/?project=p-existing` });
    expect(body.widget.app_token).toBe('pk_existing');
    expect(body.management_key.name).toBe('Claude Code on dev-laptop · shop');
  });

  it('names the key without a device, and for a client that has no fixed name', async () => {
    const noDevice = await approved({ client: 'codex', app: { name: 'my-app', domains: ['localhost'] } });
    expect(((await (await poll(noDevice.answer.device_code)).json()) as Connected).management_key.name).toBe('Codex · my-app');
    const other = await approved({ client: 'other', device_name: 'box', app: { name: 'web', domains: ['localhost'] } });
    expect(((await (await poll(other.answer.device_code)).json()) as Connected).management_key.name).toBe('Your coding agent on box · web');
  });

  it('cuts the key name to 80 characters', async () => {
    const long = await approved({ client: 'claude-code', device_name: 'd'.repeat(40), app: { name: 'a'.repeat(60), domains: ['localhost'] } });
    const body = (await (await poll(long.answer.device_code)).json()) as Connected;
    expect(body.management_key.name).toHaveLength(80);
    expect(body.management_key.name.startsWith(`Claude Code on ${'d'.repeat(40)} · `)).toBe(true);
  });

  it('answers invalid_grant on the second call and leaves one key', async () => {
    const { answer } = await approved();
    expect((await poll(answer.device_code)).status).toBe(200);
    const second = await poll(answer.device_code);
    expect(second.status).toBe(400);
    expect(await second.json()).toEqual({ error: 'invalid_grant', error_description: 'This connect request was already completed.' });
    expect(await count('management_keys')).toBe(1);
  });

  it('gives one 200 and one invalid_grant when two polls arrive at once', async () => {
    const { answer } = await approved();
    const responses = await Promise.all([poll(answer.device_code), poll(answer.device_code)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    const failed = responses.find((response) => response.status === 400)!;
    expect(await failed.json()).toEqual({ error: 'invalid_grant', error_description: 'This connect request was already completed.' });
    expect(await count('management_keys')).toBe(1);
    expect(await kit.db.prepare('SELECT scope, readonly FROM management_keys').first()).toEqual({ scope: 'triage', readonly: 1 });
    await kit.settle();
    expect(await count('management_audit', "action = 'connect.consumed'")).toBe(1);
    expect(kit.sent).toHaveLength(1);
  });

  it('extracts and redacts the key with the sed lines connect.md uses', async () => {
    const { answer } = await approved();
    const text = await (await poll(answer.device_code)).text();
    const key = (JSON.parse(text) as Connected).management_key.key;
    const extracted = await withFile(text, (path) => run('sed', ['-n', 's/.*"key":"\\(sk_[0-9a-f]\\{48\\}\\)".*/\\1/p', path]));
    expect(extracted.trim()).toBe(key);
    const redacted = await withFile(text, (path) => run('sed', ['s/"key":"sk_[0-9a-f]\\{48\\}"/"key":"saved in key.txt"/', path]));
    expect(redacted).not.toContain(key);
    expect(redacted).not.toMatch(/sk_[0-9a-f]{48}/);
    const parsed = JSON.parse(redacted) as Connected;
    expect(parsed.management_key.key).toBe('saved in key.txt');
    expect(parsed.widget.app_token).toMatch(/^pk_/);
    expect(parsed.widget.snippet).toContain('Testosaurus.init(');
  });

  it('reads the error word with the sed line connect.md uses', async () => {
    const answer = await start();
    const pending = await (await poll(answer.device_code)).text();
    expect((await withFile(pending, (path) => run('sed', ['-n', 's/.*"error":"\\([a-z_]*\\)".*/\\1/p', path]))).trim()).toBe('authorization_pending');
    kit.limiters.rate.ok = false;
    const slow = await (await poll(answer.device_code)).text();
    expect((await withFile(slow, (path) => run('sed', ['-n', 's/.*"error":"\\([a-z_]*\\)".*/\\1/p', path]))).trim()).toBe('slow_down');
  });

  it('hands the agent a key that reads over MCP, records a fix and cannot change the configuration', async () => {
    const { answer, projectId } = await approved();
    const { management_key: minted } = (await (await poll(answer.device_code)).json()) as Connected;
    await kit.db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind('s-0', projectId, 'key', 'Pay fails', JSON.stringify({ url: 'https://app.example.com/pay', title: 'Pay', userAgent: 'UA', viewport: { width: 1, height: 1 }, language: 'en', console: [] }), JSON.stringify({ title: 'Pay fails', category: 'bug', severity: 'high', summary: 'Pay fails', steps: ['Click pay'] }), 'done', new Date().toISOString(), 'issue-a')
      .run();
    await kit.db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES ('issue-a', ?, 's-0', ?, 'done', 1, 1, ?, ?)")
      .bind(projectId, JSON.stringify({ title: 'Pay fails', category: 'bug', severity: 'high', summary: 'Pay fails', steps: ['Click pay'] }), new Date().toISOString(), new Date().toISOString())
      .run();
    async function tool(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
      const res = await kit.agent('/mcp', {
        json: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        headers: { accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26', authorization: `Bearer ${minted.key}` }
      });
      const result = ((await res.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } }).result;
      return { isError: result.isError === true, text: result.content[0].text };
    }
    const projects = await tool('list_projects', {});
    expect(projects.isError).toBe(false);
    expect(JSON.parse(projects.text).projects).toEqual([expect.objectContaining({ id: projectId, name: 'my-app', domains: ['localhost', 'app.example.com'] })]);
    expect((await tool('record_fix', { issueId: 'issue-a', state: 'proposed', summary: 'Guarded the empty cart.' })).isError).toBe(false);
    expect(await tool('apply_config', { config: { version: 1, projects: [{ name: 'other', create: true }] } })).toEqual({ isError: true, text: 'readonly key' });
    expect(await count('projects')).toBe(1);
  });

  it('records the audit rows, the activation events and one email after the answer', async () => {
    const { answer, row, projectId } = await approved(START, { cf: { country: 'RO', city: 'Bucharest' } });
    const body = (await (await poll(answer.device_code, { cf: { country: 'RO', city: 'Bucharest' } })).json()) as Connected;
    await kit.settle();
    const audit = (await kit.db.prepare("SELECT key_id, action, target, payload_json FROM management_audit WHERE action IN ('key.minted', 'connect.consumed') ORDER BY action").all()).results as Array<{ key_id: string; action: string; target: string; payload_json: string }>;
    expect(audit.map((entry) => entry.action)).toEqual(['connect.consumed', 'key.minted']);
    expect(audit[0]).toMatchObject({ key_id: body.management_key.id, target: row.id });
    expect(JSON.parse(audit[0].payload_json)).toEqual({ projectId, keyId: body.management_key.id, client: 'claude-code' });
    expect(audit[1]).toMatchObject({ key_id: body.management_key.id, target: body.management_key.id });
    expect(JSON.parse(audit[1].payload_json)).toEqual({ name: body.management_key.name, readonly: true, scope: 'triage', via: 'connect' });
    const events = (await kit.db.prepare("SELECT user_id, project_id, event, meta_json FROM activation_events WHERE event IN ('agent_connected', 'mcp_key_created') ORDER BY event").all()).results as Array<{ user_id: string; project_id: string | null; event: string; meta_json: string }>;
    expect(events.map((event) => event.event)).toEqual(['agent_connected', 'mcp_key_created']);
    expect(events[0]).toMatchObject({ user_id: USERS.owner.id, project_id: projectId });
    expect(JSON.parse(events[0].meta_json)).toEqual({ requestId: row.id, client: 'claude-code', keyId: body.management_key.id });
    expect(events[1]).toMatchObject({ user_id: USERS.owner.id, project_id: null });
    expect(JSON.parse(events[1].meta_json)).toEqual({ via: 'connect', scope: 'triage' });
    expect(kit.sent).toHaveLength(1);
    expect(kit.sent[0].to).toBe(USERS.owner.email);
    expect(kit.sent[0].subject).toBe("Claude Code connected to your Testosaurus account");
    expect(kit.sent[0].text).toContain('Claude Code, which called itself “dev-laptop”, connected to your account on');
    expect(kit.sent[0].text).toContain('triage key named “Claude Code on dev-laptop · my-app”');
    expect(kit.sent[0].text).toContain('App: my-app, accepting reports from localhost and app.example.com');
    expect(kit.sent[0].text).toContain('Approximate places, from the network: requested near Bucharest, Romania, approved near Bucharest, Romania, connected near Bucharest, Romania.');
  });

  it('shows a device name written as HTML only as escaped text in the email', async () => {
    const { answer } = await approved({ client: 'claude-code', device_name: '<img src=x onerror=alert(1)>', app: { name: '<b>app</b>', domains: ['localhost'] } });
    expect((await poll(answer.device_code)).status).toBe(200);
    await kit.settle();
    expect(kit.sent).toHaveLength(1);
    expect(kit.sent[0].html).not.toContain('<img src=x');
    expect(kit.sent[0].html).not.toContain('<b>app</b>');
    expect(kit.sent[0].html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(kit.sent[0].subject).toBe("Claude Code connected to your Testosaurus account");
  });

  it('still answers 200 and keeps the key when the email cannot be sent', async () => {
    const { answer } = await approved();
    kit.mail.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await poll(answer.device_code);
    expect(res.status).toBe(200);
    await kit.settle();
    expect(kit.sent).toHaveLength(0);
    expect(await count('management_keys')).toBe(1);
    expect(await count('management_audit', "action = 'connect.consumed'")).toBe(1);
  });

  it('answers 500 server_error and consumes nothing when the version file cannot be read', async () => {
    const { answer } = await approved();
    kit.assets.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await poll(answer.device_code);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
    expect(await count('management_keys')).toBe(0);
    expect((await findByDeviceCode(kit.db, answer.device_code))?.status).toBe('approved');
    kit.assets.fail = false;
    expect((await poll(answer.device_code)).status).toBe(200);
  });

  it('answers 500 server_error and consumes nothing when the version file names no script', async () => {
    const { answer } = await approved();
    kit.env = { ...kit.env, ASSETS: { fetch: async () => Response.json({ nothing: true }) } } as unknown as typeof kit.env;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await poll(answer.device_code);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
    expect(await count('management_keys')).toBe(0);
  });

  it('answers invalid_grant, and consumes nothing, when the project was deleted after the approval', async () => {
    const { answer, projectId } = await approved();
    await kit.db.prepare('DELETE FROM app_tokens WHERE project_id = ?').bind(projectId).run();
    await kit.db.prepare('DELETE FROM projects WHERE id = ?').bind(projectId).run();
    const res = await poll(answer.device_code);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_grant', error_description: 'The project or its app token no longer exists. Start again.' });
    expect(await count('management_keys')).toBe(0);
    expect((await findByDeviceCode(kit.db, answer.device_code))?.status).toBe('approved');
  });

  it('answers invalid_grant when every app token of the project was removed', async () => {
    const { answer, projectId } = await approved();
    await kit.db.prepare('DELETE FROM app_tokens WHERE project_id = ?').bind(projectId).run();
    const res = await poll(answer.device_code);
    expect(await res.json()).toEqual({ error: 'invalid_grant', error_description: 'The project or its app token no longer exists. Start again.' });
    expect(await count('management_keys')).toBe(0);
  });

  it('delivers the oldest live token when the approved one was revoked in the meantime', async () => {
    const { answer, projectId } = await approved();
    const approvedToken = (await findByDeviceCode(kit.db, answer.device_code))!.appTokenId!;
    await kit.db.prepare("UPDATE app_tokens SET revoked_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").bind(approvedToken).run();
    await kit.db.prepare("INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES ('t-late', ?, 'pk_late', 'Web', 'passive', '2030-01-01T00:00:00.000Z')").bind(projectId).run();
    await kit.db.prepare("INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES ('t-early', ?, 'pk_early', 'Web', 'passive', '2029-01-01T00:00:00.000Z')").bind(projectId).run();
    const body = (await (await poll(answer.device_code)).json()) as Connected;
    expect(body.widget.app_token).toBe('pk_early');
  });

  it('does not hand over a key for an approval of another request', async () => {
    const first = await approved();
    const second = await start();
    const res = await poll(second.device_code);
    expect(await res.json()).toMatchObject({ error: 'authorization_pending' });
    expect(await count('management_keys')).toBe(0);
    expect((await poll(first.answer.device_code)).status).toBe(200);
    expect(await count('management_keys')).toBe(1);
  });

  it('reports the plan of the approving account', async () => {
    const { answer } = await approved();
    await kit.db.prepare("UPDATE user SET plan = 'pro' WHERE id = ?").bind(USERS.owner.id).run();
    const body = (await (await poll(answer.device_code)).json()) as Connected;
    expect(body.account.plan).toBe('Pro');
  });
});

describe('GET /connect', () => {
  async function go(query: string): Promise<Response> {
    return kit.agent(`/connect${query}`);
  }

  it('sends a valid code and a known agent to the dashboard', async () => {
    const res = await go('?code=BCDF-GHJK&agent=claude-code');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/dashboard/?connect=BCDFGHJK&agent=claude-code');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('normalises lower case, spaces, hyphens and en dashes', async () => {
    for (const code of ['bcdf-ghjk', 'bcdf%20ghjk', 'BCDFGHJK', 'bcdf%E2%80%93ghjk']) {
      expect((await go(`?code=${code}&agent=codex`)).headers.get('location'), code).toBe('/dashboard/?connect=BCDFGHJK&agent=codex');
    }
  });

  it('keeps no agent when it is missing or unknown', async () => {
    expect((await go('?code=BCDFGHJK')).headers.get('location')).toBe('/dashboard/?connect=BCDFGHJK');
    expect((await go('?code=BCDFGHJK&agent=evil')).headers.get('location')).toBe('/dashboard/?connect=BCDFGHJK');
    expect((await go('?code=BCDFGHJK&agent=%3Cscript%3E')).headers.get('location')).toBe('/dashboard/?connect=BCDFGHJK');
  });

  it('sends everything else to the manual entry state, without the agent', async () => {
    for (const query of ['', '?code=', '?code=ABCDEFGH', '?code=BCDFGHJ', '?code=BCDFGHJKL', '?code=BCDF-GHJ1', '?agent=codex', '?code=//evil.example&agent=codex']) {
      const res = await go(query);
      expect(res.status, query).toBe(302);
      expect(res.headers.get('location'), query).toBe('/dashboard/?connect=');
    }
  });

  it('forwards nothing else, so there is no open redirect', async () => {
    const res = await go('?code=BCDFGHJK&agent=codex&redirect=//evil.example&next=https://evil.example&return_to=/x&connect=ZZZZZZZZ');
    expect(res.headers.get('location')).toBe('/dashboard/?connect=BCDFGHJK&agent=codex');
    const absolute = await go('?redirect=https://evil.example');
    expect(absolute.headers.get('location')).toBe('/dashboard/?connect=');
  });

  it('uses the first value when a parameter repeats', async () => {
    const res = await go('?code=BCDFGHJK&code=LMNPQRST&agent=codex&agent=cursor');
    expect(res.headers.get('location')).toBe('/dashboard/?connect=BCDFGHJK&agent=codex');
  });

  it('only ever redirects to the dashboard or the agents page', async () => {
    for (const query of ['?code=BCDFGHJK', '?code=%00', '?code=%0d%0aSet-Cookie:x', '?agent=%0d%0a', '?code=BCDF%0aGHJK']) {
      const location = (await go(query)).headers.get('location') ?? '';
      expect(location.startsWith('/dashboard/?connect='), query).toBe(true);
      expect(location).not.toMatch(/[\r\n]/);
    }
  });

  it('sends visitors to the agents page while the flag is not on', async () => {
    await kit.reset({ CONNECT_FLOW: 'off' });
    const res = await go('?code=BCDF-GHJK&agent=claude-code');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/docs/agents');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('the committed configuration', () => {
  const config = parse(readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url)), 'utf8')) as {
    vars: Record<string, string>;
    env: { smoke: { vars: Record<string, string> } };
  };

  it('turns the connect flow on for the deployed Worker and for the smoke environment', () => {
    expect(config.vars.CONNECT_FLOW).toBe('on');
    expect(config.env.smoke.vars.CONNECT_FLOW).toBe('on');
  });
});

describe('the client of a collected key', () => {
  it.each(['claude-code', 'codex', 'cursor', 'other'] as const)('is stored from the request: %s', async (client) => {
    const answer = await start({ ...START, client });
    await approve(await stored(answer));

    const body = (await (await poll(answer.device_code)).json()) as Connected;

    expect(await kit.db.prepare('SELECT client FROM management_keys WHERE id = ?').bind(body.management_key.id).first()).toEqual({ client });
    const listed = (await listManagementKeys(kit.db, USERS.owner.id)).map(managementKeyItem);
    expect(listed).toEqual([expect.objectContaining({ id: body.management_key.id, client, scope: 'triage', readonly: true })]);
  });

  it('is null for a key made by hand or by the bootstrap prompt, and older keys keep null', async () => {
    const manual = await createManagementKey(kit.db, USERS.owner.id, 'by hand');
    const triage = await createManagementKey(kit.db, USERS.owner.id, 'agent triage', true, true);
    const answer = await start();
    await approve(await stored(answer));
    const body = (await (await poll(answer.device_code)).json()) as Connected;

    const byId = new Map((await listManagementKeys(kit.db, USERS.owner.id)).map((key) => [key.id, key.client]));

    expect(byId.get(manual.id)).toBeNull();
    expect(byId.get(triage.id)).toBeNull();
    expect(byId.get(body.management_key.id)).toBe('claude-code');
    expect(Object.keys(managementKeyItem((await listManagementKeys(kit.db, USERS.owner.id))[0])).sort()).toEqual(['client', 'createdAt', 'id', 'lastUsedAt', 'name', 'prefix', 'readonly', 'revokedAt', 'scope']);
  });
});
