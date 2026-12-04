import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { createAuth } from './auth';
import { checkUsageAlerts } from './alerts';
import { checkBalanceAlerts } from './balance-alerts';
import { sendBetaExpiryNotices, sendBetaGrantDepletedNotices } from './beta-expiry-notices';
import { sendConnectNotice } from './connect-notice';
import { metricsDigestEmail } from './metrics-digest';
import { sendDeadLetterAlert, sendHighSeverityAlert, sendMemberInviteEmail } from './notify';
import { applyPlanSync, addTopupCredit } from './db/billing';
import { putSample } from './db/metering';
import { insertUpload } from './db/storage';
import { currentPeriod } from './db/usage';
import type { MetricsDocument } from './db/metrics';
import type { Env } from './types';

const BASE_URL = 'http://localhost:8787';
const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const PASSWORD = 'password123';
const GB = 1024 * 1024 * 1024;
const MAIL_POSES = ['testo-keymaster.png', 'testo-bouncer.png', 'testo-newsdesk.png', 'testo-error-outlined.png', 'testo-empty-outlined.png', 'testo-loading.png'];
const GRINNING_POSES = ['testo-keymaster.png', 'testo-bouncer.png', 'testo-newsdesk.png', 'testo-book-concerned.png', 'testo-usage-limit.png', 'testo-pyjamas.png', 'testo-big-find.png'];
const FRIENDLY_MAILS = ['confirm email', 'reset password', 'team invite', 'agent connected', 'weekly digest, operator'];
const IGNORE_PARAGRAPH = 'margin:20px 0 0 0;font-family';

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

interface Collected {
  label: string;
  mail: Mail;
  ignore: string | null;
  pose: string | null;
}

const collected: Collected[] = [];
const sent: Mail[] = [];

function recordingEnv(db: D1Database, extra: Record<string, unknown> = {}): Env {
  const EMAIL = { send: vi.fn(async (message: Mail) => { sent.push(message); return { messageId: 'm' }; }) };
  return { ...SANDBOX_BILLING_ENV, DB: db, AUTH_SECRET: SECRET, APP_BASE_URL: BASE_URL, EMAIL, OPERATOR_EMAIL: 'operator@example.com', RESOURCE_INCLUDED_STORAGE_PRO: '1', ...extra } as unknown as Env;
}

function post(path: string, body: Record<string, unknown>, cookie?: string): Request {
  return new Request(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });
}

function take(label: string, to: string, ignore: string | null, pose: string | null, subject?: string): void {
  const mail = [...sent].reverse().find((message) => message.to === to && (subject === undefined || message.subject === subject));
  expect(mail, `${label} to ${to}`).toBeDefined();
  collected.push({ label, mail: mail!, ignore, pose });
}

async function owner(db: D1Database, email: string): Promise<string> {
  const id = await seedUser(db, email, PASSWORD, 'Maya Okafor');
  await db.prepare('UPDATE user SET emailVerified = 1 WHERE id = ?').bind(id).run();
  return id;
}

async function seedAlertSubmission(db: D1Database, ownerId: string, projectId: string, submissionId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(projectId, ownerId, 'Pocket Recipes', now).run();
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(submissionId, projectId, 'tok', 'raw', '{}', now).run();
}

async function seedBalanceOwner(db: D1Database, email: string, balanceMicros: number): Promise<void> {
  const id = await owner(db, email);
  await addTopupCredit(db, id, 10_000_000, `cs_${email}`, `pi_${email}`);
  await db.prepare('UPDATE billing_state SET balance_micros = ? WHERE user_id = ?').bind(balanceMicros, id).run();
}

function digestFixture(): MetricsDocument {
  return {
    generatedAt: '2026-09-07T12:00:00.000Z',
    funnel: { signups30d: 2, signupsTotal: 5, integrated: 3, activated7d: 1, paid: 2 },
    ttv: { medianMinutes: 7200, p90Minutes: 17280 },
    activity: { wau: 3, mau: 4 },
    cohorts: [],
    revenue: { planMix: { free: 3, pro: 1, enterprise: 1 }, topups30d: { count: 1, micros: 2_500_000 }, upgrades30d: 1, churn30d: 1, churn30dApprox: true }
  };
}

beforeAll(async () => {
  const db = await createTestD1();
  const env = recordingEnv(db);
  const auth = createAuth(env);

  await auth.handler(post('/api/auth/sign-up/email', { email: 'new-user@example.com', password: PASSWORD, name: 'New', callbackURL: '/dashboard/' }));
  take('confirm email', 'new-user@example.com', "If you didn't sign up, ignore this email.", 'testo-keymaster.png');

  await owner(db, 'existing@example.com');
  await auth.handler(post('/api/auth/sign-up/email', { email: 'existing@example.com', password: PASSWORD, name: 'Other' }));
  take('already have an account', 'existing@example.com', "If it wasn't you, ignore this email.", 'testo-loading.png');

  await auth.handler(post('/api/auth/request-password-reset', { email: 'existing@example.com', redirectTo: `${BASE_URL}/dashboard/` }));
  take('reset password', 'existing@example.com', "If you didn't ask for this, ignore this email; your password stays the same.", 'testo-keymaster.png', 'Reset your Testosaurus password');

  await owner(db, 'old@example.com');
  const signIn = await auth.handler(post('/api/auth/sign-in/email', { email: 'old@example.com', password: PASSWORD }));
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
  await auth.handler(post('/api/auth/change-email', { newEmail: 'new@example.com', currentPassword: PASSWORD, callbackURL: `${BASE_URL}/dashboard/` }, cookie));
  take('email change, new address', 'new@example.com', "If you didn't ask for this, ignore this email; your sign-in email stays the same.", 'testo-loading.png');
  take('email change, old address', 'old@example.com', null, 'testo-error-outlined.png', 'Your Testosaurus sign-in email may change');

  await sendMemberInviteEmail(env, 'invitee@example.com', { email: 'maya@example.com', name: 'Maya Okafor' }, 'a'.repeat(32), 'Pocket Recipes');
  take('team invite', 'invitee@example.com', "If you don't know them, ignore this email.", 'testo-bouncer.png');

  const alertOwner = await owner(db, 'alert-owner@example.com');
  await seedAlertSubmission(db, alertOwner, 'p-critical', 's-critical');
  await seedAlertSubmission(db, alertOwner, 'p-high', 's-high');
  await db.prepare('UPDATE projects SET notify_every_report = 0 WHERE owner_id = ?').bind(alertOwner).run();
  const report = { title: 'Saving a recipe fails with a server error', category: 'bug' as const, summary: 'Saving returns 500.', steps: ['Open a recipe', 'Tap save'] };
  await sendHighSeverityAlert(env, 's-critical', { ...report, severity: 'critical' });
  take('critical alert', 'alert-owner@example.com', 'You get this because email alerts are on for Pocket Recipes.', 'testo-error-outlined.png', '[Critical] Pocket Recipes: Saving a recipe fails with a server error');
  await sendHighSeverityAlert(env, 's-high', { ...report, severity: 'high' });
  take('high alert', 'alert-owner@example.com', 'You get this because email alerts are on for Pocket Recipes.', 'testo-loading.png', '[High] Pocket Recipes: Saving a recipe fails with a server error');

  await sendConnectNotice(env, {
    email: 'connect-owner@example.com',
    client: 'claude-code',
    keyName: 'Claude Code on maya-laptop · Pocket Recipes',
    projectName: 'Pocket Recipes',
    domains: ['example.com'],
    requester: { country: 'DE', city: 'Berlin' },
    approver: { country: 'DE', city: 'Berlin' },
    consumer: { country: 'DE', city: 'Berlin' },
    connectedAt: new Date('2026-10-16T14:02:00.000Z'),
    deviceName: 'maya-laptop'
  });
  take('agent connected', 'connect-owner@example.com', null, 'testo-keymaster.png');

  const usageOwner = await owner(db, 'usage-owner@example.com');
  await applyPlanSync(db, usageOwner, 'pro', 'sub_usage');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p-usage', usageOwner, 'Stored', new Date().toISOString()).run();
  await insertUpload(db, 'shots/p-usage/usage.png', 'p-usage', 'screenshot', 0.9 * GB);
  await putSample(db, usageOwner, 'storage', `${currentPeriod()}-01`, 0.9 * GB);
  await checkUsageAlerts(db, env, env.EMAIL);
  take('usage alert', 'usage-owner@example.com', 'You get this because usage alerts are on.', 'testo-loading.png');

  await seedBalanceOwner(db, 'balance-low@example.com', 1_000_000);
  await seedBalanceOwner(db, 'balance-zero@example.com', 0);
  await checkBalanceAlerts(db, env, env.EMAIL);
  take('balance low', 'balance-low@example.com', 'You get this because balance alerts are on.', 'testo-loading.png');
  take('balance empty', 'balance-zero@example.com', 'You get this because balance alerts are on.', 'testo-empty-outlined.png');

  const betaOwner = await seedUser(db, 'beta-tester@example.com', PASSWORD, 'Tester');
  await db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,sponsored_balance_micros,sponsored_granted_micros,created_by,updated_at) VALUES (?,'beta',?,?,?,?,'operator-1',?)")
    .bind(betaOwner, '2026-10-10T00:00:00.000Z', '2026-12-31T23:59:59.999Z', 0, 10_000_000, '2026-10-10T00:00:00.000Z')
    .run();
  await sendBetaExpiryNotices(env, new Date('2026-12-18T03:00:00.000Z'));
  take('beta expiry, tester', 'beta-tester@example.com', null, 'testo-loading.png');
  take('beta expiry, operator', 'operator@example.com', null, null, 'Testosaurus: beta for beta-tester@example.com ends in 13 days');
  await sendBetaGrantDepletedNotices(env, new Date('2026-12-02T03:00:00.000Z'));
  take('beta grant used up, operator', 'operator@example.com', null, null, 'Testosaurus: beta AI grant used up for beta-tester@example.com');

  await sendDeadLetterAlert(env, [{ id: 'sub-a', result: 'issue failed' }]);
  take('dead letter, operator', 'operator@example.com', null, null, 'Testosaurus: 1 analysis ended in the dead-letter queue');

  const digest = metricsDigestEmail(env, digestFixture());
  collected.push({ label: 'weekly digest, operator', mail: { to: 'operator@example.com', subject: digest.subject, text: digest.text, html: digest.html }, ignore: null, pose: 'testo-newsdesk.png' });
}, 60_000);

function escaped(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
}

function visible(mail: Mail): string {
  return `${mail.subject}\n${mail.text.replace(/https?:\/\/\S+/g, '')}\n${mail.html.replace(/<[^>]+>/g, ' ')}`;
}

describe('every mail the product sends', () => {
  it('was collected for each kind', () => {
    expect(collected.map((entry) => entry.label)).toEqual([
      'confirm email',
      'already have an account',
      'reset password',
      'email change, new address',
      'email change, old address',
      'team invite',
      'critical alert',
      'high alert',
      'agent connected',
      'usage alert',
      'balance low',
      'balance empty',
      'beta expiry, tester',
      'beta expiry, operator',
      'beta grant used up, operator',
      'dead letter, operator',
      'weekly digest, operator'
    ]);
  });

  it('carries exactly one safe-to-ignore line where ignoring is safe, and none where a reader must act or an operator reads it', () => {
    for (const { label, mail, ignore } of collected) {
      const paragraphs = mail.html.split(IGNORE_PARAGRAPH).length - 1;
      if (ignore === null) {
        expect(paragraphs, label).toBe(0);
        continue;
      }
      expect(paragraphs, label).toBe(1);
      expect(mail.html.split(escaped(ignore)).length - 1, label).toBe(1);
      expect(mail.text.split(ignore).length - 1, label).toBe(1);
    }
  });

  it('draws no green button and an ink one', () => {
    for (const { label, mail } of collected) {
      expect(mail.html.toLowerCase(), label).not.toContain('#4ade80');
      if (mail.html.includes('padding:14px 24px')) expect(mail.html, label).toContain('<td bgcolor="#0b0f0c" style="border-radius:4px;">');
    }
  });

  it('shows one 88 px pose from the mail list, or none where the mail names none', () => {
    for (const { label, mail, pose } of collected) {
      const images = [...mail.html.matchAll(/<img src="http:\/\/localhost:8787\/assets\/testo\/([^"]+)" width="(\d+)"/g)];
      if (pose === null) {
        expect(images, label).toHaveLength(0);
        continue;
      }
      expect(images, label).toHaveLength(1);
      expect(images[0][1], label).toBe(pose);
      expect(MAIL_POSES, label).toContain(images[0][1]);
      expect(images[0][2], label).toBe('88');
    }
  });

  it('keeps grinning poses to the friendly mails and gives every other mail a calm or worried one', () => {
    for (const { label, pose } of collected) {
      if (pose === null || FRIENDLY_MAILS.includes(label)) continue;
      expect(GRINNING_POSES, label).not.toContain(pose);
    }
  });

  it('names coding runs and offers no way to buy credit in both balance mails', () => {
    for (const label of ['balance low', 'balance empty']) {
      const { mail } = collected.find((entry) => entry.label === label)!;
      expect(mail.text.toLowerCase(), label).toContain('coding runs');
      expect(mail.html, label).toContain('>open usage</a>');
      expect(visible(mail), label).not.toMatch(/overage|top up|top-up|add credit|prepaid/i);
    }
  });

  it('says app, never project, in what a builder reads', () => {
    for (const { label, mail } of collected) {
      if (!label.endsWith('operator')) expect(visible(mail), label).not.toMatch(/\bprojects?\b/i);
    }
  });

  it('puts an eyebrow in every mail a user receives', () => {
    for (const { label, mail } of collected) {
      if (label.endsWith('operator')) continue;
      expect(mail.html, label).toMatch(/font-family:Menlo, Consolas, monospace;font-size:12px;/);
    }
  });
});
