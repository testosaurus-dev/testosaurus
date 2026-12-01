import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from '../test-env';
import { hashUserCode } from '../connect-codes';
import type { ConnectClient } from '../connect-codes';
import { hashKey, resolveManagementKey } from './management-keys';
import {
  CONNECT_TTL_SECONDS,
  approveConnectRequest,
  cleanupConnectRequests,
  consumeConnectRequest,
  countLivePending,
  createConnectRequest,
  denyConnectRequest,
  findByDeviceCode,
  findByUserCode,
  findLiveToken,
  findOwnedProject,
  listOwnedProjects,
  recordConnectStarted
} from './connect-requests';
import type { ApproveInput, ConnectLocation } from './connect-requests';

const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const NOW = new Date('2026-10-16T21:12:03.000Z');
const BUCHAREST: ConnectLocation = { country: 'RO', city: 'Bucharest' };
const NOWHERE: ConnectLocation = { country: null, city: null };

let db: D1Database;
let ownerId: string;

const RESET_TABLES = ['connect_requests', 'app_tokens', 'projects', 'management_audit', 'management_keys', 'activation_events'];

beforeAll(async () => {
  db = await createTestD1();
  ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
});

beforeEach(async () => {
  for (const table of RESET_TABLES) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare('DELETE FROM account WHERE userId != ?').bind(ownerId).run();
  await db.prepare('DELETE FROM user WHERE id != ?').bind(ownerId).run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function start(overrides: Partial<Parameters<typeof createConnectRequest>[1]> = {}) {
  const created = await createConnectRequest(db, {
    secret: SECRET,
    client: 'claude-code' as ConnectClient,
    deviceName: 'dev-laptop',
    appName: 'my-app',
    framework: 'vite',
    domains: ['localhost', 'app.example.com'],
    requester: BUCHAREST,
    now: NOW,
    ...overrides
  });
  if (!created) throw new Error('the request was not created');
  return created;
}

async function seedProject(id: string, owner: string, name: string, domains: string | null, extra: { archived?: boolean; createdAt?: string } = {}): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains, archived) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, owner, name, extra.createdAt ?? NOW.toISOString(), domains, extra.archived ? 1 : 0)
    .run();
}

async function seedToken(id: string, projectId: string, token: string, createdAt: string, revokedAt: string | null = null): Promise<void> {
  await db.prepare("INSERT INTO app_tokens (id, project_id, token, name, mode, created_at, revoked_at) VALUES (?, ?, ?, 'Web', 'passive', ?, ?)")
    .bind(id, projectId, token, createdAt, revokedAt)
    .run();
}

function approveCreate(requestId: string, overrides: Partial<ApproveInput> = {}): ApproveInput {
  return {
    requestId,
    ownerId,
    project: { kind: 'create', name: 'my-app' },
    domains: ['localhost', 'app.example.com'],
    approvedDomains: ['localhost', 'app.example.com'],
    projectLimit: 5,
    approver: BUCHAREST,
    now: NOW,
    ...overrides
  };
}

async function count(table: string, where = '1 = 1', ...binds: unknown[]): Promise<number> {
  const row = (await db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`).bind(...binds).first()) as { c: number };
  return row.c;
}

async function rawRow(id: string): Promise<Record<string, unknown>> {
  return (await db.prepare('SELECT * FROM connect_requests WHERE id = ?').bind(id).first()) as Record<string, unknown>;
}

describe('migration 0068', () => {
  const columns = '(id, device_code_hash, user_code_hash, client, created_at, expires_at)';

  async function insertRaw(extra: string, values: unknown[]): Promise<void> {
    await db.prepare(`INSERT INTO connect_requests ${columns.replace(')', `, ${extra})`)} VALUES (?, ?, ?, ?, ?, ?, ${values.map(() => '?').join(', ')})`)
      .bind('r1', 'd1', 'u1', 'codex', NOW.toISOString(), NOW.toISOString(), ...values)
      .run();
  }

  it('accepts a minimal row with the defaults the flow relies on', async () => {
    await db.prepare(`INSERT INTO connect_requests ${columns} VALUES (?, ?, ?, ?, ?, ?)`).bind('r1', 'd1', 'u1', 'codex', NOW.toISOString(), NOW.toISOString()).run();
    expect(await rawRow('r1')).toMatchObject({ status: 'pending', domains_json: '[]', project_created: 0, owner_id: null, project_id: null, key_id: null });
  });

  it('refuses unknown clients, frameworks and statuses', async () => {
    await expect(db.prepare(`INSERT INTO connect_requests ${columns} VALUES (?, ?, ?, ?, ?, ?)`).bind('r1', 'd1', 'u1', 'vim', NOW.toISOString(), NOW.toISOString()).run()).rejects.toThrow();
    await expect(insertRaw('framework', ['svelte'])).rejects.toThrow();
    await expect(insertRaw('status', ['expired'])).rejects.toThrow();
    await expect(insertRaw('project_created', [2])).rejects.toThrow();
  });

  it('refuses free text and locations outside their bounds', async () => {
    await expect(insertRaw('device_name', ['x'.repeat(41)])).rejects.toThrow();
    await expect(insertRaw('device_name', [''])).rejects.toThrow();
    await expect(insertRaw('app_name', ['x'.repeat(61)])).rejects.toThrow();
    await expect(insertRaw('requester_country', ['ROU'])).rejects.toThrow();
    await expect(insertRaw('approver_country', ['R'])).rejects.toThrow();
    await expect(insertRaw('consumer_city', ['x'.repeat(81)])).rejects.toThrow();
    await expect(insertRaw('requester_city', ['x'.repeat(81)])).rejects.toThrow();
    await expect(insertRaw('approver_city', ['x'.repeat(81)])).rejects.toThrow();
    await expect(insertRaw('consumer_country', ['ROU'])).rejects.toThrow();
    await insertRaw('device_name, app_name, requester_country, requester_city', ['x'.repeat(40), 'y'.repeat(60), 'RO', 'z'.repeat(80)]);
  });

  it('keeps both code hashes unique', async () => {
    await db.prepare(`INSERT INTO connect_requests ${columns} VALUES (?, ?, ?, ?, ?, ?)`).bind('r1', 'd1', 'u1', 'codex', NOW.toISOString(), NOW.toISOString()).run();
    await expect(db.prepare(`INSERT INTO connect_requests ${columns} VALUES (?, ?, ?, ?, ?, ?)`).bind('r2', 'd1', 'u2', 'codex', NOW.toISOString(), NOW.toISOString()).run()).rejects.toThrow(/UNIQUE/);
    await expect(db.prepare(`INSERT INTO connect_requests ${columns} VALUES (?, ?, ?, ?, ?, ?)`).bind('r3', 'd3', 'u1', 'codex', NOW.toISOString(), NOW.toISOString()).run()).rejects.toThrow(/UNIQUE/);
  });

  it('deletes the request with its account and clears the references when a project, token or key goes away', async () => {
    const member = await seedUser(db, 'cascade@example.com', 'password-12345', 'Cascade');
    await seedProject('p1', member, 'shop', 'shop.example.com');
    await seedToken('t1', 'p1', 'pk_one', NOW.toISOString());
    await db.prepare("INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES ('k1', ?, 'k', 'h', 'abcdefgh', 1, ?, 'triage')").bind(member, NOW.toISOString()).run();
    await db.prepare(`INSERT INTO connect_requests ${columns.replace(')', ', owner_id, project_id, app_token_id, key_id, status)')} VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'consumed')`)
      .bind('r1', 'd1', 'u1', 'codex', NOW.toISOString(), NOW.toISOString(), member, 'p1', 't1', 'k1')
      .run();
    await db.prepare('DELETE FROM app_tokens WHERE id = ?').bind('t1').run();
    await db.prepare('DELETE FROM projects WHERE id = ?').bind('p1').run();
    await db.prepare('DELETE FROM management_keys WHERE id = ?').bind('k1').run();
    expect(await rawRow('r1')).toMatchObject({ app_token_id: null, project_id: null, key_id: null, owner_id: member });
    await db.prepare('DELETE FROM user WHERE id = ?').bind(member).run();
    expect(await rawRow('r1')).toBeNull();
  });
});

describe('createConnectRequest', () => {
  it('stores only hashes: no column holds the device code or the user code', async () => {
    const created = await start();
    expect(created.deviceCode).toMatch(/^dc_[0-9a-f]{48}$/);
    expect(created.userCode).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{8}$/);
    const row = await rawRow(created.id);
    expect(row.device_code_hash).toBe(await hashKey(created.deviceCode));
    expect(row.user_code_hash).toBe(await hashUserCode(SECRET, created.userCode));
    const everything = JSON.stringify(row);
    expect(everything).not.toContain(created.deviceCode);
    expect(everything).not.toContain(created.deviceCode.slice(3));
    expect(everything).not.toContain(created.userCode);
    expect(everything).not.toContain(`${created.userCode.slice(0, 4)}-${created.userCode.slice(4)}`);
    expect(everything).not.toMatch(/sk_/);
  });

  it('stores the cleaned fields, the requester location and a fifteen-minute expiry', async () => {
    const created = await start({ framework: 'next-app', domains: ['localhost', 'app.example.com'] });
    expect(created.expiresAt).toBe(new Date(NOW.getTime() + CONNECT_TTL_SECONDS * 1000).toISOString());
    expect(await rawRow(created.id)).toMatchObject({
      status: 'pending',
      client: 'claude-code',
      device_name: 'dev-laptop',
      app_name: 'my-app',
      framework: 'next-app',
      domains_json: '["localhost","app.example.com"]',
      requester_country: 'RO',
      requester_city: 'Bucharest',
      owner_id: null,
      project_id: null,
      created_at: NOW.toISOString(),
      expires_at: created.expiresAt,
      decided_at: null,
      consumed_at: null
    });
  });

  it('stores nulls for missing optional fields and an unknown location', async () => {
    const created = await start({ deviceName: null, appName: null, framework: null, domains: [], requester: NOWHERE });
    expect(await rawRow(created.id)).toMatchObject({ device_name: null, app_name: null, framework: null, domains_json: '[]', requester_country: null, requester_city: null });
  });

  it('retries with a new user code when the first one collides', async () => {
    const first = await start();
    const letters = [...first.userCode].map((letter) => 'BCDFGHJKLMNPQRSTVWXZ'.indexOf(letter));
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementationOnce(((array: Uint8Array) => {
      array.set(letters);
      return array;
    }) as never);
    const second = await start();
    expect(second.userCode).not.toBe(first.userCode);
    expect(await count('connect_requests')).toBe(2);
  });

  it('gives up after three collisions', async () => {
    const first = await start();
    const letters = [...first.userCode].map((letter) => 'BCDFGHJKLMNPQRSTVWXZ'.indexOf(letter));
    const same = ((array: Uint8Array) => {
      array.set(letters);
      return array;
    }) as never;
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementationOnce(same).mockImplementationOnce(same).mockImplementationOnce(same);
    const result = await createConnectRequest(db, { secret: SECRET, client: 'codex', deviceName: null, appName: null, framework: null, domains: [], requester: NOWHERE, now: NOW });
    expect(result).toBeNull();
    expect(spy).toHaveBeenCalledTimes(3);
    expect(await count('connect_requests')).toBe(1);
  });

  it('finds a request by the user code the human types and by the device code the agent holds', async () => {
    const created = await start();
    expect((await findByUserCode(db, SECRET, created.userCode))?.id).toBe(created.id);
    expect((await findByUserCode(db, 'another-secret-0123456789abcdefghijklmn', created.userCode))).toBeNull();
    expect((await findByUserCode(db, SECRET, 'BCDFGHJK'))).toBeNull();
    expect((await findByDeviceCode(db, created.deviceCode))?.id).toBe(created.id);
    expect(await findByDeviceCode(db, 'dc_' + '0'.repeat(48))).toBeNull();
    const found = (await findByDeviceCode(db, created.deviceCode))!;
    expect(found).toMatchObject({
      client: 'claude-code',
      deviceName: 'dev-laptop',
      appName: 'my-app',
      framework: 'vite',
      domains: ['localhost', 'app.example.com'],
      requester: BUCHAREST,
      status: 'pending',
      ownerId: null,
      projectId: null,
      appTokenId: null,
      keyId: null,
      projectCreated: false,
      approvedDomains: null,
      approver: NOWHERE,
      consumer: NOWHERE,
      createdAt: NOW.toISOString(),
      expiresAt: created.expiresAt,
      decidedAt: null,
      consumedAt: null
    });
  });

  it('counts only requests that are pending and not yet expired', async () => {
    const live = await start();
    await start({ now: new Date(NOW.getTime() - 20 * 60_000) });
    const approved = await start();
    await approveConnectRequest(db, approveCreate(approved.id));
    const denied = await start();
    await denyConnectRequest(db, { requestId: denied.id, ownerId, now: NOW });
    expect(await countLivePending(db, NOW)).toBe(1);
    expect((await findByDeviceCode(db, live.deviceCode))?.status).toBe('pending');
  });

  it('records the started event without a user', async () => {
    await recordConnectStarted(db, { requestId: 'r1', client: 'codex', framework: 'vite', domainsCount: 2 });
    const row = (await db.prepare("SELECT user_id, project_id, meta_json FROM activation_events WHERE event = 'connect_started'").first()) as { user_id: string | null; project_id: string | null; meta_json: string };
    expect(row.user_id).toBeNull();
    expect(row.project_id).toBeNull();
    expect(JSON.parse(row.meta_json)).toEqual({ requestId: 'r1', client: 'codex', framework: 'vite', domainsCount: 2 });
  });
});

describe('approveConnectRequest with a new project', () => {
  it('creates the project, its domains and its public token, and marks the request approved', async () => {
    const created = await start();
    const result = await approveConnectRequest(db, approveCreate(created.id));
    expect(result).toMatchObject({ ok: true, projectCreated: true });
    const projects = (await db.prepare('SELECT id, owner_id, name, domains FROM projects').all()).results as Array<{ id: string; owner_id: string; name: string; domains: string }>;
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({ owner_id: ownerId, name: 'my-app', domains: 'localhost, app.example.com' });
    const tokens = (await db.prepare('SELECT id, project_id, token, name, mode, revoked_at FROM app_tokens').all()).results as Array<{ id: string; project_id: string; token: string; name: string; mode: string; revoked_at: string | null }>;
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({ project_id: projects[0].id, name: 'Web application', mode: 'passive', revoked_at: null });
    expect(tokens[0].token).toMatch(/^pk_[0-9a-f]{48}$/);
    expect(await rawRow(created.id)).toMatchObject({
      status: 'approved',
      owner_id: ownerId,
      project_id: projects[0].id,
      app_token_id: tokens[0].id,
      project_created: 1,
      approved_domains_json: '["localhost","app.example.com"]',
      approver_country: 'RO',
      approver_city: 'Bucharest',
      decided_at: NOW.toISOString()
    });
  });

  it('gives the agent two minutes to collect an approval given in the last seconds', async () => {
    const created = await start({ now: new Date(NOW.getTime() - (CONNECT_TTL_SECONDS - 10) * 1000) });
    await approveConnectRequest(db, approveCreate(created.id));
    expect((await rawRow(created.id)).expires_at).toBe(new Date(NOW.getTime() + 120 * 1000).toISOString());
  });

  it('keeps the original expiry when more than two minutes remain', async () => {
    const created = await start();
    await approveConnectRequest(db, approveCreate(created.id));
    expect((await rawRow(created.id)).expires_at).toBe(created.expiresAt);
  });

  it('creates exactly one project and one token when two approvals run at once', async () => {
    const created = await start();
    const results = await Promise.all([approveConnectRequest(db, approveCreate(created.id)), approveConnectRequest(db, approveCreate(created.id))]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({ ok: false, reason: 'not_pending' });
    expect(await count('projects')).toBe(1);
    expect(await count('app_tokens')).toBe(1);
  });

  it('creates nothing at the plan limit and leaves the request pending', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com');
    const created = await start();
    const result = await approveConnectRequest(db, approveCreate(created.id, { projectLimit: 1 }));
    expect(result).toEqual({ ok: false, reason: 'project_limit' });
    expect(await count('projects')).toBe(1);
    expect(await count('app_tokens')).toBe(0);
    expect((await rawRow(created.id)).status).toBe('pending');
  });

  it('counts archived projects against the limit', async () => {
    await seedProject('p1', ownerId, 'old', null, { archived: true });
    const created = await start();
    expect(await approveConnectRequest(db, approveCreate(created.id, { projectLimit: 1 }))).toEqual({ ok: false, reason: 'project_limit' });
  });

  it('refuses to approve for an account that no longer exists', async () => {
    const created = await start();
    const result = await approveConnectRequest(db, approveCreate(created.id, { ownerId: 'ghost' }));
    expect(result).toEqual({ ok: false, reason: 'owner_not_found' });
    expect(await count('projects')).toBe(0);
    expect(await count('app_tokens')).toBe(0);
    expect((await rawRow(created.id)).status).toBe('pending');
  });

  it('refuses a request that is expired', async () => {
    const created = await start({ now: new Date(NOW.getTime() - 20 * 60_000) });
    const result = await approveConnectRequest(db, approveCreate(created.id));
    expect(result).toMatchObject({ ok: false, reason: 'not_pending' });
    expect(await count('projects')).toBe(0);
  });

  it('refuses a request that was denied', async () => {
    const created = await start();
    await denyConnectRequest(db, { requestId: created.id, ownerId, now: NOW });
    const result = await approveConnectRequest(db, approveCreate(created.id));
    expect(result).toMatchObject({ ok: false, reason: 'not_pending' });
    expect(await count('projects')).toBe(0);
    expect(await count('app_tokens')).toBe(0);
  });

  it('refuses a wildcard, an empty list or more than twenty domains', async () => {
    const created = await start();
    const many = Array.from({ length: 21 }, (_, index) => `d${index}.example.com`);
    for (const domains of [['*'], ['localhost', '*'], [], many]) {
      expect(await approveConnectRequest(db, approveCreate(created.id, { domains, approvedDomains: domains })), JSON.stringify(domains).slice(0, 40)).toEqual({ ok: false, reason: 'invalid_domains' });
    }
    expect(await count('projects')).toBe(0);
    expect((await rawRow(created.id)).status).toBe('pending');
  });
});

describe('approveConnectRequest with an existing project', () => {
  function approveExisting(requestId: string, projectId: string, stored: string, merged: string[], overrides: Partial<ApproveInput> = {}): ApproveInput {
    return approveCreate(requestId, { project: { kind: 'existing', id: projectId, storedDomains: stored }, domains: merged, approvedDomains: ['app.example.com'], ...overrides });
  }

  it('keeps the existing domains, appends the new ones and reuses the oldest live token', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com');
    await seedToken('t-old-revoked', 'p1', 'pk_revoked', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z');
    await seedToken('t-second', 'p1', 'pk_second', '2026-03-01T00:00:00.000Z');
    await seedToken('t-first', 'p1', 'pk_first', '2026-02-15T00:00:00.000Z');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p1', 'shop.example.com', ['shop.example.com', 'app.example.com']));
    expect(result).toEqual({ ok: true, projectId: 'p1', projectCreated: false });
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('shop.example.com, app.example.com');
    expect(await count('projects')).toBe(1);
    expect(await count('app_tokens')).toBe(3);
    expect(await rawRow(created.id)).toMatchObject({ status: 'approved', project_id: 'p1', app_token_id: 't-first', project_created: 0, owner_id: ownerId });
  });

  it('creates a public token when every token of the project is revoked', async () => {
    await seedProject('p1', ownerId, 'shop', null);
    await seedToken('t1', 'p1', 'pk_revoked', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p1', '', ['app.example.com']));
    expect(result.ok).toBe(true);
    expect(await count('app_tokens', 'project_id = ?', 'p1')).toBe(2);
    const row = await rawRow(created.id);
    expect(row.app_token_id).not.toBe('t1');
    const token = (await db.prepare('SELECT token, name, mode, revoked_at FROM app_tokens WHERE id = ?').bind(row.app_token_id).first()) as { token: string; name: string; mode: string; revoked_at: string | null };
    expect(token).toMatchObject({ name: 'Web application', mode: 'passive', revoked_at: null });
    expect(token.token).toMatch(/^pk_[0-9a-f]{48}$/);
  });

  it('creates a token for a project that has none', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com');
    const created = await start();
    expect((await approveConnectRequest(db, approveExisting(created.id, 'p1', 'shop.example.com', ['shop.example.com', 'app.example.com']))).ok).toBe(true);
    expect(await count('app_tokens', 'project_id = ?', 'p1')).toBe(1);
  });

  it('adds one token when two requests are approved for the same project at once', async () => {
    await seedProject('p1', ownerId, 'shop', null);
    const first = await start();
    const second = await start();
    const results = await Promise.all([
      approveConnectRequest(db, approveExisting(first.id, 'p1', '', ['app.example.com'])),
      approveConnectRequest(db, approveExisting(second.id, 'p1', '', ['app.example.com']))
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await count('app_tokens', 'project_id = ?', 'p1')).toBe(1);
    expect((await rawRow(first.id)).app_token_id).toBe((await rawRow(second.id)).app_token_id);
  });

  it('refuses the second of two approvals that read the same domains but want different ones', async () => {
    await seedProject('p1', ownerId, 'shop', null);
    const first = await start();
    const second = await start();
    const results = await Promise.all([
      approveConnectRequest(db, approveExisting(first.id, 'p1', '', ['app.example.com'])),
      approveConnectRequest(db, approveExisting(second.id, 'p1', '', ['other.example.com']))
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toEqual({ ok: false, reason: 'project_changed' });
    expect(await count('app_tokens', 'project_id = ?', 'p1')).toBe(1);
    expect(await count('connect_requests', "status = 'approved'")).toBe(1);
  });

  it('changes nothing for a project that belongs to another account', async () => {
    const other = await seedUser(db, 'other@example.com', 'password-12345', 'Other');
    await seedProject('p-foreign', other, 'theirs', 'theirs.example.com');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p-foreign', 'theirs.example.com', ['theirs.example.com', 'app.example.com']));
    expect(result).toEqual({ ok: false, reason: 'project_not_found' });
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p-foreign').first()) as { domains: string }).domains).toBe('theirs.example.com');
    expect(await count('app_tokens')).toBe(0);
    expect((await rawRow(created.id)).status).toBe('pending');
  });

  it('changes nothing for a project that does not exist', async () => {
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'ghost', '', ['app.example.com']));
    expect(result).toEqual({ ok: false, reason: 'project_not_found' });
    expect(await count('projects')).toBe(0);
    expect((await rawRow(created.id)).status).toBe('pending');
  });

  it('changes nothing when the project domains were edited after they were read', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com, extra.example.com');
    await seedToken('t1', 'p1', 'pk_one', '2026-01-01T00:00:00.000Z');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p1', 'shop.example.com', ['shop.example.com', 'app.example.com']));
    expect(result).toEqual({ ok: false, reason: 'project_changed' });
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('shop.example.com, extra.example.com');
    expect((await rawRow(created.id)).status).toBe('pending');
  });

  it('approves a project that already has domains without any new ones', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com');
    await seedToken('t1', 'p1', 'pk_one', '2026-01-01T00:00:00.000Z');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p1', 'shop.example.com', ['shop.example.com'], { approvedDomains: [] }));
    expect(result).toEqual({ ok: true, projectId: 'p1', projectCreated: false });
    expect(await rawRow(created.id)).toMatchObject({ status: 'approved', approved_domains_json: '[]' });
  });

  it('matches the raw stored value, so a project with no domains is read as empty text', async () => {
    await seedProject('p1', ownerId, 'shop', null);
    const created = await start();
    expect((await approveConnectRequest(db, approveExisting(created.id, 'p1', '', ['app.example.com']))).ok).toBe(true);
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('app.example.com');
  });

  it('refuses a wildcard or more than twenty domains', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com');
    const created = await start();
    const many = Array.from({ length: 21 }, (_, index) => `d${index}.example.com`);
    for (const merged of [['shop.example.com', '*'], many]) {
      expect(await approveConnectRequest(db, approveExisting(created.id, 'p1', 'shop.example.com', merged))).toEqual({ ok: false, reason: 'invalid_domains' });
    }
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('shop.example.com');
  });

  it('keeps a wildcard the project already has and appends the new hosts after it', async () => {
    await seedProject('p1', ownerId, 'shop', '*');
    await seedToken('t1', 'p1', 'pk_one', '2026-01-01T00:00:00.000Z');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p1', '*', ['*', 'localhost', 'app.example.com'], { approvedDomains: ['localhost', 'app.example.com'] }));
    expect(result).toEqual({ ok: true, projectId: 'p1', projectCreated: false });
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('*, localhost, app.example.com');
    expect(await rawRow(created.id)).toMatchObject({ status: 'approved', project_id: 'p1' });
  });

  it('approves a project that allows every origin without any new host', async () => {
    await seedProject('p1', ownerId, 'shop', '*');
    await seedToken('t1', 'p1', 'pk_one', '2026-01-01T00:00:00.000Z');
    const created = await start();
    const result = await approveConnectRequest(db, approveExisting(created.id, 'p1', '*', ['*'], { approvedDomains: [] }));
    expect(result).toEqual({ ok: true, projectId: 'p1', projectCreated: false });
  });

  it('refuses a wildcard among the hosts being added, even on a project that already has one', async () => {
    await seedProject('p1', ownerId, 'shop', '*');
    await seedToken('t1', 'p1', 'pk_one', '2026-01-01T00:00:00.000Z');
    const created = await start();
    for (const added of [['*'], ['localhost', '*']]) {
      const merged = ['*', ...added.filter((host) => host !== '*')];
      expect(await approveConnectRequest(db, approveExisting(created.id, 'p1', '*', merged, { approvedDomains: added }))).toEqual({ ok: false, reason: 'invalid_domains' });
    }
    expect(((await db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('*');
    expect((await rawRow(created.id)).status).toBe('pending');
  });

  it('refuses a wildcard that the project did not already have', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com, *.example.com');
    await seedToken('t1', 'p1', 'pk_one', '2026-01-01T00:00:00.000Z');
    const created = await start();
    expect(await approveConnectRequest(db, approveExisting(created.id, 'p1', 'shop.example.com, *.example.com', ['shop.example.com', '*', 'app.example.com']))).toEqual({ ok: false, reason: 'invalid_domains' });
  });

  it('reads the project back with its owner check and archive flag', async () => {
    await seedProject('p1', ownerId, 'shop', 'shop.example.com', { archived: true });
    expect(await findOwnedProject(db, ownerId, 'p1')).toEqual({ id: 'p1', name: 'shop', domains: 'shop.example.com', archived: true });
    expect(await findOwnedProject(db, 'someone-else', 'p1')).toBeNull();
    expect(await findOwnedProject(db, ownerId, 'missing')).toBeNull();
  });
});

describe('project and token reads', () => {
  it('lists the projects of one account, newest first, with the archive flag', async () => {
    const other = await seedUser(db, 'other@example.com', 'password-12345', 'Other');
    await seedProject('p-old', ownerId, 'old', 'old.example.com', { createdAt: '2026-01-01T00:00:00.000Z' });
    await seedProject('p-new', ownerId, 'new', null, { createdAt: '2026-06-01T00:00:00.000Z', archived: true });
    await seedProject('p-foreign', other, 'theirs', null);
    expect(await listOwnedProjects(db, ownerId)).toEqual([
      { id: 'p-new', name: 'new', domains: null, archived: true, createdAt: '2026-06-01T00:00:00.000Z' },
      { id: 'p-old', name: 'old', domains: 'old.example.com', archived: false, createdAt: '2026-01-01T00:00:00.000Z' }
    ]);
    expect(await listOwnedProjects(db, 'nobody')).toEqual([]);
  });

  it('prefers the token chosen at approval while it is live, and falls back to the oldest live one', async () => {
    await seedProject('p1', ownerId, 'shop', null);
    await seedToken('t-chosen', 'p1', 'pk_chosen', '2026-03-01T00:00:00.000Z');
    await seedToken('t-oldest', 'p1', 'pk_oldest', '2026-01-01T00:00:00.000Z');
    await seedToken('t-revoked', 'p1', 'pk_revoked', '2025-01-01T00:00:00.000Z', '2025-02-01T00:00:00.000Z');
    expect(await findLiveToken(db, 'p1', 't-chosen')).toBe('pk_chosen');
    expect(await findLiveToken(db, 'p1', 't-revoked')).toBe('pk_oldest');
    expect(await findLiveToken(db, 'p1', null)).toBe('pk_oldest');
    expect(await findLiveToken(db, 'p1', 'missing')).toBe('pk_oldest');
  });

  it('finds no token for a project without a live one, and never one from another project', async () => {
    await seedProject('p1', ownerId, 'shop', null);
    await seedProject('p2', ownerId, 'blog', null);
    await seedToken('t-revoked', 'p1', 'pk_revoked', '2025-01-01T00:00:00.000Z', '2025-02-01T00:00:00.000Z');
    await seedToken('t-other', 'p2', 'pk_other', '2025-01-01T00:00:00.000Z');
    expect(await findLiveToken(db, 'p1', null)).toBeNull();
    expect(await findLiveToken(db, 'p1', 't-other')).toBeNull();
    expect(await findLiveToken(db, 'ghost', null)).toBeNull();
  });
});

describe('denyConnectRequest', () => {
  it('moves a pending request to denied for the denier, and refuses a second deny', async () => {
    const created = await start();
    expect(await denyConnectRequest(db, { requestId: created.id, ownerId, now: NOW })).toBe(true);
    expect(await rawRow(created.id)).toMatchObject({ status: 'denied', owner_id: ownerId, decided_at: NOW.toISOString() });
    expect(await denyConnectRequest(db, { requestId: created.id, ownerId, now: NOW })).toBe(false);
  });

  it('refuses to deny an approved, expired or unknown request', async () => {
    const approved = await start();
    await approveConnectRequest(db, approveCreate(approved.id));
    expect(await denyConnectRequest(db, { requestId: approved.id, ownerId, now: NOW })).toBe(false);
    expect((await rawRow(approved.id)).status).toBe('approved');
    const expired = await start({ now: new Date(NOW.getTime() - 20 * 60_000) });
    expect(await denyConnectRequest(db, { requestId: expired.id, ownerId, now: NOW })).toBe(false);
    expect(await denyConnectRequest(db, { requestId: 'missing', ownerId, now: NOW })).toBe(false);
  });
});

describe('consumeConnectRequest', () => {
  async function approved(overrides: Partial<ApproveInput> = {}) {
    const created = await start();
    await approveConnectRequest(db, approveCreate(created.id, overrides));
    return created;
  }

  it('mints one Triage key for the account that approved and marks the request consumed', async () => {
    const created = await approved();
    const later = new Date(NOW.getTime() + 30_000);
    const minted = await consumeConnectRequest(db, { requestId: created.id, keyName: 'Claude Code on dev-laptop · my-app', consumer: { country: 'DE', city: 'Berlin' }, now: later });
    expect(minted).not.toBeNull();
    expect(minted!.key).toMatch(/^sk_[0-9a-f]{48}$/);
    expect(minted!.prefix).toBe(minted!.key.slice(3, 11));
    expect(minted!.name).toBe('Claude Code on dev-laptop · my-app');
    const key = (await db.prepare('SELECT * FROM management_keys WHERE id = ?').bind(minted!.id).first()) as Record<string, unknown>;
    expect(key).toMatchObject({
      owner_id: ownerId,
      name: 'Claude Code on dev-laptop · my-app',
      key_hash: await hashKey(minted!.key),
      prefix: minted!.key.slice(3, 11),
      readonly: 1,
      scope: 'triage',
      created_at: later.toISOString(),
      revoked_at: null
    });
    expect(JSON.stringify(key)).not.toContain(minted!.key);
    expect(await resolveManagementKey(db, minted!.key)).toEqual({ id: minted!.id, ownerId, readonly: true, triage: true });
    expect(await rawRow(created.id)).toMatchObject({ status: 'consumed', key_id: minted!.id, consumed_at: later.toISOString(), consumer_country: 'DE', consumer_city: 'Berlin' });
  });

  it('delivers once: a second consume returns nothing and mints no key', async () => {
    const created = await approved();
    expect(await consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: NOW })).not.toBeNull();
    expect(await consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: NOW })).toBeNull();
    expect(await count('management_keys')).toBe(1);
  });

  it('leaves exactly one key when two consumers poll at once', async () => {
    const created = await approved();
    const results = await Promise.all([
      consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: NOW }),
      consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: NOW })
    ]);
    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(await count('management_keys')).toBe(1);
    expect(await count('connect_requests', "status = 'consumed'")).toBe(1);
  });

  it('mints nothing for a request that is pending, denied or unknown', async () => {
    const pending = await start();
    expect(await consumeConnectRequest(db, { requestId: pending.id, keyName: 'k', consumer: NOWHERE, now: NOW })).toBeNull();
    const denied = await start();
    await denyConnectRequest(db, { requestId: denied.id, ownerId, now: NOW });
    expect(await consumeConnectRequest(db, { requestId: denied.id, keyName: 'k', consumer: NOWHERE, now: NOW })).toBeNull();
    expect(await consumeConnectRequest(db, { requestId: 'missing', keyName: 'k', consumer: NOWHERE, now: NOW })).toBeNull();
    expect(await count('management_keys')).toBe(0);
  });

  it('mints nothing for an approved request that expired before it was collected', async () => {
    const created = await approved();
    const late = new Date(NOW.getTime() + (CONNECT_TTL_SECONDS + 1) * 1000);
    expect(await consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: late })).toBeNull();
    expect(await count('management_keys')).toBe(0);
    expect((await rawRow(created.id)).status).toBe('approved');
  });

  it('mints nothing once the project was deleted after the approval', async () => {
    const created = await approved();
    await db.prepare('DELETE FROM app_tokens').run();
    await db.prepare('DELETE FROM projects').run();
    expect((await rawRow(created.id)).project_id).toBeNull();
    expect(await consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: NOW })).toBeNull();
    expect(await count('management_keys')).toBe(0);
  });

  it('takes the owner from the request and the scope from the code, never from the caller', async () => {
    const other = await seedUser(db, 'other@example.com', 'password-12345', 'Other');
    const created = await approved();
    const minted = await consumeConnectRequest(db, { requestId: created.id, keyName: 'k', consumer: NOWHERE, now: NOW });
    const key = (await db.prepare('SELECT owner_id, scope, readonly FROM management_keys WHERE id = ?').bind(minted!.id).first()) as { owner_id: string; scope: string; readonly: number };
    expect(key).toEqual({ owner_id: ownerId, scope: 'triage', readonly: 1 });
    expect(key.owner_id).not.toBe(other);
  });
});

describe('cleanupConnectRequests', () => {
  async function insertAged(id: string, status: string, expiresAt: Date): Promise<void> {
    await db.prepare('INSERT INTO connect_requests (id, device_code_hash, user_code_hash, client, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, `d-${id}`, `u-${id}`, 'codex', status, NOW.toISOString(), expiresAt.toISOString())
      .run();
  }

  it('deletes pending rows an hour after they expired and every other row a little under six days after', async () => {
    const hour = 3_600_000;
    await insertAged('pending-fresh', 'pending', new Date(NOW.getTime() + 10 * 60_000));
    await insertAged('pending-just-expired', 'pending', new Date(NOW.getTime() - 30 * 60_000));
    await insertAged('pending-old', 'pending', new Date(NOW.getTime() - hour - 1000));
    await insertAged('approved-recent', 'approved', new Date(NOW.getTime() - 2 * 24 * hour));
    await insertAged('denied-recent', 'denied', new Date(NOW.getTime() - 5 * 24 * hour));
    await insertAged('consumed-old', 'consumed', new Date(NOW.getTime() - 6 * 24 * hour - 1000));
    await insertAged('denied-old', 'denied', new Date(NOW.getTime() - 8 * 24 * hour));
    await cleanupConnectRequests(db, NOW);
    const remaining = ((await db.prepare('SELECT id FROM connect_requests ORDER BY id').all()).results as Array<{ id: string }>).map((row) => row.id);
    expect(remaining).toEqual(['approved-recent', 'denied-recent', 'pending-fresh', 'pending-just-expired']);
  });

  describe('with only the daily task at 03:00 UTC', () => {
    const SEVEN_DAYS = 7 * 24 * 3_600_000;

    async function insertDecided(id: string, createdAt: Date, lifetimeSeconds: number): Promise<void> {
      await db.prepare(
        `INSERT INTO connect_requests (id, device_code_hash, user_code_hash, client, status, requester_country, requester_city, approver_country, approver_city, consumer_country, consumer_city, created_at, expires_at)
         VALUES (?, ?, ?, 'codex', 'consumed', 'RO', 'Bucharest', 'RO', 'Bucharest', 'RO', 'Bucharest', ?, ?)`
      )
        .bind(id, `d-${id}`, `u-${id}`, createdAt.toISOString(), new Date(createdAt.getTime() + lifetimeSeconds * 1000).toISOString())
        .run();
    }

    async function ageWhenDeleted(id: string, createdAt: Date): Promise<number> {
      const firstRun = Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), createdAt.getUTCDate(), 3);
      for (let day = 0; day < 10; day++) {
        const runAt = firstRun + day * 24 * 3_600_000;
        if (runAt <= createdAt.getTime()) continue;
        await cleanupConnectRequests(db, new Date(runAt));
        const row = await db.prepare('SELECT 1 AS present FROM connect_requests WHERE id = ?').bind(id).first();
        if (row === null) return runAt - createdAt.getTime();
      }
      throw new Error('row was never deleted');
    }

    it.each([
      ['just before a run', '2026-10-05T02:46:00.000Z', 900],
      ['just after a run', '2026-10-05T03:00:01.000Z', 900],
      ['at midday', '2026-10-05T12:00:00.000Z', 900],
      ['late in the evening', '2026-10-05T23:59:59.000Z', 900],
      ['with the full approval grace', '2026-10-05T03:00:01.000Z', 1020]
    ])('never holds the locations of a request created %s for more than seven days', async (_name, created, lifetimeSeconds) => {
      const createdAt = new Date(created);
      await insertDecided('timed', createdAt, lifetimeSeconds);
      const age = await ageWhenDeleted('timed', createdAt);
      expect(age).toBeLessThanOrEqual(SEVEN_DAYS);
      expect(age).toBeGreaterThan(3 * 24 * 3_600_000);
    });
  });
});
