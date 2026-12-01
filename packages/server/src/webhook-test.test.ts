import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from './test-members';
import { getJson, send, seedProject, signIn } from './data-lane-kit';
import type { Login } from './data-lane-kit';
import { signPayload } from './notify';

const HOOK = 'https://hooks.example.com/in/secret-path?token=abc';

interface World {
  db: D1Database;
  owner: Login;
  member: Login;
}

let world: World;

beforeAll(async () => {
  const db = await createTestD1();
  const owner = await signIn(db, 'hook-owner@x.test');
  const member = await signIn(db, 'hook-member@x.test');
  await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('wm', ?, ?, 'hook-member@x.test', 'member', 'active', ?, ?)")
    .bind(owner.userId, member.userId, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z').run();
  await seedProject(db, 'p1', owner.userId);
  world = { db, owner, member };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function reset(url: string | null, secret: string | null): Promise<void> {
  await world.db.prepare('UPDATE projects SET webhook_url = ?, webhook_secret = ?, notify_new = 1 WHERE id = ?').bind(url, secret, 'p1').run();
  await world.db.prepare("DELETE FROM email_sends WHERE kind = 'webhook_test'").run();
}

async function stored(): Promise<{ webhook_url: string | null; webhook_secret: string | null }> {
  return (await world.db.prepare('SELECT webhook_url, webhook_secret FROM projects WHERE id = ?').bind('p1').first()) as { webhook_url: string | null; webhook_secret: string | null };
}

function receiver(response: Response | Error) {
  const mock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

interface TestAnswer {
  delivered: boolean;
  status: number | null;
  statusText: string | null;
  ms: number | null;
  error: 'timeout' | 'network' | null;
}

async function runTest(): Promise<{ status: number; body: TestAnswer & Record<string, unknown> }> {
  const response = await send(world.owner, '/api/projects/p1/webhook/test', { method: 'POST' });
  return { status: response.status, body: (await response.json()) as TestAnswer & Record<string, unknown> };
}

describe('owner guard', () => {
  it('answers a member 403 on the read, the save and the test, and changes nothing', async () => {
    await reset(HOOK, 'whsec_original');
    const read = await send(world.member, '/api/projects/p1/webhook');
    expect(read.status).toBe(403);
    expect(await read.text()).not.toContain('whsec_original');
    expect((await send(world.member, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://evil.example/in', secret: 'stolen' } })).status).toBe(403);
    expect((await send(world.member, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://evil.example/in' } })).status).toBe(403);
    const calls = receiver(new Response(null, { status: 200 }));
    expect((await send(world.member, '/api/projects/p1/webhook/test', { method: 'POST' })).status).toBe(403);
    expect(calls).not.toHaveBeenCalled();
    expect(await stored()).toEqual({ webhook_url: HOOK, webhook_secret: 'whsec_original' });
  });

  it('requires a signed-in session', async () => {
    const anonymous = world.owner.app;
    expect((await anonymous.request('/api/projects/p1/webhook', {}, world.owner.env)).status).toBe(401);
    expect((await anonymous.request('/api/projects/p1/webhook/test', { method: 'POST' }, world.owner.env)).status).toBe(401);
  });

  it('answers 404 for an app outside the workspace', async () => {
    expect((await send(world.owner, '/api/projects/nope/webhook')).status).toBe(404);
    expect((await send(world.owner, '/api/projects/nope/webhook', { method: 'PATCH', body: { url: 'https://hooks.example.com/in' } })).status).toBe(404);
    expect((await send(world.owner, '/api/projects/nope/webhook/test', { method: 'POST' })).status).toBe(404);
  });
});

describe('GET /api/projects/:id/webhook', () => {
  it('answers the address, its host and whether a secret is set, never the secret', async () => {
    await reset(HOOK, 'whsec_typed_value');
    const response = await send(world.owner, '/api/projects/p1/webhook');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const raw = await response.text();
    expect(raw).not.toContain('whsec_typed_value');
    expect(JSON.parse(raw)).toEqual({ url: HOOK, host: 'hooks.example.com', secretSet: true });
  });

  it('answers nothing set for an app without a webhook', async () => {
    await reset(null, null);
    expect((await getJson(world.owner, '/api/projects/p1/webhook')).body).toEqual({ url: null, host: null, secretSet: false });
  });

  it('never contains a generated secret either', async () => {
    await reset(null, null);
    const saved = await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: HOOK } })).json() as { secret: string };
    expect(saved.secret).toMatch(/^[0-9a-f]{64}$/);
    const raw = await (await send(world.owner, '/api/projects/p1/webhook')).text();
    expect(raw).not.toContain(saved.secret);
    expect(JSON.parse(raw)).toMatchObject({ secretSet: true });
  });
});

describe('PATCH /api/projects/:id/webhook', () => {
  it('keeps answering the old body with both fields and stores the typed secret as text', async () => {
    await reset(null, null);
    const response = await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://hooks.example.com/new', secret: 'a2V5' } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, secret: null });
    expect(await stored()).toEqual({ webhook_url: 'https://hooks.example.com/new', webhook_secret: 'a2V5' });
  });

  it('generates 64 lowercase hex characters when none is stored, returns them once and keeps them after', async () => {
    await reset(null, null);
    const first = await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://hooks.example.com/a' } })).json() as { ok: boolean; secret: string | null };
    expect(first.ok).toBe(true);
    expect(first.secret).toMatch(/^[0-9a-f]{64}$/);
    expect((await stored()).webhook_secret).toBe(first.secret);
    const second = await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://hooks.example.com/b' } })).json();
    expect(second).toEqual({ ok: true, secret: null });
    expect(await stored()).toEqual({ webhook_url: 'https://hooks.example.com/b', webhook_secret: first.secret });
  });

  it('does not generate over a typed secret and generates when the stored one is empty', async () => {
    await reset('https://hooks.example.com/x', 'whsec_typed');
    expect(await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://hooks.example.com/y' } })).json()).toEqual({ ok: true, secret: null });
    expect((await stored()).webhook_secret).toBe('whsec_typed');
    await reset('https://hooks.example.com/x', '');
    const generated = await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: 'https://hooks.example.com/y' } })).json() as { secret: string };
    expect(generated.secret).toMatch(/^[0-9a-f]{64}$/);
  });

  it('generates a different secret for each app', async () => {
    await reset(null, null);
    await seedProject(world.db, 'p2', world.owner.userId);
    const one = await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: HOOK } })).json() as { secret: string };
    const two = await (await send(world.owner, '/api/projects/p2/webhook', { method: 'PATCH', body: { url: HOOK } })).json() as { secret: string };
    expect(one.secret).not.toBe(two.secret);
  });

  it('rejects a missing, malformed or non-http address and a non-text secret', async () => {
    await reset(HOOK, 'whsec_original');
    for (const body of [{}, { secret: 'x' }, { url: 'not a url' }, { url: 'ftp://hooks.example.com' }, { url: 'javascript:alert(1)' }, { url: 12 }, { url: HOOK, secret: 7 }]) {
      const response = await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body });
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    expect(await stored()).toEqual({ webhook_url: HOOK, webhook_secret: 'whsec_original' });
  });
});

describe('POST /api/projects/:id/webhook/test', () => {
  it('answers 404 no webhook when nothing is set', async () => {
    await reset(null, null);
    const calls = receiver(new Response(null, { status: 200 }));
    const result = await runTest();
    expect(result.status).toBe(404);
    expect(result.body).toEqual({ error: 'no webhook' });
    expect(calls).not.toHaveBeenCalled();
  });

  it('posts a webhook.test event signed with the stored secret like a real delivery', async () => {
    await reset(HOOK, 'whsec_signing');
    const calls = receiver(new Response(null, { status: 204, statusText: 'No Content' }));
    const result = await runTest();
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ delivered: true, status: 204, statusText: 'No Content', error: null });
    expect(typeof result.body.ms).toBe('number');
    expect(calls).toHaveBeenCalledTimes(1);
    const [url, init] = calls.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(HOOK);
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const headers = init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/json');
    const rawBody = init.body as string;
    expect(headers['x-testosaurus-signature']).toBe(await signPayload('whsec_signing', rawBody));
    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['event', 'id', 'ts']);
    expect(payload.event).toBe('webhook.test');
    expect(payload.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Math.abs(Date.parse(payload.ts as string) - Date.now())).toBeLessThan(60_000);
  });

  it('signs with a generated secret exactly like a typed one', async () => {
    await reset(null, null);
    const saved = await (await send(world.owner, '/api/projects/p1/webhook', { method: 'PATCH', body: { url: HOOK } })).json() as { secret: string };
    const calls = receiver(new Response(null, { status: 200 }));
    await runTest();
    const init = (calls.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)['x-testosaurus-signature']).toBe(await signPayload(saved.secret, init.body as string));
  });

  it('reports a receiver that answers 404 as not delivered with its status', async () => {
    await reset(HOOK, 'whsec_signing');
    receiver(new Response('nope', { status: 404, statusText: 'Not Found' }));
    const result = await runTest();
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ delivered: false, status: 404, statusText: 'Not Found', error: null });
  });

  it('does not follow a redirect and reports it as not delivered', async () => {
    await reset(HOOK, 'whsec_signing');
    const calls = receiver(new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/in' } }));
    const result = await runTest();
    expect(result.body).toMatchObject({ delivered: false, status: 302, error: null });
    expect(calls).toHaveBeenCalledTimes(1);
    expect((calls.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe('manual');
  });

  it('reports a timeout and a network error without a status', async () => {
    await reset(HOOK, 'whsec_signing');
    receiver(new DOMException('The operation timed out.', 'TimeoutError'));
    expect((await runTest()).body).toEqual({ delivered: false, status: null, statusText: null, ms: null, error: 'timeout' });
    receiver(new TypeError('fetch failed'));
    expect((await runTest()).body).toEqual({ delivered: false, status: null, statusText: null, ms: null, error: 'network' });
  });

  it('leaves report delivery state alone and ignores the notify toggles', async () => {
    await reset(HOOK, 'whsec_signing');
    await world.db.prepare('UPDATE projects SET notify_new = 0, notify_failed_distill = 0 WHERE id = ?').bind('p1').run();
    await world.db.prepare("INSERT OR IGNORE INTO submissions (id, project, client_key, raw, context, created_at) VALUES ('hook-sub', 'p1', 'k', 'raw', '{}', ?)").bind('2026-10-05T00:00:00.000Z').run();
    const calls = receiver(new Response(null, { status: 200 }));
    expect((await runTest()).body.delivered).toBe(true);
    expect(calls).toHaveBeenCalledTimes(1);
    const sub = await world.db.prepare("SELECT webhook_sent_at FROM submissions WHERE id = 'hook-sub'").first<{ webhook_sent_at: string | null }>();
    expect(sub?.webhook_sent_at).toBeNull();
    await world.db.prepare('UPDATE projects SET notify_new = 1, notify_failed_distill = 1 WHERE id = ?').bind('p1').run();
  });

  it('allows five tests per app in ten minutes, then answers 429 with the seconds to wait', async () => {
    await reset(HOOK, 'whsec_signing');
    const calls = receiver(new Response(null, { status: 200 }));
    for (let i = 0; i < 5; i += 1) expect((await runTest()).status).toBe(200);
    const limited = await runTest();
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limited');
    const wait = limited.body.retryAfterSeconds as number;
    expect(Number.isInteger(wait)).toBe(true);
    expect(wait).toBeGreaterThanOrEqual(1);
    expect(wait).toBeLessThanOrEqual(600);
    expect(Object.keys(limited.body).sort()).toEqual(['error', 'retryAfterSeconds']);
    expect(calls).toHaveBeenCalledTimes(5);
  });

  it('counts the limit per app', async () => {
    await reset(HOOK, 'whsec_signing');
    await seedProject(world.db, 'p3', world.owner.userId);
    await world.db.prepare('UPDATE projects SET webhook_url = ?, webhook_secret = ? WHERE id = ?').bind(HOOK, 'whsec_other', 'p3').run();
    receiver(new Response(null, { status: 200 }));
    for (let i = 0; i < 5; i += 1) await runTest();
    expect((await runTest()).status).toBe(429);
    expect((await send(world.owner, '/api/projects/p3/webhook/test', { method: 'POST' })).status).toBe(200);
  });
});

describe('webhook_host on GET /api/projects', () => {
  it('lists the host only, never the path, query, credentials or secret, and shows it to members', async () => {
    await reset('https://user:pw@hooks.example.com:8443/in/secret-path?token=abc', 'whsec_listed');
    for (const login of [world.owner, world.member]) {
      const raw = await (await send(login, '/api/projects')).text();
      for (const leak of ['secret-path', 'token=abc', 'user:pw', 'whsec_listed', 'webhook_url']) expect(raw, leak).not.toContain(leak);
      const items = (JSON.parse(raw) as { items: Array<{ id: string; webhook_host: string | null }> }).items;
      expect(items.find((item) => item.id === 'p1')?.webhook_host).toBe('hooks.example.com:8443');
    }
  });

  it('is null when no webhook is set', async () => {
    await reset(null, null);
    const items = (await getJson<{ items: Array<{ id: string; webhook_host: string | null }> }>(world.owner, '/api/projects')).body.items;
    expect(items.find((item) => item.id === 'p1')?.webhook_host).toBeNull();
  });
});
