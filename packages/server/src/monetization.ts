export type PlanId = 'free' | 'pro' | 'enterprise';

export const UNLIMITED = -1;

const GB_BYTES = 1024 * 1024 * 1024;
const MICROS_PER_EURO = 1_000_000;
const PLAN_IDS: PlanId[] = ['free', 'pro', 'enterprise'];

export interface ResourceDef {
  id: string;
  kind: 'metered' | 'entitlement';
  label: string;
  unit: string;
  description: string;
  included: Record<PlanId, number>;
  overageRateMicros: number | null;
  overagePlans: PlanId[];
  alertable: boolean;
  requiredPlans: PlanId[];
  hasNumericValue: boolean;
  hardCaps?: Record<PlanId, number>;
}

export interface ResourceRate {
  included: number;
  rateMicros: number | null;
  allowsOverage: boolean;
}

export type PostPaidResource = 'submissions' | 'storage' | 'seats';

export const POST_PAID_RESOURCES: readonly PostPaidResource[] = ['submissions', 'storage', 'seats'];

export function isPostPaidResource(id: string): id is PostPaidResource {
  return (POST_PAID_RESOURCES as readonly string[]).includes(id);
}

const PAID_PLANS: PlanId[] = ['pro', 'enterprise'];
const ALL_PLANS: PlanId[] = PLAN_IDS;

export const RESOURCES: ResourceDef[] = [
  {
    id: 'submissions',
    kind: 'metered',
    label: 'Submissions',
    unit: 'submission',
    description: 'Reports accepted per billing month; no overage.',
    included: { free: 100, pro: 10_000, enterprise: 100_000 },
    overageRateMicros: null,
    overagePlans: [],
    alertable: true,
    requiredPlans: ALL_PLANS,
    hasNumericValue: false
  },
  {
    id: 'ai_reports',
    kind: 'metered',
    label: 'AI-sorted reports',
    unit: 'report',
    description: 'Reports sorted by AI per billing month; later reports are stored and sorted from the 1st of next month.',
    included: { free: 100, pro: 1_000, enterprise: 20_000 },
    overageRateMicros: null,
    overagePlans: [],
    alertable: true,
    requiredPlans: ALL_PLANS,
    hasNumericValue: false
  },
  {
    id: 'storage',
    kind: 'metered',
    label: 'Storage',
    unit: 'GB-month',
    description: 'Screenshot and replay storage; stops at capacity.',
    included: { free: 1, pro: 25, enterprise: 250 },
    overageRateMicros: null,
    overagePlans: [],
    alertable: true,
    requiredPlans: ALL_PLANS,
    hasNumericValue: false,
    hardCaps: { free: 1_000, pro: 50_000, enterprise: 500_000 }
  },
  {
    id: 'ai',
    kind: 'metered',
    label: 'AI cost safety limit',
    unit: '€',
    description: 'Internal safety limit on AI cost per billing month. It is not sold; sorting pauses at the limit and resumes the next month.',
    included: { free: 1_000_000, pro: 5_000_000, enterprise: 20_000_000 },
    overageRateMicros: null,
    overagePlans: [],
    alertable: false,
    requiredPlans: ALL_PLANS,
    hasNumericValue: true
  },
  {
    id: 'seats',
    kind: 'metered',
    label: 'People',
    unit: 'seat-month',
    description: 'Workspace members; Free includes you and one teammate, paid plans are unlimited.',
    included: { free: 2, pro: UNLIMITED, enterprise: UNLIMITED },
    overageRateMicros: null,
    overagePlans: [],
    alertable: true,
    requiredPlans: ALL_PLANS,
    hasNumericValue: false
  },
  {
    id: 'retention',
    kind: 'entitlement',
    label: 'Retention',
    unit: 'days',
    description: 'How long submissions and uploads are kept before automatic purge.',
    included: { free: 90, pro: 365, enterprise: 3650 },
    overageRateMicros: null,
    overagePlans: [],
    alertable: false,
    requiredPlans: ALL_PLANS,
    hasNumericValue: true
  },
  {
    id: 'branding.removal',
    kind: 'entitlement',
    label: 'Unlimited customization',
    unit: 'enabled',
    description: 'Make the widget feel native to your site: your accent color, your wording, your own tags — and remove the Powered by Testosaurus badge.',
    included: { free: UNLIMITED, pro: UNLIMITED, enterprise: UNLIMITED },
    overageRateMicros: null,
    overagePlans: [],
    alertable: false,
    requiredPlans: PAID_PLANS,
    hasNumericValue: false
  }
];

export const RESOURCES_BY_ID: Record<string, ResourceDef> = Object.fromEntries(
  RESOURCES.map((def) => [def.id, def])
);

function envIdKey(id: string): string {
  return id.toUpperCase().replace(/\./g, '_');
}

function positiveNumber(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function legacyIncludedValue(env: Record<string, string | undefined>, def: ResourceDef, plan: PlanId): number | null {
  if (def.id === 'submissions') return positiveNumber(env[`PLAN_SUBMISSION_LIMIT_${plan.toUpperCase()}`]);
  if (def.id === 'ai' && plan === 'free') return positiveNumber(env.AI_CREDIT_FREE_MICROS);
  if (def.id === 'ai' && plan === 'pro') return positiveNumber(env.AI_CREDIT_PRO_MICROS);
  return null;
}

export function resourceDef(env: Record<string, string | undefined>, id: string): ResourceDef {
  const base = RESOURCES_BY_ID[id];
  if (!base) throw new Error(`Unknown resource: ${id}`);
  return {
    ...base,
    included: {
      free: includedFor(env, base, 'free'),
      pro: includedFor(env, base, 'pro'),
      enterprise: includedFor(env, base, 'enterprise')
    },
    overageRateMicros: rateMicrosFor(env, base)
  };
}

export function includedFor(env: Record<string, string | undefined>, def: ResourceDef, plan: PlanId): number {
  const override = positiveNumber(env[`RESOURCE_INCLUDED_${envIdKey(def.id)}_${plan.toUpperCase()}`]);
  if (override !== null) return override;
  const legacy = legacyIncludedValue(env, def, plan);
  if (legacy !== null) return legacy;
  return def.included[plan];
}

export function hardCapFor(env: Record<string, string | undefined>, def: ResourceDef, plan: PlanId): number | null {
  const override = positiveNumber(env[`RESOURCE_HARDCAP_${envIdKey(def.id)}_${plan.toUpperCase()}`]);
  if (override !== null) return override;
  return def.hardCaps ? def.hardCaps[plan] : null;
}

export function rateMicrosFor(env: Record<string, string | undefined>, def: ResourceDef): number | null {
  const override = positiveNumber(env[`RESOURCE_RATE_MICROS_${envIdKey(def.id)}`]);
  if (override !== null) return override;
  if (def.id === 'submissions') {
    const legacy = positiveNumber(env.OVERAGE_MICROS_PER_SUBMISSION);
    if (legacy !== null) return legacy;
  }
  if (def.id === 'storage') {
    const legacy = positiveNumber(env.OVERAGE_MICROS_PER_GB);
    if (legacy !== null) return legacy;
  }
  return def.overageRateMicros;
}

export function planAllowsOverage(env: Record<string, string | undefined>, def: ResourceDef, plan: PlanId): boolean {
  void env;
  return def.overagePlans.includes(plan);
}

export function overageUnits(usage: number, included: number): number {
  if (included === UNLIMITED || included < 0) return 0;
  return Math.max(0, usage - included);
}

export function overageCostMicros(units: number, rateMicros: number | null): number {
  if (rateMicros === null) return 0;
  return Math.round(units * rateMicros);
}

export function settlementRate(env: Record<string, string | undefined>, resource: PostPaidResource, plan: PlanId): ResourceRate {
  const def = RESOURCES_BY_ID[resource];
  return {
    included: includedFor(env, def, plan),
    rateMicros: rateMicrosFor(env, def),
    allowsOverage: planAllowsOverage(env, def, plan)
  };
}

export function periodOverageCharge(rate: ResourceRate, units: number): { overageUnits: number; chargeMicros: number } {
  const extra = overageUnits(units, rate.included);
  return {
    overageUnits: extra,
    chargeMicros: rate.allowsOverage ? overageCostMicros(extra, rate.rateMicros) : 0
  };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function periodUnitsFromSamples(dailyUnits: number[], daysInMonth: number): number {
  return sum(dailyUnits) / daysInMonth;
}

export function gbMonthsFromDailyBytes(dailyBytes: number[], daysInMonth: number): number {
  return sum(dailyBytes) / (GB_BYTES * daysInMonth);
}

export function seatMonthsFromDailyCounts(dailyCounts: number[], daysInMonth: number): number {
  return sum(dailyCounts) / daysInMonth;
}

export function daysInMonth(period: string): number {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function previousPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

export function projectedDailyUnits(
  samples: ReadonlyArray<{ day: string; units: number }>,
  period: string,
  now: Date,
  currentUnits: number
): number[] {
  const sampledDays = new Set(samples.map((sample) => sample.day));
  const projected: number[] = samples.map((sample) => sample.units);
  for (let day = now.getUTCDate(); day <= daysInMonth(period); day += 1) {
    if (!sampledDays.has(`${period}-${String(day).padStart(2, '0')}`)) projected.push(currentUnits);
  }
  return projected;
}

export function entitlementFor(plan: PlanId, resourceId: string): { enabled: boolean; value: number | null } {
  const def = RESOURCES_BY_ID[resourceId];
  if (!def || def.kind !== 'entitlement' || !def.requiredPlans.includes(plan)) {
    return { enabled: false, value: null };
  }
  return { enabled: true, value: def.hasNumericValue ? def.included[plan] : null };
}

export function formatEuros(micros: number): string {
  if (!Number.isFinite(micros) || micros <= 0) return '€0';
  if (micros % MICROS_PER_EURO === 0) return `€${micros / MICROS_PER_EURO}`;
  if (micros % 10_000 === 0) return `€${(micros / MICROS_PER_EURO).toFixed(2)}`;
  return `€${(micros / MICROS_PER_EURO).toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function formatEuroCents(micros: number): string {
  return `€${(Math.max(0, Number.isFinite(micros) ? micros : 0) / MICROS_PER_EURO).toFixed(2)}`;
}

export function formatRate(def: ResourceDef, env: Record<string, string | undefined>): string {
  const rate = rateMicrosFor(env, def);
  if (rate === null) return '';
  return `${formatEuros(rate)} / ${def.unit}`;
}
