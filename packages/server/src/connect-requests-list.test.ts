import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE, USERS, createKit } from './connect-test-kit';
import type { ConnectKit, KitRequest, TestUser } from './connect-test-kit';
import { findByDeviceCode, listDecidedRequests } from './db/connect-requests';
import { seedUser } from './test-env';

interface Started {
  device_code: string;
  user_code: string;
}

interface Summary {
  id: string;
  client: string;
  status: string;
  project: { id: string; name: string } | null;
  createdAt: string;
  decidedAt: string | null;
  consumedAt: string | null;
}

interface Listed {
  items: Summary[];
  now: string;
}

const START = { client: 'claude-code', device_name: 'dev-laptop', app: { name: 'my-app', framework: 'next-app', domains: ['localhost', 'app.example.com'] } };
const CLOCK = new Date('2026-10-20T12:00:00.000Z');

let kit: ConnectKit;

beforeAll(async () => {
  kit = await createKit();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(CLOCK);
  await kit.reset();
});

afterAll(async () => {
  vi.useRealTimers();
  await kit.settle();
});

function clock(offsetMinutes: number): void {
  vi.setSystemTime(new Date(CLOCK.getTime() + offsetMinutes * 60_000));
}

async function startRequest(body: unknown = START): Promise<Started> {
  const res = await kit.agent('/api/v1/connect', { json: body });
  expect(res.status).toBe(200);
  const started = (await res.json()) as Started;
  await kit.settle();
  return started;
}

function post(user: TestUser, path: string, json: Record<string, unknown>, request: KitRequest = {}): Promise<Response> {
  return kit.browser(user, `/api/connect/${path}`, { json: { ...json, user_id: user.id }, headers: { origin: BASE }, ...request });
}

async function approve(started: Started, user: TestUser = USERS.owner, name = 'my-app'): Promise<void> {
  const res = await post(user, 'approve', { code: started.user_code, project: { create: { name } }, domains: ['localhost', 'app.example.com'], confirmed_location: false });
  expect(res.status).toBe(200);
}

function list(user: TestUser | null, since: string | null, request: KitRequest = {}): Promise<Response> {
  const query = since === null ? '' : `?since=${encodeURIComponent(since)}`;
  return kit.browser(user, `/api/connect/requests${query}`, request);
}

async function listed(user: TestUser | null, since: string): Promise<Listed> {
  const res = await list(user, since);
  expect(res.status).toBe(200);
  return (await res.json()) as Listed;
}

const LONG_AGO = '2026-10-19T00:00:00.000Z';

describe('GET /api/connect/requests', () => {
  it('lists the owner decided requests newest first with the project name and answers the server clock', async () => {
    const first = await startRequest();
    await approve(first, USERS.owner, 'first-app');
    clock(5);
    const second = await startRequest({ ...START, client: 'codex' });
    await approve(second, USERS.owner, 'second-app');
    clock(9);

    const body = await listed(USERS.owner, LONG_AGO);

    expect(body.now).toBe(new Date(CLOCK.getTime() + 9 * 60_000).toISOString());
    expect(body.items.map((item) => [item.client, item.status, item.project?.name])).toEqual([
      ['codex', 'approved', 'second-app'],
      ['claude-code', 'approved', 'first-app']
    ]);
    expect(body.items[0]).toEqual({
      id: (await findByDeviceCode(kit.db, second.device_code))!.id,
      client: 'codex',
      status: 'approved',
      project: { id: expect.any(String), name: 'second-app' },
      createdAt: new Date(CLOCK.getTime() + 5 * 60_000).toISOString(),
      decidedAt: new Date(CLOCK.getTime() + 5 * 60_000).toISOString(),
      consumedAt: null
    });
  });

  it('shows the status after approve, collect and deny, and expired for an approval nobody collected', async () => {
    const collected = await startRequest();
    await approve(collected, USERS.owner, 'collected-app');
    clock(1);
    expect((await kit.agent('/api/v1/connect/token', { json: { device_code: collected.device_code } })).status).toBe(200);
    await kit.settle();
    const denied = await startRequest();
    expect((await post(USERS.owner, 'deny', { code: denied.user_code })).status).toBe(200);
    clock(2);
    const waiting = await startRequest();
    await approve(waiting, USERS.owner, 'waiting-app');

    const now = await listed(USERS.owner, LONG_AGO);
    const byApp = Object.fromEntries(now.items.map((item) => [item.project?.name ?? item.status, item.status]));
    clock(30);
    const later = await listed(USERS.owner, LONG_AGO);

    expect(byApp).toEqual({ 'collected-app': 'consumed', denied: 'denied', 'waiting-app': 'approved' });
    expect(now.items.find((item) => item.project?.name === 'collected-app')!.consumedAt).toBe(new Date(CLOCK.getTime() + 60_000).toISOString());
    expect(now.items.find((item) => item.status === 'denied')!.project).toBeNull();
    expect(later.items.find((item) => item.project?.name === 'waiting-app')!.status).toBe('expired');
    expect(later.items.find((item) => item.project?.name === 'collected-app')!.status).toBe('consumed');
  });

  it('keeps only requests decided since the given time and at most ten', async () => {
    await kit.reset({ PLAN_PROJECT_LIMIT_FREE: '20' });
    for (let index = 0; index < 12; index++) {
      clock(index);
      const started = await startRequest();
      await approve(started, USERS.owner, `app-${index}`);
    }
    clock(12);

    const all = await listed(USERS.owner, LONG_AGO);
    const recent = await listed(USERS.owner, new Date(CLOCK.getTime() + 9 * 60_000).toISOString());

    expect(all.items).toHaveLength(10);
    expect(all.items.map((item) => item.project?.name)).toEqual(Array.from({ length: 10 }, (_, index) => `app-${11 - index}`));
    expect(recent.items.map((item) => item.project?.name)).toEqual(['app-11', 'app-10', 'app-9']);
  });

  it('clamps since to the last 24 hours', async () => {
    const old = await startRequest();
    await approve(old, USERS.owner, 'old-app');
    clock(25 * 60);
    const fresh = await startRequest();
    await approve(fresh, USERS.owner, 'fresh-app');
    clock(25 * 60 + 5);

    const body = await listed(USERS.owner, '2020-01-01T00:00:00.000Z');
    const inside = await listed(USERS.owner, new Date(CLOCK.getTime() + 25 * 60 * 60_000 - 1000).toISOString());

    expect(body.items.map((item) => item.project?.name)).toEqual(['fresh-app']);
    expect(inside.items.map((item) => item.project?.name)).toEqual(['fresh-app']);
    expect((await listed(USERS.owner, '2026-10-22T00:00:00.000Z')).items).toEqual([]);
  });

  it('answers 400 invalid_request for a missing or unreadable since', async () => {
    for (const since of [null, '', 'yesterday', 'not-a-time']) {
      const res = await list(USERS.owner, since);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_request' });
    }
  });

  it('never lists pending requests or another workspace requests', async () => {
    await startRequest();
    const mine = await startRequest();
    await approve(mine, USERS.owner, 'mine');
    const theirs = await startRequest();
    await approve(theirs, USERS.other, 'theirs');

    const owner = await listed(USERS.owner, LONG_AGO);
    const other = await listed(USERS.other, LONG_AGO);

    expect(owner.items.map((item) => item.project?.name)).toEqual(['mine']);
    expect(other.items.map((item) => item.project?.name)).toEqual(['theirs']);
  });

  it('answers 403 owner_required to a member, 401 signed out or unverified, and 429 over the limit', async () => {
    const now = new Date().toISOString();
    await kit.db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('m1', ?, ?, ?, 'member', 'active', ?, ?)")
      .bind(USERS.owner.id, USERS.member.id, USERS.member.email, now, now)
      .run();

    const member = await list(USERS.member, LONG_AGO);
    expect(member.status).toBe(403);
    expect(await member.json()).toEqual({ error: 'owner_required', ownerEmail: USERS.owner.email });
    expect((await list(null, LONG_AGO)).status).toBe(401);
    expect((await list(USERS.unverified, LONG_AGO)).status).toBe(401);

    kit.limiters.rate.keys.length = 0;
    kit.limiters.rate.ok = false;
    const limited = await list(USERS.owner, LONG_AGO);
    expect(limited.status).toBe(429);
    expect(kit.limiters.rate.keys).toEqual([`connect-status:${USERS.owner.id}`]);
  });

  it('is sent with no-store and answers 404 while the flag is off', async () => {
    const res = await list(USERS.owner, LONG_AGO);
    expect(res.headers.get('cache-control')).toBe('no-store');
    await kit.reset({ CONNECT_FLOW: 'off' });
    expect((await list(USERS.owner, LONG_AGO)).status).toBe(404);
  });

  it('checks the real session in the application', async () => {
    await seedUser(kit.db, 'real@example.com', 'password123', 'Real');
    const signedOut = await kit.agent(`/api/connect/requests?since=${encodeURIComponent(LONG_AGO)}`);
    expect(signedOut.status).toBe(401);
  });
});

describe('listDecidedRequests', () => {
  it('returns the owner rows decided at or after since, newest first, up to the limit', async () => {
    const started = await startRequest();
    await approve(started);
    const decidedAt = (await findByDeviceCode(kit.db, started.device_code))!.decidedAt!;

    expect(await listDecidedRequests(kit.db, USERS.owner.id, decidedAt, 10)).toHaveLength(1);
    expect(await listDecidedRequests(kit.db, USERS.owner.id, new Date(Date.parse(decidedAt) + 1).toISOString(), 10)).toHaveLength(0);
    expect(await listDecidedRequests(kit.db, USERS.other.id, LONG_AGO, 10)).toHaveLength(0);
    expect(await listDecidedRequests(kit.db, USERS.owner.id, LONG_AGO, 0)).toHaveLength(0);
  });
});
