import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-members';
import { sampleAllWorkspaces } from './sampling';

const NOW = new Date('2026-09-04T03:00:00.000Z');
const DAY = '2026-09-04';

async function addProject(db: D1Database, ownerId: string, id: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, ownerId, `proj-${id}`, NOW.toISOString())
    .run();
}

async function addUpload(db: D1Database, projectId: string, ref: string, size: number): Promise<void> {
  await db.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, 'screenshot', ?, NULL, ?)")
    .bind(ref, projectId, size, NOW.toISOString())
    .run();
}

async function addMember(db: D1Database, ownerId: string, email: string, status: string): Promise<void> {
  await db.prepare("INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at) VALUES (?, ?, ?, 'member', ?, ?)")
    .bind(crypto.randomUUID(), ownerId, email, status, NOW.toISOString())
    .run();
}

async function sampleOf(db: D1Database, ownerId: string, resource: string): Promise<string | null> {
  const row = (await db.prepare('SELECT units FROM resource_samples WHERE owner_id = ? AND resource = ? AND day = ?')
    .bind(ownerId, resource, DAY)
    .first()) as { units?: unknown } | null;
  return row === null ? null : String(row.units);
}

describe('sampleAllWorkspaces', () => {
  it('samples storage bytes per owner and seats for every user with the owner counted', async () => {
    const db = await createTestD1();
    const ownerA = await seedUser(db, 'sample-a@x.test', 'password123', 'A');
    const ownerB = await seedUser(db, 'sample-b@x.test', 'password123', 'B');
    await addProject(db, ownerA, 'p1');
    await addUpload(db, 'p1', 'ref-1', 100);
    await addUpload(db, 'p1', 'ref-2', 200);
    await addProject(db, ownerB, 'p2');
    await addUpload(db, 'p2', 'ref-3', 50);
    await addMember(db, ownerA, 'mate-a@x.test', 'active');
    await addMember(db, ownerA, 'pending-a@x.test', 'removed');

    const written = await sampleAllWorkspaces(db, NOW);

    expect(written).toBe(4);
    expect(await sampleOf(db, ownerA, 'storage')).toBe('300');
    expect(await sampleOf(db, ownerB, 'storage')).toBe('50');
    expect(await sampleOf(db, ownerA, 'seats')).toBe('2');
    expect(await sampleOf(db, ownerB, 'seats')).toBe('1');
  });

  it('is idempotent per day and overwrites stale values', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'sample-idem@x.test', 'password123', 'I');
    await addProject(db, owner, 'p9');
    await addUpload(db, 'p9', 'ref-9', 40);

    expect(await sampleAllWorkspaces(db, NOW)).toBe(2);
    await addUpload(db, 'p9', 'ref-10', 60);
    expect(await sampleAllWorkspaces(db, NOW)).toBe(2);

    expect(await sampleOf(db, owner, 'storage')).toBe('100');
    expect(await sampleOf(db, owner, 'seats')).toBe('1');
    const rows = (await db.prepare('SELECT COUNT(*) AS total FROM resource_samples WHERE day = ?').bind(DAY).first()) as { total?: unknown };
    expect(Number(rows.total)).toBe(2);
  });

  it('bills only active members and never pending, expired or removed invitations', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'sample-invited@x.test', 'password123', 'I');
    await addMember(db, owner, 'active-1@x.test', 'active');
    await addMember(db, owner, 'active-2@x.test', 'active');
    await addMember(db, owner, 'pending-1@x.test', 'invited');
    await addMember(db, owner, 'pending-2@x.test', 'invited');
    await addMember(db, owner, 'gone@x.test', 'removed');

    await sampleAllWorkspaces(db, NOW);

    expect(await sampleOf(db, owner, 'seats')).toBe('3');
  });
});
