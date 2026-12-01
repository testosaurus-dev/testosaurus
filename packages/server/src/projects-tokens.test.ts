import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { projectsRouter } from './projects';
import { createToken, listTokens } from './db/tokens';

const jsonHeaders = { 'content-type': 'application/json' };

function sessionAuth(userId: string, email: string) {
  return {
    api: {
      getSession: vi.fn().mockResolvedValue({ user: { id: userId, email }, session: { id: 's1', expiresAt: new Date() } })
    }
  } as never;
}

async function setup(): Promise<{ db: D1Database; ownerId: string; request: (path: string, init?: RequestInit) => Promise<Response> }> {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'tokens@example.com', 'password123', 'Tokens');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'App', new Date().toISOString()).run();
  const router = projectsRouter(sessionAuth(ownerId, 'tokens@example.com'));
  return { db, ownerId, request: async (path, init) => router.request(path, init, { DB: db } as never) };
}

async function create(request: (path: string, init?: RequestInit) => Promise<Response>, body: unknown): Promise<{ status: number; body: { name: string; id: string; token: string } }> {
  const response = await request('/projects/p1/tokens', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) });
  return { status: response.status, body: (await response.json()) as { name: string; id: string; token: string } };
}

describe('POST /projects/:id/tokens', () => {
  it('names unnamed tokens Token 1, Token 2 and stores the names', async () => {
    const { db, ownerId, request } = await setup();
    const first = await create(request, {});
    const second = await create(request, { name: '   ' });
    expect(first.status).toBe(201);
    expect(first.body.name).toBe('Token 1');
    expect(second.body.name).toBe('Token 2');
    expect((await listTokens(db, 'p1', ownerId)).map((row) => row.name).sort()).toEqual(['Token 1', 'Token 2']);
  });

  it('takes the next free number, counting revoked tokens as taken', async () => {
    const { db, ownerId, request } = await setup();
    await createToken(db, 'p1', 'pk_1', 'Token 1');
    await createToken(db, 'p1', 'pk_3', 'Token 3');
    const revoked = await createToken(db, 'p1', 'pk_2', 'Token 2');
    await db.prepare('UPDATE app_tokens SET revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), revoked.id).run();
    const next = await create(request, {});
    expect(next.body.name).toBe('Token 4');
    await db.prepare('DELETE FROM app_tokens WHERE id = ?').bind(revoked.id).run();
    expect((await create(request, {})).body.name).toBe('Token 2');
    expect(await listTokens(db, 'p1', ownerId)).toHaveLength(4);
  });

  it('keeps a given name, trimmed', async () => {
    const { request } = await setup();
    expect((await create(request, { name: '  Production  ' })).body.name).toBe('Production');
  });

  it('numbers tokens per project', async () => {
    const { db, ownerId, request } = await setup();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p2', ownerId, 'Other', new Date().toISOString()).run();
    await create(request, {});
    const other = await request('/projects/p2/tokens', { method: 'POST', headers: jsonHeaders, body: '{}' });
    expect(((await other.json()) as { name: string }).name).toBe('Token 1');
  });
});

describe('PATCH /tokens/:id', () => {
  it('rejects an empty or blank name with 400 and keeps the stored name', async () => {
    const { db, ownerId, request } = await setup();
    const created = await createToken(db, 'p1', 'pk_a', 'Production');
    for (const name of ['', '   ']) {
      const response = await request(`/tokens/${created.id}`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ name }) });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'token name required' });
    }
    expect((await listTokens(db, 'p1', ownerId))[0].name).toBe('Production');
  });

  it('renames with a non-empty name and still changes only the mode when no name is sent', async () => {
    const { db, ownerId, request } = await setup();
    const created = await createToken(db, 'p1', 'pk_a', 'Production');
    const renamed = await request(`/tokens/${created.id}`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ name: ' Staging ' }) });
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toMatchObject({ id: created.id, name: 'Staging' });
    const mode = await request(`/tokens/${created.id}`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ mode: 'active' }) });
    expect(mode.status).toBe(200);
    expect((await listTokens(db, 'p1', ownerId))[0]).toMatchObject({ name: 'Staging', mode: 'active' });
  });
});
