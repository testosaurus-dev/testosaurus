import type { D1Database } from '@cloudflare/workers-types';
import { inviteCutoff, LIVE_SEAT_CONDITION } from './members';
import { periodOverageCharge, type ResourceRate } from '../monetization';

export interface RecordUsageInput {
  ownerId: string;
  resource: string;
  period: string;
  units: number;
  idempotencyKey: string;
  meta?: Record<string, unknown>;
}

export interface ResourceRollup {
  units: number;
  chargedMicros: number;
  closedAt: string | null;
}

export interface ResourceSettings {
  overageAllowed: boolean;
  alertThresholdPct: number;
}

export interface ResourceSettingsPatch {
  overageAllowed?: boolean;
  alertThresholdPct?: number;
}

export type ResourceRateResolver = (resource: string) => ResourceRate | null;

export interface ResourceCloseResult {
  ownerId: string;
  resource: string;
  overageUnits: number;
  chargeMicros: number;
}

export async function recordUsage(db: D1Database, input: RecordUsageInput): Promise<boolean> {
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(
      'INSERT OR IGNORE INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), input.ownerId, input.resource, input.period, String(input.units), input.idempotencyKey, JSON.stringify(input.meta ?? {}), now),
    db.prepare(
      `INSERT INTO resource_usage (owner_id, period, resource, units)
       SELECT ?, ?, ?, ? WHERE changes() = 1
       ON CONFLICT (owner_id, period, resource) DO UPDATE SET units = resource_usage.units + excluded.units`
    ).bind(input.ownerId, input.period, input.resource, String(input.units))
  ]);
  return (results[0].meta?.changes ?? 0) === 1;
}

export async function addCharge(db: D1Database, ownerId: string, period: string, resource: string, chargedMicros: number): Promise<void> {
  await db.prepare(
    `INSERT INTO resource_usage (owner_id, period, resource, charged_micros) VALUES (?, ?, ?, ?)
     ON CONFLICT (owner_id, period, resource) DO UPDATE SET
       charged_micros = resource_usage.charged_micros + excluded.charged_micros`
  )
    .bind(ownerId, period, resource, chargedMicros)
    .run();
}

export async function getRollup(db: D1Database, ownerId: string, period: string, resource: string): Promise<ResourceRollup | null> {
  const row = (await db.prepare('SELECT units, charged_micros, closed_at FROM resource_usage WHERE owner_id = ? AND period = ? AND resource = ?')
    .bind(ownerId, period, resource)
    .first()) as { units?: unknown; charged_micros?: unknown; closed_at?: string | null } | null;
  if (!row) return null;
  return { units: Number(row.units ?? 0), chargedMicros: Number(row.charged_micros ?? 0), closedAt: row.closed_at ?? null };
}

export async function getResourceSettings(db: D1Database, ownerId: string, resource: string): Promise<ResourceSettings> {
  const row = (await db.prepare('SELECT overage_allowed, alert_threshold_pct FROM resource_settings WHERE owner_id = ? AND resource = ?')
    .bind(ownerId, resource)
    .first()) as { overage_allowed?: unknown; alert_threshold_pct?: unknown } | null;
  return {
    overageAllowed: row ? Number(row.overage_allowed ?? 0) === 1 : false,
    alertThresholdPct: row?.alert_threshold_pct !== null && row?.alert_threshold_pct !== undefined ? Number(row.alert_threshold_pct) : 80
  };
}

export async function setResourceSettings(db: D1Database, ownerId: string, resource: string, patch: ResourceSettingsPatch): Promise<void> {
  await db.prepare(
    `INSERT INTO resource_settings (owner_id, resource, overage_allowed, alert_threshold_pct) VALUES (?, ?, ?, ?)
     ON CONFLICT (owner_id, resource) DO UPDATE SET
       overage_allowed = COALESCE(?, resource_settings.overage_allowed),
       alert_threshold_pct = COALESCE(?, resource_settings.alert_threshold_pct)`
  )
    .bind(
      ownerId,
      resource,
      patch.overageAllowed === true ? 1 : 0,
      patch.alertThresholdPct ?? null,
      patch.overageAllowed === undefined ? null : patch.overageAllowed ? 1 : 0,
      patch.alertThresholdPct ?? null
    )
    .run();
}

export async function putSample(db: D1Database, ownerId: string, resource: string, day: string, units: number): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO resource_samples (owner_id, resource, day, units) VALUES (?, ?, ?, ?)')
    .bind(ownerId, resource, day, String(units))
    .run();
}

export async function getSamples(db: D1Database, ownerId: string, resource: string, period: string): Promise<number[]> {
  const rows = (await db.prepare('SELECT units FROM resource_samples WHERE owner_id = ? AND resource = ? AND day LIKE ? ORDER BY day')
    .bind(ownerId, resource, `${period}-%`)
    .all()) as { results: Array<{ units?: unknown }> };
  return rows.results.map((row) => Number(row.units ?? 0));
}

export async function getDailySamples(db: D1Database, ownerId: string, resource: string, period: string): Promise<Array<{ day: string; units: number }>> {
  const rows = (await db.prepare('SELECT day, units FROM resource_samples WHERE owner_id = ? AND resource = ? AND day LIKE ? ORDER BY day')
    .bind(ownerId, resource, `${period}-%`)
    .all()) as { results: Array<{ day: string; units?: unknown }> };
  return rows.results.map((row) => ({ day: row.day, units: Number(row.units ?? 0) }));
}

export async function countActiveMembers(db: D1Database, ownerId: string): Promise<number> {
  const row = (await db.prepare("SELECT COUNT(*) AS total FROM workspace_members WHERE owner_id = ? AND status = 'active'")
    .bind(ownerId)
    .first()) as { total?: unknown } | null;
  return Number(row?.total ?? 0);
}

export async function closeResourcePeriods(
  db: D1Database,
  ownerId: string | null,
  period: string,
  resolver: ResourceRateResolver
): Promise<ResourceCloseResult[]> {
  const open = ownerId === null
    ? (await db.prepare('SELECT owner_id, resource, units FROM resource_usage WHERE period = ? AND closed_at IS NULL ORDER BY owner_id, resource')
        .bind(period)
        .all()) as { results: Array<{ owner_id: string; resource: string; units: string }> }
    : (await db.prepare('SELECT owner_id, resource, units FROM resource_usage WHERE owner_id = ? AND period = ? AND closed_at IS NULL ORDER BY resource')
        .bind(ownerId, period)
        .all()) as { results: Array<{ owner_id: string; resource: string; units: string }> };
  const computed: ResourceCloseResult[] = [];
  for (const row of open.results) {
    const rate = resolver(row.resource);
    if (!rate) continue;
    const units = Number(row.units);
    const { overageUnits, chargeMicros } = periodOverageCharge(rate, units);
    computed.push({ ownerId: row.owner_id, resource: row.resource, overageUnits, chargeMicros });
  }
  if (computed.length === 0) return [];
  const now = new Date().toISOString();
  const results = await db.batch(
    computed.map((entry) =>
      db.prepare(
        'UPDATE resource_usage SET charged_micros = charged_micros + ?, closed_at = ? WHERE owner_id = ? AND period = ? AND resource = ? AND closed_at IS NULL'
      ).bind(entry.chargeMicros, now, entry.ownerId, period, entry.resource)
    )
  );
  return computed.filter((entry, index) => (results[index].meta?.changes ?? 0) === 1);
}

export async function countUsageEvents(db: D1Database, ownerId: string, period: string, resource: string): Promise<number> {
  const row = (await db.prepare(
    'SELECT COALESCE(SUM(CAST(units AS INTEGER)), 0) AS total FROM usage_events WHERE owner_id = ? AND period = ? AND resource = ?'
  )
    .bind(ownerId, period, resource)
    .first()) as { total?: unknown } | null;
  return Number(row?.total ?? 0);
}

export async function countOccupiedSeats(db: D1Database, ownerId: string): Promise<number> {
  const row = (await db.prepare(`SELECT COUNT(*) AS total FROM workspace_members WHERE owner_id = ? AND ${LIVE_SEAT_CONDITION}`)
    .bind(ownerId, inviteCutoff())
    .first()) as { total?: unknown } | null;
  return Number(row?.total ?? 0);
}
