import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { brandedEmail, escapeHtml } from './email-template';
import { deliverEmail, mailboxAddress } from './email-send';
import { dashboardUrlFor } from './notify';
import { currentPeriod, getPeriodUsage } from './db/usage';
import { countUsageEvents } from './db/metering';
import { formatEuros, resourceDef } from './monetization';
import { logError } from './log';

const DAY_MS = 86_400_000;
const THRESHOLDS_DAYS = [0, 3, 14];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface ExpiringBeta {
  owner_id: string;
  email: string;
  expires_at: string;
  sponsored_balance_micros: number;
}

interface DepletedBeta {
  owner_id: string;
  email: string;
  sponsored_granted_micros: number;
}

interface Notice {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function utcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function daysUntil(expiresAt: string, now: Date): number {
  return Math.round((utcDay(new Date(expiresAt)) - utcDay(now)) / DAY_MS);
}

function whenPhrase(days: number): string {
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

async function claimNotice(db: D1Database, ownerId: string, key: string, period: string, meta: Record<string, unknown>): Promise<boolean> {
  const inserted = await db
    .prepare("INSERT OR IGNORE INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'beta', ?, '0', ?, ?, ?)")
    .bind(crypto.randomUUID(), ownerId, period, key, JSON.stringify(meta), new Date().toISOString())
    .run();
  return (inserted.meta?.changes ?? 0) === 1;
}

async function releaseNotice(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM usage_events WHERE idempotency_key = ?').bind(key).run();
}

async function sendNotice(env: Env, ownerId: string, key: string, period: string, meta: Record<string, unknown>, build: () => Promise<Notice> | Notice, kind: string): Promise<boolean> {
  if (!(await claimNotice(env.DB, ownerId, key, period, meta))) return false;
  try {
    const notice = await build();
    const delivered = await deliverEmail(env, { to: notice.to, from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' }, subject: notice.subject, html: notice.html, text: notice.text }, kind);
    if (!delivered) await releaseNotice(env.DB, key);
    return delivered;
  } catch (err) {
    await releaseNotice(env.DB, key).catch(() => undefined);
    throw err;
  }
}

async function attemptNotice(failures: unknown[], context: Record<string, unknown>, send: () => Promise<boolean>): Promise<number> {
  try {
    return (await send()) ? 1 : 0;
  } catch (err) {
    logError('beta_notice.failed', err, context);
    failures.push(err);
    return 0;
  }
}

function throwIfAny(failures: unknown[], label: string): void {
  if (failures.length > 0) throw new Error(`${failures.length} ${label} could not be sent`);
}

async function testerNotice(env: Env, row: ExpiringBeta, days: number, now: Date): Promise<Notice> {
  const period = currentPeriod(now);
  const limits = env as unknown as Record<string, string | undefined>;
  const [periodUsage, aiMicros] = await Promise.all([getPeriodUsage(env.DB, row.owner_id, period), countUsageEvents(env.DB, row.owner_id, period, 'ai')]);
  const reportsUsed = periodUsage?.submissions ?? 0;
  const freeReports = resourceDef(limits, 'submissions').included.free;
  const freeAi = resourceDef(limits, 'ai').included.free;
  const freeRetentionDays = resourceDef(limits, 'retention').included.free;
  const date = formatDate(row.expires_at);
  const grant = row.sponsored_balance_micros > 0 ? ` Your remaining ${formatEuros(row.sponsored_balance_micros)} AI grant is paused and comes back if the beta is extended.` : '';
  const body = `Your Testosaurus beta access ends ${whenPhrase(days)}, on ${date} (UTC). After that your account goes back to the Free plan: ${freeReports} reports a month and ${formatEuros(freeAi)} of included AI analysis. This month you have used ${reportsUsed} of ${freeReports} reports and ${formatEuros(aiMicros)} of ${formatEuros(freeAi)} included AI analysis.${grant} Your apps and tokens stay. Free keeps reports for ${freeRetentionDays} days, so reports older than ${freeRetentionDays} days are removed at the next clean-up; export each app first under settings → data → export data if you want to keep them. To ask for an extension, email ${mailboxAddress(env, 'support')}.`;
  const branded = brandedEmail(env, {
    preheader: `Your beta access ends on ${date}`,
    mascot: { file: 'testo-loading.png', alt: 'Testo walking calmly' },
    eyebrow: { text: 'beta' },
    heading: days <= 0 ? 'Your beta access ends today' : 'Your beta access is ending',
    bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`,
    bodyText: body,
    button: { label: 'Open your dashboard', href: dashboardUrlFor(env) },
    footerNote: 'You get one notice at 14 days, 3 days and on the last day.'
  });
  return { to: row.email, subject: `Testosaurus: your beta access ends ${whenPhrase(days)}`, html: branded.html, text: branded.text };
}

function operatorNotice(env: Pick<Env, 'APP_BASE_URL'>, to: string, row: ExpiringBeta, days: number): Notice {
  const date = formatDate(row.expires_at);
  const body = `${row.email}'s beta access ends ${whenPhrase(days)}, on ${date} (UTC). Their remaining AI grant is ${formatEuros(row.sponsored_balance_micros)}. Extend it from Beta access in the dashboard, or let it lapse to the Free plan.`;
  const branded = brandedEmail(env, { heading: 'A beta tester is about to expire', bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`, bodyText: body });
  return { to, subject: `Testosaurus: beta for ${row.email} ends ${whenPhrase(days)}`, html: branded.html, text: branded.text };
}

function depletedNotice(env: Pick<Env, 'APP_BASE_URL'>, to: string, row: DepletedBeta): Notice {
  const body = `${row.email} has used the whole ${formatEuros(row.sponsored_granted_micros)} beta AI grant. Report analysis beyond their monthly allowance is skipped until you add credit from Beta access in the dashboard.`;
  const branded = brandedEmail(env, { heading: 'A beta AI grant is used up', bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`, bodyText: body });
  return { to, subject: `Testosaurus: beta AI grant used up for ${row.email}`, html: branded.html, text: branded.text };
}

export async function sendBetaExpiryNotices(env: Env, now = new Date()): Promise<number> {
  const horizon = new Date(now.getTime() + (Math.max(...THRESHOLDS_DAYS) + 1) * DAY_MS).toISOString();
  const rows = await env.DB.prepare(
    "SELECT a.owner_id, u.email, a.expires_at, a.sponsored_balance_micros FROM account_access a JOIN user u ON u.id = a.owner_id WHERE a.kind = 'beta' AND a.expires_at > ? AND a.expires_at <= ? ORDER BY a.expires_at"
  )
    .bind(now.toISOString(), horizon)
    .all<ExpiringBeta>();
  const period = currentPeriod(now);
  const failures: unknown[] = [];
  let sent = 0;
  for (const row of rows.results) {
    const days = daysUntil(row.expires_at, now);
    const threshold = THRESHOLDS_DAYS.find((limit) => days <= limit);
    if (threshold === undefined) continue;
    const key = `beta-expiry:${row.owner_id}:${row.expires_at}:${threshold}`;
    const meta = { threshold, expiresAt: row.expires_at };
    const context = { ownerId: row.owner_id, threshold };
    if (row.email) sent += await attemptNotice(failures, context, () => sendNotice(env, row.owner_id, key, period, meta, () => testerNotice(env, row, days, now), 'beta_expiry'));
    const operatorAddress = env.OPERATOR_EMAIL;
    if (operatorAddress) sent += await attemptNotice(failures, context, () => sendNotice(env, row.owner_id, `${key}:operator`, period, meta, () => operatorNotice(env, operatorAddress, row, days), 'beta_expiry_operator'));
  }
  throwIfAny(failures, 'beta expiry notices');
  return sent;
}

export async function sendBetaGrantDepletedNotices(env: Env, now = new Date()): Promise<number> {
  const to = env.OPERATOR_EMAIL;
  if (!to) return 0;
  const rows = await env.DB.prepare(
    "SELECT a.owner_id, u.email, a.sponsored_granted_micros FROM account_access a JOIN user u ON u.id = a.owner_id WHERE a.kind = 'beta' AND a.expires_at > ? AND a.sponsored_balance_micros = 0 AND a.sponsored_granted_micros > 0"
  )
    .bind(now.toISOString())
    .all<DepletedBeta>();
  const period = currentPeriod(now);
  const failures: unknown[] = [];
  let sent = 0;
  for (const row of rows.results) {
    sent += await attemptNotice(failures, { ownerId: row.owner_id }, () => sendNotice(env, row.owner_id, `beta-grant-empty:${row.owner_id}:${row.sponsored_granted_micros}`, period, { grantedMicros: row.sponsored_granted_micros }, () => depletedNotice(env, to, row), 'beta_grant_empty'));
  }
  throwIfAny(failures, 'beta grant notices');
  return sent;
}
