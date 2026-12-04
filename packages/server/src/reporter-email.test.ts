import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendAcknowledgement, sendToReporter, ACK_PER_APP_DAY_FREE } from './reporter-email';
import { findReporterContact } from './db/reporter-contacts';
import { countRows, insertReport, reporterFixture } from './reporter-test-kit';
import type { ReporterFixture } from './reporter-test-kit';

let reportCounter = 0;

async function submitAck(f: ReporterFixture, email: string): Promise<void> {
  reportCounter += 1;
  const contactId = await insertReport(f, `ack-${reportCounter}`, { email });
  await sendAcknowledgement(f.env, contactId!);
}

afterEach(() => vi.restoreAllMocks());

describe('acknowledgement caps', () => {
  it('skips the fourth acknowledgement to one address in a day and keeps the contact usable', async () => {
    const f = await reporterFixture();
    for (let i = 0; i < 4; i += 1) await submitAck(f, 'same@person.test');
    expect(f.env.sent).toHaveLength(3);
    const skipped = await f.db.prepare("SELECT ack_skipped FROM reporter_contacts WHERE ack_skipped IS NOT NULL").all<{ ack_skipped: string }>();
    expect(skipped.results.map((row) => row.ack_skipped)).toEqual(['recipient_cap']);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(4);
  });

  it('caps one address at six acknowledgements in seven days', async () => {
    const f = await reporterFixture();
    const { allowEmail } = await import('./db/email-sends');
    const { reporterEmailHash } = await import('./reporter-contacts');
    const { AUTH_SECRET } = await import('./reporter-test-kit');
    const hash = await reporterEmailHash(AUTH_SECRET, 'week@person.test');
    for (let i = 0; i < 6; i += 1) expect(await allowEmail(f.db, 'reporter_ack_week', hash, 6, { minutes: 10080 })).toBe(true);
    await submitAck(f, 'week@person.test');
    expect(f.env.sent).toHaveLength(0);
    expect((await f.db.prepare('SELECT ack_skipped FROM reporter_contacts').first<{ ack_skipped: string }>())?.ack_skipped).toBe('recipient_cap');
  });

  it('caps a Free app at 20 acknowledgements a day', async () => {
    const f = await reporterFixture();
    for (let i = 0; i < ACK_PER_APP_DAY_FREE + 2; i += 1) await submitAck(f, `person${i}@person.test`);
    expect(f.env.sent).toHaveLength(ACK_PER_APP_DAY_FREE);
    expect(await countRows(f.db, "SELECT COUNT(*) AS c FROM reporter_contacts WHERE ack_skipped = 'app_cap'")).toBe(2);
  });

  it('lets a paid app send 300 a day, so the twenty-first still goes out', async () => {
    const f = await reporterFixture({ plan: 'pro' });
    for (let i = 0; i < ACK_PER_APP_DAY_FREE + 1; i += 1) await submitAck(f, `person${i}@person.test`);
    expect(f.env.sent).toHaveLength(ACK_PER_APP_DAY_FREE + 1);
  });

  it('does not use up the address allowance when the app cap refuses', async () => {
    const f = await reporterFixture();
    for (let i = 0; i < ACK_PER_APP_DAY_FREE; i += 1) await submitAck(f, `person${i}@person.test`);
    await submitAck(f, 'late@person.test');
    const { allowEmail } = await import('./db/email-sends');
    const { reporterEmailHash } = await import('./reporter-contacts');
    const { AUTH_SECRET } = await import('./reporter-test-kit');
    const hash = await reporterEmailHash(AUTH_SECRET, 'late@person.test');
    for (let i = 0; i < 3; i += 1) expect(await allowEmail(f.db, 'reporter_ack_day', hash, 3, 'day')).toBe(true);
  });
});

describe('suppression is checked before every send', () => {
  it('sends nothing to a stopped contact', async () => {
    const f = await reporterFixture();
    const contactId = (await insertReport(f, 's1', { email: 'stopped@person.test' }))!;
    await f.db.prepare('UPDATE reporter_contacts SET unsubscribed_at = ? WHERE id = ?').bind(new Date().toISOString(), contactId).run();
    const contact = (await findReporterContact(f.db, contactId))!;
    expect(await sendToReporter(f.env, contact, 'Acme', { kind: 'fixed' }, 'b1')).toBe('blocked');
    await sendAcknowledgement(f.env, contactId);
    expect(f.env.sent).toHaveLength(0);
  });

  it('sends nothing to a suppressed address even if the contact looks active', async () => {
    const f = await reporterFixture();
    const contactId = (await insertReport(f, 's1', { email: 'gone@person.test' }))!;
    const contact = (await findReporterContact(f.db, contactId))!;
    await f.db.prepare('INSERT INTO reporter_suppressions (email_hash, created_at) VALUES (?, ?)').bind(contact.email_hash, new Date().toISOString()).run();
    expect(await sendToReporter(f.env, contact, 'Acme', { kind: 'fixed' }, 'b1')).toBe('blocked');
    expect(f.env.sent).toHaveLength(0);
  });
});

describe('reporter emails', () => {
  it('names the sender "{App} via Testosaurus" without quotes, angle brackets or line breaks', async () => {
    const f = await reporterFixture({ projectName: 'Evil" <x@y.test>\r\nBcc: z' });
    await submitAck(f, 'name@person.test');
    const name = f.env.sent[0].from.name;
    expect(name).toMatch(/via Testosaurus$/);
    expect(name).not.toMatch(/["<>\r\n]/);
    expect(f.env.sent[0].subject).not.toMatch(/[\r\n]/);
  });

  it('writes the fixed email with the date in UTC and no reporter text', async () => {
    const f = await reporterFixture();
    const contactId = (await insertReport(f, 's1', { email: 'fix@person.test' }))!;
    await f.db.prepare("UPDATE submissions SET raw = 'SECRET WORDS' WHERE id = 's1'").run();
    const contact = (await findReporterContact(f.db, contactId))!;
    expect(await sendToReporter(f.env, contact, 'Acme Shop', { kind: 'fixed' }, 'b1')).toBe('sent');
    const mail = f.env.sent[0];
    expect(mail.subject).toBe('Fixed: the problem you reported to Acme Shop');
    expect(mail.text).toContain(`marked the problem you reported on ${contact.consented_at.slice(0, 10)} as fixed.`);
    expect(mail.text).toContain('This is the last email about this report.');
    expect(mail.text).not.toContain('SECRET WORDS');
  });

  it('escapes a reply in HTML, keeps its line breaks and sets Reply-To to the sender', async () => {
    const f = await reporterFixture();
    const contactId = (await insertReport(f, 's1', { email: 'reply@person.test' }))!;
    const contact = (await findReporterContact(f.db, contactId))!;
    await sendToReporter(f.env, contact, 'Acme Shop', { kind: 'reply', body: 'Hi <b>there</b> & "you"\nSecond line', senderName: null, senderUserId: f.ownerId, replyTo: 'agent@acme.test' }, 'b1');
    const mail = f.env.sent[0];
    expect(mail.subject).toBe('Acme Shop replied to your report');
    expect(mail.replyTo).toBe('agent@acme.test');
    expect(mail.html).toContain('Hi &lt;b&gt;there&lt;/b&gt; &amp; &quot;you&quot;<br>Second line');
    expect(mail.html).not.toContain('<b>there</b>');
    expect(mail.text).toContain('— The Acme Shop team');
    expect(mail.text).toContain('your answer goes to agent@acme.test.');
  });
});
