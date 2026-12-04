import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { aiDailyCapMicros } from './config';
import { getBillingState } from './db/billing';
import { countOccupiedSeats, countUsageEvents, getRollup, getResourceSettings, getSamples } from './db/metering';
import { getStorageUsage } from './db/storage';
import { aiMicrosSince, getPeriodUsage } from './db/usage';
import {
  RESOURCES,
  RESOURCES_BY_ID,
  UNLIMITED,
  daysInMonth,
  entitlementFor,
  formatEuros,
  gbMonthsFromDailyBytes,
  overageUnits,
  resourceDef,
  seatMonthsFromDailyCounts
} from './monetization';
import type { PlanId, ResourceDef } from './monetization';
import { getPromotionalCreditSummary } from './db/promotional-grants';
import type { AccountAccess } from './account-access';

export interface WorkspaceContext {
  db: D1Database;
  env: Record<string, string | undefined>;
  ownerId: string;
  plan: PlanId;
  access?: AccountAccess;
  promotionalMicros?: number;
}

export interface ResourceUsage {
  usage: number;
  overageUnits: number;
  chargedMicros: number;
  currentBytes?: number;
  currentUnits?: number;
}

export type UsagePolicy = 'overage' | 'stop' | 'included';

export interface DailyAiCap {
  usedMicros: number;
  capMicros: number;
  resetsAt: string;
}

export interface ResourceUsageRow {
  id: string;
  kind: 'metered' | 'entitlement';
  label: string;
  unit: string;
  description: string;
  usage: number;
  usageLabel: string;
  currentBytes?: number;
  currentUnits?: number;
  included: number;
  remaining: number | null;
  overageUnits: number;
  rateMicros: number | null;
  estimatedOverageMicros: number;
  chargedMicros: number;
  period: string;
  overageAllowed: boolean;
  overageAvailable: boolean;
  overageBlocked: boolean;
  policy: UsagePolicy;
  alertThresholdPct: number;
  alertable: boolean;
  behavior: string;
  requiredPlan: 'pro' | 'enterprise' | null;
  dailyCap?: DailyAiCap;
}

export interface UsageReport {
  period: string;
  plan: PlanId;
  purchasedMicros: number;
  promotionalMicros: number;
  promotionalExpiresAt: string | null;
  sponsoredMicros: number;
  resources: ResourceUsageRow[];
  modelBreakdown: ModelUsageBreakdown[];
}

export interface ModelUsageBreakdown {
  model: string;
  events: number;
  promptTokens: number;
  completionTokens: number;
  micros: number;
}

const DEFAULT_ALERT_THRESHOLD_PCT = 80;

function includedOf(ctx: WorkspaceContext, resourceId: string): number {
  if (ctx.access?.internal) return UNLIMITED;
  return resourceDef(ctx.env, resourceId).included[ctx.plan];
}

function trimValue(value: number): number {
  return Math.round(value * 100) / 100;
}

function usageLabel(unit: string, value: number): string {
  const rounded = trimValue(value);
  const noun = rounded === 1 || unit.endsWith('s') ? unit : `${unit}s`;
  return `${rounded} ${noun}`;
}

export async function getResourceUsage(ctx: WorkspaceContext, resourceId: string, period: string): Promise<ResourceUsage> {
  if (resourceId === 'submissions') {
    const row = await getPeriodUsage(ctx.db, ctx.ownerId, period);
    return {
      usage: row?.submissions ?? 0,
      overageUnits: row?.overageSubmissions ?? 0,
      chargedMicros: row?.chargedMicros ?? 0
    };
  }
  if (resourceId === 'storage') {
    const [samples, live, rollup] = await Promise.all([
      getSamples(ctx.db, ctx.ownerId, 'storage', period),
      getStorageUsage(ctx.db, ctx.ownerId),
      getRollup(ctx.db, ctx.ownerId, period, 'storage')
    ]);
    const usage = gbMonthsFromDailyBytes(samples, daysInMonth(period));
    return {
      usage,
      overageUnits: overageUnits(usage, includedOf(ctx, 'storage')),
      chargedMicros: rollup?.chargedMicros ?? 0,
      currentBytes: live.used
    };
  }
  if (resourceId === 'ai') {
    const [usage, rollup] = await Promise.all([
      countUsageEvents(ctx.db, ctx.ownerId, period, 'ai'),
      getRollup(ctx.db, ctx.ownerId, period, 'ai')
    ]);
    return {
      usage,
      overageUnits: overageUnits(usage, includedOf(ctx, 'ai')),
      chargedMicros: rollup?.chargedMicros ?? 0
    };
  }
  if (resourceId === 'ai_reports') {
    const usage = await countUsageEvents(ctx.db, ctx.ownerId, period, 'ai_reports');
    return { usage, overageUnits: overageUnits(usage, includedOf(ctx, 'ai_reports')), chargedMicros: 0 };
  }
  if (resourceId === 'seats') {
    const [occupied, samples, rollup] = await Promise.all([
      countOccupiedSeats(ctx.db, ctx.ownerId),
      getSamples(ctx.db, ctx.ownerId, 'seats', period),
      getRollup(ctx.db, ctx.ownerId, period, 'seats')
    ]);
    const usage = seatMonthsFromDailyCounts(samples, daysInMonth(period));
    return {
      usage,
      overageUnits: overageUnits(usage, includedOf(ctx, 'seats')),
      chargedMicros: rollup?.chargedMicros ?? 0,
      currentUnits: occupied + 1
    };
  }
  throw new Error(`Unknown metered resource: ${resourceId}`);
}

async function dailyAiCap(ctx: WorkspaceContext, now = new Date()): Promise<DailyAiCap> {
  const dayStart = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
  return {
    usedMicros: await aiMicrosSince(ctx.db, ctx.ownerId, dayStart),
    capMicros: aiDailyCapMicros(ctx.env as unknown as Env),
    resetsAt: new Date(Date.parse(dayStart) + 86_400_000).toISOString()
  };
}

async function meteredRow(ctx: WorkspaceContext, period: string, base: ResourceDef): Promise<ResourceUsageRow> {
  const def = resourceDef(ctx.env, base.id);
  const included = includedOf(ctx, base.id);
  const [settings, info, dailyCap] = await Promise.all([
    getResourceSettings(ctx.db, ctx.ownerId, base.id),
    getResourceUsage(ctx, base.id, period),
    base.id === 'ai' && !ctx.access?.internal ? dailyAiCap(ctx) : Promise.resolve(null)
  ]);
  const unlimited = included === UNLIMITED;
  const remaining = unlimited ? null : Math.max(0, included - info.usage);
  const money = base.hasNumericValue;
  const promotionalMicros = base.id === 'ai' && !ctx.access?.internal
    ? ctx.promotionalMicros ?? (await getPromotionalCreditSummary(ctx.db, ctx.ownerId)).availableMicros
    : 0;
  const grantedFunding = base.id === 'ai' && (promotionalMicros > 0 || (ctx.access?.kind === 'beta' && ctx.access.sponsoredBalanceMicros > 0));
  const policy: UsagePolicy = unlimited ? 'included' : grantedFunding ? 'overage' : 'stop';
  const behavior = ctx.access?.internal
    ? base.id === 'ai'
      ? 'Company-funded AI. Actual model cost is tracked; configured agent budgets still apply.'
      : 'No commercial usage limit for this internal workspace.'
    : promotionalMicros > 0
      ? 'After monthly analysis credit and any active beta grant, analysis uses promotional AI credit. Each award keeps its own expiry; using it never charges a card.'
      : ctx.access?.kind === 'beta'
        ? base.id === 'ai'
          ? ctx.access.sponsoredBalanceMicros > 0
            ? 'Pro monthly report analysis is included. Further analysis uses your separate sponsored AI grant; no card or automatic charge.'
            : 'Pro monthly report analysis is included and renews each month. Your sponsored AI grant is used up, so analysis beyond that allowance is paused until an operator adds credit; no card or automatic charge.'
          : `${stopBehaviorFor(base.id, ctx.plan, included, money)} Included Pro capacity applies during your beta; no automatic charge.`
        : unlimited
          ? 'Unlimited on your plan.'
          : stopBehaviorFor(base.id, ctx.plan, included, money);
  return {
    id: base.id,
    kind: 'metered',
    label: def.label,
    unit: def.unit,
    description: def.description,
    usage: info.usage,
    usageLabel: money ? formatEuros(info.usage) : usageLabel(def.unit, info.usage),
    ...(info.currentBytes !== undefined ? { currentBytes: info.currentBytes } : {}),
    ...(info.currentUnits !== undefined ? { currentUnits: info.currentUnits } : {}),
    included,
    remaining,
    overageUnits: info.overageUnits,
    rateMicros: null,
    estimatedOverageMicros: 0,
    chargedMicros: 0,
    period,
    overageAllowed: false,
    overageAvailable: false,
    overageBlocked: false,
    policy,
    alertThresholdPct: settings.alertThresholdPct,
    alertable: !ctx.access?.internal && def.alertable,
    behavior,
    requiredPlan: null,
    ...(dailyCap ? { dailyCap } : {})
  };
}

function stopBehaviorFor(resourceId: string, plan: PlanId, included: number, money: boolean): string {
  if (resourceId === 'storage') return 'Storage capacity stays occupied until uploads are removed. At capacity, new uploads stop; free up space or upgrade.';
  if (resourceId === 'seats') return 'At capacity, new invitations stop. Remove a member or upgrade to Pro for unlimited teammates.';
  if (resourceId === 'ai_reports') {
    return plan === 'free'
      ? `Included usage resets monthly. Free stops accepting reports at ${included} a month; upgrade to Pro for 1,000 AI-sorted reports.`
      : 'Included usage resets monthly. Reports past the allowance are still stored; the rest are sorted from the 1st of next month.';
  }
  if (money) return 'Internal safety limit. Sorting pauses at the limit and resumes next month.';
  return 'Included usage resets monthly. Reports past the allowance are refused until the 1st of next month.';
}

function entitlementRow(ctx: WorkspaceContext, period: string, def: ResourceDef): ResourceUsageRow {
  const info = entitlementFor(ctx.plan, def.id);
  const usage = ctx.access?.internal && def.id === 'retention' ? UNLIMITED : def.hasNumericValue ? info.value ?? 0 : info.enabled ? 1 : 0;
  return {
    id: def.id,
    kind: 'entitlement',
    label: def.label,
    unit: def.unit,
    description: def.description,
    usage,
    usageLabel: usage === UNLIMITED ? 'Unlimited' : def.hasNumericValue ? usageLabel(def.unit, usage) : info.enabled ? 'Enabled' : 'Not included',
    included: info.enabled ? UNLIMITED : 0,
    remaining: info.enabled ? null : 0,
    overageUnits: 0,
    rateMicros: null,
    estimatedOverageMicros: 0,
    chargedMicros: 0,
    period,
    overageAllowed: false,
    overageAvailable: false,
    overageBlocked: false,
    policy: 'included',
    alertThresholdPct: DEFAULT_ALERT_THRESHOLD_PCT,
    alertable: def.alertable,
    behavior: info.enabled ? 'Included with your plan.' : 'Not included on your plan.',
    requiredPlan: info.enabled ? null : def.requiredPlans.includes('pro') ? 'pro' : 'enterprise'
  };
}

export async function buildResourceRow(ctx: WorkspaceContext, period: string, resourceId: string): Promise<ResourceUsageRow> {
  const def = RESOURCES_BY_ID[resourceId];
  if (!def) throw new Error(`Unknown resource: ${resourceId}`);
  if (def.kind === 'entitlement') return entitlementRow(ctx, period, def);
  return meteredRow(ctx, period, def);
}

export async function buildModelBreakdown(db: D1Database, ownerId: string, period: string): Promise<ModelUsageBreakdown[]> {
  const res = await db.prepare(
    `SELECT COALESCE(json_extract(meta_json, '$.model'), 'unknown') AS model,
            COUNT(*) AS events,
            COALESCE(SUM(CAST(json_extract(meta_json, '$.promptTokens') AS INTEGER)), 0) AS prompt_tokens,
            COALESCE(SUM(CAST(json_extract(meta_json, '$.completionTokens') AS INTEGER)), 0) AS completion_tokens,
            COALESCE(SUM(CAST(units AS INTEGER)), 0) AS micros
     FROM usage_events
     WHERE owner_id = ? AND period = ? AND resource = 'ai' AND idempotency_key NOT LIKE 'alert:%' AND COALESCE(json_extract(meta_json, '$.failed'), 0) != 1
     GROUP BY json_extract(meta_json, '$.model')
     ORDER BY micros DESC`
  )
    .bind(ownerId, period)
    .all();
  return (res.results as Array<Record<string, unknown>>).map((row) => ({
    model: String(row.model ?? 'unknown'),
    events: Number(row.events ?? 0),
    promptTokens: Number(row.prompt_tokens ?? 0),
    completionTokens: Number(row.completion_tokens ?? 0),
    micros: Number(row.micros ?? 0)
  }));
}

export async function buildUsageReport(ctx: WorkspaceContext, period: string): Promise<UsageReport> {
  const promotional = await getPromotionalCreditSummary(ctx.db, ctx.ownerId);
  const commercialAllowed = ctx.access?.purchasesAllowed !== false && (ctx.env.BILLING_MODE === 'live' || ctx.env.BILLING_MODE === 'sandbox');
  const [resources, billing, modelBreakdown] = await Promise.all([
    Promise.all(RESOURCES.map((def) => buildResourceRow({ ...ctx, promotionalMicros: promotional.availableMicros }, period, def.id))),
    getBillingState(ctx.db, ctx.ownerId),
    buildModelBreakdown(ctx.db, ctx.ownerId, period)
  ]);
  const internal = ctx.access?.internal === true;
  const promotionalMicros = internal ? 0 : promotional.availableMicros;
  return {
    period,
    plan: ctx.plan,
    purchasedMicros: !internal && commercialAllowed ? billing?.balanceMicros ?? 0 : 0,
    promotionalMicros,
    promotionalExpiresAt: promotionalMicros > 0 ? promotional.nextExpiresAt : null,
    sponsoredMicros: !internal && ctx.access?.kind === 'beta' ? ctx.access.sponsoredBalanceMicros : 0,
    resources,
    modelBreakdown
  };
}
