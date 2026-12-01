import { describe, expect, it } from 'vitest';
import { databaseBefore } from './migration-test-kit';

const MIGRATION = '0073_user_visits.sql';

describe(MIGRATION, () => {
  it('creates user_visits keyed by user with previous_at optional and last_at required', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    const now = '2026-10-17T00:00:00.000Z';
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'u1', 'u1@x.test', now, now).run();

    await migrate();

    await db.prepare('INSERT INTO user_visits (user_id, last_at) VALUES (?, ?)').bind('u1', now).run();
    expect(await db.prepare('SELECT user_id, previous_at, last_at FROM user_visits').all()).toMatchObject({ results: [{ user_id: 'u1', previous_at: null, last_at: now }] });
    await expect(db.prepare('INSERT INTO user_visits (user_id, last_at) VALUES (?, ?)').bind('u1', now).run()).rejects.toThrow();
    await expect(db.prepare('INSERT INTO user_visits (user_id) VALUES (?)').bind('u1').run()).rejects.toThrow();
  });

  it('refuses a visit for an unknown user and deletes visits with the user', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    const now = '2026-10-17T00:00:00.000Z';
    await migrate();
    await expect(db.prepare('INSERT INTO user_visits (user_id, last_at) VALUES (?, ?)').bind('ghost', now).run()).rejects.toThrow();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u2', 'u2', 'u2@x.test', now, now).run();
    await db.prepare('INSERT INTO user_visits (user_id, previous_at, last_at) VALUES (?, ?, ?)').bind('u2', now, now).run();
    await db.prepare('DELETE FROM user WHERE id = ?').bind('u2').run();
    const left = await db.prepare('SELECT COUNT(*) AS c FROM user_visits').first<{ c: number }>();
    expect(left?.c).toBe(0);
  });
});
