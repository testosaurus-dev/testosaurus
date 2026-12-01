import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITEKEY_RE, deleteAutoProjectWidget, deleteWidget, effectiveTurnstileKeys, effectiveTurnstileSitekey, isTurnstileTestKey } from './provision';
import { projectsRouter } from './projects';
import { createTestBindings } from './test-env';
import type { TestBindings } from './test-env';
import type { Env } from './types';
import { grantTestStepUp, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

function env(overrides: Partial<Env> = {}): Env {
  return {
    DB: {} as Env['DB'],
    SCREENSHOTS: {} as Env['SCREENSHOTS'],
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    TURNSTILE_API_TOKEN: 'token',
    TURNSTILE_ACCOUNT_ID: 'acct-1',
    ...overrides
  } as unknown as Env;
}

const SITEKEY = '0x4AAAAAAABkMYinukE8nzYS';
const WIDGET_URL = `https://api.cloudflare.com/client/v4/accounts/acct-1/challenges/widgets/${SITEKEY}`;
const HOSTILE_SITEKEYS = ['../../d1/database/x', '0x4AAAAAAABkMYinukE8nzYS/../../../d1', '0x4AAAAAAABkMYinukE8nzYS?x=1', 'sk-1', '', '0x4AAAAAAAB%2F..%2Fd1xx'];

describe('SITEKEY_RE', () => {
  it('accepts real 0x sitekeys and the Cloudflare test sitekeys', () => {
    for (const key of [SITEKEY, '1x00000000000000000000AA', '2x00000000000000000000AB', '1x00000000000000000000BB', '3x00000000000000000000FF']) {
      expect(SITEKEY_RE.test(key)).toBe(true);
    }
  });

  it('rejects path-like, short, overlong and foreign-prefix values', () => {
    for (const key of [...HOSTILE_SITEKEYS, '0x' + 'a'.repeat(15), '0x' + 'a'.repeat(65), '4x00000000000000000000AA', ' 0x4AAAAAAABkMYinukE8nzYS']) {
      expect(SITEKEY_RE.test(key)).toBe(false);
    }
  });
});

describe('isTurnstileTestKey', () => {
  it('recognises only the 1x, 2x and 3x Cloudflare test sitekeys', () => {
    expect(isTurnstileTestKey('1x00000000000000000000AA')).toBe(true);
    expect(isTurnstileTestKey('3x00000000000000000000FF')).toBe(true);
    expect(isTurnstileTestKey(SITEKEY)).toBe(false);
    expect(isTurnstileTestKey('1x/../../d1')).toBe(false);
  });
});

describe('deleteWidget', () => {
  it('deletes the widget endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await deleteWidget(env(), SITEKEY);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(WIDGET_URL);
    expect((init as RequestInit).method).toBe('DELETE');
    vi.unstubAllGlobals();
  });

  it('throws without calling cloudflare for a path-traversing sitekey', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    for (const key of HOSTILE_SITEKEYS) {
      await expect(deleteWidget(env(), key)).rejects.toThrow('invalid turnstile sitekey');
    }
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('is a no-op when TURNSTILE_API_TOKEN is absent', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await deleteWidget(env({ TURNSTILE_API_TOKEN: undefined }), SITEKEY);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('deleteAutoProjectWidget', () => {
  it('deletes the widget of an auto project with a valid sitekey', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await deleteAutoProjectWidget(env(), 'auto', SITEKEY);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(WIDGET_URL);
    expect((init as RequestInit).method).toBe('DELETE');
    vi.unstubAllGlobals();
  });

  it('never touches a widget for a BYOK project, a missing sitekey or an invalid sitekey', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await deleteAutoProjectWidget(env(), 'byok', SITEKEY);
    await deleteAutoProjectWidget(env(), null, SITEKEY);
    await deleteAutoProjectWidget(env(), 'auto', null);
    await deleteAutoProjectWidget(env(), 'auto', '');
    for (const key of HOSTILE_SITEKEYS) await deleteAutoProjectWidget(env(), 'auto', key);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

const PLATFORM_WIDGETS = {
  invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: '0xPLATFORM-INVISIBLE-SECRET' },
  managed: { sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: '0xPLATFORM-MANAGED-SECRET' }
};
const PRODUCTION = { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1', TURNSTILE_PLATFORM_WIDGETS: JSON.stringify(PLATFORM_WIDGETS) };
const ACCOUNT_WIDGETS_URL = 'https://api.cloudflare.com/client/v4/accounts/acct-1/challenges/widgets';

describe('deleteAutoProjectWidget and the platform widgets', () => {
  it('never deletes a platform sitekey even when an auto project stores it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    for (const { sitekey } of Object.values(PLATFORM_WIDGETS)) await deleteAutoProjectWidget(env(PRODUCTION as Partial<Env>), 'auto', sitekey);
    expect(fetchMock).not.toHaveBeenCalled();
    await deleteAutoProjectWidget(env(PRODUCTION as Partial<Env>), 'auto', SITEKEY);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('effectiveTurnstileKeys', () => {
  it('uses the BYOK keys of a BYOK project and the platform widget of its mode for every other project', () => {
    const production = env(PRODUCTION as Partial<Env>);
    expect(effectiveTurnstileKeys(production, { turnstile_source: 'byok', turnstile_sitekey: SITEKEY, turnstile_secret: 'byok' })).toEqual({ sitekey: SITEKEY, secret: 'byok' });
    expect(effectiveTurnstileKeys(production, { turnstile_source: 'byok', turnstile_sitekey: SITEKEY, turnstile_secret: null })).toBeNull();
    expect(effectiveTurnstileKeys(production, { turnstile_source: 'auto', turnstile_sitekey: SITEKEY, turnstile_secret: 'legacy', turnstile_mode: 'managed' })).toEqual(PLATFORM_WIDGETS.managed);
    expect(effectiveTurnstileKeys(production, { turnstile_source: 'auto', turnstile_mode: null })).toEqual(PLATFORM_WIDGETS.invisible);
    expect(effectiveTurnstileSitekey(production, { turnstile_source: 'auto', turnstile_mode: 'managed' })).toBe(PLATFORM_WIDGETS.managed.sitekey);
    expect(effectiveTurnstileKeys(env({ TURNSTILE_API_TOKEN: 'token' }), { turnstile_source: 'auto' })).toBeNull();
    expect(effectiveTurnstileKeys(env({ TURNSTILE_API_TOKEN: undefined }), { turnstile_source: 'auto' })).toEqual({ sitekey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA' });
  });
});

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

async function seedOwner(bindings: TestBindings, verified = 1): Promise<void> {
  const now = new Date().toISOString();
  await bindings.DB.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
    .bind('u1', 'Owner', 'a@x.test', verified, now, now)
    .run();
}

async function seedProject(bindings: TestBindings, id: string, sitekey: string | null, source: 'auto' | 'byok' = 'auto', owner = 'u1'): Promise<void> {
  await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, turnstile_sitekey, turnstile_secret, turnstile_source) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, owner, id, new Date().toISOString(), sitekey, sitekey ? `secret-${id}` : null, source)
    .run();
}

async function storedKeys(bindings: TestBindings, id: string) {
  return bindings.DB.prepare('SELECT turnstile_sitekey, turnstile_secret, turnstile_source, turnstile_mode, domains FROM projects WHERE id = ?')
    .bind(id)
    .first<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string; turnstile_mode: string | null; domains: string | null }>();
}

async function request(bindings: TestBindings, path: string, init: RequestInit, extra: Record<string, unknown> = PRODUCTION): Promise<Response> {
  return projectsRouter(auth).request(path, { headers: { 'content-type': 'application/json' }, ...init }, { ...bindings, ...extra } as unknown as Env);
}

describe('auto projects use the platform widget without Cloudflare calls', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('creates a project, saves domains and changes the mode without calling Cloudflare', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwner(bindings);
    const created = await request(bindings, '/projects', { method: 'POST', body: JSON.stringify({ name: 'Atlas' }) });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const domains = await request(bindings, `/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ domains: 'https://App.Example.com:8443/x, localhost:3000' }) });
    expect(domains.status).toBe(200);
    expect(((await domains.json()) as { domains: string[] }).domains).toEqual(['app.example.com', 'localhost']);
    const mode = await request(bindings, `/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ turnstileMode: 'managed' }) });
    expect(mode.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await storedKeys(bindings, id)).toEqual({ turnstile_sitekey: null, turnstile_secret: null, turnstile_source: 'auto', turnstile_mode: 'managed', domains: 'app.example.com, localhost' });
    const list = (await (await request(bindings, '/projects', { method: 'GET' })).json()) as { items: Array<{ id: string; turnstile_sitekey: string | null }> };
    expect(list.items.find((item) => item.id === id)?.turnstile_sitekey).toBe(PLATFORM_WIDGETS.managed.sitekey);
  });

  it('answers provision-turnstile with the platform sitekey for the project mode and no Cloudflare call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await createTestBindings();
    await seedOwner(bindings);
    await seedProject(bindings, 'p1', null);
    const res = await request(bindings, '/projects/p1/provision-turnstile', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, sitekey: PLATFORM_WIDGETS.invisible.sitekey });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await storedKeys(bindings, 'p1'))?.turnstile_sitekey).toBeNull();
  });

  it('refuses provision-turnstile for BYOK projects and reports a missing platform widget in production', async () => {
    const bindings = await createTestBindings();
    await seedOwner(bindings);
    await seedProject(bindings, 'p1', null);
    await seedProject(bindings, 'p2', '0x4AAAAAAABYOKKEY0000000', 'byok');
    expect((await request(bindings, '/projects/p2/provision-turnstile', { method: 'POST' })).status).toBe(400);
    const missing = await request(bindings, '/projects/p1/provision-turnstile', { method: 'POST' }, { TURNSTILE_API_TOKEN: 'token' });
    expect(missing.status).toBe(503);
    expect(((await missing.json()) as { error: string }).error).toContain('Bot protection');
    expect((await request(bindings, '/projects/nope/provision-turnstile', { method: 'POST' })).status).toBe(404);
  });
});

describe('POST /operator/turnstile/cleanup', () => {
  const LEGACY_STORED = '0x4AAAAAAALEGACYSTORED000';
  const LEGACY_ORPHAN = '0x4AAAAAAALEGACYORPHAN000';
  const RENAMED_STORED = '0x4AAAAAAARENAMEDSTORED00';
  const BYOK_KEY = '0x4AAAAAAABYOKKEY0000000';
  const FOREIGN = '0x4AAAAAAAFOREIGNWIDGET00';
  const accountWidgets = [
    { sitekey: PLATFORM_WIDGETS.invisible.sitekey, name: 'testosaurus-platform-invisible' },
    { sitekey: PLATFORM_WIDGETS.managed.sitekey, name: 'testosaurus-platform-managed' },
    { sitekey: LEGACY_STORED, name: 'testosaurus-p1aaaaaa' },
    { sitekey: RENAMED_STORED, name: RENAMED_STORED },
    { sitekey: LEGACY_ORPHAN, name: 'testosaurus-deadbeef' },
    { sitekey: BYOK_KEY, name: 'testosaurus-mine' },
    { sitekey: FOREIGN, name: 'other-product' }
  ];

  function cloudflare(failDelete: string | null = null) {
    return vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'GET' && url.startsWith(`${ACCOUNT_WIDGETS_URL}?`)) {
        const page = Number(new URL(url).searchParams.get('page'));
        return new Response(JSON.stringify({ success: true, result: page === 1 ? accountWidgets : [], result_info: { page, per_page: 100, count: accountWidgets.length, total_count: accountWidgets.length } }), { status: 200 });
      }
      if (init?.method === 'DELETE') {
        const ok = !failDelete || !url.endsWith(failDelete);
        return new Response(JSON.stringify(ok ? { success: true } : { success: false, errors: [{ message: 'boom' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });
  }

  async function seedAccount(steppedUp = true): Promise<TestBindings> {
    const bindings = await createTestBindings();
    await seedOwner(bindings);
    await seedProject(bindings, 'p1', LEGACY_STORED);
    await seedProject(bindings, 'p2', RENAMED_STORED);
    await seedProject(bindings, 'p3', BYOK_KEY, 'byok');
    await seedProject(bindings, 'p4', null);
    if (steppedUp) await grantTestStepUp(bindings.DB, 's1', 'u1');
    return bindings;
  }

  const operator = { ...PRODUCTION, OPERATOR_USER_IDS: 'u1', OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET };

  function cleanup(bindings: TestBindings, body: unknown, extra: Record<string, unknown> = operator): Promise<Response> {
    return request(bindings, '/operator/turnstile/cleanup', { method: 'POST', body: JSON.stringify(body) }, extra);
  }

  afterEach(() => { vi.unstubAllGlobals(); });

  it('refuses a non-operator and an unverified operator with 403 without calling Cloudflare', async () => {
    const fetchMock = cloudflare();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await seedAccount();
    expect((await cleanup(bindings, { dryRun: true }, PRODUCTION)).status).toBe(403);
    await bindings.DB.prepare('UPDATE user SET emailVerified = 0 WHERE id = ?').bind('u1').run();
    expect((await cleanup(bindings, { dryRun: true })).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses an operator who has not entered an authenticator code without calling Cloudflare', async () => {
    const fetchMock = cloudflare();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await seedAccount(false);
    const res = await cleanup(bindings, { dryRun: false });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await storedKeys(bindings, 'p1'))?.turnstile_sitekey).toBe(LEGACY_STORED);
  });

  it('lists only legacy auto widgets and unreferenced testosaurus-* widgets in a dry run', async () => {
    const fetchMock = cloudflare();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await seedAccount();
    const res = await cleanup(bindings, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { dryRun: boolean; widgets: Array<{ sitekey: string; name: string; projectIds: string[] }> };
    expect(body.dryRun).toBe(true);
    expect(body.widgets).toEqual([
      { sitekey: LEGACY_STORED, name: 'testosaurus-p1aaaaaa', projectIds: ['p1'] },
      { sitekey: RENAMED_STORED, name: RENAMED_STORED, projectIds: ['p2'] },
      { sitekey: LEGACY_ORPHAN, name: 'testosaurus-deadbeef', projectIds: [] }
    ]);
    expect(fetchMock.mock.calls.every(([, init]) => ((init as RequestInit | undefined)?.method ?? 'GET') === 'GET')).toBe(true);
    expect((await storedKeys(bindings, 'p1'))?.turnstile_sitekey).toBe(LEGACY_STORED);
  });

  it('deletes the listed widgets, nulls those auto rows and leaves BYOK, foreign and platform widgets alone', async () => {
    const fetchMock = cloudflare();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await seedAccount();
    const res = await cleanup(bindings, { dryRun: false });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: string[]; failed: unknown[] };
    expect(body.deleted).toEqual([LEGACY_STORED, RENAMED_STORED, LEGACY_ORPHAN]);
    expect(body.failed).toEqual([]);
    const deletedUrls = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE').map(([url]) => String(url));
    expect(deletedUrls).toEqual([LEGACY_STORED, RENAMED_STORED, LEGACY_ORPHAN].map((key) => `${ACCOUNT_WIDGETS_URL}/${key}`));
    expect(await storedKeys(bindings, 'p1')).toMatchObject({ turnstile_sitekey: null, turnstile_secret: null, turnstile_source: 'auto' });
    expect(await storedKeys(bindings, 'p2')).toMatchObject({ turnstile_sitekey: null, turnstile_secret: null });
    expect(await storedKeys(bindings, 'p3')).toMatchObject({ turnstile_sitekey: BYOK_KEY, turnstile_secret: 'secret-p3', turnstile_source: 'byok' });
  });

  it('keeps the stored key when Cloudflare refuses a deletion and reports it', async () => {
    vi.stubGlobal('fetch', cloudflare(LEGACY_STORED));
    const bindings = await seedAccount();
    const body = (await (await cleanup(bindings, { dryRun: false })).json()) as { deleted: string[]; failed: Array<{ sitekey: string }> };
    expect(body.failed.map((item) => item.sitekey)).toEqual([LEGACY_STORED]);
    expect((await storedKeys(bindings, 'p1'))?.turnstile_sitekey).toBe(LEGACY_STORED);
  });

  it('refuses to run until the platform widgets are configured', async () => {
    const fetchMock = cloudflare();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = await seedAccount();
    expect((await cleanup(bindings, { dryRun: true }, { TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1', OPERATOR_USER_IDS: 'u1', OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET })).status).toBe(409);
    expect((await cleanup(bindings, { dryRun: true }, { OPERATOR_USER_IDS: 'u1', OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET })).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
