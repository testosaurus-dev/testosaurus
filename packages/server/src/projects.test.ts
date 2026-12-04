import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import { projectsRouter } from './projects';
import { encryptSecret } from './integrations';
import { defaultWidgetTheme } from '@testosaurus/shared';
import type { Env } from './types';
import { createTestBindings } from './test-env';
import type { TestBindings } from './test-env';

const AUTO_SITEKEY = '0x4AAAAAAAAUTOKEY0000000';
const BYOK_SITEKEY = '0x4AAAAAAABYOKKEY0000000';
const TEST_SITEKEY = '1x00000000000000000000AA';
const AUTO_WIDGET_URL = `https://api.cloudflare.com/client/v4/accounts/acct-1/challenges/widgets/${AUTO_SITEKEY}`;

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

function makeEnv(overrides: Partial<Env> = {}, rows: Record<string, Record<string, unknown> | Array<Record<string, unknown>> | null> = {}) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              return { meta: { changes: hit && hit[1] ? 1 : 0 } };
            },
            async first() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              return (Array.isArray(val) ? null : (val ?? null)) as Record<string, unknown> | null;
            },
            async all() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              if (Array.isArray(val)) return { results: val as Array<Record<string, unknown>> };
              return { results: [] };
            }
          };
        }
      };
    }
  };
  return {
    env: {
      DB: db,
      SCREENSHOTS: {} as Env['SCREENSHOTS'],
      ...overrides,
      calls
    } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }> },
    calls
  };
}

describe('PATCH /api/projects/:id/webhook', () => {
  it('stores the webhook url and secret for an owned project', async () => {
    const { env, calls } = makeEnv({}, { 'UPDATE projects': { id: 'p1' } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1/webhook',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: 'https://hook.example.com/in', secret: 'whsec_abc' })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.args).toContain('https://hook.example.com/in');
    expect(upd!.args).toContain('whsec_abc');
  });

  it('returns 404 when the project is not owned', async () => {
    const { env } = makeEnv({}, { 'UPDATE projects': null });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1/webhook',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: 'https://hook.example.com/in', secret: 'whsec_abc' })
      },
      env
    );
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed url', async () => {
    const { env } = makeEnv({}, { 'UPDATE projects': { id: 'p1' } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1/webhook',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: 'not-a-url', secret: 'whsec_abc' })
      },
      env
    );
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/projects/:id/notifications', () => {
  it('updates the four notification flags for an owned project', async () => {
    const { env, calls } = makeEnv(
      {},
      {
        'SELECT id FROM projects': { id: 'p1' },
        'SELECT notify_new, notify_high_severity, notify_failed_distill, notify_every_report FROM projects': { notify_new: 1, notify_high_severity: 1, notify_failed_distill: 1, notify_every_report: 1 },
        'UPDATE projects': { id: 'p1' }
      }
    );
    const res = await projectsRouter(auth as never).request(
      '/projects/p1/notifications',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notifyNew: false, notifyHighSeverity: true, notifyFailedDistill: false, notifyEveryReport: false })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.args.slice(0, 4)).toEqual([0, 1, 0, 0]);
    expect(upd!.args.slice(4)).toEqual(['p1', 'u1']);
  });

  it('returns 404 when the project is not owned', async () => {
    const { env, calls } = makeEnv({}, {});
    const res = await projectsRouter(auth as never).request(
      '/projects/p1/notifications',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notifyNew: false })
      },
      env
    );
    expect(res.status).toBe(404);
    const ownershipSelect = calls.find((c) => c.sql.includes('SELECT id FROM projects'));
    expect(ownershipSelect).toBeDefined();
  });
});

describe('PATCH /api/projects/:id with domains', () => {
  it('stores normalized domains, returns them and makes no Cloudflare call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = makeEnv(
      { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' },
      {
        'SELECT id FROM projects': { id: 'p1' },
        'UPDATE projects': { ok: true }
      }
    );
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domains: 'https://App.Example.com:8443/x, localhost:3000' })
      },
      env
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { domains: string[] }).domains).toEqual(['app.example.com', 'localhost']);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.sql).not.toContain('turnstile_sitekey');
    expect(upd!.args).toContain('app.example.com, localhost');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('returns 400 naming an entry that is not a host', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ domains: 'app.example.com, not a host!' }) },
      env
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('"not a host!"');
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
  });

  it('returns 404 when the project is not owned', async () => {
    const { env } = makeEnv(
      { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' },
      { 'UPDATE projects': { ok: true } }
    );
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domains: 'app.example.com' })
      },
      env
    );
    expect(res.status).toBe(404);
  });

  it('still renames a project when only name is sent', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'New Name' })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.args).toContain('New Name');
  });
});

describe('PATCH /api/projects/:id aiSettings', () => {
  it('stores a catalog model id as the ai default', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ aiSettings: { default: 'openai/gpt-4o-mini' } })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.sql).toContain('ai_settings = ?');
    expect(upd!.args).toContain(JSON.stringify({ default: 'openai/gpt-4o-mini' }));
  });

  it('returns 400 for a model id outside the catalog', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ aiSettings: { default: 'acme/retired-model' } })
      },
      env
    );
    expect(res.status).toBe(400);
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
  });

  it('clears ai settings on null', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ aiSettings: null })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.sql).toContain('ai_settings = ?');
    expect(upd!.args).toContain('null');
  });

  it('rejects the legacy distillProvider setting as unknown', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ distillProvider: 'kimi' })
      },
      env
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'unknown setting "distillProvider"' });
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
  });

  it('still toggles distill_enabled', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ distillEnabled: false })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.sql).toContain('distill_enabled = ?');
    expect(upd!.args).toContain(0);
  });
});

describe('PATCH /api/projects/:id with BYOK keys', () => {
  it('stores the provided sitekey and secret without provisioning', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domains: 'app.example.com', turnstileSiteKey: BYOK_SITEKEY, turnstileSecret: '0xBYOKSECRET' })
      },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.args).toContain(BYOK_SITEKEY);
    expect(upd!.args).toContain('0xBYOKSECRET');
    expect(upd!.args).toContain('app.example.com');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('returns 400 when only one of the two keys is provided', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ turnstileSiteKey: BYOK_SITEKEY })
      },
      env
    );
    expect(res.status).toBe(400);
    vi.unstubAllGlobals();
  });

  it('returns 400 when a key is not a non-empty string', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ turnstileSiteKey: BYOK_SITEKEY, turnstileSecret: '' })
      },
      env
    );
    expect(res.status).toBe(400);
    vi.unstubAllGlobals();
  });

  it('skips provisioning when domains are edited on a BYOK project', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = makeEnv(
      { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' },
      {
        'SELECT id FROM projects': { id: 'p1' },
        'UPDATE projects': { ok: true }
      }
    );
    const res = await projectsRouter(auth as never).request(
      '/projects/p1',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ domains: 'new.example.com' }) },
      env
    );
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.args).toContain('new.example.com');
    expect(upd!.args).not.toContain('turnstile_sitekey_placeholder');
    vi.unstubAllGlobals();
  });
});

async function seedOwnedProject(bindings: TestBindings, sitekey: string | null, source: 'auto' | 'byok' = 'auto'): Promise<void> {
  const now = new Date().toISOString();
  await bindings.DB.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)')
    .bind('u1', 'Owner', 'a@x.test', now, now)
    .run();
  await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, turnstile_sitekey, turnstile_secret, turnstile_source) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('p1', 'u1', 'Atlas', now, sitekey, sitekey ? 'stored-secret' : null, source)
    .run();
  await bindings.DB.prepare('INSERT INTO app_tokens (id, project_id, token, created_at) VALUES (?, ?, ?, ?)')
    .bind('t1', 'p1', 'tok_p1', now)
    .run();
}

async function seedSubmission(bindings: TestBindings, id: string, context: Record<string, unknown>): Promise<void> {
  await bindings.DB.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, 'p1', 'tok_p1', 'broken', JSON.stringify(context), new Date().toISOString())
    .run();
}

async function countRows(db: TestBindings['DB'], sql: string): Promise<number> {
  const row = await db.prepare(sql).bind('p1').first<{ c: number }>();
  return Number(row?.c ?? 0);
}

describe('DELETE /api/projects/:id', () => {
  const turnstileEnv = { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' };

  it('deletes the turnstile widget when the project has a sitekey', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    const env = { ...bindings, ...turnstileEnv } as unknown as Env;
    const res = await projectsRouter(auth as never).request('/projects/p1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(AUTO_WIDGET_URL);
    expect((init as RequestInit).method).toBe('DELETE');
    vi.unstubAllGlobals();
  });

  it('still deletes the project when the widget delete fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false, errors: [{ message: 'boom' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    const env = { ...bindings, ...turnstileEnv } as unknown as Env;
    const res = await projectsRouter(auth as never).request('/projects/p1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await countRows(bindings.DB, 'SELECT COUNT(*) AS c FROM app_tokens WHERE project_id = ?')).toBe(0);
    expect(await countRows(bindings.DB, 'SELECT COUNT(*) AS c FROM projects WHERE id = ?')).toBe(0);
    vi.unstubAllGlobals();
  });

  it('makes no cloudflare call when deleting a BYOK project', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, BYOK_SITEKEY, 'byok');
    const env = { ...bindings, ...turnstileEnv } as unknown as Env;
    const res = await projectsRouter(auth as never).request('/projects/p1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await countRows(bindings.DB, 'SELECT COUNT(*) AS c FROM projects WHERE id = ?')).toBe(0);
    vi.unstubAllGlobals();
  });

  it('makes no cloudflare call when a stored BYOK sitekey is path-like', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, '../../d1/database/x', 'byok');
    const env = { ...bindings, ...turnstileEnv } as unknown as Env;
    const res = await projectsRouter(auth as never).request('/projects/p1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('succeeds and skips widget deletion when the project has no sitekey', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, null);
    const env = { ...bindings, ...turnstileEnv } as unknown as Env;
    const res = await projectsRouter(auth as never).request('/projects/p1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await countRows(bindings.DB, 'SELECT COUNT(*) AS c FROM projects WHERE id = ?')).toBe(0);
    vi.unstubAllGlobals();
  });
});

describe('PATCH /api/projects/:id BYOK widget lifecycle', () => {
  const turnstileEnv = { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' };

  async function seedOtherProject(bindings: TestBindings, sitekey: string, source: 'auto' | 'byok'): Promise<void> {
    const now = new Date().toISOString();
    await bindings.DB.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)')
      .bind('u2', 'Other', 'b@x.test', now, now)
      .run();
    await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, turnstile_sitekey, turnstile_secret, turnstile_source) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('p2', 'u2', 'Other', now, sitekey, 'other-secret', source)
      .run();
  }

  async function seedSiblingProject(bindings: TestBindings, sitekey: string, source: 'auto' | 'byok'): Promise<void> {
    await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, turnstile_sitekey, turnstile_secret, turnstile_source) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('p3', 'u1', 'Staging', new Date().toISOString(), sitekey, 'sibling-secret', source)
      .run();
  }

  function patchKeys(env: Env, sitekey: string, secret = 'byok-secret'): Promise<Response> {
    return Promise.resolve(projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turnstileSiteKey: sitekey, turnstileSecret: secret })
    }, env));
  }

  async function storedWidget(bindings: TestBindings, id = 'p1') {
    return bindings.DB.prepare('SELECT turnstile_sitekey, turnstile_secret, turnstile_source FROM projects WHERE id = ?').bind(id)
      .first<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string }>();
  }

  it('deletes the previous auto widget exactly once after switching to BYOK', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, BYOK_SITEKEY);
    expect(res.status).toBe(200);
    expect(await storedWidget(bindings)).toEqual({ turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'byok-secret', turnstile_source: 'byok' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(AUTO_WIDGET_URL);
    expect((init as RequestInit).method).toBe('DELETE');
    vi.unstubAllGlobals();
  });

  it('makes no cloudflare call when replacing one BYOK key with another', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, '0x4AAAAAAAOLDBYOK000000', 'byok');
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, BYOK_SITEKEY);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('accepts re-saving the sitekey the project already stores', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, BYOK_SITEKEY, 'byok');
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, BYOK_SITEKEY, 'rotated-secret');
    expect(res.status).toBe(200);
    expect((await storedWidget(bindings))?.turnstile_secret).toBe('rotated-secret');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('lets the owner reuse their own BYOK sitekey on another of their projects', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, null);
    await seedSiblingProject(bindings, BYOK_SITEKEY, 'byok');
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, BYOK_SITEKEY);
    expect(res.status).toBe(200);
    expect(await storedWidget(bindings)).toEqual({ turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'byok-secret', turnstile_source: 'byok' });
    expect(await storedWidget(bindings, 'p3')).toEqual({ turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'sibling-secret', turnstile_source: 'byok' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('lets the owner rotate the secret on one of two projects sharing their BYOK sitekey', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, BYOK_SITEKEY, 'byok');
    await seedSiblingProject(bindings, BYOK_SITEKEY, 'byok');
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, BYOK_SITEKEY, 'rotated-secret');
    expect(res.status).toBe(200);
    expect((await storedWidget(bindings))?.turnstile_secret).toBe('rotated-secret');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('refuses with 409 a sitekey the owner\'s own auto project stores', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, null);
    await seedSiblingProject(bindings, AUTO_SITEKEY, 'auto');
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, AUTO_SITEKEY);
    expect(res.status).toBe(409);
    expect(await storedWidget(bindings)).toEqual({ turnstile_sitekey: null, turnstile_secret: null, turnstile_source: 'auto' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('refuses with 409 a sitekey another owner\'s project already stores, whatever its source', async () => {
    for (const source of ['byok', 'auto'] as const) {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await seedOtherProject(bindings, BYOK_SITEKEY, source);
      const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, BYOK_SITEKEY);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'This Turnstile sitekey is already used by another app' });
      expect(await storedWidget(bindings)).toEqual({ turnstile_sitekey: AUTO_SITEKEY, turnstile_secret: 'stored-secret', turnstile_source: 'auto' });
      expect(await storedWidget(bindings, 'p2')).toEqual({ turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'other-secret', turnstile_source: source });
      expect(fetchMock).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    }
  });

  it('allows a Cloudflare test sitekey that another project also uses', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, null);
    await seedOtherProject(bindings, TEST_SITEKEY, 'auto');
    const res = await patchKeys({ ...bindings } as unknown as Env, TEST_SITEKEY, '1x0000000000000000000000000000000AA');
    expect(res.status).toBe(200);
    expect((await storedWidget(bindings))?.turnstile_sitekey).toBe(TEST_SITEKEY);
  });

  it('rejects a path-like sitekey with 400 without touching the row or cloudflare', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    const res = await patchKeys({ ...bindings, ...turnstileEnv } as unknown as Env, '../../d1/database/x');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'turnstileSiteKey is not a valid Turnstile sitekey' });
    expect(await storedWidget(bindings)).toEqual({ turnstile_sitekey: AUTO_SITEKEY, turnstile_secret: 'stored-secret', turnstile_source: 'auto' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('DELETE /api/projects/:id/submissions', () => {
  it('deletes all submissions and their R2 objects for an owned project', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, null);
    for (const key of ['shots/p1/a.png', 'replays/p1/a.json', 'shots/p1/b.png']) await bindings.SCREENSHOTS.put(key, 'x');
    await seedSubmission(bindings, 's1', { screenshotRef: 'shots/p1/a.png', replayRef: 'replays/p1/a.json' });
    await seedSubmission(bindings, 's2', { screenshotRef: 'shots/p1/b.png' });
    const res = await projectsRouter(auth as never).request('/projects/p1/submissions', { method: 'DELETE' }, bindings as unknown as Env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; deleted: number };
    expect(body.ok).toBe(true);
    expect(body.deleted).toBe(2);
    for (const key of ['shots/p1/a.png', 'replays/p1/a.json', 'shots/p1/b.png']) expect(await bindings.SCREENSHOTS.head(key)).toBeNull();
    expect(await countRows(bindings.DB, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?')).toBe(0);
    expect(await countRows(bindings.DB, 'SELECT COUNT(*) AS c FROM issue_object_deletions WHERE project_id = ?')).toBe(0);
  });

  it('returns 404 when the project is not owned', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': null });
    const res = await projectsRouter(auth as never).request('/projects/p1/submissions', { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
  });

  it('returns deleted 0 when the project has no submissions', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, null);
    const res = await projectsRouter(auth as never).request('/projects/p1/submissions', { method: 'DELETE' }, bindings as unknown as Env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: number };
    expect(body.deleted).toBe(0);
  });
});

describe('GET /api/projects/:id/tokens', () => {
  it('includes submission count and last used per token', async () => {
    const { env, calls } = makeEnv({}, {
      'FROM app_tokens': [{ id: 'tok1', name: 'API', mode: 'passive', token: 't_abc', created_at: '2026-08-01T00:00:00Z', revoked_at: null }],
      'FROM submissions': { count: 4, last_used: '2026-08-11T00:00:00Z' }
    });
    const res = await projectsRouter(auth as never).request('/projects/p1/tokens', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ submissionCount: number; lastUsedAt: string | null }> };
    expect(body.items.length).toBe(1);
    expect(body.items[0].submissionCount).toBe(4);
    expect(body.items[0].lastUsedAt).toBe('2026-08-11T00:00:00Z');
    expect(calls.some((c) => c.sql.includes('COUNT(*)') && c.sql.includes('client_key'))).toBe(true);
  });
});

describe('DELETE /api/tokens/:id', () => {
  it('hard-deletes a token for an owned project', async () => {
    const { env, calls } = makeEnv({}, { 'DELETE FROM app_tokens': { ok: true } });
    const res = await projectsRouter(auth as never).request('/tokens/t1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('DELETE FROM app_tokens'))).toBe(true);
  });

  it('returns 404 when the token is not owned', async () => {
    const { env } = makeEnv({}, { 'DELETE FROM app_tokens': null });
    const res = await projectsRouter(auth as never).request('/tokens/t1', { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/projects free-tier limit', () => {
  it('allows creating a project when under the limit', async () => {
    const { env } = makeEnv({}, { 'COUNT(*)': { c: 0 }, 'INSERT INTO projects': { ok: true } });
    const res = await projectsRouter(auth as never).request(
      '/projects',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'P' }) },
      env
    );
    expect(res.status).toBe(201);
  });

  it('returns 403 when the account is at the limit', async () => {
    const { env } = makeEnv({}, { 'COUNT(*)': { c: 1 } });
    const res = await projectsRouter(auth as never).request(
      '/projects',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'P' }) },
      env
    );
    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/projects/:id turnstileMode', () => {
  function turnstileModeRows(row: Record<string, unknown> | null) {
    return {
      'SELECT id FROM projects': { id: 'p1' },
      'SELECT turnstile_source FROM projects': row,
      'UPDATE projects': { ok: true }
    };
  }

  it('persists the mode of an auto project without a Cloudflare call, even with a legacy widget stored', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = makeEnv(
      { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' },
      turnstileModeRows({ turnstile_source: 'auto' })
    );
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turnstileMode: 'invisible' })
    }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    const upd = calls.find((c) => c.sql.includes('turnstile_mode = ?'));
    expect(upd!.args).toContain('invisible');
    vi.unstubAllGlobals();
  });

  it('persists the mode and the domains together without a Cloudflare call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = makeEnv(
      { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' },
      turnstileModeRows({ turnstile_source: 'auto' })
    );
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turnstileMode: 'managed', domains: 'new.example.com' })
    }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.find((c) => c.sql.includes('turnstile_mode = ?'))!.args).toContain('managed');
    expect(calls.find((c) => c.sql.includes('domains = ?'))!.args).toContain('new.example.com');
    vi.unstubAllGlobals();
  });

  it('rejects an invalid turnstileMode value', async () => {
    const { env, calls } = makeEnv({}, turnstileModeRows({ turnstile_source: 'auto' }));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turnstileMode: 'interactive' })
    }, env);
    expect(res.status).toBe(400);
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
  });

  it('rejects mode changes for BYOK projects', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = makeEnv({}, turnstileModeRows({ turnstile_source: 'byok' }));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turnstileMode: 'invisible' })
    }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toEqual({ error: 'BYOK widget mode is managed in your Cloudflare dashboard' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('PATCH /api/projects/:id archive', () => {
  it('archives a project when archived is true', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ archived: true })
    }, env);
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd).toBeDefined();
    expect(upd!.sql).toContain('archived = ?');
    expect(upd!.args).toContain(1);
  });

  it('restores a project when archived is false', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ archived: false })
    }, env);
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.args).toContain(0);
  });

  it('rejects a non-boolean archived value', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { ok: true } });
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ archived: 'yes' })
    }, env);
    expect(res.status).toBe(400);
  });
});

describe('GET /api/projects', () => {
  it('returns turnstile_mode on each project', async () => {
    const { env, calls } = makeEnv({}, {
      'FROM projects': [{ id: 'p1', name: 'P', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto', turnstile_mode: 'managed' }]
    });
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const sel = calls.find((c) => c.sql.includes('FROM projects'));
    expect(sel?.sql).toContain('turnstile_mode');
    const body = (await res.json()) as { items: Array<{ turnstile_mode: string | null }> };
    expect(body.items[0].turnstile_mode).toBe('managed');
  });

  it('returns the effective sitekey: the platform widget of its mode for auto rows and the own key for BYOK rows', async () => {
    const platform = JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: 'a' }, managed: { sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: 'b' } });
    const rows = [
      { id: 'p1', name: 'A', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: AUTO_SITEKEY, turnstile_source: 'auto', turnstile_mode: 'managed' },
      { id: 'p2', name: 'B', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto', turnstile_mode: null },
      { id: 'p3', name: 'C', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: BYOK_SITEKEY, turnstile_source: 'byok', turnstile_mode: null }
    ];
    const production = makeEnv({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: platform } as Partial<Env>, { 'FROM projects': rows });
    const items = ((await (await projectsRouter(auth as never).request('/projects', {}, production.env)).json()) as { items: Array<{ turnstile_sitekey: string | null }> }).items;
    expect(items.map((item) => item.turnstile_sitekey)).toEqual(['0x4AAAAAAAPLATFORMMANAG0', '0x4AAAAAAAPLATFORMINVIS0', BYOK_SITEKEY]);
    const misconfigured = makeEnv({ TURNSTILE_API_TOKEN: 'token' }, { 'FROM projects': rows });
    const broken = ((await (await projectsRouter(auth as never).request('/projects', {}, misconfigured.env)).json()) as { items: Array<{ turnstile_sitekey: string | null }> }).items;
    expect(broken.map((item) => item.turnstile_sitekey)).toEqual([null, null, BYOK_SITEKEY]);
  });

  it('returns turnstile_source on each project', async () => {
    const { env, calls } = makeEnv({}, {
      'FROM projects': [{ id: 'p1', name: 'P', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto' }]
    });
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const sel = calls.find((c) => c.sql.includes('FROM projects'));
    expect(sel?.sql).toContain('turnstile_source');
    const body = (await res.json()) as { items: Array<{ turnstile_source: string }> };
    expect(body.items[0].turnstile_source).toBe('auto');
  });

  it('includes the notification flags as booleans', async () => {
    const { env } = makeEnv({}, {
      'FROM projects': [{ id: 'p1', name: 'P', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto', notify_new: 1, notify_high_severity: 0, notify_failed_distill: 1 }]
    });
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ notify_new: boolean; notify_high_severity: boolean; notify_failed_distill: boolean }> };
    expect(body.items[0].notify_new).toBe(true);
    expect(body.items[0].notify_high_severity).toBe(false);
    expect(body.items[0].notify_failed_distill).toBe(true);
  });

  it('returns the archived flag as a boolean', async () => {
    const { env } = makeEnv({}, {
      'FROM projects': [
        { id: 'p1', name: 'A', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto', archived: 1 },
        { id: 'p2', name: 'B', created_at: '2026-08-02T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto', archived: 0 }
      ]
    });
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ id: string; archived: boolean }> };
    expect(body.items.find((i) => i.id === 'p1')?.archived).toBe(true);
    expect(body.items.find((i) => i.id === 'p2')?.archived).toBe(false);
  });

  it('includes activation metrics from one grouped submissions query', async () => {
    const { env, calls } = makeEnv({}, {
      'FROM projects': [{
        id: 'p1', name: 'P', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto',
        submission_count: 3,
        first_submission_at: '2026-08-01T00:00:00.000Z',
        first_insight_at: '2026-08-01T02:00:00.000Z'
      }]
    });
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const sel = calls.find((c) => c.sql.includes('FROM projects'));
    expect(sel?.sql).toContain('COUNT(*)');
    expect(sel?.sql).toContain('MIN(created_at)');
    expect(sel?.sql).toContain("distill_state = 'done'");
    expect(sel?.sql).toContain('GROUP BY project');
    const body = (await res.json()) as { items: Array<Record<string, unknown>> };
    expect(body.items[0].submission_count).toBe(3);
    expect(body.items[0].first_submission_at).toBe('2026-08-01T00:00:00.000Z');
    expect(body.items[0].first_insight_at).toBe('2026-08-01T02:00:00.000Z');
    expect(body.items[0]).not.toHaveProperty('time_to_first_insight_seconds');
  });

  it('returns null activation metrics for a project with no submissions', async () => {
    const { env } = makeEnv({}, {
      'FROM projects': [{
        id: 'p1', name: 'P', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto',
        submission_count: null, first_submission_at: null, first_insight_at: null
      }]
    });
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<Record<string, unknown>> };
    expect(body.items[0].submission_count).toBe(0);
    expect(body.items[0].first_submission_at).toBeNull();
    expect(body.items[0].first_insight_at).toBeNull();
    expect(body.items[0]).not.toHaveProperty('time_to_first_insight_seconds');
  });
});

describe('PATCH /api/projects/:id widgetTheme', () => {
  function widgetThemeRows(plan: string, stored: string | null) {
    return {
      'SELECT id FROM projects': { id: 'p1' },
      'account_access': { plan, kind: null, expires_at: null, sponsored_balance_micros: 0, sponsored_granted_micros: 0 },
      'SELECT widget_theme FROM projects': { widget_theme: stored },
      'UPDATE projects': { ok: true }
    };
  }

  it('saves free fields for a free plan and returns the resolved theme', async () => {
    const { env, calls } = makeEnv({}, widgetThemeRows('free', null));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ widgetTheme: { position: 'bottom-left', surface: 'light', launcher: 'bubble' } })
    }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; widgetTheme: Record<string, unknown> };
    expect(body.ok).toBe(true);
    expect(body.widgetTheme).toMatchObject({
      position: 'bottom-left',
      surface: 'light',
      launcher: 'bubble',
      accentColor: '#4ade80',
      title: defaultWidgetTheme.title
    });
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd).toBeDefined();
    expect(upd!.sql).toContain('widget_theme = ?');
    expect(JSON.parse(upd!.args[0] as string)).toEqual({ position: 'bottom-left', surface: 'light', launcher: 'bubble' });
  });

  it('merges the patch over the stored partial', async () => {
    const { env, calls } = makeEnv({}, widgetThemeRows('free', JSON.stringify({ position: 'bottom-left', launcher: 'bubble' })));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ widgetTheme: { surface: 'light', launcher: 'dino' } })
    }, env);
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(JSON.parse(upd!.args[0] as string)).toEqual({ position: 'bottom-left', launcher: 'dino', surface: 'light' });
  });

  it('rejects pro fields for a free plan without persisting', async () => {
    const { env, calls } = makeEnv({}, widgetThemeRows('free', null));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ widgetTheme: { accentColor: '#123456' } })
    }, env);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.error).toBe('Full widget customization requires Pro');
    expect(body.code).toBe('upgrade_required');
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
  });

  it('saves pro fields for a pro plan', async () => {
    const { env, calls } = makeEnv({}, widgetThemeRows('pro', null));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ widgetTheme: { accentColor: '#123456', tags: [{ id: 'ui', label: 'UI' }] } })
    }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; widgetTheme: { accentColor: string; tags: Array<{ id: string; label: string }> } };
    expect(body.ok).toBe(true);
    expect(body.widgetTheme.accentColor).toBe('#123456');
    expect(body.widgetTheme.tags).toEqual([{ id: 'ui', label: 'UI' }]);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(JSON.parse(upd!.args[0] as string)).toEqual({ accentColor: '#123456', tags: [{ id: 'ui', label: 'UI' }] });
  });

  it('returns 400 for an invalid widgetTheme payload', async () => {
    const { env, calls } = makeEnv({}, widgetThemeRows('free', null));
    const res = await projectsRouter(auth as never).request('/projects/p1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ widgetTheme: { accentColor: 'red' } })
    }, env);
    expect(res.status).toBe(400);
    expect(calls.some((c) => c.sql.includes('UPDATE projects'))).toBe(false);
  });
});

describe('GET /api/projects widgetTheme', () => {
  function listRow(widgetTheme: string | null) {
    return { id: 'p1', name: 'P', created_at: '2026-08-01T00:00:00Z', domains: null, turnstile_sitekey: null, turnstile_source: 'auto', widget_theme: widgetTheme };
  }

  function listRows(plan: string, widgetTheme: string | null) {
    return {
      'FROM projects': [listRow(widgetTheme)],
      'account_access': { plan, kind: null, expires_at: null, sponsored_balance_micros: 0, sponsored_granted_micros: 0 }
    };
  }

  it('serves the full default theme when nothing is stored', async () => {
    const { env } = makeEnv({}, listRows('free', null));
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ widgetTheme: Record<string, unknown> }> };
    expect(body.items[0].widgetTheme).toEqual(defaultWidgetTheme);
  });

  it('strips pro fields from the served theme for a free plan', async () => {
    const { env } = makeEnv({}, listRows('free', JSON.stringify({ accentColor: '#123456', position: 'bottom-left' })));
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    const body = await res.json() as { items: Array<{ widgetTheme: { accentColor: string; position: string }; widget_theme?: string }> };
    expect(body.items[0].widgetTheme.accentColor).toBe('#4ade80');
    expect(body.items[0].widgetTheme.position).toBe('bottom-left');
    expect(body.items[0].widget_theme).toBeUndefined();
  });

  it('serves stored pro fields for a pro plan', async () => {
    const { env } = makeEnv({}, listRows('pro', JSON.stringify({ accentColor: '#123456' })));
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    const body = (await res.json()) as { items: Array<{ widgetTheme: { accentColor: string } }> };
    expect(body.items[0].widgetTheme.accentColor).toBe('#123456');
  });

  it('falls back to defaults for stored garbage', async () => {
    const { env } = makeEnv({}, listRows('free', '{not json'));
    const res = await projectsRouter(auth as never).request('/projects', {}, env);
    const body = (await res.json()) as { items: Array<{ widgetTheme: Record<string, unknown> }> };
    expect(body.items[0].widgetTheme).toEqual(defaultWidgetTheme);
  });
});

describe('project github binding', () => {
  const AUTH_SECRET = 'test-secret';

  async function githubConfigRow() {
    return {
      config: JSON.stringify({
        tokenEnc: await encryptSecret('gho_secret', { AUTH_SECRET } as never),
        tokenLast4: 'cret'
      })
    };
  }

  async function githubEnv(withConfig = true) {
    const cfg = await githubConfigRow();
    const rows: Record<string, Record<string, unknown> | Array<Record<string, unknown>> | null> = {
      'SELECT github_repo': { github_repo: 'owner/repo', github_labels: 'bug' },
      'SELECT 1 FROM projects': { id: 'p1' }
    };
    if (withConfig) rows["kind = 'github'"] = cfg;
    return makeEnv({ AUTH_SECRET }, rows);
  }

  it('GET /projects/:id/github returns the repo binding', async () => {
    const { env } = await githubEnv();
    const res = await projectsRouter(auth as never).request('/projects/p1/github', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { repo: string; labels: string[] };
    expect(body.repo).toBe('owner/repo');
    expect(body.labels).toEqual(['bug']);
  });

  it('PUT /projects/:id/github validates and stores the repo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = await githubEnv();
    const res = await projectsRouter(auth as never).request('/projects/p1/github', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repo: 'owner/repo', labels: ['bug', 'ui'] })
    }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith('https://api.github.com/repos/owner/repo', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer gho_secret' }) }));
    vi.unstubAllGlobals();
  });

  it('PUT /projects/:id/github rejects without an account token', async () => {
    const { env } = await githubEnv(false);
    const res = await projectsRouter(auth as never).request('/projects/p1/github', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repo: 'owner/repo' })
    }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'github not configured' });
  });

  it('PUT /projects/:id/github rejects a bad repo format', async () => {
    const { env } = await githubEnv();
    const res = await projectsRouter(auth as never).request('/projects/p1/github', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repo: 'not-a-repo' })
    }, env);
    expect(res.status).toBe(400);
  });

  it('PUT /projects/:id/github rejects an inaccessible repo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('nope', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = await githubEnv();
    const res = await projectsRouter(auth as never).request('/projects/p1/github', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repo: 'owner/repo' })
    }, env);
    expect(res.status).toBe(400);
    vi.unstubAllGlobals();
  });

  it('DELETE /projects/:id/github clears the binding', async () => {
    const { env } = await githubEnv();
    const res = await projectsRouter(auth as never).request('/projects/p1/github', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
  });
});

describe('project linear binding', () => {
  it('GET /projects/:id/linear returns the team binding', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'SELECT linear_team_id': { linear_team_id: 'lin_team_1' } });
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { teamId: string };
    expect(body.teamId).toBe('lin_team_1');
  });

  it('GET /projects/:id/linear returns an empty team when unset', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'SELECT linear_team_id': { linear_team_id: null } });
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', {}, env);
    expect(res.status).toBe(200);
    expect((await res.json()) as { teamId: string }).toEqual({ teamId: '' });
  });

  it('GET /projects/:id/linear returns 404 when the project is not owned', async () => {
    const { env, calls } = makeEnv({}, {});
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', {}, env);
    expect(res.status).toBe(404);
    const ownershipSelect = calls.find((c) => c.sql.includes('SELECT id FROM projects'));
    expect(ownershipSelect).toBeDefined();
  });

  it('PUT /projects/:id/linear stores the teamId for an owned project', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { id: 'p1' } });
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ teamId: 'lin_team_9' })
    }, env);
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.sql).toContain('linear_team_id');
    expect(upd!.sql).toContain('owner_id');
    expect(upd!.args).toEqual(['lin_team_9', 'p1', 'u1']);
  });

  it('PUT /projects/:id/linear rejects a missing teamId', async () => {
    const { env } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { id: 'p1' } });
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({})
    }, env);
    expect(res.status).toBe(400);
  });

  it('PUT /projects/:id/linear returns 404 when the project is not owned', async () => {
    const { env, calls } = makeEnv({}, {});
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ teamId: 'lin_team_9' })
    }, env);
    expect(res.status).toBe(404);
    const ownershipSelect = calls.find((c) => c.sql.includes('SELECT id FROM projects'));
    expect(ownershipSelect).toBeDefined();
  });

  it('DELETE /projects/:id/linear clears the binding', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT id FROM projects': { id: 'p1' }, 'UPDATE projects': { id: 'p1' } });
    const res = await projectsRouter(auth as never).request('/projects/p1/linear', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE projects'));
    expect(upd!.sql).toContain('linear_team_id = NULL');
    expect(upd!.sql).toContain('owner_id');
  });
});

describe('GET /api/projects/:id/install-status', () => {
  async function getStatus(bindings: TestBindings, id = 'p1'): Promise<Response> {
    return projectsRouter(auth as never).request(`/projects/${id}/install-status`, {}, bindings as unknown as Env);
  }

  async function seedToken(bindings: TestBindings, id: string, rejection: { code: string; host: string | null; at: string } | null, revokedAt: string | null = null): Promise<void> {
    await bindings.DB.prepare('INSERT INTO app_tokens (id, project_id, token, created_at, revoked_at, last_rejection_code, last_rejection_host, last_rejection_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, 'p1', `tok_${id}`, new Date().toISOString(), revokedAt, rejection?.code ?? null, rejection?.host ?? null, rejection?.at ?? null)
      .run();
  }

  async function seedReport(bindings: TestBindings, id: string, createdAt: string, state: string, error: string | null): Promise<void> {
    await bindings.DB.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, distill_error, created_at) VALUES (?, 'p1', 'tok_p1', 'raw', '{}', ?, ?, ?)")
      .bind(id, state, error, createdAt)
      .run();
  }

  it('reports nothing when the project has no rejection and no report yet', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    const res = await getStatus(bindings);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rejection: null, recentRejection: null, firstReport: null });
  });

  it('returns the latest rejection across live tokens and the first report state', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    await seedToken(bindings, 't2', { code: 'domain_mismatch', host: '127.0.0.1', at: '2026-10-10T12:05:00.000Z' });
    await seedToken(bindings, 't3', { code: 'verification_failed', host: 'old.example.com', at: '2026-10-10T11:00:00.000Z' });
    await seedToken(bindings, 't4', { code: 'honeypot', host: 'revoked.example.com', at: '2026-10-10T13:00:00.000Z' }, '2026-10-10T13:30:00.000Z');
    await seedReport(bindings, 'later', '2026-10-10T12:10:00.000Z', 'done', null);
    await seedReport(bindings, 'first', '2026-10-10T12:00:00.000Z', 'skipped', 'ai_credit_exhausted');
    const res = await getStatus(bindings);
    expect(await res.json()).toEqual({
      rejection: { code: 'domain_mismatch', host: '127.0.0.1', at: '2026-10-10T12:05:00.000Z' },
      recentRejection: null,
      firstReport: { id: 'first', distillState: 'skipped', distillError: 'ai_credit_exhausted' }
    });
  });

  describe('recentRejection', () => {
    const hoursAgo = (hours: number): string => new Date(Date.now() - hours * 3_600_000).toISOString();

    async function recent(bindings: TestBindings): Promise<unknown> {
      return ((await (await getStatus(bindings)).json()) as { recentRejection: unknown }).recentRejection;
    }

    it('names the newest origin rejection of the last 24 hours across live tokens, and keeps rejection as it was', async () => {
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await bindings.DB.prepare('UPDATE projects SET domains = ? WHERE id = ?').bind('app.example.com', 'p1').run();
      await seedToken(bindings, 'r1', { code: 'cors_origin', host: 'older.example.com', at: hoursAgo(5) });
      await seedToken(bindings, 'r2', { code: 'domain_mismatch', host: '127.0.0.1', at: hoursAgo(1) });
      await seedToken(bindings, 'r3', { code: 'honeypot', host: 'noise.example.com', at: hoursAgo(0.5) });
      const body = (await (await getStatus(bindings)).json()) as { rejection: { code: string }; recentRejection: unknown };
      expect(body.recentRejection).toEqual({ code: 'domain_mismatch', host: '127.0.0.1', at: expect.any(String) });
      expect(body.rejection.code).toBe('honeypot');
    });

    it('is null when the rejection is older than 24 hours', async () => {
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await seedToken(bindings, 'r1', { code: 'cors_origin', host: '127.0.0.1', at: hoursAgo(25) });
      expect(await recent(bindings)).toBeNull();
    });

    it('is null when the newest rejection is not an origin code', async () => {
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await seedToken(bindings, 'r1', { code: 'verification_failed', host: '127.0.0.1', at: hoursAgo(1) });
      await seedToken(bindings, 'r2', { code: 'rate_limited', host: '127.0.0.1', at: hoursAgo(1) });
      expect(await recent(bindings)).toBeNull();
    });

    it('is null once the host was added to the app, however the stored domain is written', async () => {
      for (const domains of ['127.0.0.1', 'http://127.0.0.1:3000', 'App.Example.com, 127.0.0.1', '*']) {
        const bindings = await createTestBindings();
        await seedOwnedProject(bindings, AUTO_SITEKEY);
        await bindings.DB.prepare('UPDATE projects SET domains = ? WHERE id = ?').bind(domains, 'p1').run();
        await seedToken(bindings, 'r1', { code: 'cors_origin', host: '127.0.0.1', at: hoursAgo(1) });
        expect(await recent(bindings), domains).toBeNull();
      }
    });

    it('falls back to an older unlisted host when the newest one has been added', async () => {
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await bindings.DB.prepare('UPDATE projects SET domains = ? WHERE id = ?').bind('added.example.com', 'p1').run();
      await seedToken(bindings, 'r1', { code: 'cors_origin', host: 'other.example.com', at: hoursAgo(3) });
      await seedToken(bindings, 'r2', { code: 'cors_origin', host: 'added.example.com', at: hoursAgo(1) });
      expect(await recent(bindings)).toMatchObject({ code: 'cors_origin', host: 'other.example.com' });
    });

    it('ignores a revoked token', async () => {
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await seedToken(bindings, 'r1', { code: 'cors_origin', host: '127.0.0.1', at: hoursAgo(1) }, hoursAgo(0.5));
      expect(await recent(bindings)).toBeNull();
    });

    it('ignores a rejection without a host', async () => {
      const bindings = await createTestBindings();
      await seedOwnedProject(bindings, AUTO_SITEKEY);
      await seedToken(bindings, 'r1', { code: 'domain_mismatch', host: null, at: hoursAgo(1) });
      expect(await recent(bindings)).toBeNull();
    });
  });

  it('reports the issue group analysis state for a grouped first report', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    await seedReport(bindings, 'first', '2026-10-10T12:00:00.000Z', 'pending', null);
    await bindings.DB.prepare("INSERT INTO issue_groups (id, project_id, distill_state, distill_error, created_at, last_seen_at) VALUES ('g1', 'p1', 'failed', 'model refused', ?, ?)")
      .bind('2026-10-10T12:00:00.000Z', '2026-10-10T12:00:00.000Z')
      .run();
    await bindings.DB.prepare("UPDATE submissions SET issue_id = 'g1' WHERE id = 'first'").run();
    const body = (await (await getStatus(bindings)).json()) as { firstReport: { distillState: string; distillError: string | null } };
    expect(body.firstReport).toMatchObject({ distillState: 'failed', distillError: 'model refused' });
  });

  it('answers 404 for a project the caller does not own', async () => {
    const bindings = await createTestBindings();
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    expect((await getStatus(bindings, 'someone-elses')).status).toBe(404);
  });
});

describe('CORS rejection diagnostics', () => {
  async function seedDomains(bindings: TestBindings, domains: string): Promise<void> {
    await seedOwnedProject(bindings, AUTO_SITEKEY);
    await bindings.DB.prepare('UPDATE projects SET domains = ? WHERE id = ?').bind(domains, 'p1').run();
  }

  function preflight(bindings: TestBindings, origin: string, query = '?apiKey=tok_p1'): Promise<Response> {
    return Promise.resolve(createApp().request(`/api/submit${query}`, {
      method: 'OPTIONS',
      headers: { origin, 'access-control-request-method': 'POST' }
    }, { ...bindings, ALLOWED_ORIGINS: '' } as unknown as Env));
  }

  async function rejection(bindings: TestBindings): Promise<{ code: string | null; host: string | null; at: string | null }> {
    return (await bindings.DB.prepare('SELECT last_rejection_code AS code, last_rejection_host AS host, last_rejection_at AS at FROM app_tokens WHERE id = ?').bind('t1').first()) as {
      code: string | null;
      host: string | null;
      at: string | null;
    };
  }

  it('records cors_origin with the host when a preflight carries a valid key from an unlisted origin', async () => {
    const bindings = await createTestBindings();
    await seedDomains(bindings, 'app.example.com');
    const res = await preflight(bindings, 'http://127.0.0.1:3000');
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(await rejection(bindings)).toMatchObject({ code: 'cors_origin', host: '127.0.0.1' });
  });

  it('writes the cors_origin record once per 60 seconds', async () => {
    const bindings = await createTestBindings();
    await seedDomains(bindings, 'app.example.com');
    await preflight(bindings, 'http://127.0.0.1:3000');
    const first = await rejection(bindings);
    await preflight(bindings, 'http://192.0.2.1:3000');
    expect(await rejection(bindings)).toEqual(first);
  });

  it('records nothing for a listed origin, an unknown key or a request without a key', async () => {
    const bindings = await createTestBindings();
    await seedDomains(bindings, 'app.example.com');
    await preflight(bindings, 'https://app.example.com');
    await preflight(bindings, 'http://127.0.0.1:3000', '?apiKey=pk_unknown');
    await preflight(bindings, 'http://127.0.0.1:3000', '');
    expect(await rejection(bindings)).toEqual({ code: null, host: null, at: null });
  });
});
