import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { currentPeriod } from './db/usage';
import { countOccupiedSeats, getResourceSettings, getSamples, recordUsage } from './db/metering';
import type { ResourceSettings } from './db/metering';
import { getStorageUsage } from './db/storage';
import { RESOURCES_BY_ID, daysInMonth, formatEuroCents, formatRate, gbMonthsFromDailyBytes, includedFor, planAllowsOverage, rateMicrosFor, type PlanId, type ResourceDef } from './monetization';
import { resolveAccountAccess } from './account-access';
import { getPromotionalCreditSummary } from './db/promotional-grants';
import { billingPurchaseBlock, stripeConfigured } from './billing-mode';
import { brandedEmail, escapeHtml } from './email-template';
import { deliverEmail, mailboxAddress } from './email-send';
import { dashboardUrlFor, listUnsubscribeHeaders } from './notify';

const GB_BYTES = 1024 * 1024 * 1024;

const ALERTABLE_RESOURCES: string[] = Object.values(RESOURCES_BY_ID)
  .filter((def) => def.kind === 'metered' && def.alertable)
  .map((def) => def.id);

type Secrets = Record<string, string | undefined>;

interface UsageAlert {
  def: ResourceDef;
  capacity: boolean;
  usage: number;
  included: number;
  pct: number;
  threshold: number;
  overageAllowed: boolean;
  overageAvailable: boolean;
  purchasesBlocked: boolean;
  promotionalMicros: number;
}

interface AlertOwner {
  ownerId: string;
  email: string;
  plan: PlanId;
  purchasesBlocked: boolean;
  metered: Map<string, number>;
}

function roundedUnits(value: number): number {
  return Math.round(value * 100) / 100;
}

function amountLabel(def: ResourceDef, value: number): string {
  if (def.hasNumericValue) return formatEuroCents(value);
  const rounded = roundedUnits(value);
  const noun = rounded === 1 || def.unit.endsWith('s') ? def.unit : `${def.unit}s`;
  return `${rounded} ${noun}`;
}

function gigabytes(bytes: number): string {
  return `${roundedUnits(bytes / GB_BYTES)} GB`;
}

function capacityText(alert: UsageAlert, pctLabel: string): string {
  const stored = `Your workspace stores ${gigabytes(alert.usage)} of its ${gigabytes(alert.included)} storage (${pctLabel}). New screenshot and replay uploads are refused at 100%.`;
  const next = alert.purchasesBlocked
    ? 'Delete old reports or their screenshots and replays in the dashboard to free space.'
    : alert.overageAvailable
      ? 'Delete old reports or files to free space, or turn on extra usage for storage in settings → billing & usage to keep uploading.'
      : 'Delete old reports or files to free space, or upgrade your plan to keep uploading.';
  return `${stored} ${next}`;
}

function stopRemedy(alert: UsageAlert): string {
  return alert.overageAvailable ? 'turn on extra usage in settings → billing & usage to keep going.' : 'upgrade your plan to keep going.';
}

function promotionalPolicy(alert: UsageAlert, included: string): string {
  const promotional = `AI usage above the included ${included} uses your promotional AI credit (${formatEuroCents(alert.promotionalMicros)} left)`;
  return alert.overageAllowed
    ? `${promotional} first, then is drawn from your prepaid balance at catalog token rates + 5%.`
    : `${promotional}, then stops; ${stopRemedy(alert)}`;
}

function meteredText(secrets: Secrets, alert: UsageAlert, pctLabel: string): string {
  const { def } = alert;
  const included = amountLabel(def, alert.included);
  const used = `Your workspace used ${pctLabel} of the included ${included} for ${def.label} this month (${amountLabel(def, alert.usage)} of ${included}).`;
  const policy = alert.promotionalMicros > 0
    ? promotionalPolicy(alert, included)
    : alert.overageAllowed
      ? def.hasNumericValue
        ? `AI usage above the included ${included} is drawn from your prepaid balance at catalog token rates + 5%.`
        : `Usage above the included ${included} keeps going at ${formatRate(def, secrets)}.`
      : `Usage stops at the included ${included}; ${stopRemedy(alert)}`;
  return `${used} ${policy}`;
}

function usageAlertEmail(env: Pick<Env, 'APP_BASE_URL'>, secrets: Secrets, alert: UsageAlert, usageUrl: string): { subject: string; text: string; html: string } {
  const pctLabel = `${Math.round(alert.pct)}%`;
  const body = alert.capacity ? capacityText(alert, pctLabel) : meteredText(secrets, alert, pctLabel);
  const branded = brandedEmail(env, {
    preheader: `${alert.def.label} at ${pctLabel} of plan`,
    mascot: { file: 'testo-loading.png', alt: 'Testo walking calmly' },
    eyebrow: { text: 'usage' },
    heading: `${alert.def.label} at ${pctLabel}`,
    bodyHtml: `<p style="margin:0 0 12px 0;">${escapeHtml(body)}</p>`,
    bodyText: body,
    button: { label: 'Open billing & usage', href: usageUrl },
    ignoreLine: 'You get this because usage alerts are on.',
    footerNote: `Threshold: ${alert.threshold}%. You get one notice per resource and month.`,
    manageAlertsUrl: usageUrl
  });
  return { subject: 'Testosaurus usage alert', text: branded.text, html: branded.html };
}

async function collectMeteredUsage(db: D1Database, period: string): Promise<Map<string, Map<string, number>>> {
  const owners = new Map<string, Map<string, number>>();
  const usageOf = (ownerId: string): Map<string, number> => {
    const existing = owners.get(ownerId);
    if (existing) return existing;
    const created = new Map<string, number>();
    owners.set(ownerId, created);
    return created;
  };
  const rollups = (await db.prepare("SELECT owner_id, units FROM resource_usage WHERE period = ? AND resource = 'ai'")
    .bind(period)
    .all()) as { results: Array<{ owner_id: string; units: string }> };
  for (const row of rollups.results) usageOf(row.owner_id).set('ai', Number(row.units));
  const periods = (await db.prepare('SELECT user_id, submissions FROM usage_periods WHERE period = ?')
    .bind(period)
    .all()) as { results: Array<{ user_id: string; submissions: number }> };
  for (const row of periods.results) usageOf(row.user_id).set('submissions', Number(row.submissions));
  const sampled = (await db.prepare('SELECT DISTINCT owner_id FROM resource_samples WHERE day LIKE ?')
    .bind(`${period}-%`)
    .all()) as { results: Array<{ owner_id: string }> };
  for (const row of sampled.results) usageOf(row.owner_id);
  return owners;
}

async function capacityAlert(db: D1Database, secrets: Secrets, owner: AlertOwner, settings: ResourceSettings, overageAvailable: boolean): Promise<UsageAlert | null> {
  const def = RESOURCES_BY_ID.storage;
  const includedBytes = Math.round(includedFor(secrets, def, owner.plan) * GB_BYTES);
  if (includedBytes <= 0) return null;
  const { used } = await getStorageUsage(db, owner.ownerId);
  if (used <= 0) return null;
  const pct = (used / includedBytes) * 100;
  if (pct < settings.alertThresholdPct) return null;
  return { def, capacity: true, usage: used, included: includedBytes, pct, threshold: settings.alertThresholdPct, overageAllowed: false, overageAvailable, purchasesBlocked: owner.purchasesBlocked, promotionalMicros: 0 };
}

async function meteredUsage(db: D1Database, owner: AlertOwner, resourceId: string, period: string): Promise<number | undefined> {
  if (resourceId === 'storage') return gbMonthsFromDailyBytes(await getSamples(db, owner.ownerId, 'storage', period), daysInMonth(period));
  if (resourceId === 'seats') {
    const members = await countOccupiedSeats(db, owner.ownerId);
    return members > 0 ? members + 1 : undefined;
  }
  return owner.metered.get(resourceId);
}

async function ownerAlerts(db: D1Database, secrets: Secrets, owner: AlertOwner, period: string): Promise<UsageAlert[]> {
  const alerts: UsageAlert[] = [];
  const resourceIds = owner.purchasesBlocked ? ['storage'] : ALERTABLE_RESOURCES;
  for (const resourceId of resourceIds) {
    const def = RESOURCES_BY_ID[resourceId];
    const settings = await getResourceSettings(db, owner.ownerId, resourceId);
    if (settings.alertThresholdPct <= 0) continue;
    const included = includedFor(secrets, def, owner.plan);
    if (included <= 0) continue;
    const overageAvailable = !owner.purchasesBlocked && planAllowsOverage(secrets, def, owner.plan) && rateMicrosFor(secrets, def) !== null;
    const overageAllowed = overageAvailable && settings.overageAllowed;
    if (resourceId === 'storage' && !overageAllowed) {
      const alert = await capacityAlert(db, secrets, owner, settings, overageAvailable);
      if (alert) alerts.push(alert);
      continue;
    }
    const usage = await meteredUsage(db, owner, resourceId, period);
    if (usage === undefined || usage <= 0) continue;
    const pct = (usage / included) * 100;
    if (pct < settings.alertThresholdPct) continue;
    const promotionalMicros = def.hasNumericValue ? (await getPromotionalCreditSummary(db, owner.ownerId)).availableMicros : 0;
    alerts.push({ def, capacity: false, usage, included, pct, threshold: settings.alertThresholdPct, overageAllowed, overageAvailable, purchasesBlocked: false, promotionalMicros });
  }
  return alerts;
}

async function deliverUsageAlert(db: D1Database, env: Env, email: Env['EMAIL'], owner: AlertOwner, alert: UsageAlert, period: string): Promise<boolean> {
  const secrets = env as unknown as Secrets;
  const idempotencyKey = `alert:${alert.def.id}:${owner.ownerId}:${period}`;
  const recorded = await recordUsage(db, {
    ownerId: owner.ownerId,
    resource: alert.def.id,
    period,
    units: 0,
    idempotencyKey,
    meta: { pct: roundedUnits(alert.pct), threshold: alert.threshold, ...(alert.capacity ? { measure: 'live_bytes' } : {}) }
  });
  if (!recorded) return false;
  const usageUrl = `${dashboardUrlFor(env)}?view=usage`;
  const mail = usageAlertEmail(env, secrets, alert, usageUrl);
  const delivered = await deliverEmail({ EMAIL: email, APP_BASE_URL: env.APP_BASE_URL }, {
    to: owner.email,
    from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    headers: listUnsubscribeHeaders(usageUrl)
  }, 'usage_alert');
  if (delivered) return true;
  await db.prepare('DELETE FROM usage_events WHERE idempotency_key = ?').bind(idempotencyKey).run();
  console.error(JSON.stringify({ event: 'alert.send_failed', kind: 'usage', resource: alert.def.id }));
  return false;
}

export async function checkUsageAlerts(db: D1Database, env: Env, email: Env['EMAIL']): Promise<number> {
  if (!stripeConfigured(env)) return 0;
  const secrets = env as unknown as Secrets;
  const period = currentPeriod();
  const usage = await collectMeteredUsage(db, period);
  let sent = 0;
  for (const [ownerId, metered] of usage) {
    const user = (await db.prepare('SELECT email, emailVerified FROM user WHERE id = ?').bind(ownerId).first()) as {
      email?: string | null;
      emailVerified?: number | null;
    } | null;
    if (!user?.email || Number(user.emailVerified) !== 1) continue;
    const access = await resolveAccountAccess(db, ownerId);
    if (access.internal) continue;
    const owner: AlertOwner = {
      ownerId,
      email: user.email,
      plan: access.effectivePlan,
      purchasesBlocked: (await billingPurchaseBlock(env, ownerId)) !== null,
      metered
    };
    for (const alert of await ownerAlerts(db, secrets, owner, period)) {
      if (await deliverUsageAlert(db, env, email, owner, alert, period)) sent += 1;
    }
  }
  return sent;
}
