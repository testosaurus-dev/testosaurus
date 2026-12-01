import { describe, expect, it } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { applyConfigDocument, isEmptyDiff, readConfigDocument } from './db/management-config';
import type { ConfigDocument } from './db/management-config';
import { createProject } from './db/projects';
import { listTokens } from './db/tokens';
import type { Env } from './types';

const envOf = (db: Awaited<ReturnType<typeof createTestD1>>): Env => ({ DB: db }) as unknown as Env;

async function setup() {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'fmc@x.test', 'password123', 'FMC');
  return { db, ownerId };
}

const apply = (db: Awaited<ReturnType<typeof createTestD1>>, ownerId: string, projects: unknown[]) =>
  applyConfigDocument(envOf(db), ownerId, { version: 1, projects } as unknown as ConfigDocument, null);

const switches = async (db: Awaited<ReturnType<typeof createTestD1>>, id: string) =>
  db.prepare('SELECT merge_detection AS d, mark_shipped_on_merge AS m FROM projects WHERE id = ?').bind(id).first<{ d: number; m: number }>();

const setSwitches = (db: Awaited<ReturnType<typeof createTestD1>>, id: string, d: number, m: number) =>
  db.prepare('UPDATE projects SET merge_detection = ?, mark_shipped_on_merge = ? WHERE id = ?').bind(d, m, id).run();

describe('fixMerges in the config document', () => {
  it('C1 reads the defaults and the stored values for every project', async () => {
    const { db, ownerId } = await setup();
    const a = await createProject(db, ownerId, 'a');
    const b = await createProject(db, ownerId, 'b');
    await setSwitches(db, b.id, 0, 0);
    const document = await readConfigDocument(db, ownerId);
    expect(document.projects?.find((p) => p.id === a.id)?.fixMerges).toEqual({ detect: true, markShipped: false });
    expect(document.projects?.find((p) => p.id === b.id)?.fixMerges).toEqual({ detect: false, markShipped: false });
  });

  it('C2 round trips and sets markShipped once', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const document = await readConfigDocument(db, ownerId);
    expect(isEmptyDiff(await applyConfigDocument(envOf(db), ownerId, document, null))).toBe(true);
    const diff = await apply(db, ownerId, [{ id: project.id, name: 'app', fixMerges: { markShipped: true } }]);
    expect(diff.changed.projects[0].changed).toEqual(['fixMerges.markShipped']);
    expect(await switches(db, project.id)).toEqual({ d: 1, m: 1 });
    expect(isEmptyDiff(await apply(db, ownerId, [{ id: project.id, name: 'app', fixMerges: { markShipped: true } }]))).toBe(true);
  });

  it('C3 omission keeps stored values and a single member changes only itself', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    await setSwitches(db, project.id, 1, 1);
    expect(isEmptyDiff(await apply(db, ownerId, [{ id: project.id, name: 'app' }]))).toBe(true);
    expect(await switches(db, project.id)).toEqual({ d: 1, m: 1 });
    await setSwitches(db, project.id, 1, 0);
    const diff = await apply(db, ownerId, [{ id: project.id, name: 'app', fixMerges: { detect: false } }]);
    expect(diff.changed.projects[0].changed).toEqual(['fixMerges.detect']);
    expect(await switches(db, project.id)).toEqual({ d: 0, m: 0 });
  });

  it('C4 refusals give the exact message and write nothing', async () => {
    const { db, ownerId } = await setup();
    const project = await createProject(db, ownerId, 'app');
    const other = await createProject(db, ownerId, 'other');
    const cases: Array<[unknown, string, number, number]> = [
      [null, 'fixMerges must be an object', 1, 0],
      [[], 'fixMerges must be an object', 1, 0],
      [{ detect: 'yes' }, 'fixMerges.detect must be a boolean', 1, 0],
      [{ markShipped: 1 }, 'fixMerges.markShipped must be a boolean', 1, 0],
      [{ ship: true }, 'unknown fixMerges field: ship', 1, 0],
      [{ detect: false, markShipped: true }, 'fixMerges.markShipped needs fixMerges.detect', 1, 0],
      [{ detect: false }, 'fixMerges.markShipped needs fixMerges.detect', 1, 1]
    ];
    for (const [fixMerges, message, d, m] of cases) {
      await setSwitches(db, project.id, d, m);
      const before = (await listTokens(db, other.id, ownerId)).length;
      await db.prepare("DELETE FROM management_audit WHERE action = 'apply.rejected'").run();
      await expect(apply(db, ownerId, [
        { id: other.id, name: 'other', tokens: [{ name: 'new' }] },
        { id: project.id, name: 'app', fixMerges }
      ])).rejects.toMatchObject({ code: 422, message });
      expect(await switches(db, project.id)).toEqual({ d, m });
      expect((await listTokens(db, other.id, ownerId)).length).toBe(before);
      const audit = await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'apply.rejected'").first<{ payload_json: string }>();
      expect(JSON.parse(audit!.payload_json)).toEqual({ reason: message });
    }
  });

  it('C5 create applies the posted pair and a refused pair creates nothing', async () => {
    const { db, ownerId } = await setup();
    await apply(db, ownerId, [{ name: 'fresh', create: true, fixMerges: { detect: true, markShipped: true } }]);
    const row = await db.prepare("SELECT id FROM projects WHERE name = 'fresh'").first<{ id: string }>();
    expect(await switches(db, row!.id)).toEqual({ d: 1, m: 1 });
    await expect(apply(db, ownerId, [{ name: 'bad', create: true, fixMerges: { detect: false, markShipped: true } }]))
      .rejects.toMatchObject({ code: 422, message: 'fixMerges.markShipped needs fixMerges.detect' });
    expect(await db.prepare("SELECT id FROM projects WHERE name = 'bad'").first()).toBeNull();
  });

  it('C6 a row inserted without the two columns reads as the defaults', async () => {
    const { db, ownerId } = await setup();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('legacy', ownerId, 'legacy', new Date().toISOString()).run();
    const document = await readConfigDocument(db, ownerId);
    expect(document.projects?.[0].fixMerges).toEqual({ detect: true, markShipped: false });
  });
});
