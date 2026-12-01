import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dashboardRoutes } from './dashboard';
import { ORPHAN_UPLOAD_HOURS, findOrphanedUploads } from './db/storage';
import { createTestBindings, seedUser } from './test-env';
import type { TestBindings } from './test-env';
import type { Env } from './types';

const HOUR_MS = 60 * 60 * 1000;

let bindings: TestBindings;
let env: Env;
let ownerId: string;
let auth: never;

async function addUpload(ref: string, ageMs: number, submissionId: string | null = null): Promise<void> {
  await bindings.DB.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(ref, 'p1', ref.startsWith('replays/') ? 'replays' : 'shots', 3, submissionId, new Date(Date.now() - ageMs).toISOString())
    .run();
  await bindings.SCREENSHOTS.put(ref, new Uint8Array([1, 2, 3]));
}

async function cleanup(): Promise<{ status: number; removed: number }> {
  const res = await dashboardRoutes(auth).request('/storage/cleanup', { method: 'POST' }, env);
  return { status: res.status, removed: ((await res.json()) as { removed: number }).removed };
}

async function remaining(): Promise<string[]> {
  const rows = await bindings.DB.prepare('SELECT ref FROM uploads ORDER BY ref').all<{ ref: string }>();
  return rows.results.map((row) => row.ref);
}

beforeEach(async () => {
  bindings = await createTestBindings();
  ownerId = await seedUser(bindings.DB, `owner-${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
  await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'Demo', new Date().toISOString()).run();
  await bindings.DB.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('kept', 'p1', 'ck', 'feedback', '{}', new Date().toISOString()).run();
  env = { ...bindings } as unknown as Env;
  auth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: ownerId, email: 'owner@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
});

describe('orphan upload cleanup', () => {
  it('uses the same 48 hour window as the nightly sweep', () => {
    expect(ORPHAN_UPLOAD_HOURS).toBe(48);
  });

  it('keeps an unlinked upload that is one minute old, because its report may still be on the way', async () => {
    await addUpload('shots/p1/fresh.png', 60_000);

    const cutoff = new Date(Date.now() - ORPHAN_UPLOAD_HOURS * HOUR_MS).toISOString();
    expect(await findOrphanedUploads(bindings.DB, ownerId, cutoff)).toEqual([]);
    expect(await cleanup()).toEqual({ status: 200, removed: 0 });

    expect(await remaining()).toEqual(['shots/p1/fresh.png']);
    expect(await bindings.SCREENSHOTS.head('shots/p1/fresh.png')).not.toBeNull();
  });

  it('removes an unlinked upload that is 49 hours old and keeps the one linked to a report', async () => {
    await addUpload('shots/p1/stale.png', 49 * HOUR_MS);
    await addUpload('shots/p1/linked.png', 49 * HOUR_MS, 'kept');

    const cutoff = new Date(Date.now() - ORPHAN_UPLOAD_HOURS * HOUR_MS).toISOString();
    expect(await findOrphanedUploads(bindings.DB, ownerId, cutoff)).toEqual([{ ref: 'shots/p1/stale.png' }]);
    expect(await cleanup()).toEqual({ status: 200, removed: 1 });

    expect(await remaining()).toEqual(['shots/p1/linked.png']);
    expect(await bindings.SCREENSHOTS.head('shots/p1/stale.png')).toBeNull();
    expect(await bindings.SCREENSHOTS.head('shots/p1/linked.png')).not.toBeNull();
  });

  it('removes an upload whose report is gone at any age', async () => {
    await addUpload('replays/p1/dangling.json', 60_000, 'deleted-report');

    const cutoff = new Date(Date.now() - ORPHAN_UPLOAD_HOURS * HOUR_MS).toISOString();
    expect(await findOrphanedUploads(bindings.DB, ownerId, cutoff)).toEqual([{ ref: 'replays/p1/dangling.json' }]);
    expect(await cleanup()).toEqual({ status: 200, removed: 1 });

    expect(await remaining()).toEqual([]);
    expect(await bindings.SCREENSHOTS.head('replays/p1/dangling.json')).toBeNull();
  });

  it('only looks at the caller own projects', async () => {
    const stranger = await seedUser(bindings.DB, `stranger-${crypto.randomUUID()}@x.test`, 'password123', 'Stranger');
    await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p2', stranger, 'Theirs', new Date().toISOString()).run();
    await bindings.DB.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind('shots/p2/old.png', 'p2', 'shots', 3, null, new Date(Date.now() - 72 * HOUR_MS).toISOString())
      .run();

    const cutoff = new Date(Date.now() - ORPHAN_UPLOAD_HOURS * HOUR_MS).toISOString();
    expect(await findOrphanedUploads(bindings.DB, ownerId, cutoff)).toEqual([]);
  });
});

describe('deleting one stored object', () => {
  async function deleteObject(ref: string): Promise<{ status: number; body: { ok?: boolean; error?: string } }> {
    const res = await dashboardRoutes(auth).request(`/storage/objects/${encodeURIComponent(ref)}`, { method: 'DELETE' }, env);
    return { status: res.status, body: (await res.json()) as { ok?: boolean; error?: string } };
  }

  it('refuses an unattached upload that is one minute old, because the report it belongs to may still be on the way', async () => {
    await addUpload('shots/p1/fresh.png', 60_000);

    const { status, body } = await deleteObject('shots/p1/fresh.png');

    expect(status).toBe(409);
    expect(body.error).toBe('This file is not attached to a report yet and may belong to one that is still being sent. It is removed automatically once it is 48 hours old.');
    expect(await remaining()).toEqual(['shots/p1/fresh.png']);
    expect(await bindings.SCREENSHOTS.head('shots/p1/fresh.png')).not.toBeNull();
  });

  it('deletes an unattached upload once it is older than the sweep window', async () => {
    await addUpload('shots/p1/stale.png', 49 * HOUR_MS);

    expect(await deleteObject('shots/p1/stale.png')).toEqual({ status: 200, body: { ok: true } });

    expect(await remaining()).toEqual([]);
    expect(await bindings.SCREENSHOTS.head('shots/p1/stale.png')).toBeNull();
  });

  it('deletes a young upload that is attached to a report and keeps the report', async () => {
    await addUpload('shots/p1/linked.png', 60_000, 'kept');

    expect(await deleteObject('shots/p1/linked.png')).toEqual({ status: 200, body: { ok: true } });

    expect(await remaining()).toEqual([]);
    expect(await bindings.DB.prepare('SELECT COUNT(*) AS total FROM submissions WHERE id = ?').bind('kept').first<{ total: number }>()).toEqual({ total: 1 });
  });

  it('deletes a young upload whose report is gone', async () => {
    await addUpload('replays/p1/dangling.json', 60_000, 'deleted-report');

    expect(await deleteObject('replays/p1/dangling.json')).toEqual({ status: 200, body: { ok: true } });

    expect(await remaining()).toEqual([]);
  });
});
