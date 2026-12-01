import { describe, expect, it } from 'vitest';
import { databaseBefore } from './migration-test-kit';

const MIGRATION = '0072_session_last_seen.sql';

describe(MIGRATION, () => {
  it('adds a nullable lastSeenAt to session and keeps every session', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    const now = '2026-10-17T00:00:00.000Z';
    const expires = '2026-10-24T00:00:00.000Z';
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'u1', 'u1@x.test', now, now).run();
    await db.prepare('INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)').bind('s1', expires, 't1', now, now, 'u1').run();

    await migrate();

    const kept = await db.prepare('SELECT id, lastSeenAt FROM session').all<{ id: string; lastSeenAt: string | null }>();
    expect(kept.results).toEqual([{ id: 's1', lastSeenAt: null }]);
    await db.prepare('UPDATE session SET lastSeenAt = ? WHERE id = ?').bind(now, 's1').run();
    await db.prepare('INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)').bind('s2', expires, 't2', now, now, 'u1').run();
    const rows = await db.prepare('SELECT id, lastSeenAt FROM session ORDER BY id').all<{ id: string; lastSeenAt: string | null }>();
    expect(rows.results).toEqual([{ id: 's1', lastSeenAt: now }, { id: 's2', lastSeenAt: null }]);
  });
});
