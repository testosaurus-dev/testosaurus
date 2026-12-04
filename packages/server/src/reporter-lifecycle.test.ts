import { afterEach, describe, expect, it, vi } from 'vitest';
import { eraseReporterContacts, sendReporterFixedNotices } from './reporter-lifecycle';
import { deleteIssueEvidence } from './db/issue-groups';
import { clearProjectEvidence } from './db/storage';
import { deleteProject } from './db/projects';
import { purgeExpiredData } from './retention';
import { countRows, insertIssue, insertReport, reporterFixture } from './reporter-test-kit';
import type { ReporterFixture } from './reporter-test-kit';

afterEach(() => vi.restoreAllMocks());

const MINUTE = 60_000;

async function setup(email = 'fix@person.test'): Promise<{ f: ReporterFixture; contactId: string }> {
  const f = await reporterFixture();
  await insertIssue(f, 'issue1');
  const contactId = (await insertReport(f, 's1', { email, issueId: 'issue1' }))!;
  return { f, contactId };
}

async function fixedSeenAt(f: ReporterFixture): Promise<string | null> {
  return (await f.db.prepare('SELECT fixed_seen_at FROM reporter_contacts').first<{ fixed_seen_at: string | null }>())?.fixed_seen_at ?? null;
}

describe('sendReporterFixedNotices', () => {
  it('notes a resolved issue first and sends after ten minutes', async () => {
    const { f } = await setup();
    await f.db.prepare("UPDATE issue_groups SET status = 'resolved' WHERE id = 'issue1'").run();
    const t0 = new Date('2026-12-04T10:00:00Z');
    expect(await sendReporterFixedNotices(f.env, t0)).toBe(0);
    expect(await fixedSeenAt(f)).toBe(t0.toISOString());
    expect(await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 9 * MINUTE))).toBe(0);
    expect(f.env.sent).toHaveLength(0);
    expect(await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 10 * MINUTE))).toBe(1);
    expect(f.env.sent).toHaveLength(1);
    expect(f.env.sent[0].subject).toBe('Fixed: the problem you reported to Acme Shop');
    expect(await countRows(f.db, "SELECT COUNT(*) AS c FROM reporter_messages WHERE kind = 'fixed' AND delivered = 1")).toBe(1);
  });

  it('never sends a second fixed email to the same contact', async () => {
    const { f } = await setup();
    await f.db.prepare("UPDATE issue_groups SET status = 'resolved' WHERE id = 'issue1'").run();
    const t0 = new Date('2026-12-04T10:00:00Z');
    await sendReporterFixedNotices(f.env, t0);
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 11 * MINUTE));
    await f.db.prepare("UPDATE issue_groups SET status = 'new' WHERE id = 'issue1'").run();
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 30 * MINUTE));
    await f.db.prepare("UPDATE issue_groups SET status = 'resolved' WHERE id = 'issue1'").run();
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 60 * MINUTE));
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 90 * MINUTE));
    expect(f.env.sent).toHaveLength(1);
  });

  it('clears the sighting when the issue is reopened first and sends nothing', async () => {
    const { f } = await setup();
    await f.db.prepare("UPDATE issue_groups SET status = 'resolved' WHERE id = 'issue1'").run();
    const t0 = new Date('2026-12-04T10:00:00Z');
    await sendReporterFixedNotices(f.env, t0);
    await f.db.prepare("UPDATE issue_groups SET status = 'new' WHERE id = 'issue1'").run();
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 5 * MINUTE));
    expect(await fixedSeenAt(f)).toBeNull();
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 20 * MINUTE));
    expect(f.env.sent).toHaveLength(0);
  });

  it('counts a shipped fix that the merge check recorded', async () => {
    const { f } = await setup();
    await f.db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, state, summary, created_at) VALUES ('fx', 'issue1', ?, ?, 'shipped', 'Merged', ?)").bind(f.ownerId, f.projectId, new Date().toISOString()).run();
    const t0 = new Date('2026-12-04T10:00:00Z');
    await sendReporterFixedNotices(f.env, t0);
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 10 * MINUTE));
    expect(f.env.sent).toHaveLength(1);
  });

  it('ignores a merely proposed fix', async () => {
    const { f } = await setup();
    await f.db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, state, summary, created_at) VALUES ('fx', 'issue1', ?, ?, 'proposed', 'PR open', ?)").bind(f.ownerId, f.projectId, new Date().toISOString()).run();
    const t0 = new Date('2026-12-04T10:00:00Z');
    await sendReporterFixedNotices(f.env, t0);
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 20 * MINUTE));
    expect(f.env.sent).toHaveLength(0);
  });

  it('follows an issue merged into a resolved root', async () => {
    const f = await reporterFixture();
    await insertIssue(f, 'root', { status: 'resolved' });
    await insertIssue(f, 'child', { mergedInto: 'root' });
    await insertReport(f, 's1', { email: 'child@person.test', issueId: 'child' });
    const t0 = new Date('2026-12-04T10:00:00Z');
    await sendReporterFixedNotices(f.env, t0);
    await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 10 * MINUTE));
    expect(f.env.sent.map((m) => m.to)).toEqual(['child@person.test']);
  });

  it('skips stopped contacts, apps with the notice off and apps with reporter emails off', async () => {
    const { f, contactId } = await setup();
    await f.db.prepare("UPDATE issue_groups SET status = 'resolved' WHERE id = 'issue1'").run();
    const t0 = new Date('2026-12-04T10:00:00Z');
    const run = async (): Promise<void> => {
      await sendReporterFixedNotices(f.env, t0);
      await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 15 * MINUTE));
    };
    await f.db.prepare('UPDATE reporter_contacts SET unsubscribed_at = ? WHERE id = ?').bind(t0.toISOString(), contactId).run();
    await run();
    await f.db.prepare('UPDATE reporter_contacts SET unsubscribed_at = NULL').run();
    await f.db.prepare('UPDATE projects SET reporter_fixed_notice = 0').run();
    await run();
    await f.db.prepare('UPDATE projects SET reporter_fixed_notice = 1, reporter_contact_enabled = 0').run();
    await run();
    expect(f.env.sent).toHaveLength(0);
  });

  it('sends at most fifty per run', async () => {
    const f = await reporterFixture();
    await insertIssue(f, 'issue1', { status: 'resolved' });
    for (let i = 0; i < 55; i += 1) await insertReport(f, `s${i}`, { email: `p${i}@person.test`, issueId: 'issue1' });
    const t0 = new Date('2026-12-04T10:00:00Z');
    await sendReporterFixedNotices(f.env, t0);
    expect(await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 10 * MINUTE))).toBe(50);
    expect(await sendReporterFixedNotices(f.env, new Date(t0.getTime() + 20 * MINUTE))).toBe(5);
    expect(f.env.sent).toHaveLength(55);
  });
});

describe('eraseReporterContacts', () => {
  const NOW = new Date('2026-12-04T00:00:00Z');
  const daysAgo = (days: number): string => new Date(NOW.getTime() - days * 86_400_000).toISOString();

  it('deletes stopped contacts, contacts fixed more than 30 days ago and contacts older than 180 days, with their messages', async () => {
    const f = await reporterFixture();
    for (const id of ['stopped', 'fixed-old', 'fixed-recent', 'consent-old', 'keep']) await insertReport(f, id, { email: `${id}@person.test` });
    await f.db.prepare('UPDATE reporter_contacts SET unsubscribed_at = ? WHERE id = ?').bind(daysAgo(0), 'contact-stopped').run();
    await f.db.prepare('UPDATE reporter_contacts SET fixed_sent_at = ?, consented_at = ? WHERE id = ?').bind(daysAgo(31), daysAgo(40), 'contact-fixed-old').run();
    await f.db.prepare('UPDATE reporter_contacts SET fixed_sent_at = ?, consented_at = ? WHERE id = ?').bind(daysAgo(29), daysAgo(40), 'contact-fixed-recent').run();
    await f.db.prepare('UPDATE reporter_contacts SET consented_at = ? WHERE id = ?').bind(daysAgo(181), 'contact-consent-old').run();
    await f.db.prepare('UPDATE reporter_contacts SET consented_at = ? WHERE id = ?').bind(daysAgo(179), 'contact-keep').run();
    await f.db.prepare('UPDATE reporter_contacts SET consented_at = ? WHERE id = ?').bind(daysAgo(10), 'contact-stopped').run();
    for (const id of ['stopped', 'keep']) {
      await f.db.prepare("INSERT INTO reporter_messages (id, batch_id, contact_id, project_id, kind, delivered, created_at) VALUES (?, 'b', ?, ?, 'ack', 1, ?)").bind(`m-${id}`, `contact-${id}`, f.projectId, daysAgo(1)).run();
    }
    expect(await eraseReporterContacts(f.env, NOW)).toBe(3);
    const left = await f.db.prepare('SELECT id FROM reporter_contacts ORDER BY id').all<{ id: string }>();
    expect(left.results.map((row) => row.id)).toEqual(['contact-fixed-recent', 'contact-keep']);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_messages')).toBe(1);
  });

  it('keeps the suppression list', async () => {
    const f = await reporterFixture();
    await f.db.prepare('INSERT INTO reporter_suppressions (email_hash, created_at) VALUES (?, ?)').bind('h', daysAgo(400)).run();
    await eraseReporterContacts(f.env, NOW);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_suppressions')).toBe(1);
  });
});

describe('cascades', () => {
  async function withMessages(f: ReporterFixture): Promise<void> {
    await insertReport(f, 's1', { email: 'one@person.test' });
    await f.db.prepare("INSERT INTO reporter_messages (id, batch_id, contact_id, project_id, kind, delivered, created_at) VALUES ('m1', 'b', 'contact-s1', ?, 'ack', 1, ?)").bind(f.projectId, new Date().toISOString()).run();
  }

  async function remaining(f: ReporterFixture): Promise<number> {
    return (await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')) + (await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_messages'));
  }

  it('deleting a report removes its contact and messages', async () => {
    const f = await reporterFixture();
    await withMessages(f);
    await deleteIssueEvidence(f.db, { projectId: f.projectId, ownerId: f.ownerId, submissionIds: ['s1'] });
    expect(await remaining(f)).toBe(0);
  });

  it('purging a project’s reports removes them', async () => {
    const f = await reporterFixture();
    await withMessages(f);
    await clearProjectEvidence(f.db, f.env.SCREENSHOTS as never, f.ownerId, f.projectId);
    expect(await remaining(f)).toBe(0);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM projects WHERE id = ?', f.projectId)).toBe(1);
  });

  it('deleting the project removes them', async () => {
    const f = await reporterFixture();
    await withMessages(f);
    expect(await deleteProject(f.db, f.projectId, f.ownerId)).toBe(true);
    expect(await remaining(f)).toBe(0);
  });

  it('deleting the account removes them', async () => {
    const f = await reporterFixture();
    await withMessages(f);
    const { deleteUserAccount } = await import('./account');
    await deleteUserAccount(f.env, f.ownerId);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM user WHERE id = ?', f.ownerId)).toBe(0);
    expect(await remaining(f)).toBe(0);
  });

  it('the retention purge removes them', async () => {
    const f = await reporterFixture();
    await withMessages(f);
    await purgeExpiredData(f.db, f.env.SCREENSHOTS as never, f.env, new Date(Date.now() + 400 * 86_400_000));
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM submissions')).toBe(0);
    expect(await remaining(f)).toBe(0);
  });
});
