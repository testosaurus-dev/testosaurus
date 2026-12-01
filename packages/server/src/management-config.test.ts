import { describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { applyConfigDocument, ConfigApplyError, isEmptyDiff, readConfigDocument } from './db/management-config';
import type { ConfigDiff, ConfigDocument } from './db/management-config';
import { createManagementKey, hashKey } from './db/management-keys';
import { createProject } from './db/projects';
import { createToken, listTokens, updateToken } from './db/tokens';
import { addOrigin, listOrigins } from './db/origins';
import { cleanupExpiredBootstrapTokens, createBootstrapToken } from './db/management-bootstrap';
import { resolveAllowedOrigins } from './middleware-cors';
import { managementConfigRoutes } from './management-config';
import { bootstrapRoutes } from './management-bootstrap';
import { createApp } from './index';
import type { Env } from './types';

const allow = { limit: async () => ({ success: true }) };

const envOf = (db: Awaited<ReturnType<typeof createTestD1>>): Env => ({ DB: db }) as unknown as Env;

const doc = (partial: Partial<ConfigDocument>): ConfigDocument => ({ version: 1, ...partial });

const docWithAccount = (account: unknown, partial: Partial<ConfigDocument> = {}): ConfigDocument =>
  ({ version: 1, ...partial, account }) as unknown as ConfigDocument;

const ACCOUNT_ORIGINS_UNSUPPORTED = "Account origins are not supported; add the hostname to the project's allowed addresses";

async function setup() {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'mcc@x.test', 'password123', 'MCC');
  const key = await createManagementKey(db, ownerId, 'ci');
  return { db, ownerId, key };
}

async function seedProjectWithDomains(db: Awaited<ReturnType<typeof createTestD1>>, ownerId: string, name: string, domains: string | null) {
  const project = await createProject(db, ownerId, name);
  if (domains !== null) {
    await db.prepare('UPDATE projects SET domains = ? WHERE id = ?').bind(domains, project.id).run();
  }
  return project;
}

describe('db/management-config', () => {
  it('readConfigDocument returns D1-managed state only, with read-only token metadata and no pk_ values', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mc0@x.test', 'password123', 'MC0');
    const other = await seedUser(db, 'mc0b@x.test', 'password123', 'MC0B');
    await addOrigin(db, 'https://db-managed.example');
    const project = await createProject(db, ownerId, 'app');
    await createProject(db, other, 'other-app');
    await createToken(db, project.id, 'pk_secretvalue', 'prod');
    const d = await readConfigDocument(db, ownerId);
    expect(d).toEqual({
      version: 1,
      projects: [
        {
          id: project.id,
          name: 'app',
          domains: [],
          distillEnabled: true,
          fixMerges: { detect: true, markShipped: false },
          tokens: [{ name: 'prod', mode: 'passive', tokenId: expect.any(String), lastUsedAt: null, revoked: false }]
        }
      ]
    });
    expect(JSON.stringify(d)).not.toContain('pk_secretvalue');
  });

  it('rejects any account origins with 422, writes nothing, and keeps existing rows granting CORS', async () => {
    const { db, ownerId } = await setup();
    await addOrigin(db, 'https://legacy.example');
    const rejected = [
      docWithAccount({ origins: ['https://app.example.com'] }),
      docWithAccount({ origins: ['*'] }),
      docWithAccount({ origins: ['localhost'] }),
      docWithAccount({ origins: null }),
      docWithAccount(null),
      docWithAccount({ origins: ['https://app.example.com'] }, { projects: [{ name: 'fresh', create: true }] }),
      docWithAccount({ origins: 'https://app.example.com' })
    ];
    for (const body of rejected) {
      await expect(applyConfigDocument(envOf(db), ownerId, body, null)).rejects.toMatchObject({ code: 422, message: ACCOUNT_ORIGINS_UNSUPPORTED });
      const audit = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'apply.rejected' ORDER BY created_at DESC LIMIT 1")
        .bind()
        .first()) as { payload_json: string };
      expect(JSON.parse(audit.payload_json)).toEqual({ reason: ACCOUNT_ORIGINS_UNSUPPORTED });
    }
    expect(await listOrigins(db)).toEqual(['https://legacy.example']);
    expect((await readConfigDocument(db, ownerId)).projects).toEqual([]);
    const env = { ALLOWED_ORIGINS: 'https://env-floor.example' } as unknown as Env;
    expect(await resolveAllowedOrigins(env, db)).toEqual(['https://env-floor.example', 'https://legacy.example']);
  });

  it('accepts a missing or empty account origins list as a no-op', async () => {
    const { db, ownerId } = await setup();
    for (const body of [docWithAccount({ origins: [] }), docWithAccount({}), doc({})]) {
      expect(isEmptyDiff(await applyConfigDocument(envOf(db), ownerId, body, null))).toBe(true);
    }
    expect(await listOrigins(db)).toEqual([]);
  });

  it('never exposes account, other tenants or env origins in the document', async () => {
    const { db, ownerId } = await setup();
    const other = await seedUser(db, 'mcx@x.test', 'password123', 'MCX');
    await addOrigin(db, 'https://other-tenant.example');
    for (const reader of [ownerId, other]) {
      const document = await readConfigDocument(db, reader);
      expect(document).not.toHaveProperty('account');
      expect(JSON.stringify(document)).not.toContain('other-tenant.example');
      expect(JSON.stringify(document)).not.toContain('env-floor.example');
    }
  });

  it('creates a missing token, returns the pk_ plaintext once in minted, and never in a follow-up read', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] }),
      null
    );
    expect(diff.minted).toHaveLength(1);
    expect(diff.minted[0].name).toBe('prod');
    expect(diff.minted[0].token).toMatch(/^pk_[0-9a-f]{48}$/);
    expect(diff.changed.projects).toHaveLength(1);
    expect(diff.changed.projects[0]).toMatchObject({ name: 'app', tokensAdded: ['prod'], tokensRemoved: [] });
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows[0]).toMatchObject({ name: 'prod', mode: 'active' });
    expect(rows[0].token).toBe(diff.minted[0].token);
    const d = await readConfigDocument(db, ownerId);
    expect(JSON.stringify(d)).not.toContain(diff.minted[0].token);
    const again = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] }),
      null
    );
    expect(isEmptyDiff(again)).toBe(true);
  });

  it('tokens: [] is a no-op and never revokes', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_live', 'prod');
    const diff = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [] }] }), null);
    expect(isEmptyDiff(diff)).toBe(true);
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows.map((r) => ({ name: r.name, revoked: r.revoked_at !== null }))).toEqual([{ name: 'prod', revoked: false }]);
  });

  it('tokens: null revokes every token in the project', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_a', 'a');
    await createToken(db, project.id, 'pk_b', 'b');
    const diff = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: null }] }), null);
    expect(diff.changed.projects[0]).toMatchObject({ name: 'app', changed: ['tokens'], tokensRemoved: ['a', 'b'] });
    expect(await listTokens(db, project.id, ownerId)).toEqual([]);
  });

  it('keeps live tokens that are not in the posted list and mints the new one', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_installed', 'Web application');
    const diff = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] }), null);
    expect(diff.changed.projects[0]).toMatchObject({ name: 'app', tokensAdded: ['prod'], tokensRemoved: [] });
    expect(diff.minted.map((m) => m.name)).toEqual(['prod']);
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows.map((r) => r.name).sort()).toEqual(['Web application', 'prod']);
    expect(rows.find((r) => r.name === 'Web application')?.token).toBe('pk_installed');
  });

  it('deletes unlisted live tokens only when the project sets pruneTokens', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_keep', 'prod');
    await createToken(db, project.id, 'pk_drop', 'dev');
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }], pruneTokens: true }] }),
      null
    );
    expect(diff.changed.projects[0].tokensRemoved).toEqual(['dev']);
    expect(diff.minted).toEqual([]);
    expect((await listTokens(db, project.id, ownerId)).map((r) => r.name)).toEqual(['prod']);
  });

  it('pruneTokens with nothing to match deletes nothing, and a non-boolean pruneTokens is 422', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_live', 'prod');
    const empty = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [], pruneTokens: true }] }), null);
    expect(isEmptyDiff(empty)).toBe(true);
    const onlyRevoked = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'gone', revoked: true }], pruneTokens: true }] }),
      null
    );
    expect(isEmptyDiff(onlyRevoked)).toBe(true);
    expect(await listTokens(db, project.id, ownerId)).toHaveLength(1);
    await expect(
      applyConfigDocument(envOf(db), ownerId, { version: 1, projects: [{ name: 'app', pruneTokens: 'yes' }] } as unknown as ConfigDocument, null)
    ).rejects.toMatchObject({ code: 422, message: 'pruneTokens must be a boolean' });
  });

  it('matches a token by tokenId, renames it in place and mints nothing', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const created = await createToken(db, project.id, 'pk_installed', 'Web application');
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ tokenId: created.id, name: 'renamed', mode: 'active' }] }] }),
      null
    );
    expect(diff.minted).toEqual([]);
    expect(diff.changed.projects[0]).toMatchObject({ name: 'app', changed: ['rename:renamed', 'mode:renamed'], tokensAdded: [], tokensRemoved: [] });
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: created.id, name: 'renamed', mode: 'active', token: 'pk_installed' });
  });

  it('lets an unnamed token be matched by tokenId alone and named later', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const created = await createToken(db, project.id, 'pk_unnamed', '');
    const same = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ tokenId: created.id, name: '' }] }] }), null);
    expect(isEmptyDiff(same)).toBe(true);
    const named = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ tokenId: created.id, name: 'Production' }] }] }), null);
    expect(named.changed.projects[0].changed).toEqual(['rename:Production']);
    expect((await listTokens(db, project.id, ownerId))[0]).toMatchObject({ id: created.id, name: 'Production', token: 'pk_unnamed' });
  });

  it('404 for an unknown or foreign tokenId and 409 for a rename onto another token, writing nothing', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await seedProjectWithDomains(db, ownerId, 'web', 'before.example');
    const a = await createToken(db, project.id, 'pk_a', 'a');
    await createToken(db, project.id, 'pk_b', 'b');
    const other = await seedUser(db, 'mcc-other@x.test', 'password123', 'MCCO');
    const foreignProject = await createProject(db, other, 'theirs');
    const foreign = await createToken(db, foreignProject.id, 'pk_f', 'f');
    const webChange = { name: 'web', domains: ['after.example'] };
    for (const tokenId of ['ghost', foreign.id]) {
      await expect(
        applyConfigDocument(envOf(db), ownerId, doc({ projects: [webChange, { name: 'app', tokens: [{ tokenId, name: 'x' }] }] }), null)
      ).rejects.toMatchObject({ code: 404, message: `unknown token: ${tokenId}` });
    }
    await expect(
      applyConfigDocument(envOf(db), ownerId, doc({ projects: [webChange, { name: 'app', tokens: [{ tokenId: a.id, name: 'b' }] }] }), null)
    ).rejects.toMatchObject({ code: 409, message: 'token name collision within project' });
    expect((await db.prepare("SELECT domains FROM projects WHERE name = 'web'").first<{ domains: string }>())?.domains).toBe('before.example');
    expect((await listTokens(db, project.id, ownerId)).map((r) => r.name).sort()).toEqual(['a', 'b']);
    expect(await listTokens(db, foreignProject.id, other)).toHaveLength(1);
  });

  it('409 when two renames, or a rename and a new token, claim the same name, writing nothing', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const a = await createToken(db, project.id, 'pk_a', 'a');
    const b = await createToken(db, project.id, 'pk_b', 'b');
    const claims: Array<Array<{ tokenId?: string; name: string }>> = [
      [{ tokenId: a.id, name: 'X' }, { tokenId: b.id, name: 'X' }],
      [{ tokenId: a.id, name: 'X' }, { name: 'X' }],
      [{ name: 'X' }, { tokenId: a.id, name: 'X' }]
    ];
    for (const tokens of claims) {
      await expect(
        applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens }] }), null)
      ).rejects.toMatchObject({ code: 409, message: 'token name collision within project' });
      expect((await listTokens(db, project.id, ownerId)).map((row) => row.name).sort()).toEqual(['a', 'b']);
    }
  });

  it('ignores revoked entries and entries for revoked tokens, and read-only fields', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const revoked = await createToken(db, project.id, 'pk_old', 'prod');
    await db.prepare('UPDATE app_tokens SET revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), revoked.id).run();
    const live = await createToken(db, project.id, 'pk_live', 'live');
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [
        { name: 'prod', revoked: true, tokenId: revoked.id },
        { tokenId: revoked.id, name: 'renamed-revoked', mode: 'active' },
        { name: '', revoked: true },
        { tokenId: live.id, name: 'live', lastUsedAt: '2026-10-01T00:00:00.000Z' }
      ] }] }),
      null
    );
    expect(isEmptyDiff(diff)).toBe(true);
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows.find((r) => r.id === revoked.id)).toMatchObject({ name: 'prod', mode: 'passive' });
  });

  it('a GET document with an unnamed token and a revoked token applies back with an empty diff', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_unnamed', '');
    const named = await createToken(db, project.id, 'pk_named', 'Web application');
    await updateToken(db, named.id, ownerId, ['mode = ?'], ['active']);
    const revoked = await createToken(db, project.id, 'pk_revoked', 'old');
    await db.prepare('UPDATE app_tokens SET revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), revoked.id).run();
    const before = await readConfigDocument(db, ownerId);
    expect(before.projects?.[0].tokens).toHaveLength(3);
    expect(before.projects?.[0].tokens?.some((t) => t.name === '' && t.revoked === false)).toBe(true);
    const roundTrip = JSON.parse(JSON.stringify(before)) as ConfigDocument;
    const diff = await applyConfigDocument(envOf(db), ownerId, roundTrip, null);
    expect(isEmptyDiff(diff)).toBe(true);
    expect(await readConfigDocument(db, ownerId)).toEqual(before);
  });

  it('keeps the token order of a document stable when names repeat', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    for (const raw of ['pk_1', 'pk_2', 'pk_3']) await createToken(db, project.id, raw, '');
    const ids = (await readConfigDocument(db, ownerId)).projects?.[0].tokens?.map((t) => t.tokenId) ?? [];
    expect(ids).toEqual([...ids].sort());
  });

  it('caps creation at 10 live tokens per project but lets an existing larger project round-trip', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    for (let i = 0; i < 12; i++) await createToken(db, project.id, `pk_${i}`, `t${i}`);
    const document = await readConfigDocument(db, ownerId);
    expect(isEmptyDiff(await applyConfigDocument(envOf(db), ownerId, document, null))).toBe(true);
    await expect(
      applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'one-more' }] }] }), null)
    ).rejects.toMatchObject({ code: 422, message: 'too many tokens (max 10 per project)' });
    expect(await listTokens(db, project.id, ownerId)).toHaveLength(12);
  });

  it('flips token mode where changed and converges on re-apply', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_m', 'prod');
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] }),
      null
    );
    expect(diff.changed.projects[0].changed).toEqual(['mode:prod']);
    expect((await listTokens(db, project.id, ownerId))[0].mode).toBe('active');
    const again = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] }),
      null
    );
    expect(isEmptyDiff(again)).toBe(true);
  });

  it('a token entry without mode leaves an existing active token active and is a zero diff', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const created = await createToken(db, project.id, 'pk_omitted', 'prod');
    await updateToken(db, created.id, ownerId, ['mode = ?'], ['active']);
    const diff = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] }), null);
    expect(isEmptyDiff(diff)).toBe(true);
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'prod', mode: 'active' });
    expect(rows[0].revoked_at).toBeNull();
  });

  it('a missing token without mode is created passive', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const diff = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] }), null);
    expect(diff.minted).toHaveLength(1);
    expect((await listTokens(db, project.id, ownerId))[0].mode).toBe('passive');
  });

  it('409 when a posted token name collides with a soft-revoked token (no resurrection)', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const created = await createToken(db, project.id, 'pk_revoked', 'prod');
    await db.prepare('UPDATE app_tokens SET revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), created.id).run();
    await expect(
      applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'prod', mode: 'active' }] }] }), null)
    ).rejects.toMatchObject({ code: 409, message: 'token name collision within project' });
    const rows = await listTokens(db, project.id, ownerId);
    expect(rows).toHaveLength(1);
    expect(rows[0].revoked_at).not.toBeNull();
    expect(rows[0].mode).toBe('passive');
  });

  it('reconciles domains; domains: [] is a no-op; domains: null clears them', async () => {
    const { db, ownerId } = await setup();
    await seedProjectWithDomains(db, ownerId, 'app', 'a.example, b.example');
    const changed = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', domains: ['https://A.example', 'c.example', 'https://c.example'] }] }),
      null
    );
    expect(changed.changed.projects[0].changed).toEqual(['domains']);
    expect((await readConfigDocument(db, ownerId)).projects?.[0].domains).toEqual(['a.example', 'c.example']);
    const turnstile = await db.prepare('SELECT turnstile_sitekey, turnstile_secret, turnstile_source FROM projects WHERE owner_id = ?')
      .bind(ownerId)
      .first<{ turnstile_sitekey: string | null; turnstile_secret: string | null; turnstile_source: string }>();
    expect(turnstile).toEqual({ turnstile_sitekey: null, turnstile_secret: null, turnstile_source: 'auto' });
    const noop = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', domains: [] }] }), null);
    expect(isEmptyDiff(noop)).toBe(true);
    const cleared = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', domains: null }] }), null);
    expect(cleared.changed.projects[0].changed).toEqual(['domains']);
    expect((await readConfigDocument(db, ownerId)).projects?.[0].domains).toEqual([]);
  });

  it('stores ports and URLs as bare hosts and makes no Cloudflare call', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const env = { DB: db, TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' } as unknown as Env;
    const diff = await applyConfigDocument(env, ownerId, doc({ projects: [{ name: 'app', domains: ['localhost:5173', 'https://App.Example.com:8443/x'] }] }), null);
    expect(diff.changed.projects[0].changed).toEqual(['domains']);
    expect((await readConfigDocument(db, ownerId)).projects?.[0].domains).toEqual(['localhost', 'app.example.com']);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('422 naming the entry for a project domain that is not a host', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    for (const bad of ['ftp://files.example', 'not a host!']) {
      const error = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', domains: [bad] }] }), null).catch((err: unknown) => err);
      expect(error).toBeInstanceOf(ConfigApplyError);
      expect(error).toMatchObject({ code: 422 });
      expect((error as Error).message).toContain(`"${bad}"`);
    }
  });

  it('422 for more than 20 domains in one project', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const domains = Array.from({ length: 21 }, (_, index) => `h${index}.example.com`);
    await expect(applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', domains }] }), null)).rejects.toMatchObject({ code: 422 });
  });

  it('round-trips dashboard-style raw domain hosts and wildcards', async () => {
    const { db, ownerId } = await setup();
    const project = await seedProjectWithDomains(db, ownerId, 'app', 'app.example.com, *');
    await db.prepare('UPDATE projects SET turnstile_sitekey = ?, turnstile_secret = ? WHERE id = ?').bind('sk', 'secret', project.id).run();
    expect((await readConfigDocument(db, ownerId)).projects?.[0].domains).toEqual(['app.example.com', '*']);
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', domains: ['app.example.com', '*'] }] }),
      null
    );
    expect(isEmptyDiff(diff)).toBe(true);
  });

  it('flips distillEnabled only when changed', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const diff = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', distillEnabled: false }] }), null);
    expect(diff.changed.projects[0].changed).toEqual(['distillEnabled']);
    expect((await readConfigDocument(db, ownerId)).projects?.[0].distillEnabled).toBe(false);
    const again = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', distillEnabled: false }] }), null);
    expect(isEmptyDiff(again)).toBe(true);
  });

  it('creates an unknown project with create:true and converges on re-apply', async () => {
    const { db, ownerId } = await setup();
    const body = doc({
      projects: [
        { name: 'new-app', create: true, domains: ['https://d.example'], distillEnabled: false, tokens: [{ name: 't1', mode: 'active' }] }
      ]
    });
    const diff = await applyConfigDocument(envOf(db), ownerId, body, null, 50);
    expect(diff.added).toEqual(['project:new-app']);
    expect(diff.minted).toHaveLength(1);
    const d = await readConfigDocument(db, ownerId);
    expect(d.projects).toHaveLength(1);
    expect(d.projects?.[0]).toMatchObject({
      name: 'new-app',
      domains: ['d.example'],
      distillEnabled: false
    });
    expect(JSON.stringify(d)).not.toContain(diff.minted[0].token);
    const again = await applyConfigDocument(envOf(db), ownerId, body, null, 50);
    expect(isEmptyDiff(again)).toBe(true);
  });

  it('round-trips two projects that share a name by matching on their ids', async () => {
    const { db, ownerId } = await setup();
    const first = await seedProjectWithDomains(db, ownerId, 'App', 'one.example');
    const second = await seedProjectWithDomains(db, ownerId, 'App', 'two.example');
    const before = await readConfigDocument(db, ownerId);
    expect(before.projects?.map((project) => project.id).sort()).toEqual([first.id, second.id].sort());
    const diff = await applyConfigDocument(envOf(db), ownerId, JSON.parse(JSON.stringify(before)) as ConfigDocument, null);
    expect(isEmptyDiff(diff)).toBe(true);
    expect(await readConfigDocument(db, ownerId)).toEqual(before);
  });

  it('changes only the project an id names when several share a name', async () => {
    const { db, ownerId } = await setup();
    const first = await seedProjectWithDomains(db, ownerId, 'App', 'one.example');
    const second = await seedProjectWithDomains(db, ownerId, 'App', 'two.example');
    const domains = async (id: string) => (await db.prepare('SELECT domains FROM projects WHERE id = ?').bind(id).first<{ domains: string }>())?.domains;
    const diffSecond = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ id: second.id, name: 'App', domains: ['changed.example'] }] }), null);
    expect(diffSecond.changed.projects).toMatchObject([{ name: 'App', changed: ['domains'] }]);
    expect(await domains(first.id)).toBe('one.example');
    expect(await domains(second.id)).toBe('changed.example');
    const diffFirst = await applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ id: first.id, name: 'App', domains: ['moved.example'] }] }), null);
    expect(diffFirst.changed.projects).toMatchObject([{ name: 'App', changed: ['domains'] }]);
    expect(await domains(first.id)).toBe('moved.example');
    expect(await domains(second.id)).toBe('changed.example');
  });

  it('refuses a shared name without an id, an unknown or foreign id, and entries naming one project twice, writing nothing', async () => {
    const { db, ownerId } = await setup();
    const first = await seedProjectWithDomains(db, ownerId, 'App', 'one.example');
    const second = await seedProjectWithDomains(db, ownerId, 'App', 'two.example');
    const solo = await seedProjectWithDomains(db, ownerId, 'solo', 'solo.example');
    const other = await seedUser(db, 'mcc-ids@x.test', 'password123', 'MCCI');
    const foreign = await createProject(db, other, 'theirs');
    const change = { name: 'solo', domains: ['after.example'] };
    const cases: Array<[ConfigDocument, number, string | RegExp]> = [
      [doc({ projects: [change, { name: 'App', domains: ['x.example'] }] }), 422, new RegExp(`ambiguous project name: App.*(${first.id}.*${second.id}|${second.id}.*${first.id})`)],
      [doc({ projects: [change, { id: 'ghost', name: 'App' }] }), 404, 'unknown project: ghost'],
      [doc({ projects: [change, { id: foreign.id, name: 'theirs' }] }), 404, `unknown project: ${foreign.id}`],
      [doc({ projects: [change, { id: first.id, name: 'App' }, { id: first.id, name: 'App' }] }), 422, 'duplicate project id'],
      [doc({ projects: [{ id: solo.id, name: 'solo' }, { name: 'solo', domains: ['after.example'] }] }), 422, 'duplicate project']
    ];
    for (const [body, code, message] of cases) {
      await expect(applyConfigDocument(envOf(db), ownerId, body, null)).rejects.toMatchObject({ code, message: typeof message === 'string' ? message : expect.stringMatching(message) });
    }
    const domains = async (id: string) => (await db.prepare('SELECT domains FROM projects WHERE id = ?').bind(id).first<{ domains: string }>())?.domains;
    expect(await domains(solo.id)).toBe('solo.example');
    expect(await domains(first.id)).toBe('one.example');
    expect(await domains(second.id)).toBe('two.example');
    expect(await domains(foreign.id)).toBeNull();
  });

  it('404 for an unknown project without create', async () => {
    const { db, ownerId } = await setup();
    await expect(applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'ghost' }] }), null)).rejects.toMatchObject({
      code: 404
    });
  });

  it('403 when project auto-creation reaches the limit', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    await expect(
      applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'second', create: true }] }), null, 1)
    ).rejects.toMatchObject({ code: 403 });
  });

  it('422 for project deletion via null at the top level or in the array', async () => {
    const { db, ownerId } = await setup();
    for (const body of [doc({ projects: null }), { version: 1, projects: [null] } as unknown as ConfigDocument]) {
      await expect(applyConfigDocument(envOf(db), ownerId, body, null)).rejects.toMatchObject({
        code: 422,
        message: 'project deletion not supported via API'
      });
    }
  });

  it('409 for a duplicate token name within a project', async () => {
    const { db, ownerId } = await setup();
    await expect(
      applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'a' }, { name: 'a' }] }] }), null)
    ).rejects.toMatchObject({ code: 409 });
  });

  it('422 for schema violations: version, non-array fields, and size caps', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const invalid = [
      { version: 2 } as unknown as ConfigDocument,
      { version: 1, account: { origins: 'not-an-array' } } as unknown as ConfigDocument,
      { version: 1, account: { origins: Array.from({ length: 51 }, (_, i) => `https://o${i}.example`) } } as unknown as ConfigDocument,
      { version: 1, projects: Array.from({ length: 51 }, (_, i) => ({ name: `p${i}` })) } as unknown as ConfigDocument,
      { version: 1, projects: [{ name: 'app', tokens: Array.from({ length: 11 }, (_, i) => ({ name: `t${i}` })) }] } as unknown as ConfigDocument,
      { version: 1, projects: [{ name: 'app', tokens: [{ name: 'x', mode: 'loud' }] }] } as unknown as ConfigDocument
    ];
    for (const body of invalid) {
      await expect(applyConfigDocument(envOf(db), ownerId, body, null)).rejects.toMatchObject({ code: 422 });
    }
  });

  it('audits config.apply without plaintext and apply.rejected on rejection', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const diff = await applyConfigDocument(
      envOf(db),
      ownerId,
      doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] }),
      null
    );
    const okRow = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'config.apply' ORDER BY created_at DESC LIMIT 1")
      .bind()
      .first()) as { payload_json: string };
    expect(okRow.payload_json).toContain('"prod"');
    expect(okRow.payload_json).not.toContain(diff.minted[0].token);
    await expect(applyConfigDocument(envOf(db), ownerId, { version: 2 } as unknown as ConfigDocument, null)).rejects.toMatchObject({
      code: 422
    });
    const rejectedRow = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'apply.rejected' ORDER BY created_at DESC LIMIT 1")
      .bind()
      .first()) as { payload_json: string };
    expect(JSON.parse(rejectedRow.payload_json)).toMatchObject({ reason: 'unsupported version' });
    expect(rejectedRow.payload_json).not.toContain('pk_');
  });

  it('writes apply.rejected when a mid-apply D1 failure occurs', async () => {
    const { db, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const failing = {
      prepare(sql: string) {
        const stmt = db.prepare(sql);
        return {
          bind(...args: unknown[]) {
            const bound = stmt.bind(...args);
            return {
              run: async () => {
                if (sql.includes('INSERT INTO app_tokens')) throw new Error('D1 boom');
                return bound.run();
              },
              first: () => bound.first(),
              all: () => bound.all()
            };
          },
          first: () => stmt.first(),
          all: () => stmt.all(),
          run: () => stmt.run()
        };
      }
    } as unknown as Awaited<ReturnType<typeof createTestD1>>;
    await expect(
      applyConfigDocument(envOf(failing), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] }), null)
    ).rejects.toThrow('D1 boom');
    const row = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'apply.rejected' ORDER BY created_at DESC LIMIT 1")
      .bind()
      .first()) as { payload_json: string };
    expect(JSON.parse(row.payload_json)).toMatchObject({ reason: 'apply failed', message: 'D1 boom' });
  });

  it('rejects with 404 before writing anything when a project is unknown', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await expect(
      applyConfigDocument(envOf(db), ownerId, doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }] }, { name: 'ghost' }] }), null)
    ).rejects.toMatchObject({ code: 404 });
    expect(await listTokens(db, project.id, ownerId)).toEqual([]);
  });
});

describe('management config routes', () => {
  it('mutating routes return 403 readonly key and audit key.readonly_denied for a readonly key', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mcc-ro@x.test', 'password123', 'MCCRO');
    const key = await createManagementKey(db, ownerId, 'agent', true);
    const router = managementConfigRoutes();
    const env = { DB: db, API_V1_LIMITER: allow, SCREENSHOTS: {} } as never;
    const headers = { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' };
    const put = await router.request('/v1/config', { method: 'PUT', headers, body: JSON.stringify({ version: 1 }) }, env);
    expect(put.status).toBe(403);
    expect(await put.json()).toEqual({ error: 'readonly key' });
    const del = await router.request('/v1/storage/objects/ref.png', { method: 'DELETE', headers }, env);
    expect(del.status).toBe(403);
    const clear = await router.request('/v1/storage/clear', { method: 'POST', headers, body: JSON.stringify({ project: 'app' }) }, env);
    expect(clear.status).toBe(403);
    const origins = await listOrigins(db);
    expect(origins).toEqual([]);
    const rows = (await db.prepare(
      "SELECT key_id, target FROM management_audit WHERE action = 'key.readonly_denied' ORDER BY created_at"
    ).bind().all()) as { results: Array<{ key_id: string; target: string }> };
    expect(rows.results.map((r) => r.target)).toEqual(['config', 'ref.png', 'clear']);
  });

  it('GET returns 401 without a bearer key', async () => {
    const { db } = await setup();
    const res = await managementConfigRoutes().request('/v1/config', {}, { DB: db, API_V1_LIMITER: allow } as never);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('GET returns the document with a SHA-256 ETag', async () => {
    const { db, key } = await setup();
    const res = await managementConfigRoutes().request(
      '/v1/config',
      { headers: { authorization: 'Bearer ' + key.key } },
      { DB: db, API_V1_LIMITER: allow } as never
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as ConfigDocument;
    expect(body.version).toBe(1);
    expect(res.headers.get('etag')).toBe('"' + (await hashKey(JSON.stringify(body))) + '"');
  });

  it('PUT validates the schema and returns 422', async () => {
    const { db, key } = await setup();
    const res = await managementConfigRoutes().request(
      '/v1/config',
      {
        method: 'PUT',
        headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' },
        body: JSON.stringify({ version: 2 })
      },
      { DB: db, API_V1_LIMITER: allow } as never
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'unsupported version' });
  });

  it('PUT with unparseable JSON returns 422 and writes an apply.rejected audit row', async () => {
    const { db, key } = await setup();
    const res = await managementConfigRoutes().request(
      '/v1/config',
      {
        method: 'PUT',
        headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' },
        body: '{not-json'
      },
      { DB: db, API_V1_LIMITER: allow } as never
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'invalid json' });
    const row = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'apply.rejected' ORDER BY created_at DESC LIMIT 1")
      .bind()
      .first()) as { payload_json: string };
    expect(JSON.parse(row.payload_json)).toMatchObject({ reason: 'invalid json' });
  });

  it('PUT returns 412 on a stale If-Match and 200 with a fresh one', async () => {
    const { db, key, ownerId } = await setup();
    const router = managementConfigRoutes();
    const env = { DB: db, API_V1_LIMITER: allow } as never;
    const body = JSON.stringify(doc({ projects: [{ name: 'app', create: true }] }));
    const stale = await router.request(
      '/v1/config',
      { method: 'PUT', headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json', 'if-match': '"deadbeef"' }, body },
      env
    );
    expect(stale.status).toBe(412);
    const first = await router.request(
      '/v1/config',
      { method: 'PUT', headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json', 'if-match': '"' + (await hashKey(JSON.stringify(await readConfigDocument(db, ownerId)))) + '"' }, body },
      env
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { diff: ConfigDiff; document: ConfigDocument };
    expect(firstBody.diff.added).toEqual(['project:app']);
    expect(firstBody.document.projects?.map((p) => p.name)).toEqual(['app']);
    const replay = await router.request(
      '/v1/config',
      { method: 'PUT', headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' }, body },
      env
    );
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as { diff: ConfigDiff };
    expect(isEmptyDiff(replayBody.diff)).toBe(true);
  });

  it('GET with a read-only key has no account section and PUT with account origins answers 422', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mcc-acct@x.test', 'password123', 'MCCACCT');
    await addOrigin(db, 'https://another-tenant.example');
    const readonlyKey = await createManagementKey(db, ownerId, 'agent', true);
    const writeKey = await createManagementKey(db, ownerId, 'ci');
    const router = managementConfigRoutes();
    const env = { DB: db, API_V1_LIMITER: allow } as never;
    const get = await router.request('/v1/config', { headers: { authorization: 'Bearer ' + readonlyKey.key } }, env);
    expect(get.status).toBe(200);
    expect(await get.json()).toEqual({ version: 1, projects: [] });
    const put = await router.request('/v1/config', {
      method: 'PUT',
      headers: { authorization: 'Bearer ' + writeKey.key, 'content-type': 'application/json' },
      body: JSON.stringify(docWithAccount({ origins: ['https://app.example.com'] }))
    }, env);
    expect(put.status).toBe(422);
    expect(await put.json()).toEqual({ error: ACCOUNT_ORIGINS_UNSUPPORTED });
    expect(await listOrigins(db)).toEqual(['https://another-tenant.example']);
  });

  it('PUT of the GET document answers 200 with an empty diff even with an unnamed and a revoked token', async () => {
    const { db, key, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await createToken(db, project.id, 'pk_unnamed', '');
    const revoked = await createToken(db, project.id, 'pk_revoked', 'old');
    await db.prepare('UPDATE app_tokens SET revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), revoked.id).run();
    const router = managementConfigRoutes();
    const env = { DB: db, API_V1_LIMITER: allow } as never;
    const headers = { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' };
    const get = await router.request('/v1/config', { headers }, env);
    const etag = get.headers.get('etag') ?? '';
    const put = await router.request('/v1/config', { method: 'PUT', headers: { ...headers, 'if-match': etag }, body: JSON.stringify(await get.json()) }, env);
    expect(put.status).toBe(200);
    expect(isEmptyDiff(((await put.json()) as { diff: ConfigDiff }).diff)).toBe(true);
    expect(put.headers.get('etag')).toBe(etag);
  });

  it('PUT mints pk_ once and a follow-up GET never contains it', async () => {
    const { db, key, ownerId } = await setup();
    await createProject(db, ownerId, 'app');
    const router = managementConfigRoutes();
    const env = { DB: db, API_V1_LIMITER: allow } as never;
    const put = await router.request(
      '/v1/config',
      {
        method: 'PUT',
        headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' },
        body: JSON.stringify(doc({ projects: [{ name: 'app', tokens: [{ name: 'prod' }] }] }))
      },
      env
    );
    expect(put.status).toBe(200);
    const putBody = (await put.json()) as { diff: ConfigDiff };
    expect(putBody.diff.minted).toHaveLength(1);
    expect(putBody.diff.minted[0].token).toMatch(/^pk_[0-9a-f]{48}$/);
    const get = await router.request('/v1/config', { headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(get.status).toBe(200);
    expect(JSON.stringify(await get.json())).not.toContain(putBody.diff.minted[0].token);
  });

  it('rate limits the per-key bucket at 60/min with 429', async () => {
    const { db, key } = await setup();
    const deny = { limit: async () => ({ success: false }) };
    const res = await managementConfigRoutes().request(
      '/v1/config',
      { headers: { authorization: 'Bearer ' + key.key } },
      { DB: db, API_V1_LIMITER: deny } as never
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate limited' });
  });
});

describe('app wiring', () => {
  function appEnv(db: Awaited<ReturnType<typeof createTestD1>>) {
    return {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      SCREENSHOTS: {} as Env['SCREENSHOTS'],
      RATE_LIMITER: allow,
      MINT_LIMITER: allow,
      BOOTSTRAP_LIMITER: allow,
      API_V1_LIMITER: allow
    } as unknown as Env;
  }

  it('bootstrap responds without an sk_ key while /api/v1/config requires one', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mca@x.test', 'password123', 'MCA');
    const st = await createBootstrapToken(db, ownerId, null);
    const env = appEnv(db);
    const app = createApp();
    const boot = await app.request('/api/v1/bootstrap', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + st.key, origin: 'https://evil.example' }
    }, env);
    expect(boot.status).toBe(200);
    expect(boot.headers.get('access-control-allow-origin')).toBeNull();
    const unauth = await app.request('/api/v1/config', { headers: { origin: 'https://evil.example' } }, env);
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('GET /api/v1/config with a valid sk_ key returns the document without CORS headers', async () => {
    const { db, key } = await setup();
    const res = await createApp().request('/api/v1/config', {
      headers: { authorization: 'Bearer ' + key.key, origin: 'https://evil.example' }
    }, appEnv(db));
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('bootstrap token cleanup', () => {
  it('deletes used and expired rows older than 7 days and keeps fresh live tokens', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'btc@x.test', 'password123', 'BTC');
    const old = new Date(Date.now() - 8 * 86_400_000).toISOString();
    const fresh = new Date().toISOString();
    await db.prepare(
      'INSERT INTO bootstrap_tokens (id, owner_id, token_hash, intent_json, created_at, expires_at, used_at) VALUES (?, ?, ?, NULL, ?, ?, ?)'
    )
      .bind('old-used', ownerId, await hashKey('st_' + 'a'.repeat(48)), old, old, old)
      .run();
    await db.prepare(
      'INSERT INTO bootstrap_tokens (id, owner_id, token_hash, intent_json, created_at, expires_at, used_at) VALUES (?, ?, ?, NULL, ?, ?, NULL)'
    )
      .bind('old-expired', ownerId, await hashKey('st_' + 'b'.repeat(48)), old, old)
      .run();
    await db.prepare(
      'INSERT INTO bootstrap_tokens (id, owner_id, token_hash, intent_json, created_at, expires_at, used_at) VALUES (?, ?, ?, NULL, ?, ?, NULL)'
    )
      .bind('fresh-live', ownerId, await hashKey('st_' + 'c'.repeat(48)), fresh, new Date(Date.now() + 600_000).toISOString())
      .run();
    await cleanupExpiredBootstrapTokens(db);
    const rows = (await db.prepare('SELECT id FROM bootstrap_tokens').bind().all()) as { results: Array<{ id: string }> };
    expect(rows.results.map((r) => r.id)).toEqual(['fresh-live']);
  });

  it('fires the cleanup DELETE from the bootstrap route on mint', async () => {
    const calls: Array<{ sql: string; args: unknown[] }> = [];
    const rows: Record<string, unknown> = {
      bootstrap_tokens: { id: 'bt1', owner_id: 'u1' },
      management_keys: { id: 'mk1' }
    };
    const db = {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() {
                calls.push({ sql, args });
                const hit = Object.entries(rows).find(([k]) => sql.includes(k));
                return { meta: { changes: hit === undefined ? 1 : hit[1] === null ? 0 : 1 } };
              },
              async first() {
                calls.push({ sql, args });
                const hit = Object.entries(rows).find(([k]) => sql.includes(k));
                return (hit?.[1] ?? null) as Record<string, unknown> | null;
              },
              async all() {
                calls.push({ sql, args });
                const hit = Object.entries(rows).find(([k]) => sql.includes(k));
                const val = hit?.[1];
                if (Array.isArray(val)) return { results: val as Array<Record<string, unknown>> };
                return { results: [] };
              }
            };
          }
        };
      }
    };
    const res = await bootstrapRoutes().request('/v1/bootstrap', {
      method: 'POST',
      headers: { authorization: 'Bearer st_' + 'a'.repeat(48) }
    }, { DB: db, BOOTSTRAP_LIMITER: allow } as never);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('DELETE FROM bootstrap_tokens'))).toBe(true);
  });
});
