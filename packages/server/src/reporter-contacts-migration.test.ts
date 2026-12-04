import { describe, expect, it } from 'vitest';
import { databaseBefore } from './migration-test-kit';

const MIGRATION = '0081_reporter_contacts.sql';
const NOW = '2026-12-04T00:00:00.000Z';

async function seedOwnerAndProject(db: Awaited<ReturnType<typeof databaseBefore>>['db']): Promise<void> {
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'u1', 'u1@x.test', NOW, NOW).run();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', 'u1', 'Demo', NOW).run();
}

async function seedContact(db: Awaited<ReturnType<typeof databaseBefore>>['db'], submissionId: string): Promise<void> {
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(submissionId, 'p1', 'tok', 'raw', '{}', NOW).run();
  await db.prepare('INSERT INTO reporter_contacts (id, submission_id, project_id, email, email_hash, consent_version, consented_at, stop_token_hash) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .bind(`c-${submissionId}`, submissionId, 'p1', 'r@x.test', 'hash', NOW, `stop-${submissionId}`)
    .run();
  await db.prepare("INSERT INTO reporter_messages (id, batch_id, contact_id, project_id, kind, delivered, created_at) VALUES (?, 'b1', ?, 'p1', 'ack', 1, ?)")
    .bind(`m-${submissionId}`, `c-${submissionId}`, NOW)
    .run();
}

async function count(db: Awaited<ReturnType<typeof databaseBefore>>['db'], table: string): Promise<number> {
  return Number((await db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).first<{ c: number }>())?.c);
}

describe(MIGRATION, () => {
  it('keeps existing projects valid with reporter emails off and the owner alert on', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    await seedOwnerAndProject(db);
    await migrate();
    expect(await db.prepare('SELECT notify_every_report, reporter_contact_enabled, reporter_privacy_url, reporter_fixed_notice FROM projects WHERE id = ?').bind('p1').first())
      .toEqual({ notify_every_report: 1, reporter_contact_enabled: 0, reporter_privacy_url: null, reporter_fixed_notice: 1 });
  });

  it('allows one contact per report and only the three message kinds', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    await seedOwnerAndProject(db);
    await migrate();
    await seedContact(db, 's1');
    await expect(db.prepare('INSERT INTO reporter_contacts (id, submission_id, project_id, email, email_hash, consent_version, consented_at, stop_token_hash) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
      .bind('c-again', 's1', 'p1', 'r@x.test', 'hash', NOW, 'stop-other').run()).rejects.toThrow();
    await expect(db.prepare("INSERT INTO reporter_messages (id, batch_id, contact_id, project_id, kind, created_at) VALUES ('m2', 'b2', 'c-s1', 'p1', 'spam', ?)").bind(NOW).run()).rejects.toThrow();
  });

  it('removes contacts and messages when the report is deleted', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    await seedOwnerAndProject(db);
    await migrate();
    await seedContact(db, 's1');
    await db.prepare('DELETE FROM submissions WHERE id = ?').bind('s1').run();
    expect(await count(db, 'reporter_contacts')).toBe(0);
    expect(await count(db, 'reporter_messages')).toBe(0);
  });

  it('removes contacts and messages when the app is deleted', async () => {
    const { db, migrate } = await databaseBefore(MIGRATION);
    await seedOwnerAndProject(db);
    await migrate();
    await seedContact(db, 's1');
    await db.prepare('DELETE FROM projects WHERE id = ?').bind('p1').run();
    expect(await count(db, 'reporter_contacts')).toBe(0);
    expect(await count(db, 'reporter_messages')).toBe(0);
  });
});
