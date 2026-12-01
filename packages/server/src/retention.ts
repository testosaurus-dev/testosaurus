import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { Env } from './types';
import { RESOURCES_BY_ID, includedFor, type PlanId } from './monetization';
import { resolveAccountAccess } from './account-access';
import { recordBillingAudit } from './db/billing';
import {
  IssueGroupError,
  acquireProjectIssueLease,
  deleteIssueEvidence,
  releaseProjectIssueLease,
  renewProjectIssueLease,
  retryIssueObjectDeletes
} from './db/issue-groups';
import { orphanUploadCutoff } from './db/storage';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RETENTION_DAYS = 90;
const OPERATIONAL_ROW_DAYS = 7;

export interface PurgeSummary {
  ownerId: string;
  submissions: number;
  objects: number;
}

interface RetentionUnit {
  issueId: string | null;
  submissionIds: string[];
  uploadRefs: string[];
}

const UNGROUPED_UNIT = 'ungrouped';
const DETACHED_UNIT = 'detached';

export function retentionDaysFor(env: Record<string, string | undefined>, plan: PlanId): number {
  const days = includedFor(env, RESOURCES_BY_ID.retention, plan);
  return Number.isFinite(days) && days > 0 ? days : DEFAULT_RETENTION_DAYS;
}

async function purgeOperationalRows(db: D1Database, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - OPERATIONAL_ROW_DAYS * DAY_MS).toISOString();
  await db.batch([
    db.prepare('DELETE FROM rate_limit_events WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM email_sends WHERE bucket < ?').bind(cutoff.slice(0, 10)),
    db.prepare('DELETE FROM email_request_marks WHERE last_at < ?').bind(cutoff)
  ]);
}

async function expiredUnits(db: D1Database, projectId: string, cutoff: string, orphanCutoff: string): Promise<RetentionUnit[]> {
  const units = new Map<string, RetentionUnit>();
  const unit = (key: string): RetentionUnit => {
    const existing = units.get(key);
    if (existing) return existing;
    const created: RetentionUnit = { issueId: key === UNGROUPED_UNIT || key === DETACHED_UNIT ? null : key, submissionIds: [], uploadRefs: [] };
    units.set(key, created);
    return created;
  };
  const reports = (await db.prepare('SELECT id, issue_id FROM submissions WHERE project = ? AND created_at < ?').bind(projectId, cutoff).all()) as {
    results: Array<{ id: string; issue_id: string | null }>;
  };
  for (const report of reports.results) unit(report.issue_id ?? UNGROUPED_UNIT).submissionIds.push(report.id);
  const uploads = (await db.prepare(`SELECT u.ref, s.id AS report_id, s.issue_id FROM uploads u LEFT JOIN submissions s ON s.id = u.submission_id
    WHERE u.project = ? AND (u.created_at < ? OR (u.submission_id IS NULL AND u.created_at < ?) OR (u.submission_id IS NOT NULL AND (s.id IS NULL OR s.created_at < ?)))`)
    .bind(projectId, cutoff, orphanCutoff, cutoff)
    .all()) as { results: Array<{ ref: string; report_id: string | null; issue_id: string | null }> };
  for (const upload of uploads.results) unit(upload.report_id === null ? DETACHED_UNIT : upload.issue_id ?? UNGROUPED_UNIT).uploadRefs.push(upload.ref);
  const detached = units.get(DETACHED_UNIT);
  units.delete(DETACHED_UNIT);
  return [...(detached ? [detached] : []), ...units.values()];
}

export async function purgeExpiredData(db: D1Database, r2: R2Bucket, env: Env, now: Date = new Date()): Promise<PurgeSummary[]> {
  await retryIssueObjectDeletes(db, r2);
  const secrets = env as unknown as Record<string, string | undefined>;
  const owners = (await db.prepare('SELECT id, plan FROM user ORDER BY id').all()) as {
    results: Array<{ id: string; plan: string }>;
  };
  const summaries: PurgeSummary[] = [];
  for (const owner of owners.results) {
    const access = await resolveAccountAccess(db, owner.id, now);
    const plan = access.effectivePlan;
    const retentionDays = retentionDaysFor(secrets, plan);
    const cutoff = access.internal ? '0000-01-01T00:00:00.000Z' : new Date(now.getTime() - retentionDays * DAY_MS).toISOString();
    const orphanCutoff = orphanUploadCutoff(now.getTime());
    const projects = (await db.prepare('SELECT id FROM projects WHERE owner_id = ? ORDER BY id').bind(owner.id).all()) as {
      results: Array<{ id: string }>;
    };
    let submissions = 0;
    let objects = 0;
    for (const project of projects.results) {
      const lease = await acquireProjectIssueLease(db, project.id);
      if (!lease) {
        await recordBillingAudit(db, owner.id, 'retention.skipped', { projectId: project.id, issueId: null, reason: 'The project is being analyzed or changed' });
        continue;
      }
      const refs: string[] = [];
      try {
        for (const unit of await expiredUnits(db, project.id, cutoff, orphanCutoff)) {
          if (!(await renewProjectIssueLease(db, lease))) {
            await recordBillingAudit(db, owner.id, 'retention.skipped', { projectId: project.id, issueId: null, reason: 'The project lease was lost' });
            break;
          }
          try {
            const result = await deleteIssueEvidence(db, { projectId: project.id, ownerId: owner.id, submissionIds: unit.submissionIds, uploadRefs: unit.uploadRefs, lease });
            submissions += result.deletedSubmissions;
            refs.push(...result.refs);
          } catch (error) {
            if (error instanceof IssueGroupError && error.status === 404) break;
            if (!(error instanceof IssueGroupError) || error.status !== 409) throw error;
            await recordBillingAudit(db, owner.id, 'retention.skipped', { projectId: project.id, issueId: unit.issueId, reports: unit.submissionIds.length, reason: error.message });
          }
        }
      } finally {
        await releaseProjectIssueLease(db, lease);
      }
      if (refs.length) objects += (await retryIssueObjectDeletes(db, r2, refs)).deleted;
    }
    if (submissions > 0 || objects > 0) {
      await recordBillingAudit(db, owner.id, 'retention.purge', { submissions, objects, retentionDays });
    }
    summaries.push({ ownerId: owner.id, submissions, objects });
  }
  await purgeOperationalRows(db, now);
  return summaries.sort((left, right) => left.ownerId.localeCompare(right.ownerId));
}
