import type { D1Database } from '@cloudflare/workers-types';

const DAY_MS = 86_400_000;
const MIN_MS = 60_000;
const COHORT_COUNT = 8;
const COHORT_WEEKS = 8;

export interface MetricsDocument {
  generatedAt: string;
  funnel: {
    signups30d: number;
    signupsTotal: number;
    integrated: number;
    activated7d: number;
    paid: number;
  };
  ttv: {
    medianMinutes: number | null;
    p90Minutes: number | null;
  };
  activity: {
    wau: number;
    mau: number;
  };
  cohorts: Array<{
    weekStart: string;
    signups: number;
    active: number[];
  }>;
  revenue: {
    planMix: { free: number; pro: number; enterprise: number };
    topups30d: { count: number; micros: number };
    upgrades30d: number;
    churn30d: number;
    churn30dApprox: true;
  };
}

export interface MetricsRaw {
  nowMs: number;
  users: Array<{ id: string; createdAt: string }>;
  firstSubmitEvents: Array<{ user_id: string; ts: string }>;
  firstSubmissions: Array<{ owner_id: string; first_at: string }>;
  submissionDays: Array<{ owner_id: string; day: string }>;
  sessionTimestamps: Array<{ userId: string; createdAt: string }>;
  paidCount: number;
  planMixRows: Array<{ plan: string; c: number }>;
  topups30d: { count: number; micros: number };
  upgrades30d: number;
  churn30d: number;
}

export function mondayStart(ms: number): number {
  const utcMidnight = Math.floor(ms / DAY_MS) * DAY_MS;
  const dow = new Date(utcMidnight).getUTCDay();
  return utcMidnight - ((dow + 6) % 7) * DAY_MS;
}

export function cohortWeekStarts(nowMs: number): number[] {
  const current = mondayStart(nowMs);
  const starts: number[] = [];
  for (let i = COHORT_COUNT - 1; i >= 0; i -= 1) starts.push(current - i * 7 * DAY_MS);
  return starts;
}

function toMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  const withT = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const zoned = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(withT) ? withT : `${withT}Z`;
  const ms = Date.parse(zoned);
  return Number.isNaN(ms) ? null : ms;
}

function roundedMedian(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(value);
}

function roundedPercentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

export function computeMetrics(raw: MetricsRaw): MetricsDocument {
  const nowMs = raw.nowMs;

  const createdAt = new Map<string, number>();
  for (const user of raw.users) {
    const ms = toMs(user.createdAt);
    if (ms !== null) createdAt.set(user.id, ms);
  }

  const firstSubmitEvent = new Map<string, number>();
  for (const row of raw.firstSubmitEvents) {
    const ms = toMs(row.ts);
    if (ms === null) continue;
    const existing = firstSubmitEvent.get(row.user_id);
    if (existing === undefined || ms < existing) firstSubmitEvent.set(row.user_id, ms);
  }

  const firstSubmission = new Map<string, number>();
  for (const row of raw.firstSubmissions) {
    const ms = toMs(row.first_at);
    if (ms === null) continue;
    const existing = firstSubmission.get(row.owner_id);
    if (existing === undefined || ms < existing) firstSubmission.set(row.owner_id, ms);
  }

  const activityDays = new Map<string, Set<number>>();
  const addActivityDay = (userId: string, dayMs: number) => {
    const days = activityDays.get(userId) ?? new Set<number>();
    days.add(dayMs);
    activityDays.set(userId, days);
  };
  for (const row of raw.submissionDays) {
    const ms = toMs(row.day);
    if (ms !== null) addActivityDay(row.owner_id, ms);
  }
  for (const row of raw.sessionTimestamps) {
    const ms = toMs(row.createdAt);
    if (ms !== null) addActivityDay(row.userId, Math.floor(ms / DAY_MS) * DAY_MS);
  }

  const firstSubmitMs = (userId: string): number | null => {
    const event = firstSubmitEvent.get(userId);
    if (event !== undefined) return event;
    return firstSubmission.get(userId) ?? null;
  };

  let signups30d = 0;
  let activated7d = 0;
  const ttvMinutes: number[] = [];
  for (const [userId, created] of createdAt) {
    if (nowMs - created <= 30 * DAY_MS) signups30d += 1;
    const first = firstSubmitMs(userId);
    if (first === null) continue;
    ttvMinutes.push(Math.max(0, (first - created) / MIN_MS));
    if (nowMs - created <= 30 * DAY_MS && first - created <= 7 * DAY_MS) activated7d += 1;
  }
  ttvMinutes.sort((a, b) => a - b);

  const countActiveSince = (windowMs: number): number => {
    const cutoff = nowMs - windowMs;
    let count = 0;
    for (const days of activityDays.values()) {
      let active = false;
      for (const day of days) {
        if (day >= cutoff && day <= nowMs) {
          active = true;
          break;
        }
      }
      if (active) count += 1;
    }
    return count;
  };

  const cohorts = cohortWeekStarts(nowMs).map((start) => {
    let signups = 0;
    const active = new Array<number>(COHORT_WEEKS).fill(0);
    for (const [userId, created] of createdAt) {
      if (created < start || created >= start + 7 * DAY_MS) continue;
      signups += 1;
      const days = activityDays.get(userId);
      if (!days) continue;
      for (let w = 0; w < COHORT_WEEKS; w += 1) {
        const weekStart = start + w * 7 * DAY_MS;
        for (const day of days) {
          if (day >= weekStart && day < weekStart + 7 * DAY_MS) {
            active[w] += 1;
            break;
          }
        }
      }
    }
    return { weekStart: new Date(start).toISOString().slice(0, 10), signups, active };
  });

  const planMix = { free: 0, pro: 0, enterprise: 0 };
  for (const row of raw.planMixRows) {
    if (row.plan === 'free' || row.plan === 'pro' || row.plan === 'enterprise') {
      planMix[row.plan] = Number(row.c);
    }
  }

  return {
    generatedAt: new Date(nowMs).toISOString(),
    funnel: {
      signups30d,
      signupsTotal: createdAt.size,
      integrated: firstSubmission.size,
      activated7d,
      paid: Number(raw.paidCount)
    },
    ttv: {
      medianMinutes: roundedMedian(ttvMinutes),
      p90Minutes: roundedPercentile(ttvMinutes, 0.9)
    },
    activity: {
      wau: countActiveSince(7 * DAY_MS),
      mau: countActiveSince(30 * DAY_MS)
    },
    cohorts,
    revenue: {
      planMix,
      topups30d: {
        count: Number(raw.topups30d.count),
        micros: Number(raw.topups30d.micros)
      },
      upgrades30d: Number(raw.upgrades30d),
      churn30d: Number(raw.churn30d),
      churn30dApprox: true
    }
  };
}

export async function collectMetrics(db: D1Database, now: Date = new Date()): Promise<MetricsDocument> {
  const nowMs = now.getTime();
  const iso30dAgo = new Date(nowMs - 30 * DAY_MS).toISOString();

  const users = await db.prepare('SELECT id, createdAt FROM user').bind().all<{ id: string; createdAt: string }>();
  const firstSubmitEvents = await db
    .prepare("SELECT user_id, MIN(created_at) AS ts FROM activation_events WHERE event = 'first_submit' GROUP BY user_id")
    .bind()
    .all<{ user_id: string; ts: string }>();
  const firstSubmissions = await db
    .prepare('SELECT p.owner_id AS owner_id, MIN(s.created_at) AS first_at FROM submissions s JOIN projects p ON p.id = s.project GROUP BY p.owner_id')
    .bind()
    .all<{ owner_id: string; first_at: string }>();
  const submissionDays = await db
    .prepare('SELECT p.owner_id AS owner_id, substr(s.created_at, 1, 10) AS day FROM submissions s JOIN projects p ON p.id = s.project GROUP BY p.owner_id, substr(s.created_at, 1, 10)')
    .bind()
    .all<{ owner_id: string; day: string }>();
  const sessionTimestamps = await db
    .prepare('SELECT userId, createdAt FROM session')
    .bind()
    .all<{ userId: string; createdAt: string }>();
  const paid = await db
    .prepare("SELECT COUNT(*) AS c FROM billing_state WHERE plan != 'free'")
    .bind()
    .first<{ c: number }>();
  const planMixRows = await db
    .prepare('SELECT plan, COUNT(*) AS c FROM billing_state GROUP BY plan')
    .bind()
    .all<{ plan: string; c: number }>();
  const topups = await db
    .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(micros), 0) AS micros FROM billing_topups WHERE created_at >= ?')
    .bind(iso30dAgo)
    .first<{ c: number; micros: number }>();
  const upgrades = await db
    .prepare("SELECT COUNT(*) AS c FROM activation_events WHERE event = 'upgrade' AND created_at >= ?")
    .bind(iso30dAgo)
    .first<{ c: number }>();
  const churn = await db
    .prepare("SELECT COUNT(*) AS c FROM billing_audit WHERE action = 'stripe.event' AND payload_json LIKE '%\"customer.subscription.deleted\"%' AND created_at >= ?")
    .bind(iso30dAgo)
    .first<{ c: number }>();

  return computeMetrics({
    nowMs,
    users: users.results,
    firstSubmitEvents: firstSubmitEvents.results,
    firstSubmissions: firstSubmissions.results,
    submissionDays: submissionDays.results,
    sessionTimestamps: sessionTimestamps.results,
    paidCount: Number(paid?.c ?? 0),
    planMixRows: planMixRows.results,
    topups30d: { count: Number(topups?.c ?? 0), micros: Number(topups?.micros ?? 0) },
    upgrades30d: Number(upgrades?.c ?? 0),
    churn30d: Number(churn?.c ?? 0)
  });
}
