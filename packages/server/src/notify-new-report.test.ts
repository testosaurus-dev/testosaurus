import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceNewReport, deliverFailedAnalysisWebhooks, sendHighSeverityAlert } from './notify';
import { countRows, insertIssue, insertReport, reporterFixture } from './reporter-test-kit';
import type { ReporterFixture } from './reporter-test-kit';

afterEach(() => vi.restoreAllMocks());

const analysed = { title: 'Checkout down', category: 'bug' as const, severity: 'high' as const, summary: 'Nothing happens', steps: [] };

async function withReport(options: { notifyEveryReport?: number; email?: string } = {}): Promise<ReporterFixture> {
  const f = await reporterFixture();
  if (options.notifyEveryReport !== undefined) await f.db.prepare('UPDATE projects SET notify_every_report = ?').bind(options.notifyEveryReport).run();
  await insertReport(f, 's1', { email: options.email });
  return f;
}

describe('announceNewReport owner email', () => {
  it('sends the analysed report to the owner with severity, category and a console link', async () => {
    const f = await withReport();
    await announceNewReport(f.env, 's1', null, analysed);
    expect(f.env.sent).toHaveLength(1);
    const mail = f.env.sent[0];
    expect(mail.to).toBe(f.ownerEmail);
    expect(mail.from).toEqual({ email: 'reports@testosaurus.dev', name: 'Testosaurus reports' });
    expect(mail.subject).toBe('[high] New report on Acme Shop: Checkout down');
    expect(mail.text).toContain('Acme Shop got a new report.');
    expect(mail.text).toContain('Severity: high · bug');
    expect(mail.text).toContain('It broke');
    expect(mail.text).not.toContain('Reported');
    expect(mail.text).not.toContain('The reporter asked to hear back');
    expect(mail.html).toContain('Open in Testosaurus');
    expect(mail.html).toContain(`id=s1`);
    expect(mail.text).toContain('You get this because “Email me about every new report” is on for Acme Shop. Turn it off in settings → alerts.');
    expect(mail.text).toContain('Testosaurus alerts never ask for passwords, payments or downloads.');
    expect(mail.headers?.['List-Unsubscribe']).toMatch(/section=alerts>$/);
  });

  it('prefixes critical reports and leaves other severities bare', async () => {
    const f = await withReport();
    await announceNewReport(f.env, 's1', null, { ...analysed, severity: 'critical' });
    expect(f.env.sent[0].subject).toBe('[critical] New report on Acme Shop: Checkout down');
    const g = await withReport();
    await announceNewReport(g.env, 's1', null, { ...analysed, severity: 'low' });
    expect(g.env.sent[0].subject).toBe('New report on Acme Shop: Checkout down');
  });

  it('uses the first 60 defanged characters of the text when there is no analysis, and no severity line', async () => {
    const f = await reporterFixture();
    await insertReport(f, 's1');
    await f.db.prepare("UPDATE submissions SET raw = ? WHERE id = 's1'").bind(`See https://evil.example.com/x now ${'a'.repeat(200)}`).run();
    await announceNewReport(f.env, 's1', null, null);
    const mail = f.env.sent[0];
    expect(mail.subject.startsWith('New report on Acme Shop: See hxxps://evil[.]example[.]com')).toBe(true);
    expect([...mail.subject.replace('New report on Acme Shop: ', '')].length).toBeLessThanOrEqual(60);
    expect(mail.text).not.toContain('Severity:');
    expect(mail.text).not.toContain('https://evil.example.com');
  });

  it('keeps the excerpt on one line of at most 500 characters', async () => {
    const f = await reporterFixture();
    await insertReport(f, 's1');
    await f.db.prepare("UPDATE submissions SET raw = ? WHERE id = 's1'").bind(`line one\nline two ${'b'.repeat(900)}`).run();
    await announceNewReport(f.env, 's1', null, null);
    const excerpt = f.env.sent[0].text.split('\n').find((line) => line.startsWith('line one'))!;
    expect(excerpt).toContain('line one line two');
    expect([...excerpt].length).toBeLessThanOrEqual(500);
  });

  it('says how many times an issue was reported only when more than once', async () => {
    const f = await reporterFixture();
    await insertIssue(f, 'issue1');
    await insertReport(f, 's1', { issueId: 'issue1' });
    await insertReport(f, 's2', { issueId: 'issue1' });
    await announceNewReport(f.env, 's2', 'issue1', analysed);
    expect(f.env.sent[0].text).toContain('Reported 2 times');
  });

  it('tells the owner when the reporter asked to hear back', async () => {
    const f = await withReport({ email: 'rep@person.test' });
    await announceNewReport(f.env, 's1', null, analysed);
    expect(f.env.sent[0].text).toContain('The reporter asked to hear back. Reply from the console.');
    expect(f.env.sent[0].text).not.toContain('rep@person.test');
    expect(f.env.sent[0].html).not.toContain('rep@person.test');
  });

  it('sends once per report even when announced again', async () => {
    const f = await withReport();
    await announceNewReport(f.env, 's1', null, analysed);
    await announceNewReport(f.env, 's1', null, analysed);
    expect(f.env.sent).toHaveLength(1);
  });

  it('sends nothing when the toggle is off or the owner address is not verified', async () => {
    const off = await withReport({ notifyEveryReport: 0 });
    await announceNewReport(off.env, 's1', null, analysed);
    expect(off.env.sent).toHaveLength(0);
    const unverified = await withReport();
    await unverified.db.prepare('UPDATE user SET emailVerified = 0').run();
    await announceNewReport(unverified.env, 's1', null, analysed);
    expect(unverified.env.sent).toHaveLength(0);
  });

  it('replaces the 21st email in an hour with one overflow email and then stays quiet', async () => {
    const f = await reporterFixture();
    for (let i = 0; i < 23; i += 1) await insertReport(f, `s${i}`);
    for (let i = 0; i < 23; i += 1) await announceNewReport(f.env, `s${i}`, null, analysed);
    expect(f.env.sent).toHaveLength(21);
    expect(f.env.sent.slice(0, 20).every((mail) => mail.subject.startsWith('[high] New report on'))).toBe(true);
    expect(f.env.sent[20].subject).toBe('More reports are arriving on Acme Shop');
    expect(f.env.sent[20].text).toContain('More than 20 reports arrived in the last hour. Open the console to see them all.');
  });

  it('goes out for a report whose analysis failed', async () => {
    const f = await withReport();
    await deliverFailedAnalysisWebhooks(f.env, { id: 's1' }, null, false);
    expect(f.env.sent).toHaveLength(1);
    expect(f.env.sent[0].subject).toBe('New report on Acme Shop: It broke');
  });

  it('is skipped for a re-analysis', async () => {
    const f = await withReport();
    await deliverFailedAnalysisWebhooks(f.env, { id: 's1', reason: 'refresh' }, null, false);
    expect(f.env.sent).toHaveLength(0);
  });
});

describe('critical alerts while every-report is on', () => {
  const critical = { ...analysed, severity: 'critical' as const };

  it('are carried by the every-report email, with no second email', async () => {
    const f = await withReport({ notifyEveryReport: 1 });
    await announceNewReport(f.env, 's1', null, critical, true);
    expect(f.env.sent).toHaveLength(1);
    expect(f.env.sent[0].subject).toBe('[critical] New report on Acme Shop: Checkout down');
  });

  it('still reach the owner past the every-report cap', async () => {
    const f = await reporterFixture();
    for (let i = 0; i < 21; i += 1) await insertReport(f, `s${i}`);
    for (let i = 0; i < 21; i += 1) await announceNewReport(f.env, `s${i}`, null, critical, true);
    const subjects = f.env.sent.map((mail) => mail.subject);
    expect(subjects.filter((subject) => subject.startsWith('[critical] New report on'))).toHaveLength(20);
    expect(subjects).toContain('More reports are arriving on Acme Shop');
    expect(subjects).toContain('[Critical] Acme Shop: Checkout down');
  });

  it('are not repeated past the cap when the severity did not warrant an alert', async () => {
    const f = await reporterFixture();
    for (let i = 0; i < 21; i += 1) await insertReport(f, `s${i}`);
    for (let i = 0; i < 21; i += 1) await announceNewReport(f.env, `s${i}`, null, critical, false);
    expect(f.env.sent.map((mail) => mail.subject)).not.toContain('[Critical] Acme Shop: Checkout down');
  });

  it('are sent on their own when a re-analysis raises the severity', async () => {
    const f = await withReport({ notifyEveryReport: 1 });
    expect(await sendHighSeverityAlert(f.env, 's1', critical, { standalone: true })).toBe(true);
    expect(f.env.sent[0].subject).toBe('[Critical] Acme Shop: Checkout down');
  });
});

describe('high severity email next to the every-report email', () => {
  it('sends nothing while every-report is on', async () => {
    const f = await withReport({ notifyEveryReport: 1 });
    expect(await sendHighSeverityAlert(f.env, 's1', analysed)).toBe(false);
    expect(f.env.sent).toHaveLength(0);
  });

  it('works as before when every-report is off', async () => {
    const f = await withReport({ notifyEveryReport: 0 });
    expect(await sendHighSeverityAlert(f.env, 's1', analysed)).toBe(true);
    expect(f.env.sent[0].subject).toBe('[High] Acme Shop: Checkout down');
    expect(await countRows(f.db, "SELECT COUNT(*) AS c FROM email_sends WHERE kind = 'new_report'")).toBe(0);
  });
});
