import { describe, expect, it } from 'vitest';
import { createApp } from './index';
import { AUTH_SECRET, REPORTER_EMAIL, countRows, reporterFixture, reporterPayload, submitReport } from './reporter-test-kit';
import type { ReporterFixture } from './reporter-test-kit';
import { reporterEmailHash } from './reporter-contacts';

async function tokenAfterSubmit(f: ReporterFixture, email = REPORTER_EMAIL): Promise<string> {
  await submitReport(f, { reporter: reporterPayload(email) });
  const header = f.env.sent[f.env.sent.length - 1].headers?.['List-Unsubscribe'] ?? '';
  return new URL(header.slice(1, -1)).searchParams.get('t') ?? '';
}

async function stop(f: ReporterFixture, token: string, body?: string, method: 'GET' | 'POST' = 'POST'): Promise<Response> {
  return await createApp().request(`/reporter/stop?t=${encodeURIComponent(token)}`, {
    method,
    ...(method === 'POST' ? { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body ?? '' } : {})
  }, f.env);
}

describe('/reporter/stop', () => {
  it('stores only a hash of the token', async () => {
    const f = await reporterFixture();
    const token = await tokenAfterSubmit(f);
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts WHERE stop_token_hash = ?', token)).toBe(0);
  });

  it('shows two buttons on GET without stopping anything and without the address', async () => {
    const f = await reporterFixture();
    const token = await tokenAfterSubmit(f);
    const res = await stop(f, token, undefined, 'GET');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Stop emails about this report');
    expect(html).toContain('Never email me through Testosaurus');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('person.test');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts WHERE unsubscribed_at IS NOT NULL')).toBe(0);
  });

  it('stops one report with scope=report', async () => {
    const f = await reporterFixture();
    const token = await tokenAfterSubmit(f);
    const res = await stop(f, token, 'scope=report');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Done. You won’t get more emails about this report.');
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts WHERE unsubscribed_at IS NOT NULL')).toBe(1);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_suppressions')).toBe(0);
  });

  it('suppresses the address and stops every contact with scope=all', async () => {
    const f = await reporterFixture();
    await submitReport(f, { reporter: reporterPayload() });
    const token = await tokenAfterSubmit(f);
    const res = await stop(f, token, 'scope=all');
    expect(await res.text()).toContain('Done. Testosaurus won’t email this address again.');
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts WHERE unsubscribed_at IS NOT NULL')).toBe(2);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_suppressions WHERE email_hash = ?', await reporterEmailHash(AUTH_SECRET, REPORTER_EMAIL))).toBe(1);
    const sentBefore = f.env.sent.length;
    const later = await submitReport(f, { reporter: reporterPayload() });
    expect(later.status).toBe(201);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts')).toBe(2);
    expect(f.env.sent).toHaveLength(sentBefore);
  });

  it('treats an RFC 8058 one-click POST as scope=report and answers 200 with an empty body', async () => {
    const f = await reporterFixture();
    const token = await tokenAfterSubmit(f);
    const res = await stop(f, token, 'List-Unsubscribe=One-Click');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts WHERE unsubscribed_at IS NOT NULL')).toBe(1);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_suppressions')).toBe(0);
  });

  it('answers 404 "This link is no longer valid." for an unknown or malformed token', async () => {
    const f = await reporterFixture();
    for (const token of ['x'.repeat(43), 'short', '']) {
      for (const method of ['GET', 'POST'] as const) {
        const res = await stop(f, token, 'scope=report', method);
        expect(res.status).toBe(404);
        expect(await res.text()).toContain('This link is no longer valid.');
      }
    }
  });

  it('answers 404 once the contact has been erased', async () => {
    const f = await reporterFixture();
    const token = await tokenAfterSubmit(f);
    await f.db.prepare('DELETE FROM reporter_contacts').run();
    expect((await stop(f, token, 'scope=report')).status).toBe(404);
  });

  it('asks for a choice when no scope is sent', async () => {
    const f = await reporterFixture();
    const token = await tokenAfterSubmit(f);
    expect((await stop(f, token, '')).status).toBe(400);
    expect(await countRows(f.db, 'SELECT COUNT(*) AS c FROM reporter_contacts WHERE unsubscribed_at IS NOT NULL')).toBe(0);
  });

  it('is rate limited with the shared limiter', async () => {
    const f = await reporterFixture({ envOverrides: { RATE_LIMITER: { limit: async () => ({ success: false }) } as never } });
    const res = await stop(f, 'x'.repeat(43), undefined, 'GET');
    expect(res.status).toBe(429);
  });
});
