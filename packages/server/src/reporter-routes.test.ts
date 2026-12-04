import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { reporterRoutes } from './reporter-routes';
import { projectsRouter } from './projects';
import type { Env, SessionVars } from './types';
import { seedUser } from './test-env';
import { countRows, insertIssue, insertReport, reporterFixture } from './reporter-test-kit';
import type { ReporterFixture } from './reporter-test-kit';

function authFor(userId: string, email: string, verified = true) {
  return { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email, emailVerified: verified }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
}

function appFor(f: ReporterFixture, userId: string, email: string, verified = true): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const app = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  app.route('/api', reporterRoutes(authFor(userId, email, verified)));
  app.route('/api', projectsRouter(authFor(userId, email, verified)));
  return app;
}

async function call(app: ReturnType<typeof appFor>, f: ReporterFixture, method: string, path: string, body?: unknown): Promise<Response> {
  return app.request(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }, f.env);
}

async function issueWithReporters(f: ReporterFixture, emails: string[]): Promise<string> {
  await insertIssue(f, 'issue1');
  for (const [index, email] of emails.entries()) await insertReport(f, `s${index}`, { email, issueId: 'issue1' });
  return 'issue1';
}

describe('GET /api/issues/:id/reporters', () => {
  it('lists masked reporters, the grouped messages and the reply address', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test', 'bob@other.test']);
    const app = appFor(f, f.ownerId, f.ownerEmail);
    await call(app, f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'We are on it' });
    const res = await call(app, f, 'GET', `/api/issues/${issue}/reporters`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { reporters: Array<Record<string, unknown>>; messages: Array<Record<string, unknown>>; replyTo: string; repliesLeftToday: number };
    expect(data.reporters.map((r) => r.maskedEmail)).toEqual(['a***@person.test', 'b***@other.test']);
    expect(data.reporters[0]).toMatchObject({ status: 'active', fixedNoticeSentAt: null });
    expect(data.messages).toHaveLength(1);
    expect(data.messages[0]).toMatchObject({ kind: 'reply', body: 'We are on it', recipients: 2, sentBy: 'Owner Person' });
    expect(data.replyTo).toBe(f.ownerEmail);
    expect(data.repliesLeftToday).toBe(98);
    expect(JSON.stringify(data)).not.toContain('alice@person.test');
  });

  it('covers issues merged into this one and reports stopped reporters', async () => {
    const f = await reporterFixture();
    await insertIssue(f, 'root');
    await insertIssue(f, 'child', { mergedInto: 'root' });
    await insertReport(f, 's1', { email: 'one@person.test', issueId: 'root' });
    const contactId = await insertReport(f, 's2', { email: 'two@person.test', issueId: 'child' });
    await f.db.prepare('UPDATE reporter_contacts SET unsubscribed_at = ? WHERE id = ?').bind(new Date().toISOString(), contactId).run();
    const data = (await (await call(appFor(f, f.ownerId, f.ownerEmail), f, 'GET', '/api/issues/root/reporters')).json()) as { reporters: Array<{ status: string }> };
    expect(data.reporters.map((r) => r.status)).toEqual(['active', 'stopped']);
  });

  it('answers 404 for an issue in another workspace', async () => {
    const f = await reporterFixture();
    await issueWithReporters(f, ['alice@person.test']);
    const stranger = await seedUser(f.db, 'stranger@x.test', 'password123', 'Stranger');
    expect((await call(appFor(f, stranger, 'stranger@x.test'), f, 'GET', '/api/issues/issue1/reporters')).status).toBe(404);
  });

  it('refuses an unverified user', async () => {
    const f = await reporterFixture();
    await issueWithReporters(f, ['alice@person.test']);
    expect((await call(appFor(f, f.ownerId, f.ownerEmail, false), f, 'GET', '/api/issues/issue1/reporters')).status).toBe(401);
  });
});

describe('POST /api/issues/:id/reporter-replies', () => {
  it('sends one email per active contact with Reply-To set to the sender', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test', 'bob@other.test']);
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: '  Fixed soon.  ' });
    expect(await res.json()).toEqual({ sent: 2, skipped: 0 });
    expect(f.env.sent.map((m) => m.to).sort()).toEqual(['alice@person.test', 'bob@other.test']);
    expect(f.env.sent.every((m) => m.replyTo === f.ownerEmail)).toBe(true);
    expect(f.env.sent[0].text).toContain('Fixed soon.');
    expect(await countRows(f.db, "SELECT COUNT(DISTINCT batch_id) AS c FROM reporter_messages WHERE kind = 'reply'")).toBe(1);
  });

  it('skips stopped and suppressed contacts', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test', 'bob@other.test', 'carol@third.test']);
    await f.db.prepare('UPDATE reporter_contacts SET unsubscribed_at = ? WHERE id = ?').bind(new Date().toISOString(), 'contact-s0').run();
    const hash = (await f.db.prepare('SELECT email_hash FROM reporter_contacts WHERE id = ?').bind('contact-s1').first<{ email_hash: string }>())!.email_hash;
    await f.db.prepare('INSERT INTO reporter_suppressions (email_hash, created_at) VALUES (?, ?)').bind(hash, new Date().toISOString()).run();
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'Hello' });
    expect(await res.json()).toEqual({ sent: 1, skipped: 0 });
    expect(f.env.sent.map((m) => m.to)).toEqual(['carol@third.test']);
  });

  it('answers 409 when nobody asked to hear back', async () => {
    const f = await reporterFixture();
    await insertIssue(f, 'issue1');
    await insertReport(f, 's1', { issueId: 'issue1' });
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'POST', '/api/issues/issue1/reporter-replies', { body: 'Hello' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Nobody on this issue asked to hear back.' });
  });

  it('answers 409 and sends nothing once reporter emails are off for the app', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test']);
    await f.db.prepare('UPDATE projects SET reporter_contact_enabled = 0 WHERE id = ?').bind(f.projectId).run();
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'Hello' });
    expect(res.status).toBe(409);
    expect(f.env.sent).toHaveLength(0);
  });

  it('rejects an empty or oversized message with 400', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test']);
    const app = appFor(f, f.ownerId, f.ownerEmail);
    expect((await call(app, f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: '   ' })).status).toBe(400);
    expect((await call(app, f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'x'.repeat(5001) })).status).toBe(400);
    expect((await call(app, f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'x'.repeat(5000) })).status).toBe(200);
  });

  it('answers 429 once the app has sent 100 reply emails today', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test']);
    const now = new Date().toISOString();
    for (let i = 0; i < 100; i += 1) {
      await f.db.prepare("INSERT INTO reporter_messages (id, batch_id, contact_id, project_id, kind, delivered, created_at) VALUES (?, 'old', 'contact-s0', ?, 'reply', 1, ?)").bind(`m${i}`, f.projectId, now).run();
    }
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'Hello' });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'Daily reply limit reached for this app.' });
    expect(f.env.sent).toHaveLength(0);
  });

  it('answers 429 when the app allowance runs out mid-send and nothing could go', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test']);
    const { allowEmail } = await import('./db/email-sends');
    for (let i = 0; i < 100; i += 1) await allowEmail(f.db, 'reporter_reply_app', f.projectId, 100, 'day');
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'Hello' });
    expect(res.status).toBe(429);
  });

  it('skips a recipient who already got 10 replies today', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test', 'bob@other.test']);
    const app = appFor(f, f.ownerId, f.ownerEmail);
    for (let i = 0; i < 10; i += 1) await call(app, f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: `n${i}` });
    const { allowEmail } = await import('./db/email-sends');
    const bob = (await f.db.prepare('SELECT email_hash FROM reporter_contacts WHERE id = ?').bind('contact-s1').first<{ email_hash: string }>())!.email_hash;
    expect(await allowEmail(f.db, 'reporter_reply_recipient', bob, 10, 'day')).toBe(false);
    const eleventh = await call(app, f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'again' });
    expect(await eleventh.json()).toEqual({ sent: 0, skipped: 2 });
  });

  it('lets a workspace member reply', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test']);
    const member = await seedUser(f.db, 'member@x.test', 'password123', 'member@x.test');
    const now = new Date().toISOString();
    await f.db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('wm', ?, ?, 'member@x.test', 'member', 'active', ?, ?)").bind(f.ownerId, member, now, now).run();
    const res = await call(appFor(f, member, 'member@x.test'), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'From the team' });
    expect(await res.json()).toEqual({ sent: 1, skipped: 0 });
    expect(f.env.sent[0].replyTo).toBe('member@x.test');
    expect(f.env.sent[0].text).toContain('— The Acme Shop team');
  });

  it('refuses an unverified user', async () => {
    const f = await reporterFixture();
    const issue = await issueWithReporters(f, ['alice@person.test']);
    expect((await call(appFor(f, f.ownerId, f.ownerEmail, false), f, 'POST', `/api/issues/${issue}/reporter-replies`, { body: 'Hello' })).status).toBe(401);
    expect(f.env.sent).toHaveLength(0);
  });
});

describe('PUT /api/projects/:id/reporter-contact', () => {
  const path = (f: ReporterFixture) => `/api/projects/${f.projectId}/reporter-contact`;

  it('stores the settings and echoes them', async () => {
    const f = await reporterFixture({ enabled: false });
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'PUT', path(f), { enabled: true, privacyUrl: 'https://acme.test/privacy', fixedNotice: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: true, privacyUrl: 'https://acme.test/privacy', fixedNotice: false });
    expect(await f.db.prepare('SELECT reporter_contact_enabled, reporter_privacy_url, reporter_fixed_notice FROM projects WHERE id = ?').bind(f.projectId).first())
      .toEqual({ reporter_contact_enabled: 1, reporter_privacy_url: 'https://acme.test/privacy', reporter_fixed_notice: 0 });
  });

  it.each([null, '', 'http://acme.test/privacy', 'ftp://acme.test', 'not a url', `https://acme.test/${'a'.repeat(500)}`, 'https://user:pw@acme.test/p'])('answers 422 when enabling with the address %s', async (privacyUrl) => {
    const f = await reporterFixture({ enabled: false });
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'PUT', path(f), { enabled: true, privacyUrl, fixedNotice: true });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'Add your privacy policy address (https://…) before turning on reporter emails.' });
  });

  it('lets an owner turn the feature off without an address', async () => {
    const f = await reporterFixture();
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'PUT', path(f), { enabled: false, privacyUrl: null, fixedNotice: true });
    expect(await res.json()).toEqual({ enabled: false, privacyUrl: null, fixedNotice: true });
  });

  it('answers 403 for a member and 404 for another workspace', async () => {
    const f = await reporterFixture({ enabled: false });
    const member = await seedUser(f.db, 'member@x.test', 'password123', 'Member');
    const now = new Date().toISOString();
    await f.db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('wm', ?, ?, 'member@x.test', 'member', 'active', ?, ?)").bind(f.ownerId, member, now, now).run();
    const body = { enabled: true, privacyUrl: 'https://acme.test/privacy', fixedNotice: true };
    expect((await call(appFor(f, member, 'member@x.test'), f, 'PUT', path(f), body)).status).toBe(403);
    const stranger = await seedUser(f.db, 'stranger@x.test', 'password123', 'Stranger');
    expect((await call(appFor(f, stranger, 'stranger@x.test'), f, 'PUT', path(f), body)).status).toBe(404);
  });
});

describe('project list and notification settings', () => {
  it('adds the four reporter fields to every project row', async () => {
    const f = await reporterFixture();
    const res = await call(appFor(f, f.ownerId, f.ownerEmail), f, 'GET', '/api/projects');
    const { items } = (await res.json()) as { items: Array<Record<string, unknown>> };
    expect(items[0]).toMatchObject({ notify_every_report: 1, reporter_contact_enabled: 1, reporter_privacy_url: 'https://acme.test/privacy', reporter_fixed_notice: 1 });
  });

  it('accepts notifyEveryReport and leaves it alone when omitted', async () => {
    const f = await reporterFixture();
    const app = appFor(f, f.ownerId, f.ownerEmail);
    await call(app, f, 'PATCH', `/api/projects/${f.projectId}/notifications`, { notifyEveryReport: false });
    expect((await f.db.prepare('SELECT notify_every_report FROM projects WHERE id = ?').bind(f.projectId).first<{ notify_every_report: number }>())?.notify_every_report).toBe(0);
    await call(app, f, 'PATCH', `/api/projects/${f.projectId}/notifications`, { notifyNew: false });
    expect((await f.db.prepare('SELECT notify_every_report FROM projects WHERE id = ?').bind(f.projectId).first<{ notify_every_report: number }>())?.notify_every_report).toBe(0);
  });
});
