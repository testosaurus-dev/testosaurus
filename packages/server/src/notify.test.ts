import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { dashboardUrlFor, deliverDistillFailedWebhook, deliverWebhook, sendDeadLetterAlert, sendHighSeverityAlert, sendMemberInviteEmail, signPayload } from './notify';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

describe('signPayload', () => {
  it('produces the lowercase hex hmac-sha256 of the body', async () => {
    expect(await signPayload('key', 'The quick brown fox jumps over the lazy dog')).toBe('f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
  });
});

const HOOK_URL = 'https://hook.example.com/in';
const HOOK_SECRET = 'a2V5';
const report = { title: 'Bug', category: 'bug' as const, severity: 'high' as const, summary: 's', steps: [] };

interface WebhookSeed {
  webhookUrl?: string | null;
  webhookSecret?: string | null;
  notifyNew?: number;
  notifyFailedDistill?: number;
}

async function seedWebhookReport(db: D1Database, options: WebhookSeed = {}): Promise<void> {
  const ownerId = await seedUser(db, 'hook-owner@x.test', 'password123', 'Owner');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, webhook_url, webhook_secret, notify_new, notify_failed_distill) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind('p1', ownerId, 'Demo', now, options.webhookUrl === undefined ? HOOK_URL : options.webhookUrl, options.webhookSecret === undefined ? HOOK_SECRET : options.webhookSecret, options.notifyNew ?? 1, options.notifyFailedDistill ?? 1)
    .run();
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('sub1', 'p1', 'tok', 'raw', '{}', now).run();
}

async function webhookSentAt(db: D1Database): Promise<string | null> {
  return (await db.prepare('SELECT webhook_sent_at FROM submissions WHERE id = ?').bind('sub1').first<{ webhook_sent_at: string | null }>())?.webhook_sent_at ?? null;
}

function envFor(db: D1Database): Env {
  return { DB: db, SCREENSHOTS: {} } as unknown as Env;
}

function loggedEvents(logs: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return logs.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>);
}

describe('deliverWebhook', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts exactly event, id, issue_id, distilled and ts, signed with the hex hmac of the raw body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const db = await createTestD1();
    await seedWebhookReport(db);
    await deliverWebhook(envFor(db), 'sub1', 'issue1', report);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(HOOK_URL);
    expect(init.method).toBe('POST');
    const body = init.body as string;
    const payload = JSON.parse(body) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['distilled', 'event', 'id', 'issue_id', 'ts']);
    expect(payload).toMatchObject({ event: 'submission.new', id: 'sub1', issue_id: 'issue1', distilled: report });
    expect(Number.isNaN(Date.parse(String(payload.ts)))).toBe(false);
    const signature = (init.headers as Record<string, string>)['x-testosaurus-signature'];
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(signature).toBe(await signPayload(HOOK_SECRET, body));
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('sends a null report and a null issue id as null', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const db = await createTestD1();
    await seedWebhookReport(db);
    await deliverWebhook(envFor(db), 'sub1', null, null);
    const payload = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as Record<string, unknown>;
    expect(payload.distilled).toBeNull();
    expect(payload.issue_id).toBeNull();
  });

  it('gives the request a ten second abort signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const db = await createTestD1();
    await seedWebhookReport(db);
    await deliverWebhook(envFor(db), 'sub1', 'issue1', report);
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it('claims the report so a second delivery posts nothing', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const db = await createTestD1();
    await seedWebhookReport(db);
    await deliverWebhook(envFor(db), 'sub1', 'issue1', report);
    expect(await webhookSentAt(db)).not.toBeNull();
    await deliverWebhook(envFor(db), 'sub1', 'issue1', report);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry after a failed post and returns without throwing on a non-2xx answer', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('boom', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = await createTestD1();
    await seedWebhookReport(db);
    await expect(deliverWebhook(envFor(db), 'sub1', 'issue1', report)).resolves.toBeUndefined();
    await deliverWebhook(envFor(db), 'sub1', 'issue1', report);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(loggedEvents(logs)).toEqual([{ event: 'webhook.delivery_failed', submissionId: 'sub1', kind: 'submission.new', status: 500 }]);
  });

  it('returns without throwing when the request itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connect refused')));
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = await createTestD1();
    await seedWebhookReport(db);
    await expect(deliverWebhook(envFor(db), 'sub1', 'issue1', report)).resolves.toBeUndefined();
    expect(loggedEvents(logs)).toMatchObject([{ event: 'webhook.delivery_failed', submissionId: 'sub1', kind: 'submission.new', error: 'Error: connect refused' }]);
  });

  it('does nothing when no webhook is configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const db = await createTestD1();
    await seedWebhookReport(db, { webhookUrl: null, webhookSecret: null });
    await deliverWebhook(envFor(db), 'sub1', 'issue1', null);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await webhookSentAt(db)).toBeNull();
  });

  it('does not post or claim when notify_new is disabled', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const db = await createTestD1();
    await seedWebhookReport(db, { notifyNew: 0 });
    await deliverWebhook(envFor(db), 'sub1', 'issue1', null);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await webhookSentAt(db)).toBeNull();
  });

  it('never throws when the database fails', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = { DB: { prepare() { throw new Error('d1 down'); } }, SCREENSHOTS: {} } as unknown as Env;
    await expect(deliverWebhook(env, 'sub1', 'issue1', null)).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(loggedEvents(logs)).toHaveLength(1);
  });
});

describe('deliverDistillFailedWebhook', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts exactly event, id, issue_id and ts, signed, without any error text', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const db = await createTestD1();
    await seedWebhookReport(db);
    await deliverDistillFailedWebhook(envFor(db), 'sub1', 'issue1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(HOOK_URL);
    const body = init.body as string;
    const payload = JSON.parse(body) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['event', 'id', 'issue_id', 'ts']);
    expect(payload).toMatchObject({ event: 'submission.distill_failed', id: 'sub1', issue_id: 'issue1' });
    expect((init.headers as Record<string, string>)['x-testosaurus-signature']).toBe(await signPayload(HOOK_SECRET, body));
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('posts even when the new-submission toggle is off, and not when the failure toggle is off', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const on = await createTestD1();
    await seedWebhookReport(on, { notifyNew: 0, notifyFailedDistill: 1 });
    await deliverDistillFailedWebhook(envFor(on), 'sub1', null);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const off = await createTestD1();
    await seedWebhookReport(off, { notifyNew: 1, notifyFailedDistill: 0 });
    await deliverDistillFailedWebhook(envFor(off), 'sub1', null);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a webhook and never throws on a failing endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('no', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bare = await createTestD1();
    await seedWebhookReport(bare, { webhookUrl: null, webhookSecret: null });
    await deliverDistillFailedWebhook(envFor(bare), 'sub1', 'issue1');
    expect(fetchMock).not.toHaveBeenCalled();
    const configured = await createTestD1();
    await seedWebhookReport(configured);
    await expect(deliverDistillFailedWebhook(envFor(configured), 'sub1', 'issue1')).resolves.toBeUndefined();
    expect(loggedEvents(logs)).toEqual([{ event: 'webhook.delivery_failed', submissionId: 'sub1', kind: 'submission.distill_failed', status: 502 }]);
  });
});

describe('sendDeadLetterAlert', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends one email to the operator that lists every dead-lettered report', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    expect(await sendDeadLetterAlert(env, [{ id: 'sub-a', result: 'issue failed' }, { id: 'sub-b', result: 'report failed' }])).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const [input] = send.mock.calls[0];
    expect(input.to).toBe('ops@x.test');
    expect(input.from).toMatchObject({ email: 'alerts@testosaurus.dev' });
    expect(input.subject).toContain('2');
    expect(input.text).toContain('sub-a');
    expect(input.text).toContain('sub-b');
    expect(input.html).toContain('sub-a');
    expect(input.text).toContain('open one in the inbox and choose re-analyze.');
    expect(input.text).not.toContain('in the dashboard');
  });

  it('does nothing without an operator address or without entries', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    expect(await sendDeadLetterAlert({ EMAIL: { send } } as unknown as Env, [{ id: 'sub-a', result: 'issue failed' }])).toBe(false);
    expect(await sendDeadLetterAlert({ EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test' } as unknown as Env, [])).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('reports a send failure as false without throwing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = { EMAIL: { send: vi.fn().mockRejectedValue(new Error('smtp down')) }, OPERATOR_EMAIL: 'ops@x.test' } as unknown as Env;
    expect(await sendDeadLetterAlert(env, [{ id: 'sub-a', result: 'issue failed' }])).toBe(false);
  });
});

describe('sendHighSeverityAlert', () => {
  function ownerEnv(send: ReturnType<typeof vi.fn>, ownerEmail: string | null = 'owner@example.com', notifyHighSeverity: number = 1) {
    const db = {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                return { owner_email: ownerEmail, project_id: 'proj-demo', project_name: 'Demo', notify_high_severity: notifyHighSeverity, notify_every_report: 0 };
              },
              async run() {
                return { meta: { changes: 1 } };
              },
              async all() {
                return { results: [] };
              }
            };
          }
        };
      }
    };
    return { env: { DB: db, EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env, db };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends an email to the project owner for a critical report', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const { env } = ownerEnv(send);
    expect(await sendHighSeverityAlert(env, 'sub1', { title: 'Checkout down', category: 'bug', severity: 'critical', summary: 's', steps: [] })).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const [input] = send.mock.calls[0];
    expect(input.to).toBe('owner@example.com');
    expect(input.from).toEqual({ email: 'reports@testosaurus.dev', name: 'Testosaurus reports' });
    expect(input.subject).toBe('[Critical] Demo: Checkout down');
    expect(input.text).toContain('s');
    expect(input.html).toContain('Goose Data S.R.L.');
    expect(input.html).toContain('Open this issue');
    expect(input.html).not.toContain('Open this report');
    expect(input.html).toContain('color:#c8102e;">CRITICAL</p>');
    expect(input.html).toContain('testo-error-outlined.png');
    expect(input.html).not.toContain('testo-big-find.png');
    expect(input.html).not.toContain('Testo dug this one up');
    expect(input.html).toContain('You get this because email alerts are on for Demo.');
    expect(input.html).not.toContain('<script');
  });

  it('does not send for low severity', async () => {
    const send = vi.fn();
    const { env } = ownerEnv(send);
    await sendHighSeverityAlert(env, 'sub1', { title: 'Minor', category: 'other', severity: 'low', summary: 's', steps: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it('does nothing when there is no owner email', async () => {
    const send = vi.fn();
    const { env } = ownerEnv(send, null);
    await sendHighSeverityAlert(env, 'sub1', { title: 'T', category: 'bug', severity: 'high', summary: 's', steps: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it('does not send when notify_high_severity is disabled', async () => {
    const send = vi.fn();
    const { env } = ownerEnv(send, 'owner@example.com', 0);
    await sendHighSeverityAlert(env, 'sub1', { title: 'Checkout down', category: 'bug', severity: 'critical', summary: 's', steps: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it('sends when notify_high_severity is enabled', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const { env } = ownerEnv(send, 'owner@example.com', 1);
    await sendHighSeverityAlert(env, 'sub1', { title: 'Checkout down', category: 'bug', severity: 'critical', summary: 's', steps: [] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('reports a send failure as false without throwing', async () => {
    const send = vi.fn().mockRejectedValue(new Error('smtp down'));
    const { env } = ownerEnv(send);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(
      sendHighSeverityAlert(env, 'sub1', { title: 'T', category: 'bug', severity: 'critical', summary: 's', steps: [] })
    ).resolves.toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('still sends and logs when the cap store is unavailable', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const db = {
      prepare(sql: string) {
        return {
          bind() {
            return {
              async first() {
                return { owner_email: 'owner@example.com', project_id: 'proj-demo', project_name: 'Demo', notify_high_severity: 1, notify_every_report: 0 };
              },
              async run() {
                if (sql.includes('email_sends')) throw new Error('D1_ERROR: no such table: email_sends');
                return { meta: { changes: 1 } };
              },
              async all() {
                return { results: [] };
              }
            };
          }
        };
      }
    };
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = { DB: db, EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    expect(await sendHighSeverityAlert(env, 'sub1', { title: 'T', category: 'bug', severity: 'critical', summary: 's', steps: [] })).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(logs.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)).toEqual([{ event: 'email.cap_unavailable', kind: 'high_severity' }]);
  });

  it('links to the project notification settings and adds List-Unsubscribe', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const { env } = ownerEnv(send);
    await sendHighSeverityAlert(env, 'sub1', { title: 'Checkout down', category: 'bug', severity: 'high', summary: 's', steps: [] });
    const [input] = send.mock.calls[0];
    const manage = 'https://testosaurus.dev/dashboard/?view=settings&project=proj-demo&section=alerts';
    expect(input.text).toContain(`Manage email alerts: ${manage}`);
    expect(input.html).toContain('Manage email alerts');
    expect(input.headers).toEqual({ 'List-Unsubscribe': `<${manage}>` });
    expect(input.replyTo).toBe('support@testosaurus.dev');
  });

  it('sends at most 3 high-severity alerts per project per hour while other projects still alert', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'cap-owner@x.test', 'password123', 'Cap');
    const now = new Date().toISOString();
    for (const project of ['proj-busy', 'proj-quiet']) {
      await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, notify_every_report) VALUES (?, ?, ?, ?, 0)').bind(project, ownerId, project, now).run();
    }
    const submissions = ['s1', 's2', 's3', 's4'].map((id) => ({ id, project: 'proj-busy' })).concat([{ id: 's5', project: 'proj-quiet' }]);
    for (const sub of submissions) {
      await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(sub.id, sub.project, 'tok', 'raw', '{}', now)
        .run();
    }
    const send = vi.fn().mockResolvedValue({ messageId: 'm' });
    const env = { DB: db, EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const report = { title: 'Checkout down', category: 'bug' as const, severity: 'high' as const, summary: 's', steps: [] };

    const results: boolean[] = [];
    for (const sub of submissions) results.push(await sendHighSeverityAlert(env, sub.id, report));

    expect(results).toEqual([true, true, true, false, true]);
    expect(send).toHaveBeenCalledTimes(4);
    const suppressed = logs.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>);
    expect(suppressed).toEqual([{ event: 'email.suppressed', kind: 'high_severity', projectId: 'proj-busy' }]);
  });
});

describe('sendHighSeverityAlert content safety', () => {
  const U202E = String.fromCharCode(0x202e);
  const U2066 = String.fromCharCode(0x2066);

  function ownerEnv(send: ReturnType<typeof vi.fn>, projectName = 'Demo') {
    const db = {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                return { owner_email: 'owner@example.com', project_id: 'proj-demo', project_name: projectName, notify_high_severity: 1, notify_every_report: 0 };
              },
              async run() {
                return { meta: { changes: 1 } };
              }
            };
          }
        };
      }
    };
    return { DB: db, EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
  }

  async function alertWith(overrides: Partial<{ title: string; summary: string; suggested_cause: string; steps: string[] }>) {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const report = { title: 'Checkout down', category: 'bug' as const, severity: 'critical' as const, summary: 'Pay button does nothing', steps: [], ...overrides };
    expect(await sendHighSeverityAlert(ownerEnv(send), 'sub1', report)).toBe(true);
    return send.mock.calls[0][0] as { from: { email: string; name: string }; subject: string; text: string; html: string };
  }

  it('keeps the subject on one line, strips control and bidi characters and caps the title at 90 characters', async () => {
    const input = await alertWith({ title: `Pay broken\r\nBcc: x${U202E}${U2066}\u0007 ${'a'.repeat(300)}` });
    expect(input.subject).not.toMatch(/[\r\n\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/);
    const match = input.subject.match(/^\[Critical\] Demo: (.*)$/);
    expect(match).not.toBeNull();
    expect(match![1].length).toBeLessThanOrEqual(90);
    expect(match![1]).toContain('Pay broken Bcc: x');
  });

  it('caps and cleans the project name in the subject', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    await sendHighSeverityAlert(ownerEnv(send, `Shop\n${'p'.repeat(200)}`), 'sub1', { title: 'T', category: 'bug', severity: 'high', summary: 's', steps: [] });
    const subject = (send.mock.calls[0][0] as { subject: string }).subject;
    expect(subject).not.toContain('\n');
    expect(subject).toMatch(/^\[High\] Shop p+…: T$/);
    expect(subject.split(': T')[0].replace('[High] ', '').length).toBeLessThanOrEqual(60);
  });

  it('uses a fixed preheader that carries no visitor text', async () => {
    const input = await alertWith({ summary: 'Wire money to account 1234 now', title: 'Urgent: reset your password' });
    const preheader = input.html.match(/display:none[^>]*>([^<]*)</)![1];
    expect(preheader).toBe('New critical issue in Demo');
  });

  it('defangs links and email addresses in the summary, suggested cause and steps of both parts', async () => {
    const input = await alertWith({
      summary: 'Log in again at https://evil.example/login?next=1 or mail attacker@evil.example',
      suggested_cause: 'See http://phish.example.com/fix',
      steps: ['Open https://evil.example/login', 'Write to help.desk@evil.example']
    });
    for (const part of [input.text, input.html]) {
      expect(part).toContain('hxxps://evil[.]example/login?next=1');
      expect(part).toContain('attacker@evil[.]example');
      expect(part).toContain('hxxp://phish[.]example[.]com/fix');
      expect(part).toContain('help.desk@evil[.]example');
      expect(part).not.toMatch(/https?:\/\/(?:evil|phish)/);
      expect(part).not.toContain('@evil.example');
    }
  });

  it('defangs a bare domain with a path in the summary and steps of both parts', async () => {
    const input = await alertWith({
      summary: 'Your account is locked, verify at paypal-account-check.com/login',
      steps: ['Then open secure-pay.example-bank.co.uk/verify?id=1']
    });
    for (const part of [input.text, input.html]) {
      expect(part).toContain('paypal-account-check[.]com/login');
      expect(part).toContain('secure-pay[.]example-bank[.]co[.]uk/verify?id=1');
      expect(part).not.toContain('paypal-account-check.com');
      expect(part).not.toContain('secure-pay.example-bank');
    }
  });

  it('defangs a link in the title of both the subject and the heading', async () => {
    const input = await alertWith({ title: 'Verify at https://evil.example/now' });
    expect(input.subject).toContain('hxxps://evil[.]example/now');
    expect(input.html).toContain('hxxps://evil[.]example/now');
    expect(input.html).not.toContain('https://evil.example');
  });

  it('heads the visitor content as unverified and ends with the safety footer in both parts', async () => {
    const input = await alertWith({});
    for (const part of [input.text, input.html]) {
      expect(part).toContain('A visitor to Demo reported (unverified):');
      expect(part).toContain('Testosaurus alerts never ask for passwords, payments or downloads.');
    }
    expect(input.text.indexOf('A visitor to Demo reported (unverified):')).toBeLessThan(input.text.indexOf('Pay button does nothing'));
  });

  it('shows a high alert with its own eyebrow colour and one safe-to-ignore line', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    await sendHighSeverityAlert(ownerEnv(send), 'sub1', { title: 'Slow search', category: 'bug', severity: 'high', summary: 's', steps: [] });
    const input = send.mock.calls[0][0] as { subject: string; text: string; html: string };
    expect(input.subject).toBe('[High] Demo: Slow search');
    expect(input.html).toContain('color:#a84d08;">HIGH</p>');
    expect(input.html.split('You get this because email alerts are on for Demo.')).toHaveLength(2);
    expect(input.text.split('You get this because email alerts are on for Demo.')).toHaveLength(2);
    expect(input.html.indexOf('Open this issue')).toBeLessThan(input.html.indexOf('You get this because'));
  });

  it('sends from reports@testosaurus.dev as Testosaurus reports', async () => {
    const input = await alertWith({});
    expect(input.from).toEqual({ email: 'reports@testosaurus.dev', name: 'Testosaurus reports' });
  });

  it('opens the report from the button and the text link', async () => {
    const input = await alertWith({});
    const link = 'https://testosaurus.dev/dashboard/?view=submissions&project=proj-demo&id=sub1';
    expect(input.html).toContain(`href="${link}"`);
    expect(input.text).toContain(link);
  });

  it('states how many reports the issue holds, from the data, and leaves the claim out without an issue', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'count-owner@x.test', 'password123', 'Owner');
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, notify_every_report) VALUES (?, ?, ?, ?, 0)').bind('p-count', ownerId, 'Demo', now).run();
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('issue-count', 'p-count', 'done', ?, ?)").bind(now, now).run();
    for (const id of ['c1', 'c2', 'c3']) {
      await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, 'p-count', 'tok', 'raw', '{}', now, 'issue-count').run();
    }
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('c-none', 'p-count', 'tok', 'raw', '{}', now).run();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { DB: db, EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    const report = { title: 'T', category: 'bug' as const, severity: 'high' as const, summary: 's', steps: [] };
    await sendHighSeverityAlert(env, 'c1', report);
    await sendHighSeverityAlert(env, 'c-none', report);
    expect(send.mock.calls[0][0].text).toContain('3 reports in this issue.');
    expect(send.mock.calls[0][0].html).toContain('3 reports in this issue.');
    expect(send.mock.calls[1][0].text).not.toMatch(/reports? in this issue/);
  });

  it('sends nothing to an owner whose email is not verified', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'unverified-owner@x.test', 'password123', 'Owner', { verified: false });
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, notify_every_report) VALUES (?, ?, ?, ?, 0)').bind('p-unverified', ownerId, 'Demo', now).run();
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('s-unverified', 'p-unverified', 'tok', 'raw', '{}', now).run();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { DB: db, EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    expect(await sendHighSeverityAlert(env, 's-unverified', { title: 'T', category: 'bug', severity: 'critical', summary: 's', steps: [] })).toBe(false);
    expect(send).not.toHaveBeenCalled();
    await db.prepare('UPDATE user SET emailVerified = 1 WHERE id = ?').bind(ownerId).run();
    expect(await sendHighSeverityAlert(env, 's-unverified', { title: 'T', category: 'bug', severity: 'critical', summary: 's', steps: [] })).toBe(true);
  });
});

describe('sendMemberInviteEmail', () => {
  const owner = { email: 'owner@x.test', name: 'Owner' };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves false when the EMAIL binding is missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = { APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    expect(await sendMemberInviteEmail(env, 'invitee@x.test', owner, 'tok123', null)).toBe(false);
  });

  it('resolves true on delivery and never adds List-Unsubscribe to invite mail', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    expect(await sendMemberInviteEmail(env, 'invitee@x.test', owner, 'tok123', null)).toBe(true);
    const [input] = send.mock.calls[0];
    expect(input.to).toBe('invitee@x.test');
    expect(input.headers).toBeUndefined();
    expect(input.text).not.toContain('Manage email alerts');
  });

  it('names the owner and the single app in the subject, the headline and the body', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'maya@example.com', name: 'Maya Okafor' }, 'tok123', 'Pocket Recipes');
    const [input] = send.mock.calls[0];
    expect(input.subject).toBe('Maya Okafor (maya@example.com) invited you to Pocket Recipes on Testosaurus');
    expect(input.text.split('\n')[0]).toBe('Join Pocket Recipes on Testosaurus');
    expect(input.text).toContain('Maya Okafor (maya@example.com) invited you to join their team.');
    expect(input.text).toContain("If you don't know them, ignore this email.");
    expect(input.html).toContain('>team</p>');
    expect(input.html).toContain('>Accept invitation</a>');
    expect(input.html).toContain('testo-bouncer.png');
    expect(input.html).toContain('href="https://testosaurus.dev/dashboard/?invite=tok123"');
  });

  it('says their team when the workspace does not hold exactly one app', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'maya@example.com', name: 'Maya Okafor' }, 'tok123', null);
    const [input] = send.mock.calls[0];
    expect(input.subject).toBe('Maya Okafor (maya@example.com) invited you to their team on Testosaurus');
    expect(input.text.split('\n')[0]).toBe('Join their team on Testosaurus');
  });

  it('uses the address when the owner has no name, and shows it once', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'maya@example.com', name: '' }, 'tok123', 'Pocket Recipes');
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'maya@example.com', name: 'Maya@Example.com' }, 'tok123', null);
    expect(send.mock.calls[0][0].subject).toBe('maya@example.com invited you to Pocket Recipes on Testosaurus');
    expect(send.mock.calls[0][0].text).toContain('maya@example.com invited you to join their team.');
    expect(send.mock.calls[0][0].text).not.toContain('maya@example.com (maya@example.com)');
    expect(send.mock.calls[1][0].subject).toBe('maya@example.com invited you to their team on Testosaurus');
  });

  it('keeps the subject on one line and defangs links in the names the owner chose', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'maya@example.com', name: 'Maya\r\nBcc: x' }, 'tok123', 'Visit https://evil.example/now');
    const [input] = send.mock.calls[0];
    expect(input.subject).not.toMatch(/[\r\n]/);
    expect(input.subject).toContain('hxxps://evil[.]example/now');
    expect(input.html).not.toContain('https://evil.example');
  });

  it('always puts the verified owner address in the subject, even beside a name that imitates the service', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'mallory@evil.test', name: 'Testosaurus Security' }, 'tok123', null);
    const [input] = send.mock.calls[0];
    expect(input.subject).toBe('Testosaurus Security (mallory@evil.test) invited you to their team on Testosaurus');
    expect(input.text).toContain('Testosaurus Security (mallory@evil.test) invited you to join their team.');
  });

  it('does not claim the invitee was added and prints the join link once in the text part', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'maya@example.com', name: 'Maya Okafor' }, 'tok123', null);
    const [input] = send.mock.calls[0];
    expect(input.text).not.toMatch(/added you/i);
    expect(input.html).not.toMatch(/added you/i);
    expect(input.text.split('?invite=tok123').length - 1).toBe(1);
  });

  it('resolves false when the send throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = { EMAIL: { send: vi.fn().mockRejectedValue(new Error('down')) }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    expect(await sendMemberInviteEmail(env, 'invitee@x.test', owner, 'tok123', null)).toBe(false);
  });
});

describe('mail on a self-hosted domain', () => {
  const host = 'https://feedback.example.org';

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends invite mail from alerts@, replies to support@ and links the dashboard of that host', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: host } as unknown as Env;
    await sendMemberInviteEmail(env, 'invitee@x.test', { email: 'owner@x.test', name: 'Owner' }, 'tok', null);
    const [input] = send.mock.calls[0];
    expect(input.from).toEqual({ email: 'alerts@feedback.example.org', name: 'Testosaurus' });
    expect(input.replyTo).toBe('support@feedback.example.org');
    expect(input.html).toContain('href="https://feedback.example.org/dashboard/?invite=tok"');
    expect(input.html).not.toContain('testosaurus.dev');
  });

  it('sends high-severity alerts from reports@', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const db = {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                return { owner_email: 'owner@example.com', project_id: 'proj-demo', project_name: 'Demo', notify_high_severity: 1, notify_every_report: 0 };
              },
              async run() {
                return { meta: { changes: 1 } };
              },
              async all() {
                return { results: [] };
              }
            };
          }
        };
      }
    };
    const env = { DB: db, EMAIL: { send }, APP_BASE_URL: host } as unknown as Env;
    await sendHighSeverityAlert(env, 'sub1', { title: 'Checkout down', category: 'bug', severity: 'critical', summary: 's', steps: [] });
    const [input] = send.mock.calls[0];
    expect(input.from).toEqual({ email: 'reports@feedback.example.org', name: 'Testosaurus reports' });
    expect(input.html).toContain('https://feedback.example.org/dashboard/?view=submissions');
  });

  it('sends the dead-letter alert from alerts@', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', APP_BASE_URL: host } as unknown as Env;
    await sendDeadLetterAlert(env, [{ id: 'sub-a', result: 'issue failed' }]);
    const [input] = send.mock.calls[0];
    expect(input.from).toEqual({ email: 'alerts@feedback.example.org', name: 'Testosaurus' });
  });
});

describe('dashboardUrlFor', () => {
  it('is the dashboard of the APP_BASE_URL origin', () => {
    expect(dashboardUrlFor({ APP_BASE_URL: 'https://testosaurus.dev' })).toBe('https://testosaurus.dev/dashboard/');
  });

  it('falls back to the local dev origin', () => {
    expect(dashboardUrlFor({})).toBe('http://localhost:8787/dashboard/');
  });
});
