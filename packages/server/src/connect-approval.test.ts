import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE, USERS, createKit } from './connect-test-kit';
import type { ConnectKit, KitRequest, TestUser } from './connect-test-kit';
import { seedUser } from './test-env';
import { findByDeviceCode } from './db/connect-requests';
import type { ConnectRequest } from './db/connect-requests';

interface Started {
  device_code: string;
  user_code: string;
}

interface Lookup {
  status: string;
  code: string;
  client: string;
  deviceName: string | null;
  app: { name: string | null; framework: string | null; domains: string[] };
  createdAt: string;
  expiresAt: string;
  requester: { country: string | null; city: string | null };
  viewer: { country: string | null; city: string | null };
  plan: { label: string; projectLimit: number; projectCount: number };
  projects: Array<{ id: string; name: string; domains: string[]; match: string | null }>;
  canCreate: boolean;
  suggested: { projectId: string } | { create: string } | null;
}

const START = { client: 'claude-code', device_name: 'dev-laptop', app: { name: 'my-app', framework: 'next-app', domains: ['localhost', 'app.example.com'] } };

let kit: ConnectKit;

beforeAll(async () => {
  kit = await createKit();
});

beforeEach(async () => {
  await kit.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function startRequest(body: unknown = START, request: KitRequest = {}): Promise<{ started: Started; row: ConnectRequest }> {
  const res = await kit.agent('/api/v1/connect', { json: body, ...request });
  expect(res.status).toBe(200);
  const started = (await res.json()) as Started;
  await kit.settle();
  return { started, row: (await findByDeviceCode(kit.db, started.device_code))! };
}

function post(user: TestUser | null, path: string, json: unknown, request: KitRequest = {}): Promise<Response> {
  const decides = path === 'approve' || path === 'deny';
  const body = decides && user !== null && typeof json === 'object' && json !== null && !('user_id' in json) ? { ...json, user_id: user.id } : json;
  return kit.browser(user, `/api/connect/${path}`, { json: body, ...request, headers: { origin: BASE, ...request.headers } });
}

function lookup(user: TestUser | null, code: string, request: KitRequest = {}): Promise<Response> {
  return post(user, 'lookup', { code }, request);
}

function allow(user: TestUser | null, body: Record<string, unknown>, request: KitRequest = {}): Promise<Response> {
  return post(user, 'approve', body, request);
}

function approveBody(started: Started, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { code: started.user_code, project: { create: { name: 'my-app' } }, domains: ['localhost', 'app.example.com'], confirmed_location: false, ...overrides };
}

async function seedProject(id: string, owner: string, name: string, domains: string | null, options: { archived?: boolean; createdAt?: string; tokens?: number } = {}): Promise<void> {
  await kit.db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains, archived) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, owner, name, options.createdAt ?? '2026-01-01T00:00:00.000Z', domains, options.archived ? 1 : 0)
    .run();
  for (let index = 0; index < (options.tokens ?? 1); index++) {
    await kit.db.prepare("INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, 'Web', 'passive', ?)")
      .bind(`${id}-t${index}`, id, `pk_${id}_${index}`, `2026-01-0${index + 1}T00:00:00.000Z`)
      .run();
  }
}

async function addMember(): Promise<void> {
  await kit.db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('m1', ?, ?, ?, 'member', 'active', ?, ?)")
    .bind(USERS.owner.id, USERS.member.id, USERS.member.email, new Date().toISOString(), new Date().toISOString())
    .run();
}

async function count(table: string, where = '1 = 1', ...binds: unknown[]): Promise<number> {
  return ((await kit.db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`).bind(...binds).first()) as { c: number }).c;
}

async function snapshot(): Promise<string> {
  const tables = ['connect_requests', 'projects', 'app_tokens', 'management_keys', 'management_audit', 'activation_events'];
  const rows = await Promise.all(tables.map(async (table) => (await kit.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results));
  return JSON.stringify(rows);
}

async function activity(event: string): Promise<Array<{ user_id: string | null; project_id: string | null; meta: Record<string, unknown> }>> {
  const rows = (await kit.db.prepare('SELECT user_id, project_id, meta_json FROM activation_events WHERE event = ? ORDER BY rowid').bind(event).all()).results as Array<{ user_id: string | null; project_id: string | null; meta_json: string }>;
  return rows.map((row) => ({ user_id: row.user_id, project_id: row.project_id, meta: JSON.parse(row.meta_json) as Record<string, unknown> }));
}

async function audit(action: string): Promise<Array<{ key_id: string | null; target: string; payload: Record<string, unknown> }>> {
  const rows = (await kit.db.prepare('SELECT key_id, target, payload_json FROM management_audit WHERE action = ? ORDER BY rowid').bind(action).all()).results as Array<{ key_id: string | null; target: string; payload_json: string }>;
  return rows.map((row) => ({ key_id: row.key_id, target: row.target, payload: JSON.parse(row.payload_json) as Record<string, unknown> }));
}

function interceptBatch(before: () => Promise<void>): void {
  const original = kit.db;
  kit.env = {
    ...kit.env,
    DB: new Proxy(original, {
      get(target, property) {
        if (property === 'batch') {
          return async (statements: never) => {
            await before();
            return target.batch(statements);
          };
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      }
    })
  } as unknown as typeof kit.env;
}

describe.each([
  ['lookup', (user: TestUser | null, code: string, request?: KitRequest) => lookup(user, code, request)],
  ['approve', (user: TestUser | null, code: string, request?: KitRequest) => allow(user, { code, project: { create: { name: 'a' } }, domains: ['localhost'] }, request)],
  ['deny', (user: TestUser | null, code: string, request?: KitRequest) => post(user, 'deny', { code }, request)]
])('the guards of %s', (name, call) => {
  const path = name;

  it('refuses a signed-out visitor', async () => {
    const { started } = await startRequest();
    const res = await call(null, started.user_code);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('refuses an account whose email is not verified', async () => {
    const { started } = await startRequest();
    const res = await call(USERS.unverified, started.user_code);
    expect(res.status).toBe(401);
  });

  it('refuses a workspace member and names the owner', async () => {
    await addMember();
    const { started } = await startRequest();
    const res = await call(USERS.member, started.user_code);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'owner_required', ownerEmail: USERS.owner.email });
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
  });

  it('refuses a request from another site, before it looks at the session', async () => {
    const { started } = await startRequest();
    for (const user of [USERS.owner, null]) {
      const cross = await call(user, started.user_code, { headers: { origin: 'https://evil.example' } });
      expect(cross.status).toBe(403);
      expect(await cross.json()).toEqual({ error: 'cross_site_request' });
      const fetchSite = await call(user, started.user_code, { headers: { 'sec-fetch-site': 'cross-site' } });
      expect(fetchSite.status).toBe(403);
    }
    expect(await count('projects')).toBe(0);
  });

  it('accepts a request that sends no Origin header or a same-origin one', async () => {
    const { started } = await startRequest();
    const res = await kit.browser(USERS.owner, `/api/connect/${path}`, { json: { code: started.user_code, project: { create: { name: 'a' } }, domains: ['localhost'] } });
    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(401);
    const same = await call(USERS.owner, started.user_code, { headers: { 'sec-fetch-site': 'same-origin' } });
    expect(same.status).not.toBe(403);
  });

  it('requires a JSON body of at most 4 KB', async () => {
    const form = await kit.browser(USERS.owner, `/api/connect/${path}`, { body: 'code=BCDFGHJK', headers: { origin: BASE, 'content-type': 'application/x-www-form-urlencoded' } });
    expect(form.status).toBe(400);
    expect(await form.json()).toEqual({ error: 'json_required' });
    const huge = await kit.browser(USERS.owner, `/api/connect/${path}`, { json: { code: 'BCDFGHJK', pad: 'x'.repeat(5000) }, headers: { origin: BASE } });
    expect(huge.status).toBe(413);
    const invalid = await kit.browser(USERS.owner, `/api/connect/${path}`, { body: '{nope', headers: { origin: BASE, 'content-type': 'application/json' } });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'invalid_request' });
  });

  it('answers with Cache-Control no-store', async () => {
    const { started } = await startRequest();
    expect((await call(USERS.owner, started.user_code)).headers.get('cache-control')).toBe('no-store');
    expect((await call(null, started.user_code)).headers.get('cache-control')).toBe('no-store');
  });

  it('answers 404 while the flag is not on', async () => {
    const { started } = await startRequest();
    await kit.reset({ CONNECT_FLOW: 'off' });
    const res = await call(USERS.owner, started.user_code);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found' });
  });

  it('rejects a code that is not a code and a code that does not exist', async () => {
    for (const bad of ['', 'ABCDEFGH', 'BCDF', 'BCDFGHJ1']) {
      const res = await call(USERS.owner, bad);
      expect(res.status, bad).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_code' });
    }
    const unknown = await call(USERS.owner, 'BCDF-GHJK');
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'not_found' });
  });

  it('limits attempts per account and answers 429', async () => {
    const { started } = await startRequest();
    kit.limiters.mint.ok = false;
    const res = await call(USERS.owner, started.user_code);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect(kit.limiters.mint.keys).toEqual([`connect-lookup:${USERS.owner.id}`]);
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
  });

  it('charges every look at a code to the account\'s lookup budget, and decisions to a second one', async () => {
    const { started } = await startRequest();
    kit.limiters.mint.keys.length = 0;
    await call(USERS.owner, started.user_code);
    await call(USERS.owner, 'BCDF-GHJK');
    const lookupKey = `connect-lookup:${USERS.owner.id}`;
    const decideKey = `connect-decide:${USERS.owner.id}`;
    expect(kit.limiters.mint.keys).toEqual(name === 'lookup' ? [lookupKey, lookupKey] : [lookupKey, decideKey, lookupKey, decideKey]);
  });

  it('refuses once the lookup budget is spent, and still answers the screen while only the decision budget is', async () => {
    const { started } = await startRequest();
    kit.limiters.mint.blocked.push(`connect-lookup:${USERS.owner.id}`);
    const spent = await call(USERS.owner, started.user_code);
    expect(spent.status).toBe(429);
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
    kit.limiters.mint.blocked.length = 0;
    kit.limiters.mint.blocked.push(`connect-decide:${USERS.owner.id}`);
    const decided = await call(USERS.owner, started.user_code);
    expect(decided.status).toBe(name === 'lookup' ? 200 : 429);
  });

  it('does not answer GET', async () => {
    const res = await kit.browser(USERS.owner, `/api/connect/${path}`);
    expect(res.status).toBe(404);
  });
});

describe('guessing codes', () => {
  const GUESSES = [
    (code: string) => lookup(USERS.owner, code),
    (code: string) => allow(USERS.owner, { code, project: { create: { name: 'a' } }, domains: ['localhost'] }),
    (code: string) => post(USERS.owner, 'deny', { code })
  ];

  it('allows an account at most five guesses a minute across lookup, approve and deny together', async () => {
    kit.limiters.mint.capacity = 5;
    const answers: number[] = [];
    for (let index = 0; index < 5; index++) answers.push((await GUESSES[index % 3]('BCDF-GHJK')).status);
    expect(answers).toEqual([404, 404, 404, 404, 404]);
    for (const guess of GUESSES) expect((await guess('BCDF-GHJL')).status).toBe(429);
  });

  it('gives each account its own budget', async () => {
    kit.limiters.mint.capacity = 2;
    for (let index = 0; index < 2; index++) expect((await GUESSES[index + 1]('BCDF-GHJK')).status).toBe(404);
    expect((await GUESSES[1]('BCDF-GHJK')).status).toBe(429);
    expect((await lookup(USERS.other, 'BCDF-GHJK')).status).toBe(404);
  });
});

describe('POST /api/connect/lookup', () => {
  it('shows a pending request with everything the approval screen needs', async () => {
    const { started, row } = await startRequest(START, { cf: { country: 'RO', city: 'Bucharest' } });
    const res = await lookup(USERS.owner, started.user_code, { cf: { country: 'DE', city: 'Berlin' } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Lookup;
    expect(body).toEqual({
      status: 'pending',
      code: started.user_code,
      client: 'claude-code',
      deviceName: 'dev-laptop',
      app: { name: 'my-app', framework: 'next-app', domains: ['localhost', 'app.example.com'] },
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      requester: { country: 'RO', city: 'Bucharest' },
      viewer: { country: 'DE', city: 'Berlin' },
      plan: { label: 'Free', projectLimit: 5, projectCount: 0 },
      projects: [],
      canCreate: true,
      suggested: { create: 'my-app' }
    });
    const text = JSON.stringify(body);
    expect(text).not.toContain(started.device_code);
    expect(text).not.toMatch(/sk_|dc_/);
  });

  it('accepts the code the way a person types it', async () => {
    const { started } = await startRequest();
    const typed = started.user_code.toLowerCase().replace('-', ' ');
    const res = await lookup(USERS.owner, typed);
    expect(res.status).toBe(200);
    expect(((await res.json()) as Lookup).code).toBe(started.user_code);
  });

  it('shows no location for a side whose country is unknown', async () => {
    const { started } = await startRequest();
    const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
    expect(body.requester).toEqual({ country: null, city: null });
    expect(body.viewer).toEqual({ country: null, city: null });
  });

  it('changes nothing', async () => {
    const { started } = await startRequest();
    const before = await snapshot();
    await lookup(USERS.owner, started.user_code);
    await lookup(USERS.other, started.user_code);
    expect(await snapshot()).toBe(before);
  });

  describe('which project it suggests', () => {
    it('suggests a project whose domains contain a requested host other than localhost', async () => {
      await seedProject('p-name', USERS.owner.id, 'my-app', 'unrelated.example.com', { createdAt: '2026-03-01T00:00:00.000Z' });
      await seedProject('p-domain', USERS.owner.id, 'shop', 'localhost, app.example.com', { createdAt: '2026-02-01T00:00:00.000Z' });
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.suggested).toEqual({ projectId: 'p-domain' });
      expect(body.projects).toEqual([
        { id: 'p-name', name: 'my-app', domains: ['unrelated.example.com'], match: 'name' },
        { id: 'p-domain', name: 'shop', domains: ['localhost', 'app.example.com'], match: 'domain' }
      ]);
      expect(body.plan).toMatchObject({ projectCount: 2 });
      expect(body.canCreate).toBe(true);
    });

    it('does not treat localhost or 127.0.0.1 as a reason to reuse a project', async () => {
      await seedProject('p1', USERS.owner.id, 'shop', 'localhost, 127.0.0.1');
      const { started } = await startRequest({ client: 'codex', app: { name: 'my-app', domains: ['localhost', '127.0.0.1'] } });
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.projects[0].match).toBeNull();
      expect(body.suggested).toEqual({ create: 'my-app' });
    });

    it('suggests a project with the same name, ignoring case, when no domain matches', async () => {
      await seedProject('p1', USERS.owner.id, 'MY-App', null);
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.suggested).toEqual({ projectId: 'p1' });
      expect(body.projects[0]).toMatchObject({ match: 'name', domains: [] });
    });

    it('suggests creating a project named after the app when the plan has room, and My app without a name', async () => {
      await seedProject('p1', USERS.owner.id, 'shop', 'shop.example.com');
      const named = await startRequest();
      expect(((await (await lookup(USERS.owner, named.started.user_code)).json()) as Lookup).suggested).toEqual({ create: 'my-app' });
      const unnamed = await startRequest({ client: 'codex', app: { domains: ['localhost'] } });
      expect(((await (await lookup(USERS.owner, unnamed.started.user_code)).json()) as Lookup).suggested).toEqual({ create: 'My app' });
    });

    it('suggests the most recently created project when the plan is full', async () => {
      await kit.reset({ PLAN_PROJECT_LIMIT_FREE: '2' });
      await seedProject('p-old', USERS.owner.id, 'old', null, { createdAt: '2026-01-01T00:00:00.000Z' });
      await seedProject('p-new', USERS.owner.id, 'new', null, { createdAt: '2026-05-01T00:00:00.000Z' });
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.canCreate).toBe(false);
      expect(body.plan).toEqual({ label: 'Free', projectLimit: 2, projectCount: 2 });
      expect(body.suggested).toEqual({ projectId: 'p-new' });
    });

    it('proposes the one project of a Free account that already has it', async () => {
      await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
      await seedProject('p1', USERS.owner.id, 'shop', 'shop.example.com');
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.plan).toEqual({ label: 'Free', projectLimit: 1, projectCount: 1 });
      expect(body.canCreate).toBe(false);
      expect(body.projects).toHaveLength(1);
      expect(body.suggested).toEqual({ projectId: 'p1' });
    });

    it('never offers an archived project, but still counts it against the limit', async () => {
      await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
      await seedProject('p-archived', USERS.owner.id, 'old', 'app.example.com', { archived: true });
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.projects).toEqual([]);
      expect(body.canCreate).toBe(false);
      expect(body.plan.projectCount).toBe(1);
      expect(body.suggested).toBeNull();
    });

    it('does not offer the projects of another account', async () => {
      await seedProject('p-foreign', USERS.other.id, 'my-app', 'app.example.com');
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.projects).toEqual([]);
      expect(body.plan.projectCount).toBe(0);
      expect(body.suggested).toEqual({ create: 'my-app' });
    });

    it('reports the limit of a plan with room for ten projects', async () => {
      await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
      await kit.db.prepare("UPDATE user SET plan = 'pro' WHERE id = ?").bind(USERS.owner.id).run();
      const { started } = await startRequest();
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(body.plan).toEqual({ label: 'Pro', projectLimit: 10, projectCount: 0 });
    });
  });

  describe('what it discloses', () => {
    it('shows an approved or consumed request to the account that approved it, with its project', async () => {
      const { started, row } = await startRequest();
      await allow(USERS.owner, approveBody(started));
      const body = await (await lookup(USERS.owner, started.user_code)).json();
      expect(body).toMatchObject({ status: 'approved', requestId: row.id, project: { id: expect.any(String), name: 'my-app' } });
      await kit.db.prepare("UPDATE connect_requests SET status = 'consumed' WHERE id = ?").bind(row.id).run();
      expect(await (await lookup(USERS.owner, started.user_code)).json()).toMatchObject({ status: 'consumed', requestId: row.id, project: { id: expect.any(String), name: 'my-app' } });
    });

    it('adds the client, the times and the approved domains to an approved lookup and keeps the old fields', async () => {
      const { started, row } = await startRequest({ ...START, client: 'codex' });
      await allow(USERS.owner, approveBody(started, { domains: ['localhost', 'app.example.com'] }));
      const decided = (await findByDeviceCode(kit.db, started.device_code))!;
      const body = await (await lookup(USERS.owner, started.user_code)).json();
      expect(body).toEqual({
        status: 'approved',
        requestId: row.id,
        project: { id: expect.any(String), name: 'my-app' },
        client: 'codex',
        createdAt: row.createdAt,
        approvedAt: decided.decidedAt,
        consumedAt: null,
        expiresAt: decided.expiresAt,
        domains: ['localhost', 'app.example.com']
      });
      expect(decided.decidedAt).not.toBeNull();
    });

    it('adds the collection time to a consumed lookup', async () => {
      const { started, row } = await startRequest();
      await allow(USERS.owner, approveBody(started));
      expect((await kit.agent('/api/v1/connect/token', { json: { device_code: started.device_code } })).status).toBe(200);
      const collected = (await findByDeviceCode(kit.db, started.device_code))!;
      const body = (await (await lookup(USERS.owner, started.user_code)).json()) as Record<string, unknown>;
      expect(body).toMatchObject({ status: 'consumed', requestId: row.id, client: 'claude-code', consumedAt: collected.consumedAt, approvedAt: collected.decidedAt, domains: ['localhost', 'app.example.com'] });
      expect(collected.consumedAt).not.toBeNull();
    });

    it('shows a denial only to the account that denied', async () => {
      const { started } = await startRequest();
      await post(USERS.owner, 'deny', { code: started.user_code });
      expect(await (await lookup(USERS.owner, started.user_code)).json()).toEqual({ status: 'denied' });
      expect(await (await lookup(USERS.other, started.user_code)).json()).toEqual({ status: 'unavailable' });
    });

    it('shows nothing about a request another account approved, denied or consumed', async () => {
      const approved = await startRequest();
      await allow(USERS.owner, approveBody(approved.started));
      const consumed = await startRequest();
      await allow(USERS.owner, approveBody(consumed.started));
      await kit.db.prepare("UPDATE connect_requests SET status = 'consumed' WHERE id = ?").bind(consumed.row.id).run();
      const denied = await startRequest();
      await post(USERS.owner, 'deny', { code: denied.started.user_code });
      for (const { started } of [approved, consumed, denied]) {
        const res = await lookup(USERS.other, started.user_code);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ status: 'unavailable' });
      }
    });

    it('says expired for a pending request past its time, and for an approved one nobody collected', async () => {
      const pending = await startRequest();
      await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(pending.row.id).run();
      expect(await (await lookup(USERS.owner, pending.started.user_code)).json()).toEqual({ status: 'expired' });
      expect(await (await lookup(USERS.other, pending.started.user_code)).json()).toEqual({ status: 'expired' });
      const approved = await startRequest();
      await allow(USERS.owner, approveBody(approved.started));
      await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(approved.row.id).run();
      expect(await (await lookup(USERS.owner, approved.started.user_code)).json()).toEqual({ status: 'expired' });
      expect(await (await lookup(USERS.other, approved.started.user_code)).json()).toEqual({ status: 'unavailable' });
    });
  });
});

describe('POST /api/connect/approve', () => {
  it('creates the project and its public token for the code and answers what was approved', async () => {
    const { started, row } = await startRequest(START, { cf: { country: 'RO', city: 'Bucharest' } });
    const res = await allow(USERS.owner, approveBody(started), { cf: { country: 'RO', city: 'Bucharest' } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; requestId: string; project: { id: string; name: string; created: boolean }; domains: string[] };
    expect(body).toEqual({ status: 'approved', requestId: row.id, project: { id: expect.any(String), name: 'my-app', created: true }, domains: ['localhost', 'app.example.com'] });
    expect(await kit.db.prepare('SELECT owner_id, name, domains FROM projects WHERE id = ?').bind(body.project.id).first()).toEqual({ owner_id: USERS.owner.id, name: 'my-app', domains: 'localhost, app.example.com' });
    expect(await count('app_tokens', 'project_id = ?', body.project.id)).toBe(1);
    expect(await findByDeviceCode(kit.db, started.device_code)).toMatchObject({
      status: 'approved',
      ownerId: USERS.owner.id,
      projectId: body.project.id,
      projectCreated: true,
      approvedDomains: ['localhost', 'app.example.com'],
      approver: { country: 'RO', city: 'Bucharest' }
    });
    expect(JSON.stringify(body)).not.toMatch(/sk_|dc_/);
  });

  it('records the audit row and the activation events, with newAccount false for an older account', async () => {
    const { started, row } = await startRequest();
    const body = (await (await allow(USERS.owner, approveBody(started))).json()) as { project: { id: string } };
    expect(await audit('connect.approved')).toEqual([{ key_id: null, target: row.id, payload: { projectId: body.project.id, projectCreated: true, domainsAdded: ['localhost', 'app.example.com'], client: 'claude-code' } }]);
    expect(await activity('connect_approved')).toEqual([{ user_id: USERS.owner.id, project_id: body.project.id, meta: { requestId: row.id, client: 'claude-code', newAccount: false, projectCreated: true } }]);
    expect(await activity('project_created')).toEqual([{ user_id: USERS.owner.id, project_id: body.project.id, meta: { via: 'connect' } }]);
    expect(await activity('token_minted')).toEqual([{ user_id: USERS.owner.id, project_id: body.project.id, meta: { via: 'connect' } }]);
  });

  it('marks the approval of an account created after the request as a new account', async () => {
    const { started } = await startRequest();
    await kit.db.prepare('UPDATE user SET createdAt = ? WHERE id = ?').bind(new Date(Date.now() + 60_000).toISOString(), USERS.owner.id).run();
    await allow(USERS.owner, approveBody(started));
    expect((await activity('connect_approved'))[0].meta.newAccount).toBe(true);
  });

  it('names the new project as the person edited it, with a default for an empty name', async () => {
    const edited = await startRequest();
    const first = (await (await allow(USERS.owner, approveBody(edited.started, { project: { create: { name: `  Renamed\u202E  app ${'z'.repeat(80)}` } } }))).json()) as { project: { id: string; name: string } };
    expect(first.project.name).toBe(`Renamed app ${'z'.repeat(48)}`);
    expect(first.project.name).toHaveLength(60);
    const empty = await startRequest();
    const second = (await (await allow(USERS.owner, approveBody(empty.started, { project: { create: { name: '   ' } } }))).json()) as { project: { name: string } };
    expect(second.project.name).toBe('My app');
  });

  it('uses an existing project, keeps its domains, appends the new ones and reuses its oldest live token', async () => {
    await seedProject('p1', USERS.owner.id, 'shop', 'https://Shop.example.com, www.shop.example.com', { tokens: 2 });
    const { started, row } = await startRequest();
    const res = await allow(USERS.owner, approveBody(started, { project: { id: 'p1' }, domains: ['App.Example.com', 'shop.example.com'] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'approved', requestId: row.id, project: { id: 'p1', name: 'shop', created: false }, domains: ['shop.example.com', 'www.shop.example.com', 'app.example.com'] });
    expect(((await kit.db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p1').first()) as { domains: string }).domains).toBe('shop.example.com, www.shop.example.com, app.example.com');
    expect(await count('app_tokens')).toBe(2);
    expect(await count('projects')).toBe(1);
    expect(await findByDeviceCode(kit.db, started.device_code)).toMatchObject({ projectId: 'p1', appTokenId: 'p1-t0', projectCreated: false, approvedDomains: ['app.example.com', 'shop.example.com'] });
    expect(await audit('connect.approved')).toEqual([{ key_id: null, target: row.id, payload: { projectId: 'p1', projectCreated: false, domainsAdded: ['app.example.com'], client: 'claude-code' } }]);
    expect((await activity('connect_approved'))[0].meta).toMatchObject({ projectCreated: false });
    expect(await activity('project_created')).toEqual([]);
    expect(await activity('token_minted')).toEqual([]);
  });

  it('lets a Free account at its one project choose that project', async () => {
    await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
    await seedProject('p1', USERS.owner.id, 'shop', 'old.example.com');
    const { started } = await startRequest({ client: 'codex', app: { name: 'my-app', domains: ['new.example.com'] } });
    const res = await allow(USERS.owner, approveBody(started, { project: { id: 'p1' }, domains: ['new.example.com'] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ project: { id: 'p1', created: false }, domains: ['old.example.com', 'new.example.com'] });
    expect(await count('projects')).toBe(1);
  });

  it('refuses a second project for a Free account at its limit and leaves the request pending', async () => {
    await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
    await seedProject('p1', USERS.owner.id, 'shop', 'old.example.com');
    const { started } = await startRequest();
    const res = await allow(USERS.owner, approveBody(started));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'project_limit' });
    expect(await count('projects')).toBe(1);
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
  });

  it('counts an archived project against the limit', async () => {
    await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
    await seedProject('p1', USERS.owner.id, 'old', null, { archived: true });
    const { started } = await startRequest();
    expect((await allow(USERS.owner, approveBody(started))).status).toBe(403);
  });

  it('refuses a project of another account, a project that does not exist and an archived one', async () => {
    await seedProject('p-foreign', USERS.other.id, 'theirs', 'theirs.example.com');
    await seedProject('p-archived', USERS.owner.id, 'old', 'old.example.com', { archived: true });
    const { started } = await startRequest();
    const before = await snapshot();
    const foreign = await allow(USERS.owner, approveBody(started, { project: { id: 'p-foreign' } }));
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual({ error: 'project_not_found' });
    expect((await allow(USERS.owner, approveBody(started, { project: { id: 'ghost' } }))).status).toBe(404);
    const archived = await allow(USERS.owner, approveBody(started, { project: { id: 'p-archived' } }));
    expect(archived.status).toBe(422);
    expect(await archived.json()).toEqual({ error: 'project_archived' });
    expect(await snapshot()).toBe(before);
  });

  it.each([
    ['no project', { project: undefined }],
    ['a project that is not an object', { project: 'p1' }],
    ['a project with neither create nor id', { project: {} }],
    ['a project id that is not a string', { project: { id: 5 } }],
    ['a project name that is not a string', { project: { create: { name: 5 } } }],
    ['both create and id', { project: { id: 'p1', create: { name: 'x' } } }],
    ['domains that are not a list', { domains: 'localhost' }],
    ['a domain that is not a string', { domains: ['localhost', 3] }]
  ])('answers 400 for %s', async (_name, overrides) => {
    await seedProject('p1', USERS.owner.id, 'shop', 'shop.example.com');
    const { started } = await startRequest();
    const before = await snapshot();
    const res = await allow(USERS.owner, approveBody(started, overrides));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
    expect(await snapshot()).toBe(before);
  });

  it('refuses wildcards and hosts that are not hosts', async () => {
    const { started } = await startRequest();
    const before = await snapshot();
    for (const domain of ['*', '*.vercel.app', 'not a host', ':3000', '']) {
      const res = await allow(USERS.owner, approveBody(started, { domains: ['localhost', domain] }));
      expect(res.status, domain).toBe(422);
      expect(await res.json()).toEqual({ error: 'invalid_domain', domain });
    }
    expect(await snapshot()).toBe(before);
  });

  describe('a project that already allows every origin', () => {
    it('is offered, approved and keeps its wildcard with the requested hosts appended', async () => {
      await seedProject('p-star', USERS.owner.id, 'shop', '*');
      const { started } = await startRequest();
      const seen = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(seen.projects).toEqual([{ id: 'p-star', name: 'shop', domains: ['*'], match: null }]);
      const res = await allow(USERS.owner, approveBody(started, { project: { id: 'p-star' }, domains: ['localhost', 'app.example.com'] }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'approved', requestId: expect.any(String), project: { id: 'p-star', name: 'shop', created: false }, domains: ['*', 'localhost', 'app.example.com'] });
      expect(((await kit.db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p-star').first()) as { domains: string }).domains).toBe('*, localhost, app.example.com');
    });

    it('lets a Free account at its limit finish with it', async () => {
      await kit.reset({ PLAN_PROJECT_LIMIT_FREE: undefined });
      await seedProject('p-star', USERS.owner.id, 'shop', '*');
      const { started } = await startRequest();
      const seen = (await (await lookup(USERS.owner, started.user_code)).json()) as Lookup;
      expect(seen.canCreate).toBe(false);
      expect(seen.suggested).toEqual({ projectId: 'p-star' });
      const res = await allow(USERS.owner, approveBody(started, { project: { id: 'p-star' }, domains: ['localhost'] }));
      expect(res.status).toBe(200);
      expect(await count('projects')).toBe(1);
    });

    it('still refuses a wildcard sent with the approval', async () => {
      await seedProject('p-star', USERS.owner.id, 'shop', '*');
      const { started } = await startRequest();
      const res = await allow(USERS.owner, approveBody(started, { project: { id: 'p-star' }, domains: ['localhost', '*'] }));
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: 'invalid_domain', domain: '*' });
      expect(((await kit.db.prepare('SELECT domains FROM projects WHERE id = ?').bind('p-star').first()) as { domains: string }).domains).toBe('*');
    });
  });

  it('refuses more than ten domains in one approval and more than twenty on one project', async () => {
    await seedProject('p1', USERS.owner.id, 'full', Array.from({ length: 20 }, (_, index) => `d${index}.example.com`).join(', '));
    const { started } = await startRequest();
    const eleven = await allow(USERS.owner, approveBody(started, { domains: Array.from({ length: 11 }, (_, index) => `n${index}.example.com`) }));
    expect(eleven.status).toBe(422);
    expect(await eleven.json()).toEqual({ error: 'too_many_domains' });
    const merged = await allow(USERS.owner, approveBody(started, { project: { id: 'p1' }, domains: ['one-too-many.example.com'] }));
    expect(merged.status).toBe(422);
    expect(await merged.json()).toEqual({ error: 'too_many_domains' });
    const already = await allow(USERS.owner, approveBody(started, { project: { id: 'p1' }, domains: ['d0.example.com'] }));
    expect(already.status).toBe(200);
  });

  it('asks for a domain when the project would end up with none', async () => {
    await seedProject('p-empty', USERS.owner.id, 'empty', null);
    await seedProject('p-set', USERS.owner.id, 'set', 'set.example.com');
    const { started } = await startRequest();
    for (const body of [approveBody(started, { domains: [] }), approveBody(started, { project: { id: 'p-empty' }, domains: [] })]) {
      const res = await allow(USERS.owner, body);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: 'domains_required' });
    }
    const keep = await allow(USERS.owner, approveBody(started, { project: { id: 'p-set' }, domains: [] }));
    expect(keep.status).toBe(200);
    expect(await keep.json()).toMatchObject({ domains: ['set.example.com'] });
  });

  it('answers 409 not_pending with the state when the request was already decided', async () => {
    const { started } = await startRequest();
    expect((await allow(USERS.owner, approveBody(started))).status).toBe(200);
    const again = await allow(USERS.owner, approveBody(started));
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'not_pending', status: 'approved' });
    expect(await count('projects')).toBe(1);
    expect(await count('app_tokens')).toBe(1);
  });

  it('names the state for a denied, consumed, expired or unavailable request', async () => {
    const denied = await startRequest();
    await post(USERS.owner, 'deny', { code: denied.started.user_code });
    const consumed = await startRequest();
    await allow(USERS.owner, approveBody(consumed.started));
    await kit.db.prepare("UPDATE connect_requests SET status = 'consumed' WHERE id = ?").bind(consumed.row.id).run();
    const expired = await startRequest();
    await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(expired.row.id).run();
    const cases: Array<[Started, TestUser, string]> = [
      [denied.started, USERS.owner, 'denied'],
      [consumed.started, USERS.owner, 'consumed'],
      [expired.started, USERS.owner, 'expired'],
      [denied.started, USERS.other, 'unavailable'],
      [consumed.started, USERS.other, 'unavailable']
    ];
    for (const [started, user, status] of cases) {
      const res = await allow(user, approveBody(started));
      expect(res.status, status).toBe(409);
      expect(await res.json()).toEqual({ error: 'not_pending', status });
    }
  });

  it('creates exactly one project and one token when two tabs approve at once', async () => {
    const { started } = await startRequest();
    const responses = await Promise.all([allow(USERS.owner, approveBody(started)), allow(USERS.owner, approveBody(started))]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await count('projects')).toBe(1);
    expect(await count('app_tokens')).toBe(1);
    expect(await count('management_audit', "action = 'connect.approved'")).toBe(1);
  });

  it('answers 409 project_changed, and changes nothing, when the project domains were edited meanwhile', async () => {
    await seedProject('p1', USERS.owner.id, 'shop', 'shop.example.com');
    const { started } = await startRequest();
    interceptBatch(async () => {
      await kit.db.prepare("UPDATE projects SET domains = 'edited.example.com' WHERE id = 'p1'").run();
    });
    const res = await allow(USERS.owner, approveBody(started, { project: { id: 'p1' } }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'project_changed' });
    expect(((await kit.db.prepare("SELECT domains FROM projects WHERE id = 'p1'").first()) as { domains: string }).domains).toBe('edited.example.com');
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
    expect(await activity('connect_approved')).toEqual([]);
  });

  it('answers 403 project_limit when the limit is reached between the check and the approval', async () => {
    await kit.reset({ PLAN_PROJECT_LIMIT_FREE: '1' });
    const { started } = await startRequest();
    interceptBatch(async () => {
      await seedProject('p-race', USERS.owner.id, 'race', 'race.example.com');
    });
    const res = await allow(USERS.owner, approveBody(started));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'project_limit' });
    expect(await count('projects')).toBe(1);
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
  });

  describe('where the agent is', () => {
    it('asks for a confirmation when the countries differ, and accepts the tick', async () => {
      const { started } = await startRequest(START, { cf: { country: 'DE', city: 'Berlin' } });
      const here = { cf: { country: 'RO', city: 'Bucharest' } };
      const refused = await allow(USERS.owner, approveBody(started), here);
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({ error: 'confirm_location' });
      expect(await count('projects')).toBe(0);
      expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
      for (const confirmed of ['true', 1, null, 'yes']) {
        expect((await allow(USERS.owner, approveBody(started, { confirmed_location: confirmed }), here)).status, String(confirmed)).toBe(409);
      }
      const accepted = await allow(USERS.owner, approveBody(started, { confirmed_location: true }), here);
      expect(accepted.status).toBe(200);
      expect((await findByDeviceCode(kit.db, started.device_code))?.approver).toEqual({ country: 'RO', city: 'Bucharest' });
    });

    it('treats a request started over Tor as coming from a place that is not the approver\'s country', async () => {
      const { started } = await startRequest(START, { cf: { country: 'T1' } });
      const here = { cf: { country: 'RO', city: 'Bucharest' } };
      const seen = (await (await lookup(USERS.owner, started.user_code, here)).json()) as Lookup;
      expect(seen.requester).toEqual({ country: 'T1', city: null });
      expect(seen.viewer).toEqual({ country: 'RO', city: 'Bucharest' });
      const refused = await allow(USERS.owner, approveBody(started), here);
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({ error: 'confirm_location' });
      expect(await count('projects')).toBe(0);
      expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
      const accepted = await allow(USERS.owner, approveBody(started, { confirmed_location: true }), here);
      expect(accepted.status).toBe(200);
      const row = await findByDeviceCode(kit.db, started.device_code);
      expect(row?.requester).toEqual({ country: 'T1', city: null });
      expect(row?.approver).toEqual({ country: 'RO', city: 'Bucharest' });
    });

    it('asks for a confirmation when the approver is on Tor and the agent is in a country', async () => {
      const { started } = await startRequest(START, { cf: { country: 'DE', city: 'Berlin' } });
      const onTor = { cf: { country: 'T1' } };
      const seen = (await (await lookup(USERS.owner, started.user_code, onTor)).json()) as Lookup;
      expect(seen.viewer).toEqual({ country: 'T1', city: null });
      const refused = await allow(USERS.owner, approveBody(started), onTor);
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({ error: 'confirm_location' });
      expect((await allow(USERS.owner, approveBody(started, { confirmed_location: true }), onTor)).status).toBe(200);
    });

    it('needs no confirmation when both sides are behind Tor or the approver\'s place is unknown', async () => {
      const both = await startRequest(START, { cf: { country: 'T1' } });
      expect((await allow(USERS.owner, approveBody(both.started), { cf: { country: 'T1' } })).status).toBe(200);
      const unknownApprover = await startRequest(START, { cf: { country: 'T1' } });
      expect((await allow(USERS.owner, approveBody(unknownApprover.started))).status).toBe(200);
    });

    it('needs no confirmation when the countries match or either one is unknown', async () => {
      const same = await startRequest(START, { cf: { country: 'RO', city: 'Cluj' } });
      expect((await allow(USERS.owner, approveBody(same.started), { cf: { country: 'RO', city: 'Bucharest' } })).status).toBe(200);
      const unknownApprover = await startRequest(START, { cf: { country: 'DE' } });
      expect((await allow(USERS.owner, approveBody(unknownApprover.started))).status).toBe(200);
      const unknownRequester = await startRequest();
      expect((await allow(USERS.owner, approveBody(unknownRequester.started), { cf: { country: 'RO' } })).status).toBe(200);
    });
  });

  it('answers 404 for an unknown code and refuses a member', async () => {
    expect((await allow(USERS.owner, { code: 'BCDF-GHJK', project: { create: { name: 'a' } }, domains: ['localhost'] })).status).toBe(404);
    await addMember();
    const { started } = await startRequest();
    const res = await allow(USERS.member, approveBody(started));
    expect(res.status).toBe(403);
    expect(await count('projects')).toBe(0);
  });

  it('gives the agent two minutes to collect an approval given in the last seconds', async () => {
    const { started, row } = await startRequest();
    await kit.db.prepare('UPDATE connect_requests SET expires_at = ? WHERE id = ?').bind(new Date(Date.now() + 5000).toISOString(), row.id).run();
    expect((await allow(USERS.owner, approveBody(started))).status).toBe(200);
    const after = (await findByDeviceCode(kit.db, started.device_code))!;
    const remaining = Date.parse(after.expiresAt) - Date.now();
    expect(remaining).toBeGreaterThan(110_000);
    expect(remaining).toBeLessThanOrEqual(120_000);
  });
});

describe('POST /api/connect/deny', () => {
  it('denies a pending request for the account, records it and tells the agent', async () => {
    const { started, row } = await startRequest();
    const res = await post(USERS.owner, 'deny', { code: started.user_code });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'denied' });
    expect(await findByDeviceCode(kit.db, started.device_code)).toMatchObject({ status: 'denied', ownerId: USERS.owner.id });
    expect(await audit('connect.denied')).toEqual([{ key_id: null, target: row.id, payload: { client: 'claude-code' } }]);
    expect(await activity('connect_denied')).toEqual([{ user_id: USERS.owner.id, project_id: null, meta: { requestId: row.id, client: 'claude-code' } }]);
    const poll = await kit.agent('/api/v1/connect/token', { json: { device_code: started.device_code } });
    expect(await poll.json()).toEqual({ error: 'access_denied' });
    expect(await count('projects')).toBe(0);
    expect(await count('management_keys')).toBe(0);
  });

  it('answers 409 not_pending with the state when the request was already decided', async () => {
    const { started } = await startRequest();
    await post(USERS.owner, 'deny', { code: started.user_code });
    const again = await post(USERS.owner, 'deny', { code: started.user_code });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'not_pending', status: 'denied' });
    const other = await post(USERS.other, 'deny', { code: started.user_code });
    expect(other.status).toBe(409);
    expect(await other.json()).toEqual({ error: 'not_pending', status: 'unavailable' });
    expect(await count('management_audit', "action = 'connect.denied'")).toBe(1);
  });

  it('cannot take back an approval', async () => {
    const { started } = await startRequest();
    await allow(USERS.owner, approveBody(started));
    const res = await post(USERS.owner, 'deny', { code: started.user_code });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'not_pending', status: 'approved' });
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('approved');
  });

  it('refuses to deny an expired request', async () => {
    const { started, row } = await startRequest();
    await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(row.id).run();
    const res = await post(USERS.owner, 'deny', { code: started.user_code });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'not_pending', status: 'expired' });
  });
});

describe.each([
  ['approve', 'connect.approved', (user: TestUser, started: Started, body: Record<string, unknown>) => allow(user, approveBody(started, body))],
  ['deny', 'connect.denied', (user: TestUser, started: Started, body: Record<string, unknown>) => post(user, 'deny', { code: started.user_code, ...body })]
])('%s binds the decision to the account the card showed', (path, auditAction, call) => {
  it('answers 409 account_changed for the id of another account and changes nothing', async () => {
    const { started } = await startRequest();
    const before = await snapshot();
    const res = await call(USERS.owner, started, { user_id: USERS.other.id });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'account_changed' });
    expect(await snapshot()).toBe(before);
    expect(await audit(auditAction)).toEqual([]);
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
  });

  it('answers 409 account_changed for an empty id', async () => {
    const { started } = await startRequest();
    const res = await call(USERS.owner, started, { user_id: '' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'account_changed' });
  });

  it('answers 409 before it reads the request, so an unknown code does not leak 404 to a stale tab', async () => {
    const res = await post(USERS.owner, path, { code: 'BCDF-GHJK', project: { create: { name: 'a' } }, domains: ['localhost'], user_id: USERS.other.id });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'account_changed' });
  });

  it.each([
    ['no user_id', undefined],
    ['a null user_id', null],
    ['a number', 5],
    ['a list', [USERS.owner.id]],
    ['an object', { id: USERS.owner.id }]
  ])('answers 400 invalid_request for %s and changes nothing', async (_name, userId) => {
    const { started } = await startRequest();
    const before = await snapshot();
    const res = await call(USERS.owner, started, { user_id: userId });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
    expect(await snapshot()).toBe(before);
    expect(await audit(auditAction)).toEqual([]);
  });

  it('still answers invalid_code first when the code is missing', async () => {
    const res = await post(USERS.owner, path, { project: { create: { name: 'a' } }, domains: ['localhost'], user_id: USERS.other.id });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_code' });
  });
});

describe('GET /api/connect/requests/:id', () => {
  async function approvedRequest(): Promise<{ started: Started; row: ConnectRequest; projectId: string }> {
    const { started, row } = await startRequest();
    const body = (await (await allow(USERS.owner, approveBody(started))).json()) as { project: { id: string } };
    return { started, row, projectId: body.project.id };
  }

  function status(user: TestUser | null, id: string): Promise<Response> {
    return kit.browser(user, `/api/connect/requests/${id}`);
  }

  it('shows an approval that the agent has not collected yet', async () => {
    const { row, projectId } = await approvedRequest();
    const res = await status(USERS.owner, row.id);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      status: 'approved',
      project: { id: projectId, name: 'my-app' },
      connectedAt: null,
      client: 'claude-code',
      createdAt: row.createdAt,
      approvedAt: expect.any(String),
      consumedAt: null,
      expiresAt: expect.any(String),
      domains: ['localhost', 'app.example.com']
    });
  });

  it('shows when the agent collected it', async () => {
    const { started, row, projectId } = await approvedRequest();
    expect((await kit.agent('/api/v1/connect/token', { json: { device_code: started.device_code } })).status).toBe(200);
    const body = (await (await status(USERS.owner, row.id)).json()) as { status: string; project: { id: string }; connectedAt: string };
    expect(body).toMatchObject({ status: 'consumed', project: { id: projectId, name: 'my-app' } });
    expect(Number.isNaN(Date.parse(body.connectedAt))).toBe(false);
    expect(body).toMatchObject({ consumedAt: body.connectedAt, client: 'claude-code', domains: ['localhost', 'app.example.com'] });
  });

  it('says expired for an approval nobody collected in time', async () => {
    const { row } = await approvedRequest();
    await kit.db.prepare("UPDATE connect_requests SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(row.id).run();
    expect(await (await status(USERS.owner, row.id)).json()).toMatchObject({ status: 'expired', connectedAt: null, consumedAt: null, expiresAt: '2020-01-01T00:00:00.000Z', client: 'claude-code', domains: ['localhost', 'app.example.com'] });
  });

  it('answers 404 for anyone but the account that approved, and for requests that are not approved', async () => {
    const { row } = await approvedRequest();
    const other = await status(USERS.other, row.id);
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual({ error: 'not_found' });
    const pending = await startRequest();
    expect((await status(USERS.owner, pending.row.id)).status).toBe(404);
    const denied = await startRequest();
    await post(USERS.owner, 'deny', { code: denied.started.user_code });
    expect((await status(USERS.owner, denied.row.id)).status).toBe(404);
    expect((await status(USERS.owner, 'no-such-request')).status).toBe(404);
  });

  it('needs a verified owner session', async () => {
    const { row } = await approvedRequest();
    expect((await status(null, row.id)).status).toBe(401);
    expect((await status(USERS.unverified, row.id)).status).toBe(401);
    await addMember();
    const member = await status(USERS.member, row.id);
    expect(member.status).toBe(403);
    expect(await member.json()).toEqual({ error: 'owner_required', ownerEmail: USERS.owner.email });
  });

  it('limits polling per account and answers 429', async () => {
    const { row } = await approvedRequest();
    kit.limiters.rate.keys.length = 0;
    kit.limiters.rate.ok = false;
    const res = await status(USERS.owner, row.id);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect(kit.limiters.rate.keys).toEqual([`connect-status:${USERS.owner.id}`]);
  });

  it('answers 404 while the flag is not on, and does not answer POST', async () => {
    const { row } = await approvedRequest();
    expect((await kit.browser(USERS.owner, `/api/connect/requests/${row.id}`, { json: {}, headers: { origin: BASE } })).status).toBe(404);
    await kit.reset({ CONNECT_FLOW: 'off' });
    expect((await status(USERS.owner, row.id)).status).toBe(404);
  });
});

describe('the routes in the application', () => {
  it('check the real session: signed out gets 401, a signed-in owner sees the request', async () => {
    await seedUser(kit.db, 'real@example.com', 'password123', 'Real');
    const { started } = await startRequest();
    const signedOut = await kit.agent('/api/connect/lookup', { json: { code: started.user_code }, headers: { origin: BASE } });
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get('cache-control')).toBe('no-store');
    const signIn = await kit.agent('/api/auth/sign-in/email', { json: { email: 'real@example.com', password: 'password123' } });
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    const seen = await kit.agent('/api/connect/lookup', { json: { code: started.user_code }, headers: { origin: BASE, cookie }, cf: { country: 'RO', city: 'Bucharest' } });
    expect(seen.status).toBe(200);
    expect(await seen.json()).toMatchObject({ status: 'pending', code: started.user_code, viewer: { country: 'RO', city: 'Bucharest' } });
    const cross = await kit.agent('/api/connect/lookup', { json: { code: started.user_code }, headers: { origin: 'https://evil.example', cookie } });
    expect(cross.status).toBe(403);
    expect(cross.headers.get('access-control-allow-origin')).toBeNull();
  });
});
