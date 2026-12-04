import { describe, expect, it } from 'vitest';
import {
  RESOURCES,
  RESOURCES_BY_ID,
  UNLIMITED,
  daysInMonth,
  entitlementFor,
  formatEuroCents,
  formatEuros,
  formatRate,
  gbMonthsFromDailyBytes,
  hardCapFor,
  includedFor,
  isPostPaidResource,
  overageCostMicros,
  overageUnits,
  periodOverageCharge,
  periodUnitsFromSamples,
  planAllowsOverage,
  previousPeriod,
  projectedDailyUnits,
  rateMicrosFor,
  resourceDef,
  seatMonthsFromDailyCounts,
  settlementRate
} from './monetization';

const GB_BYTES = 1024 * 1024 * 1024;

const submissions = RESOURCES_BY_ID.submissions;
const storage = RESOURCES_BY_ID.storage;
const ai = RESOURCES_BY_ID.ai;
const seats = RESOURCES_BY_ID.seats;

describe('monetization catalog', () => {
  it('lists every gated resource exactly once', () => {
    expect(RESOURCES.map((def) => def.id)).toEqual([
      'submissions',
      'ai_reports',
      'storage',
      'ai',
      'seats',
      'retention',
      'branding.removal'
    ]);
    expect(RESOURCES_BY_ID.storage).toBe(RESOURCES[2]);
  });

  it('offers only the entitlements the product implements', () => {
    expect(RESOURCES.filter((def) => def.kind === 'entitlement').map((def) => def.id)).toEqual(['retention', 'branding.removal']);
    for (const id of ['integration.pagerduty', 'integration.jira', 'integration.opsgenie', 'sso', 'audit-log', 'eu-residency', 'custom-retention']) {
      expect(RESOURCES_BY_ID[id], id).toBeUndefined();
    }
  });

  it('defines the flat-price allowances with no overage on any plan', () => {
    expect(submissions).toMatchObject({ kind: 'metered', unit: 'submission', included: { free: 100, pro: 10_000, enterprise: 100_000 }, overageRateMicros: null, alertable: true });
    expect(RESOURCES_BY_ID.ai_reports).toMatchObject({ kind: 'metered', label: 'AI-sorted reports', unit: 'report', included: { free: 100, pro: 1_000, enterprise: 20_000 }, overageRateMicros: null, alertable: true });
    expect(storage).toMatchObject({ kind: 'metered', unit: 'GB-month', included: { free: 1, pro: 25, enterprise: 250 }, overageRateMicros: null, alertable: true });
    expect(ai).toMatchObject({ kind: 'metered', unit: '€', included: { free: 1_000_000, pro: 5_000_000, enterprise: 20_000_000 }, overageRateMicros: null, hasNumericValue: true });
    expect(ai.description).toMatch(/internal safety limit/i);
    expect(seats).toMatchObject({ kind: 'metered', unit: 'seat-month', included: { free: 2, pro: UNLIMITED, enterprise: UNLIMITED }, overageRateMicros: null, alertable: true });
    for (const def of RESOURCES) expect(def.overagePlans, def.id).toEqual([]);
  });

  it('defines entitlement rows without overage', () => {
    for (const def of RESOURCES.filter((entry) => entry.kind === 'entitlement')) {
      expect(def.overageRateMicros).toBeNull();
      expect(def.overagePlans).toEqual([]);
      expect(def.alertable).toBe(false);
    }
    expect(RESOURCES_BY_ID.retention).toMatchObject({ kind: 'entitlement', unit: 'days', included: { free: 90, pro: 365, enterprise: 3650 } });
    expect(RESOURCES_BY_ID['branding.removal'].requiredPlans).toEqual(['pro', 'enterprise']);
  });

  it('looks up defs and throws on unknown ids', () => {
    expect(resourceDef({}, 'seats')).toEqual(seats);
    expect(() => resourceDef({}, 'bitcoin')).toThrow();
  });

  it('resolves env overrides inside resourceDef copies', () => {
    const env = { RESOURCE_INCLUDED_STORAGE_PRO: '5', RESOURCE_RATE_MICROS_STORAGE: '100' };
    const resolved = resourceDef(env, 'storage');
    expect(resolved.included.pro).toBe(5);
    expect(resolved.overageRateMicros).toBe(100);
    expect(storage.included.pro).toBe(25);
    expect(storage.overageRateMicros).toBeNull();
  });
});

describe('monetization env overrides', () => {
  it('applies new per-plan included overrides', () => {
    expect(includedFor({ RESOURCE_INCLUDED_SUBMISSIONS_FREE: '250' }, submissions, 'free')).toBe(250);
    expect(includedFor({ RESOURCE_INCLUDED_STORAGE_ENTERPRISE: '40' }, storage, 'enterprise')).toBe(40);
    expect(includedFor({}, submissions, 'pro')).toBe(10_000);
  });

  it('applies new rate overrides', () => {
    expect(rateMicrosFor({ RESOURCE_RATE_MICROS_SUBMISSIONS: '42' }, submissions)).toBe(42);
    expect(rateMicrosFor({ RESOURCE_RATE_MICROS_SEATS: '100' }, seats)).toBe(100);
    expect(rateMicrosFor({}, ai)).toBeNull();
    expect(rateMicrosFor({ RESOURCE_RATE_MICROS_AI: '2' }, ai)).toBe(2);
  });

  it('rejects invalid overrides and falls back to the catalog', () => {
    for (const bad of ['0', '-5', 'nope', '', '   ']) {
      expect(includedFor({ RESOURCE_INCLUDED_SUBMISSIONS_FREE: bad }, submissions, 'free')).toBe(100);
      expect(rateMicrosFor({ RESOURCE_RATE_MICROS_SUBMISSIONS: bad }, submissions)).toBeNull();
    }
    expect(includedFor({ RESOURCE_INCLUDED_SUBMISSIONS_FREE: undefined }, submissions, 'free')).toBe(100);
  });

  it('keeps the legacy submission limit aliases working', () => {
    expect(includedFor({ PLAN_SUBMISSION_LIMIT_FREE: '50' }, submissions, 'free')).toBe(50);
    expect(includedFor({ PLAN_SUBMISSION_LIMIT_PRO: '500' }, submissions, 'pro')).toBe(500);
    expect(includedFor({ PLAN_SUBMISSION_LIMIT_ENTERPRISE: '5000' }, submissions, 'enterprise')).toBe(5000);
    expect(includedFor({ PLAN_SUBMISSION_LIMIT_FREE: '0' }, submissions, 'free')).toBe(100);
  });

  it('keeps the legacy rate aliases working', () => {
    expect(rateMicrosFor({ OVERAGE_MICROS_PER_SUBMISSION: '2000' }, submissions)).toBe(2000);
    expect(rateMicrosFor({ OVERAGE_MICROS_PER_GB: '1073741824' }, storage)).toBe(1073741824);
    expect(rateMicrosFor({ OVERAGE_MICROS_PER_GB: '2000' }, ai)).toBeNull();
  });

  it('maps the AI credit overrides to the ai resource', () => {
    expect(includedFor({ AI_CREDIT_FREE_MICROS: '500' }, ai, 'free')).toBe(500);
    expect(includedFor({ AI_CREDIT_PRO_MICROS: '50000000' }, ai, 'pro')).toBe(50_000_000);
    expect(includedFor({ AI_CREDIT_FREE_MICROS: '0' }, ai, 'free')).toBe(1_000_000);
    expect(includedFor({ AI_CREDIT_FREE_MICROS: 'nope' }, ai, 'free')).toBe(1_000_000);
    expect(includedFor({ AI_CREDIT_FREE_MICROS: '2', AI_CREDIT_PRO_MICROS: '3' }, ai, 'enterprise')).toBe(20_000_000);
  });

  it('prefers new overrides over legacy aliases', () => {
    expect(includedFor({ RESOURCE_INCLUDED_AI_FREE: '7', AI_CREDIT_FREE_MICROS: '2' }, ai, 'free')).toBe(7);
    expect(rateMicrosFor({ RESOURCE_RATE_MICROS_SUBMISSIONS: '42', OVERAGE_MICROS_PER_SUBMISSION: '2000' }, submissions)).toBe(42);
  });
});

describe('monetization hard caps', () => {
  it('exposes object-count hard caps for storage only', () => {
    expect(hardCapFor({}, storage, 'free')).toBe(1_000);
    expect(hardCapFor({}, storage, 'pro')).toBe(50_000);
    expect(hardCapFor({}, storage, 'enterprise')).toBe(500_000);
    expect(hardCapFor({}, submissions, 'free')).toBeNull();
    expect(hardCapFor({}, ai, 'pro')).toBeNull();
    expect(hardCapFor({}, seats, 'enterprise')).toBeNull();
  });

  it('applies per-plan hard cap overrides', () => {
    expect(hardCapFor({ RESOURCE_HARDCAP_STORAGE_PRO: '9000' }, storage, 'pro')).toBe(9000);
    expect(hardCapFor({ RESOURCE_HARDCAP_STORAGE_PRO: '9000' }, storage, 'free')).toBe(1_000);
    expect(hardCapFor({ RESOURCE_HARDCAP_BRANDING_REMOVAL_FREE: '5' }, RESOURCES_BY_ID['branding.removal'], 'free')).toBe(5);
  });

  it('rejects invalid hard cap overrides and falls back to the catalog', () => {
    for (const bad of ['0', '-5', 'nope', '', '   ']) {
      expect(hardCapFor({ RESOURCE_HARDCAP_STORAGE_FREE: bad }, storage, 'free')).toBe(1_000);
    }
    expect(hardCapFor({ RESOURCE_HARDCAP_STORAGE_FREE: undefined }, storage, 'free')).toBe(1_000);
  });
});

describe('monetization overage math', () => {
  it('computes overage units above the included allowance', () => {
    expect(overageUnits(150, 100)).toBe(50);
    expect(overageUnits(100, 100)).toBe(0);
    expect(overageUnits(99.5, 100)).toBe(0);
    expect(overageUnits(1.5, 1)).toBeCloseTo(0.5, 12);
  });

  it('never overages an unlimited allowance', () => {
    expect(overageUnits(10_000_000, UNLIMITED)).toBe(0);
    expect(overageUnits(0, UNLIMITED)).toBe(0);
  });

  it('prices overage units and treats a null rate as free', () => {
    expect(overageCostMicros(50, 1_000)).toBe(50_000);
    expect(overageCostMicros(1.5, 200_000)).toBe(300_000);
    expect(overageCostMicros(1.234567, 1_000)).toBe(1235);
    expect(overageCostMicros(50, null)).toBe(0);
    expect(overageCostMicros(0, 1_000)).toBe(0);
  });

  it('gates overage by plan', () => {
    for (const def of RESOURCES) {
      for (const plan of ['free', 'pro', 'enterprise'] as const) expect(planAllowsOverage({}, def, plan), `${def.id} ${plan}`).toBe(false);
    }
    expect(planAllowsOverage({}, RESOURCES_BY_ID.retention, 'enterprise')).toBe(false);
  });
});

describe('monetization period math', () => {
  it('averages daily sample sums over the days in the month', () => {
    expect(periodUnitsFromSamples([3, 3, 4], 30)).toBeCloseTo(10 / 30, 12);
    expect(periodUnitsFromSamples([5], 30)).toBeCloseTo(1 / 6, 12);
    expect(periodUnitsFromSamples([], 30)).toBe(0);
  });

  it('converts daily byte samples to GB-months deterministically', () => {
    const bytes = Array.from({ length: 30 }, () => GB_BYTES);
    expect(gbMonthsFromDailyBytes(bytes, 30)).toBeCloseTo(1, 12);
    expect(gbMonthsFromDailyBytes([GB_BYTES / 2, GB_BYTES / 2], 31)).toBeCloseTo(1 / 31, 12);
    expect(gbMonthsFromDailyBytes([], 30)).toBe(0);
    expect(gbMonthsFromDailyBytes(bytes, 30)).toBe(gbMonthsFromDailyBytes([...bytes], 30));
  });

  it('converts daily seat counts to seat-months deterministically', () => {
    expect(seatMonthsFromDailyCounts([2, 2, 3], 30)).toBeCloseTo(7 / 30, 12);
    expect(seatMonthsFromDailyCounts([5], 30)).toBeCloseTo(1 / 6, 12);
    expect(seatMonthsFromDailyCounts([], 31)).toBe(0);
    expect(seatMonthsFromDailyCounts([1, 2], 28)).toBe(seatMonthsFromDailyCounts([2, 1], 28));
  });

  it('counts the days in a billing month, including leap February', () => {
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2023-02')).toBe(28);
    expect(daysInMonth('2026-09')).toBe(30);
    expect(daysInMonth('2024-12')).toBe(31);
  });
});

describe('monetization entitlements', () => {
  it('enables branding removal for pro and enterprise', () => {
    expect(entitlementFor('free', 'branding.removal')).toEqual({ enabled: false, value: null });
    expect(entitlementFor('pro', 'branding.removal')).toEqual({ enabled: true, value: null });
    expect(entitlementFor('enterprise', 'branding.removal')).toEqual({ enabled: true, value: null });
  });

  it('reports removed entitlements as unavailable on every plan', () => {
    for (const id of ['integration.pagerduty', 'sso', 'eu-residency', 'custom-retention']) {
      expect(entitlementFor('enterprise', id)).toEqual({ enabled: false, value: null });
    }
  });

  it('exposes retention values for every plan', () => {
    expect(entitlementFor('free', 'retention')).toEqual({ enabled: true, value: 90 });
    expect(entitlementFor('pro', 'retention')).toEqual({ enabled: true, value: 365 });
    expect(entitlementFor('enterprise', 'retention')).toEqual({ enabled: true, value: 3650 });
  });

  it('is disabled for metered resources and unknown ids', () => {
    expect(entitlementFor('enterprise', 'submissions')).toEqual({ enabled: false, value: null });
    expect(entitlementFor('enterprise', 'nope')).toEqual({ enabled: false, value: null });
  });
});

describe('monetization formatters', () => {
  it('formats micros as trimmed euro amounts', () => {
    expect(formatEuros(0)).toBe('€0');
    expect(formatEuros(-5)).toBe('€0');
    expect(formatEuros(2_000_000)).toBe('€2');
    expect(formatEuros(200_000)).toBe('€0.20');
    expect(formatEuros(20_000)).toBe('€0.02');
    expect(formatEuros(1_500_000)).toBe('€1.50');
    expect(formatEuros(1_000)).toBe('€0.001');
    expect(formatEuros(1_234_567)).toBe('€1.234567');
  });

  it('formats micros as two-decimal euro amounts for emails', () => {
    expect(formatEuroCents(850_000)).toBe('€0.85');
    expect(formatEuroCents(1_000_000)).toBe('€1.00');
    expect(formatEuroCents(1_234_567)).toBe('€1.23');
    expect(formatEuroCents(-5)).toBe('€0.00');
    expect(formatEuroCents(Number.NaN)).toBe('€0.00');
  });

  it('formats catalog rates with their unit', () => {
    expect(formatRate(submissions, {})).toBe('');
    expect(formatRate(submissions, { RESOURCE_RATE_MICROS_SUBMISSIONS: '1000' })).toBe('€0.001 / submission');
    expect(formatRate(seats, {})).toBe('');
    expect(formatRate(RESOURCES_BY_ID.retention, {})).toBe('');
    expect(formatRate(storage, { RESOURCE_RATE_MICROS_STORAGE: '150000' })).toBe('€0.15 / GB-month');
  });
});

describe('monetization settlement rates', () => {
  it('recognises the post-paid resources only', () => {
    expect(isPostPaidResource('submissions')).toBe(true);
    expect(isPostPaidResource('storage')).toBe(true);
    expect(isPostPaidResource('seats')).toBe(true);
    expect(isPostPaidResource('ai')).toBe(false);
    expect(isPostPaidResource('retention')).toBe(false);
  });

  it('builds the settlement rate per resource and plan', () => {
    expect(settlementRate({}, 'submissions', 'pro')).toEqual({ included: 10_000, rateMicros: null, allowsOverage: false });
    expect(settlementRate({}, 'seats', 'free')).toEqual({ included: 2, rateMicros: null, allowsOverage: false });
    expect(settlementRate({ RESOURCE_RATE_MICROS_SEATS: '7000000' }, 'seats', 'pro').rateMicros).toBe(7_000_000);
  });

  it('charges nothing for a settled month over every allowance on free, pro and enterprise, even with rates configured', () => {
    const rates = { RESOURCE_RATE_MICROS_SUBMISSIONS: '1000', RESOURCE_RATE_MICROS_STORAGE: '200000', RESOURCE_RATE_MICROS_SEATS: '5000000' };
    for (const plan of ['free', 'pro', 'enterprise'] as const) {
      for (const resource of ['submissions', 'storage', 'seats'] as const) {
        const rate = settlementRate(rates, resource, plan);
        const over = rate.included < 0 ? 1_000_000 : rate.included * 3;
        expect(periodOverageCharge(rate, over).chargeMicros, `${resource} ${plan}`).toBe(0);
        expect(periodOverageCharge(settlementRate({}, resource, plan), over).chargeMicros).toBe(0);
      }
    }
  });

  it('charges whole and fractional overage units', () => {
    expect(periodOverageCharge({ included: 10_000, rateMicros: 1_000, allowsOverage: true }, 10_050)).toEqual({ overageUnits: 50, chargeMicros: 50_000 });
    expect(periodOverageCharge({ included: 25, rateMicros: 20_000, allowsOverage: true }, 30.5)).toEqual({ overageUnits: 5.5, chargeMicros: 110_000 });
    expect(periodOverageCharge({ included: 100, rateMicros: 3_333, allowsOverage: true }, 204.555).chargeMicros).toBe(348_482);
  });

  it('counts units but charges nothing when overage is not allowed, unlimited or unpriced', () => {
    expect(periodOverageCharge({ included: 1, rateMicros: 200_000, allowsOverage: false }, 4)).toEqual({ overageUnits: 3, chargeMicros: 0 });
    expect(periodOverageCharge({ included: -1, rateMicros: 1_000, allowsOverage: true }, 4)).toEqual({ overageUnits: 0, chargeMicros: 0 });
    expect(periodOverageCharge({ included: 1, rateMicros: null, allowsOverage: true }, 4)).toEqual({ overageUnits: 3, chargeMicros: 0 });
  });
});

describe('monetization period projection', () => {
  it('returns the month before a period, across a year boundary', () => {
    expect(previousPeriod('2026-11')).toBe('2026-10');
    expect(previousPeriod('2026-01')).toBe('2025-12');
  });

  it('adds the current value for every unsampled day from today to month end', () => {
    const now = new Date('2026-11-16T10:00:00.000Z');
    const through15 = Array.from({ length: 15 }, (_, index) => ({ day: `2026-11-${String(index + 1).padStart(2, '0')}`, units: 1 }));
    expect(projectedDailyUnits(through15, '2026-11', now, 1)).toHaveLength(30);
    expect(projectedDailyUnits(through15, '2026-11', now, 1).reduce((a, b) => a + b, 0)).toBe(30);
    const through16 = [...through15, { day: '2026-11-16', units: 4 }];
    expect(projectedDailyUnits(through16, '2026-11', now, 1)).toEqual([...Array(15).fill(1), 4, ...Array(14).fill(1)]);
  });

  it('projects the whole month from the first day when nothing is sampled, and skips missed past days', () => {
    expect(projectedDailyUnits([], '2026-11', new Date('2026-11-01T00:00:00.000Z'), 2)).toEqual(Array(30).fill(2));
    expect(projectedDailyUnits([], '2026-11', new Date('2026-11-29T00:00:00.000Z'), 2)).toEqual([2, 2]);
  });
});
