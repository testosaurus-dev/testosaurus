import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import { reporterEmailHash } from './reporter-contacts';
import { AUTH_SECRET, REPORTER_EMAIL, countRows, reporterFixture, reporterPayload, submitReport } from './reporter-test-kit';

afterEach(() => vi.restoreAllMocks());

describe('POST /api/submit with a reporter', () => {
  it('stores one contact and sends one acknowledgement', async () => {
    const f = await reporterFixture();
    const res = await submitReport(f, { reporter: reporterPayload() });
    expect(res.status).toBe(201);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(1);
    expect(f.env.sent).toHaveLength(1);
    expect(f.env.sent[0]).toMatchObject({ to: REPORTER_EMAIL, subject: 'We got your report for Acme Shop' });
    expect(f.env.sent[0].from).toEqual({ email: 'reports@testosaurus.dev', name: 'Acme Shop via Testosaurus' });
    const contact = await f.db.prepare('SELECT ack_sent_at, ack_skipped, email_hash, stop_token_hash FROM reporter_contacts').first<Record<string, string | null>>();
    expect(contact?.ack_sent_at).not.toBeNull();
    expect(contact?.ack_skipped).toBeNull();
    expect(contact?.email_hash).toBe(await reporterEmailHash(AUTH_SECRET, REPORTER_EMAIL));
    expect(contact?.stop_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await countRows(f.db, "SELECT COUNT(*) AS c FROM reporter_messages WHERE kind = 'ack' AND delivered = 1")).toBe(1);
  });

  it('puts no reporter-supplied text in the acknowledgement and links the stop page', async () => {
    const f = await reporterFixture();
    await submitReport(f, { raw: 'My secret complaint about mallory@evil.test', reporter: reporterPayload() });
    const mail = f.env.sent[0];
    expect(mail.text).not.toContain('complaint');
    expect(mail.html).not.toContain('complaint');
    expect(mail.headers?.['List-Unsubscribe']).toMatch(/^<https:\/\/testosaurus\.dev\/reporter\/stop\?t=[A-Za-z0-9_-]+>$/);
    expect(mail.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(mail.text).toContain(`Stop emails about this report: ${mail.headers?.['List-Unsubscribe']?.slice(1, -1)}`);
    expect(mail.text).toContain('Please don’t reply to this email.');
    expect(mail.replyTo).toBeUndefined();
  });

  it('sends nothing new for a resend with the same clientSubmissionId', async () => {
    const f = await reporterFixture();
    const clientSubmissionId = crypto.randomUUID();
    const first = await submitReport(f, { clientSubmissionId, reporter: reporterPayload() });
    const second = await submitReport(f, { clientSubmissionId, reporter: reporterPayload() });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(1);
    expect(f.env.sent).toHaveLength(1);
  });

  it('drops the field on an app with reporter emails off and logs it', async () => {
    const f = await reporterFixture({ enabled: false });
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await submitReport(f, { reporter: reporterPayload() });
    expect(res.status).toBe(201);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(0);
    expect(f.env.sent).toHaveLength(0);
    const lines = logs.mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes('reporter.dropped_disabled'))).toBe(true);
    expect(lines.join('\n')).not.toContain(REPORTER_EMAIL);
  });

  it('stores nothing for a suppressed address and never logs it', async () => {
    const f = await reporterFixture();
    await f.db.prepare('INSERT INTO reporter_suppressions (email_hash, created_at) VALUES (?, ?)').bind(await reporterEmailHash(AUTH_SECRET, REPORTER_EMAIL), new Date().toISOString()).run();
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await submitReport(f, { reporter: reporterPayload('Reporter@Person.test') });
    expect(res.status).toBe(201);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(0);
    expect(f.env.sent).toHaveLength(0);
    const lines = logs.mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes('reporter.suppressed'))).toBe(true);
    expect(lines.join('\n').toLowerCase()).not.toContain('person.test');
  });

  it('answers identically whether the contact was stored, dropped or suppressed', async () => {
    const stored = await reporterFixture();
    const dropped = await reporterFixture({ enabled: false });
    const suppressed = await reporterFixture();
    await suppressed.db.prepare('INSERT INTO reporter_suppressions (email_hash, created_at) VALUES (?, ?)').bind(await reporterEmailHash(AUTH_SECRET, REPORTER_EMAIL), new Date().toISOString()).run();
    const shapes: string[] = [];
    for (const f of [stored, dropped, suppressed]) {
      const res = await submitReport(f, { reporter: reporterPayload() });
      const body = (await res.json()) as Record<string, unknown>;
      shapes.push(`${res.status}:${Object.keys(body).sort().join(',')}`);
    }
    expect(new Set(shapes).size).toBe(1);
  });

  it.each([
    ['a bad address', { email: 'not-an-email', consent: true, consentVersion: 1 }],
    ['no consent', { email: REPORTER_EMAIL, consent: false, consentVersion: 1 }],
    ['an unknown field', { email: REPORTER_EMAIL, consent: true, consentVersion: 1, name: 'Ada' }],
    ['a string', 'reporter@person.test']
  ])('keeps the report and drops a reporter block with %s', async (_name, reporter) => {
    const f = await reporterFixture();
    const res = await submitReport(f, { reporter });
    expect(res.status).toBe(201);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM submissions')).toBe(1);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(0);
    expect(f.env.sent).toHaveLength(0);
  });

  it('still accepts the report when the acknowledgement mail fails', async () => {
    const f = await reporterFixture();
    (f.env.EMAIL as unknown as { send: ReturnType<typeof vi.fn> }).send.mockRejectedValueOnce(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await submitReport(f, { reporter: reporterPayload() });
    expect(res.status).toBe(201);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(1);
    expect((await f.db.prepare('SELECT ack_sent_at FROM reporter_contacts').first<{ ack_sent_at: string | null }>())?.ack_sent_at).toBeNull();
  });
});

describe('GET /api/config reporter fields', () => {
  async function config(f: Awaited<ReturnType<typeof reporterFixture>>): Promise<Record<string, unknown>> {
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': f.token } }, f.env);
    expect(res.status).toBe(200);
    return (await res.json()) as Record<string, unknown>;
  }

  it('offers the app name and privacy address when reporter emails are on', async () => {
    const f = await reporterFixture({ projectName: 'Acme Shop' });
    expect(await config(f)).toMatchObject({ captures: true, reporterContact: { appName: 'Acme Shop', privacyUrl: 'https://acme.test/privacy' } });
  });

  it('serves null when reporter emails are off', async () => {
    const f = await reporterFixture({ enabled: false });
    expect(await config(f)).toMatchObject({ captures: true, reporterContact: null });
  });

  it('shortens the app name to one line of at most 60 characters', async () => {
    const f = await reporterFixture({ projectName: `Line one\nLine two ${'x'.repeat(100)}` });
    const { reporterContact } = (await config(f)) as { reporterContact: { appName: string } };
    expect(reporterContact.appName).not.toContain('\n');
    expect([...reporterContact.appName].length).toBeLessThanOrEqual(60);
  });

  it('turns captures off for the dashboard feedback project', async () => {
    const f = await reporterFixture();
    f.env.DASHBOARD_FEEDBACK_PROJECT_ID = f.projectId;
    expect(await config(f)).toMatchObject({ captures: false });
  });
});
