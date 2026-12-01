import { describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { createManagementKey } from './db/management-keys';
import { createProject } from './db/projects';
import { insertUpload } from './db/storage';
import { createApp } from './index';
import { dashboardRoutes } from './dashboard';
import type { Env } from './types';

const allow = { limit: async () => ({ success: true }) };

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
    ...overrides
  } as unknown as Env;
}

async function setup() {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'mst@x.test', 'password123', 'MST');
  const key = await createManagementKey(db, ownerId, 'ci');
  const project = await createProject(db, ownerId, 'app');
  const otherOwnerId = await seedUser(db, 'mst2@x.test', 'password123', 'MST2');
  const otherProject = await createProject(db, otherOwnerId, 'other');
  return { db, ownerId, key, project, otherOwnerId, otherProject };
}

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

describe('management storage routes', () => {
  it('401 without a bearer key on list, delete, and clear', async () => {
    const { db, project } = await setup();
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    const app = createApp();
    const env = appEnv(db);
    const list = await app.request('/api/v1/storage', {}, env);
    expect(list.status).toBe(401);
    expect(await list.json()).toEqual({ error: 'unauthorized' });
    const del = await app.request('/api/v1/storage/objects/shots%2Fapp%2Fa.png', { method: 'DELETE' }, env);
    expect(del.status).toBe(401);
    const clear = await app.request('/api/v1/storage/clear', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"project":"app"}' }, env);
    expect(clear.status).toBe(401);
  });

  it('GET /api/v1/storage lists owner-scoped objects sorted size DESC with project names, usage, and quota', async () => {
    const { db, key, project, otherProject } = await setup();
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    await insertUpload(db, 'replays/app/b.json', project.id, 'replay', 2000);
    await insertUpload(db, 'shots/app/c.png', project.id, 'screenshot', 9000);
    await insertUpload(db, 'shots/other/huge.png', otherProject.id, 'screenshot', 999_000);
    const res = await createApp().request('/api/v1/storage', { headers: { authorization: 'Bearer ' + key.key } }, appEnv(db));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      usedBytes: number;
      objectCount: number;
      quotaBytes: number;
      truncated: boolean;
      objects: Array<{ ref: string; project: string; projectName: string; kind: string; size: number; submissionId: string | null; createdAt: string }>;
    };
    expect(body.usedBytes).toBe(16_000);
    expect(body.objectCount).toBe(3);
    expect(body.quotaBytes).toBe(1024 * 1024 * 1024);
    expect(body.truncated).toBe(false);
    expect(body.objects.map((o) => o.ref)).toEqual(['shots/app/c.png', 'shots/app/a.png', 'replays/app/b.json']);
    expect(body.objects[0]).toMatchObject({ project: project.id, projectName: 'app', kind: 'screenshot', size: 9000, submissionId: null });
    expect(body.objects[0].createdAt).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain('shots/other/huge.png');
  });

  it('GET /api/v1/storage caps the object list at 500 rows with truncated: true', async () => {
    const { db, key, project } = await setup();
    const now = new Date().toISOString();
    const values = Array.from({ length: 501 }, (_, i) =>
      `('shots/app/f${String(i).padStart(4, '0')}.png', '${project.id}', 'screenshot', ${i}, NULL, '${now}')`
    ).join(',');
    await db.exec(`INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES ${values}`);
    const res = await createApp().request('/api/v1/storage', { headers: { authorization: 'Bearer ' + key.key } }, appEnv(db));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { truncated: boolean; objectCount: number; objects: Array<{ ref: string; size: number }> };
    expect(body.objectCount).toBe(501);
    expect(body.truncated).toBe(true);
    expect(body.objects).toHaveLength(500);
    expect(body.objects[0]).toMatchObject({ ref: 'shots/app/f0500.png', size: 500 });
  });

  it('DELETE /api/v1/storage/objects/:ref refuses an unattached upload that is still inside the sweep window, because its report may be on the way', async () => {
    const { db, key, project } = await setup();
    await insertUpload(db, 'shots/app/fresh.png', project.id, 'shots', 5000);
    const del = vi.fn().mockResolvedValue(undefined);
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const res = await createApp().request('/api/v1/storage/objects/shots%2Fapp%2Ffresh.png', { method: 'DELETE', headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('may belong to one that is still being sent');
    expect(del).not.toHaveBeenCalled();
    const rows = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(rows.results).toEqual([{ ref: 'shots/app/fresh.png' }]);
  });

  it('DELETE /api/v1/storage/objects/:ref deletes the R2 object and the uploads row, audits, and 404s a second call', async () => {
    const { db, key, project } = await setup();
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    await db.prepare('UPDATE uploads SET created_at = ?').bind(new Date(Date.now() - 72 * 3_600_000).toISOString()).run();
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const first = await app.request('/api/v1/storage/objects/shots%2Fapp%2Fa.png', { method: 'DELETE', headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true });
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('shots/app/a.png');
    const rows = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(rows.results).toEqual([]);
    const audit = await auditRow(db, 'storage.object_deleted');
    expect(audit).toMatchObject({ key_id: key.id, action: 'storage.object_deleted', target: 'shots/app/a.png' });
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({});
    const second = await app.request('/api/v1/storage/objects/shots%2Fapp%2Fa.png', { method: 'DELETE', headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(second.status).toBe(404);
    expect(del).toHaveBeenCalledTimes(1);
  });

  it('DELETE returns 404 for foreign and unknown refs and audits the rejection', async () => {
    const { db, key, otherProject } = await setup();
    await insertUpload(db, 'shots/other/owned.png', otherProject.id, 'screenshot', 5000);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const foreign = await app.request('/api/v1/storage/objects/shots%2Fother%2Fowned.png', { method: 'DELETE', headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual({ error: 'object not found' });
    const unknown = await app.request('/api/v1/storage/objects/ghost%2Fx.png', { method: 'DELETE', headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(unknown.status).toBe(404);
    expect(del).not.toHaveBeenCalled();
    const audit = (await db.prepare(
      "SELECT key_id, action, target, payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'shots/other/owned.png'"
    ).bind().first()) as { key_id: string; action: string; target: string; payload_json: string } | null;
    expect(audit).toMatchObject({ key_id: key.id, action: 'storage.apply.rejected', target: 'shots/other/owned.png' });
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({ reason: 'not found' });
  });

  it('POST /api/v1/storage/clear deletes refs, uploads, and submissions for one named project and audits', async () => {
    const { db, key, project, otherProject } = await setup();
    await insertUpload(db, 'shots/app/a.png', project.id, 'screenshot', 5000);
    await insertUpload(db, 'replays/app/b.json', project.id, 'replay', 2000);
    await insertUpload(db, 'shots/app/orphan.png', project.id, 'screenshot', 1000);
    await addSubmission(db, project.id, 's1', { screenshotRef: 'shots/app/a.png' });
    await addSubmission(db, project.id, 's2', { screenshotRef: 'shots/app/ghost.png', replayRef: 'replays/app/b.json' });
    await insertUpload(db, 'shots/other/keep.png', otherProject.id, 'screenshot', 999_000);
    await addSubmission(db, otherProject.id, 's-other', { screenshotRef: 'shots/other/keep.png' });
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const res = await app.request('/api/v1/storage/clear', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' },
      body: JSON.stringify({ project: 'app' })
    }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deletedObjects: 4, deletedSubmissions: 2 });
    for (const ref of ['shots/app/a.png', 'replays/app/b.json', 'shots/app/orphan.png', 'shots/app/ghost.png']) {
      expect(del).toHaveBeenCalledWith(ref);
    }
    const uploads = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(uploads.results.map((r) => r.ref)).toEqual(['shots/other/keep.png']);
    const submissions = (await db.prepare('SELECT id FROM submissions').bind().all()) as { results: Array<{ id: string }> };
    expect(submissions.results.map((r) => r.id)).toEqual(['s-other']);
    const audit = await auditRow(db, 'storage.cleared');
    expect(audit).toMatchObject({ key_id: key.id, action: 'storage.cleared', target: 'app' });
    expect(JSON.parse(audit?.payload_json ?? '{}')).toEqual({ deletedObjects: 4, deletedSubmissions: 2 });
  });

  it('POST /api/v1/storage/clear returns 422 without a project and 404 for unknown or foreign projects', async () => {
    const { db, key } = await setup();
    const app = createApp();
    const env = appEnv(db);
    const headers = { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' };
    const missing = await app.request('/api/v1/storage/clear', { method: 'POST', headers, body: '{}' }, env);
    expect(missing.status).toBe(422);
    expect(await missing.json()).toEqual({ error: 'project required' });
    const blank = await app.request('/api/v1/storage/clear', { method: 'POST', headers, body: JSON.stringify({ project: '   ' }) }, env);
    expect(blank.status).toBe(422);
    const unknown = await app.request('/api/v1/storage/clear', { method: 'POST', headers, body: JSON.stringify({ project: 'nope' }) }, env);
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'project not found' });
    const foreign = await app.request('/api/v1/storage/clear', { method: 'POST', headers, body: JSON.stringify({ project: 'other' }) }, env);
    expect(foreign.status).toBe(404);
    const badJson = await app.request('/api/v1/storage/clear', { method: 'POST', headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' }, body: '{nope' }, env);
    expect(badJson.status).toBe(422);
    const rejected = (await db.prepare(
      "SELECT payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'nope'"
    ).bind().first()) as { payload_json: string } | null;
    expect(JSON.parse(rejected?.payload_json ?? '{}')).toEqual({ reason: 'project not found' });
    const missingAudit = (await db.prepare(
      "SELECT payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'clear'"
    ).bind().first()) as { payload_json: string } | null;
    expect(JSON.parse(missingAudit?.payload_json ?? '{}')).toEqual({ reason: 'project required' });
  });

  it('POST /api/v1/storage/clear returns 409 and deletes nothing when two owned projects share the name', async () => {
    const { db, key, ownerId } = await setup();
    await createProject(db, ownerId, 'dup');
    const dup = await createProject(db, ownerId, 'dup');
    await insertUpload(db, 'shots/dup/a.png', dup.id, 'screenshot', 5000);
    const del = vi.fn().mockResolvedValue(undefined);
    const app = createApp();
    const env = appEnv(db, { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] });
    const res = await app.request('/api/v1/storage/clear', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key.key, 'content-type': 'application/json' },
      body: JSON.stringify({ project: 'dup' })
    }, env);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'duplicate project name' });
    expect(del).not.toHaveBeenCalled();
    const uploads = (await db.prepare('SELECT ref FROM uploads').bind().all()) as { results: Array<{ ref: string }> };
    expect(uploads.results.map((r) => r.ref)).toEqual(['shots/dup/a.png']);
    const rejected = (await db.prepare(
      "SELECT key_id, action, target, payload_json FROM management_audit WHERE action = 'storage.apply.rejected' AND target = 'dup'"
    ).bind().first()) as { key_id: string; action: string; target: string; payload_json: string } | null;
    expect(rejected).toMatchObject({ key_id: key.id, action: 'storage.apply.rejected', target: 'dup' });
    expect(JSON.parse(rejected?.payload_json ?? '{}')).toEqual({ reason: 'duplicate project name' });
  });

  it('rate limits the storage routes at 60/min per key with 429', async () => {
    const { db, key } = await setup();
    const env = appEnv(db, { API_V1_LIMITER: { limit: async () => ({ success: false }) } });
    const res = await createApp().request('/api/v1/storage', { headers: { authorization: 'Bearer ' + key.key } }, env);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate limited' });
  });
});

describe('GET /api/storage/top', () => {
  it('names each object by its project and live report, and leaves detached uploads unlinked', async () => {
    const { db, ownerId, project } = await setup();
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('s-analyzed', project.id, 't1', 'The checkout button does nothing when I click it', '{}', JSON.stringify({ title: 'Checkout button dead' }), now)
      .run();
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind('s-raw', project.id, 't1', 'x'.repeat(200), '{}', now)
      .run();
    await insertUpload(db, 'shots/app/a.png', project.id, 'shots', 9000);
    await insertUpload(db, 'replays/app/b.json', project.id, 'replays', 8000);
    await insertUpload(db, 'shots/app/gone.png', project.id, 'shots', 7000);
    await insertUpload(db, 'shots/app/free.png', project.id, 'shots', 6000);
    await db.prepare("UPDATE uploads SET submission_id = 's-analyzed' WHERE ref = 'shots/app/a.png'").run();
    await db.prepare("UPDATE uploads SET submission_id = 's-raw' WHERE ref = 'replays/app/b.json'").run();
    await db.prepare("UPDATE uploads SET submission_id = 'deleted-report' WHERE ref = 'shots/app/gone.png'").run();
    const auth = { api: { getSession: async () => ({ user: { id: ownerId, email: 'mst@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;

    const res = await dashboardRoutes(auth).request('/storage/top', {}, { DB: db } as unknown as Env);

    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<Record<string, unknown>>; orphanUploadHours: number };
    expect(body.orphanUploadHours).toBe(48);
    expect(body.items.map((item) => ({ ref: item.ref, project: item.project, projectName: item.projectName, submission_id: item.submission_id, title: item.title }))).toEqual([
      { ref: 'shots/app/a.png', project: project.id, projectName: 'app', submission_id: 's-analyzed', title: 'Checkout button dead' },
      { ref: 'replays/app/b.json', project: project.id, projectName: 'app', submission_id: 's-raw', title: 'x'.repeat(80) },
      { ref: 'shots/app/gone.png', project: project.id, projectName: 'app', submission_id: null, title: null },
      { ref: 'shots/app/free.png', project: project.id, projectName: 'app', submission_id: null, title: null }
    ]);
    expect(body.items.map((item) => item.kind)).toEqual(['shots', 'replays', 'shots', 'shots']);
    expect(body.items[0]).toMatchObject({ size: 9000 });
  });
});
