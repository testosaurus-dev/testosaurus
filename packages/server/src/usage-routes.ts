import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import type { Env, SessionVars } from './types';
import type { Auth } from './auth';
import { createAuth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import { currentPeriod, getPeriodUsage } from './db/usage';
import { getStorageUsage } from './db/storage';
import { getResourceSettings, setResourceSettings } from './db/metering';
import { RESOURCES_BY_ID } from './monetization';
import type { PlanId } from './monetization';
import { monthlySubmissions, planForAccess, storageQuotaBytes } from './plans';
import { resolveAccountAccess } from './account-access';
import { billingMode } from './billing-mode';
import { buildResourceRow, buildUsageReport } from './usage-service';

type UsageApp = { Bindings: Env; Variables: SessionVars };

type GuardedContext = Context<UsageApp>;

interface ProjectCountRow {
  name: string;
  submissions: number;
}

interface HistoryRow {
  period: string;
  submissions: number;
  overageSubmissions: number;
  submissionsMicros: number;
  storageMicros: number;
  seatsMicros: number;
  resourceDrawnMicros: number;
  aiMicros: number;
  codingMicros: number;
  closedAt: string;
}

const BALANCE_ALERTS = 'balance';

const THRESHOLD_ERROR = 'alertThresholdPct must be 0 (off) or an integer between 10 and 100';

function validThreshold(pct: unknown): pct is number {
  return typeof pct === 'number' && Number.isInteger(pct) && (pct === 0 || (pct >= 10 && pct <= 100));
}

function drawnSplit(row: HistoryRow): { storage: number; seats: number } {
  const storage = Number(row.storageMicros ?? 0);
  const seats = Number(row.seatsMicros ?? 0);
  const computed = storage + seats;
  const drawn = Math.min(computed, Math.max(0, Number(row.resourceDrawnMicros ?? 0)));
  if (computed <= 0 || drawn <= 0) return { storage: 0, seats: 0 };
  const storageDrawn = Math.round((drawn * storage) / computed);
  return { storage: storageDrawn, seats: drawn - storageDrawn };
}

function historyEntry(row: HistoryRow) {
  const drawn = drawnSplit(row);
  const charges = {
    submissions: Number(row.submissionsMicros ?? 0),
    storage: drawn.storage,
    seats: drawn.seats,
    ai: Number(row.aiMicros ?? 0),
    coding: Number(row.codingMicros ?? 0)
  };
  return {
    period: row.period,
    submissions: Number(row.submissions ?? 0),
    overageSubmissions: Number(row.overageSubmissions ?? 0),
    chargedMicros: charges.submissions + charges.storage + charges.seats + charges.ai + charges.coding,
    charges,
    closedAt: row.closedAt
  };
}

interface SettingsBody {
  overageAllowed?: unknown;
  alertThresholdPct?: unknown;
}

async function withAuth(c: GuardedContext, next: Next): Promise<void> {
  if (!c.get('auth')) c.set('auth', createAuth(c.env));
  await next();
}

export function usageRoutes(auth?: Auth): Hono<UsageApp> {
  const r = new Hono<UsageApp>();
  const guard = sessionGuard(auth);

  r.use('/usage', guard);
  r.use('/usage/settings/*', withAuth, guard);

  r.get('/usage', async (c) => {
    const db = c.env.DB;
    const ownerId = c.get('workspaceId');
    const secrets = c.env as unknown as Record<string, string | undefined>;
    const period = currentPeriod();
    const access = await resolveAccountAccess(db, ownerId);
    const plan = planForAccess(access);
    const isOwner = c.get('workspaceRole') === 'owner';
    const [report, periodUsage, storage, projects, history, balanceAlerts] = await Promise.all([
      buildUsageReport({ db, env: secrets, ownerId, plan: plan.id as PlanId, access }, period),
      getPeriodUsage(db, ownerId, period),
      getStorageUsage(db, ownerId),
      db.prepare(
        `SELECT p.name AS name, COUNT(s.id) AS submissions
         FROM submissions s
         JOIN projects p ON p.id = s.project
         WHERE p.owner_id = ? AND substr(s.created_at, 1, 7) = ?
         GROUP BY p.id, p.name
         ORDER BY submissions DESC, p.name ASC`
      )
        .bind(ownerId, period)
        .all() as Promise<{ results: ProjectCountRow[] }>,
      db.prepare(
        `WITH periods AS (
           SELECT period FROM usage_periods WHERE user_id = ? AND closed_at IS NOT NULL
           UNION
           SELECT period FROM resource_usage WHERE owner_id = ? AND closed_at IS NOT NULL
         )
         SELECT p.period AS period,
                COALESCE(up.submissions, 0) AS submissions,
                COALESCE(up.overage_submissions, 0) AS overageSubmissions,
                COALESCE(up.charged_micros, 0) AS submissionsMicros,
                COALESCE(ru.storage, 0) AS storageMicros,
                COALESCE(ru.seats, 0) AS seatsMicros,
                COALESCE(rj.drawn, 0) AS resourceDrawnMicros,
                COALESCE(ru.ai, 0) AS aiMicros,
                COALESCE(cj.coding, 0) AS codingMicros,
                COALESCE(up.closed_at, ru.closed_at) AS closedAt
         FROM periods p
         LEFT JOIN usage_periods up ON up.user_id = ? AND up.period = p.period
         LEFT JOIN (
           SELECT period,
                  SUM(CASE WHEN resource = 'storage' THEN charged_micros ELSE 0 END) AS storage,
                  SUM(CASE WHEN resource = 'seats' THEN charged_micros ELSE 0 END) AS seats,
                  SUM(CASE WHEN resource = 'ai' THEN charged_micros ELSE 0 END) AS ai,
                  MAX(closed_at) AS closed_at
           FROM resource_usage
           WHERE owner_id = ? AND closed_at IS NOT NULL
           GROUP BY period
         ) ru ON ru.period = p.period
         LEFT JOIN (
           SELECT substr(reference, 10) AS period, SUM(-available_delta_micros) AS drawn
           FROM accounting_credit_journal
           WHERE owner_id = ? AND kind = 'consumption' AND reference LIKE 'resource:%'
           GROUP BY substr(reference, 10)
         ) rj ON rj.period = p.period
         LEFT JOIN (
           SELECT substr(created_at, 1, 7) AS period, SUM(-reserved_delta_micros) AS coding
           FROM accounting_credit_journal
           WHERE owner_id = ? AND kind = 'consumption' AND reference LIKE 'coding:%'
           GROUP BY substr(created_at, 1, 7)
         ) cj ON cj.period = p.period
         ORDER BY p.period DESC
         LIMIT 6`
      )
        .bind(ownerId, ownerId, ownerId, ownerId, ownerId, ownerId)
        .all() as Promise<{ results: HistoryRow[] }>,
      getResourceSettings(db, ownerId, BALANCE_ALERTS)
    ]);
    const { purchasedMicros, promotionalMicros, promotionalExpiresAt, sponsoredMicros, ...reportFields } = report;
    return c.json({
      ...reportFields,
      access,
      billingMode: billingMode(c.env),
      purchasesAllowed: access.purchasesAllowed && billingMode(c.env) !== 'beta',
      ...(isOwner
        ? { balanceMicros: purchasedMicros, promotionalMicros, promotionalExpiresAt, sponsoredMicros, balanceAlerts: balanceAlerts.alertThresholdPct > 0 }
        : {}),
      allowance: monthlySubmissions(secrets, plan),
      submissions: periodUsage?.submissions ?? 0,
      overageSubmissions: periodUsage?.overageSubmissions ?? 0,
      storage: {
        usedBytes: storage.used,
        quotaBytes: storageQuotaBytes(secrets, plan),
        objectCount: storage.objects
      },
      projects: projects.results.map((row) => ({ name: row.name, submissions: Number(row.submissions ?? 0) })),
      ...(isOwner
        ? { history: history.results.map(historyEntry) }
        : {})
    });
  });

  r.patch('/usage/settings/:resource', requireOwner, async (c) => {
    const db = c.env.DB;
    const ownerId = c.get('workspaceId');
    const access = await resolveAccountAccess(db, ownerId);
    const secrets = c.env as unknown as Record<string, string | undefined>;
    const resourceId = c.req.param('resource') ?? '';
    const balanceAlerts = resourceId === BALANCE_ALERTS;
    const def = RESOURCES_BY_ID[resourceId];
    if (!balanceAlerts && (!def || def.kind !== 'metered')) return c.json({ error: 'unknown resource' }, 422);
    let body: SettingsBody | null = null;
    try { body = (await c.req.json()) as SettingsBody; } catch { body = null; }
    if (!body) return c.json({ error: 'invalid body' }, 422);
    const patch: { overageAllowed?: boolean; alertThresholdPct?: number } = {};
    if (body.overageAllowed !== undefined) {
      if (balanceAlerts) return c.json({ error: 'overageAllowed does not apply to balance alerts' }, 422);
      if (typeof body.overageAllowed !== 'boolean') return c.json({ error: 'overageAllowed must be a boolean' }, 422);
      if (body.overageAllowed && (!access.purchasesAllowed || billingMode(c.env) === 'beta')) return c.json({ error: 'Commercial overage is unavailable for this account' }, 403);
      patch.overageAllowed = body.overageAllowed;
    }
    if (body.alertThresholdPct !== undefined) {
      const pct = body.alertThresholdPct;
      if (!validThreshold(pct)) return c.json({ error: THRESHOLD_ERROR }, 422);
      patch.alertThresholdPct = pct;
    }
    if (patch.overageAllowed === undefined && patch.alertThresholdPct === undefined) {
      return c.json({ error: 'nothing to update' }, 422);
    }
    await setResourceSettings(db, ownerId, resourceId, patch);
    if (balanceAlerts) return c.json({ balanceAlerts: (await getResourceSettings(db, ownerId, BALANCE_ALERTS)).alertThresholdPct > 0 });
    const period = currentPeriod();
    const plan = access.effectivePlan;
    return c.json(await buildResourceRow({ db, env: secrets, ownerId, plan, access }, period, resourceId));
  });

  return r;
}
