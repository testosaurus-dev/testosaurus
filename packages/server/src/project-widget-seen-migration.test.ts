import { describe, expect, it } from 'vitest';
import { databaseBefore } from './migration-test-kit';

const MIGRATION = '0074_project_widget_seen.sql';

describe(MIGRATION, () => {
  it('adds two nullable columns to projects and keeps every app', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    const now = '2026-10-17T00:00:00.000Z';
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'u1', 'u1@x.test', now, now).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', 'u1', 'App', now).run();

    await migrate();

    expect(await db.prepare('SELECT id, widget_first_seen_at, widget_first_seen_host FROM projects').all()).toMatchObject({ results: [{ id: 'p1', widget_first_seen_at: null, widget_first_seen_host: null }] });
    await db.prepare('UPDATE projects SET widget_first_seen_at = ?, widget_first_seen_host = ? WHERE id = ?').bind(now, 'localhost:5173', 'p1').run();
    expect(await db.prepare('SELECT widget_first_seen_at AS at, widget_first_seen_host AS host FROM projects').first()).toEqual({ at: now, host: 'localhost:5173' });
  });
});
