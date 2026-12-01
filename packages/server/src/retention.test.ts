import { describe, expect, it, vi } from 'vitest';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-members';
import { acquireProjectIssueLease, createIssueForSubmission, releaseProjectIssueLease } from './db/issue-groups';
import { purgeExpiredData, type PurgeSummary } from './retention';
import type { Env } from './types';

const NOW = new Date('2026-09-04T03:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function r2Stub(): { bucket: R2Bucket; deleted: string[] } {
  const deleted: string[] = [];
  const bucket = {
    delete: vi.fn(async (ref: string) => {
      deleted.push(ref);
    })
  } as unknown as R2Bucket;
  return { bucket, deleted };
}

async function addProject(db: D1Database, ownerId: string, id: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, ownerId, `proj-${id}`, NOW.toISOString())
    .run();
}

async function addSubmission(db: D1Database, projectId: string, id: string, ageDays: number, context: Record<string, unknown> = {}): Promise<void> {
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, 'tok', 'raw', ?, 'none', ?)")
    .bind(id, projectId, JSON.stringify(context), new Date(NOW.getTime() - ageDays * DAY_MS).toISOString())
    .run();
}

async function addUpload(db: D1Database, projectId: string, ref: string, ageDays: number, submissionId: string | null = null): Promise<void> {
  await db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, 10, ?, ?)')
    .bind(ref, projectId, submissionId === null ? 'screenshot' : 'replay', submissionId, new Date(NOW.getTime() - ageDays * DAY_MS).toISOString())
    .run();
}

async function rows(db: D1Database, sql: string, ...args: unknown[]): Promise<number> {
  const row = (await db.prepare(sql).bind(...args).first()) as { total?: unknown } | null;
  return Number(row?.total ?? 0);
}

async function purgeAudits(db: D1Database): Promise<Array<{ submissions: number; objects: number; retentionDays: number }>> {
  const res = (await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'retention.purge' ORDER BY created_at").all()) as {
    results: Array<{ payload_json: string }>;
  };
  return res.results.map((row) => JSON.parse(row.payload_json) as { submissions: number; objects: number; retentionDays: number });
}

async function groupIssue(db: D1Database, projectId: string, submissionId: string): Promise<string> {
  const lease = await acquireProjectIssueLease(db, projectId);
  try {
    return (await createIssueForSubmission(db, { lease: lease!, submissionId, fingerprint: `fp-${submissionId}`, reason: 'No confident match to an open issue' })).id;
  } finally {
    await releaseProjectIssueLease(db, lease!);
  }
}

async function addActiveRun(db: D1Database, ownerId: string, projectId: string, submissionId: string, issueId: string): Promise<void> {
  const at = NOW.toISOString();
  await db.prepare(`INSERT INTO coding_runs (id, owner_id, project_id, submission_id, issue_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, refunded, created_at, updated_at, expires_at)
    VALUES (?, ?, ?, ?, ?, 'fixer', '{}', 'acme/shop', ?, '2026-09', 'editing', 1000000, 0, ?, ?, ?)`)
    .bind(`run-${submissionId}`, ownerId, projectId, submissionId, issueId, 'b'.repeat(40), at, at, at)
    .run();
}

async function skipAudits(db: D1Database): Promise<Array<{ projectId: string; issueId: string | null; reports?: number; reason: string }>> {
  const res = (await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'retention.skipped' ORDER BY created_at").all()) as {
    results: Array<{ payload_json: string }>;
  };
  return res.results.map((row) => JSON.parse(row.payload_json) as { projectId: string; issueId: string | null; reports?: number; reason: string });
}

describe('purgeExpiredData', () => {
  it('keeps everything inside the retention horizon and never touches R2', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'fresh@x.test', 'password123', 'F');
    await addProject(db, ownerId, 'p1');
    await addSubmission(db, 'p1', 's1', 10, { screenshotRef: 'shot-fresh' });
    await addUpload(db, 'p1', 'up-fresh', 10, 's1');
    const { bucket, deleted } = r2Stub();

    const summaries = await purgeExpiredData(db, bucket, {} as Env, NOW);

    expect(summaries).toEqual<PurgeSummary[]>([{ ownerId, submissions: 0, objects: 0 }]);
    expect(deleted).toEqual([]);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions')).toBe(1);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM uploads')).toBe(1);
    expect(await purgeAudits(db)).toEqual([]);
  });

  it('purges expired submissions with their uploads and R2 objects, then audits', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'stale@x.test', 'password123', 'S');
    await addProject(db, ownerId, 'p1');
    await addSubmission(db, 'p1', 's-old', 120, { screenshotRef: 'shot-old', replayRef: 'replay-old' });
    await addSubmission(db, 'p1', 's-new', 5, {});
    await addUpload(db, 'p1', 'up-old', 120, 's-old');
    await addUpload(db, 'p1', 'up-linked-new', 2, 's-old');
    await addUpload(db, 'p1', 'up-new', 5, 's-new');
    const { bucket, deleted } = r2Stub();

    const summaries = await purgeExpiredData(db, bucket, {} as Env, NOW);

    expect(summaries).toEqual<PurgeSummary[]>([{ ownerId, submissions: 1, objects: 4 }]);
    expect([...deleted].sort()).toEqual(['replay-old', 'shot-old', 'up-linked-new', 'up-old'].sort());
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions WHERE id = ?', 's-old')).toBe(0);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions WHERE id = ?', 's-new')).toBe(1);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM uploads')).toBe(1);
    const audits = await purgeAudits(db);
    expect(audits).toEqual([{ submissions: 1, objects: 4, retentionDays: 90 }]);
  });

  it('keeps enterprise data longer than free data for the same age', async () => {
    const db = await createTestD1();
    const freeOwner = await seedUser(db, 'free-ret@x.test', 'password123', 'F');
    const entOwner = await seedUser(db, 'ent-ret@x.test', 'password123', 'E');
    await db.prepare('UPDATE user SET plan = ? WHERE id = ?').bind('enterprise', entOwner).run();
    await addProject(db, freeOwner, 'pf');
    await addProject(db, entOwner, 'pe');
    await addSubmission(db, 'pf', 'sf', 200, {});
    await addSubmission(db, 'pe', 'se', 200, {});
    const { bucket, deleted } = r2Stub();

    const summaries = await purgeExpiredData(db, bucket, {} as Env, NOW);

    const byOwner = (left: PurgeSummary, right: PurgeSummary) => left.ownerId.localeCompare(right.ownerId);
    expect(summaries.sort(byOwner)).toEqual<PurgeSummary[]>([
      { ownerId: entOwner, submissions: 0, objects: 0 },
      { ownerId: freeOwner, submissions: 1, objects: 0 }
    ].sort(byOwner));
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions WHERE id = ?', 'sf')).toBe(0);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions WHERE id = ?', 'se')).toBe(1);
    expect(deleted).toEqual([]);
  });

  it('purges orphaned uploads past the 48 hour cutoff while linked uploads keep the retention horizon', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'orphan@x.test', 'password123', 'O');
    await addProject(db, ownerId, 'p1');
    await addSubmission(db, 'p1', 's-recent', 1, {});
    await addUpload(db, 'p1', 'up-orphan-ancient', 100);
    await addUpload(db, 'p1', 'up-orphan-stale', 3);
    await addUpload(db, 'p1', 'up-orphan-fresh', 1);
    await addUpload(db, 'p1', 'up-linked-stale', 3, 's-recent');
    const { bucket, deleted } = r2Stub();

    const summaries = await purgeExpiredData(db, bucket, {} as Env, NOW);

    expect(summaries).toEqual<PurgeSummary[]>([{ ownerId, submissions: 0, objects: 2 }]);
    expect([...deleted].sort()).toEqual(['up-orphan-ancient', 'up-orphan-stale'].sort());
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM uploads WHERE ref = ?', 'up-orphan-fresh')).toBe(1);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM uploads WHERE ref = ?', 'up-linked-stale')).toBe(1);
    const audits = await purgeAudits(db);
    expect(audits).toEqual([{ submissions: 0, objects: 2, retentionDays: 90 }]);
  });

  it('purges rate_limit_events, email_sends and email_request_marks rows older than 7 days and keeps newer ones', async () => {
    const db = await createTestD1();
    const at = (ageDays: number): string => new Date(NOW.getTime() - ageDays * DAY_MS).toISOString();
    for (const [id, ageDays] of [['old', 8], ['ancient', 30], ['fresh', 6], ['today', 0]] as const) {
      await db.prepare('INSERT INTO rate_limit_events (id, scope, key, created_at) VALUES (?, ?, ?, ?)').bind(id, 'ip', '203.0.113.7', at(ageDays)).run();
    }
    for (const [recipient, bucket] of [['old-day', at(8).slice(0, 10)], ['old-hour', at(8).slice(0, 13)], ['fresh-day', at(6).slice(0, 10)], ['fresh-hour', at(2).slice(0, 13)]] as const) {
      await db.prepare('INSERT INTO email_sends (kind, recipient_hash, bucket, count) VALUES (?, ?, ?, 1)').bind('reset', recipient, bucket).run();
    }
    for (const [recipient, ageDays] of [['old-mark', 8], ['fresh-mark', 6]] as const) {
      await db.prepare('INSERT INTO email_request_marks (kind, recipient_hash, last_at) VALUES (?, ?, ?)').bind('reset_request', recipient, at(ageDays)).run();
    }
    const { bucket } = r2Stub();

    await purgeExpiredData(db, bucket, {} as Env, NOW);

    const marks = (await db.prepare('SELECT recipient_hash FROM email_request_marks ORDER BY recipient_hash').all()) as { results: Array<{ recipient_hash: string }> };
    expect(marks.results.map((row) => row.recipient_hash)).toEqual(['fresh-mark']);
    const events = (await db.prepare('SELECT id FROM rate_limit_events ORDER BY id').all()) as { results: Array<{ id: string }> };
    expect(events.results.map((row) => row.id)).toEqual(['fresh', 'today']);
    const sends = (await db.prepare('SELECT recipient_hash FROM email_sends ORDER BY recipient_hash').all()) as { results: Array<{ recipient_hash: string }> };
    expect(sends.results.map((row) => row.recipient_hash)).toEqual(['fresh-day', 'fresh-hour']);
  });

  it('keeps expiring old reports of one issue while a running coding run holds back another, and audits the skip', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'busy@x.test', 'password123', 'B');
    await addProject(db, ownerId, 'p1');
    await addSubmission(db, 'p1', 'a-old', 120, { screenshotRef: 'shot-a' });
    await addSubmission(db, 'p1', 'b-old', 120, { screenshotRef: 'shot-b' });
    await addSubmission(db, 'p1', 'c-old', 120, {});
    await addUpload(db, 'p1', 'shot-a', 120, 'a-old');
    await addUpload(db, 'p1', 'shot-b', 120, 'b-old');
    await addUpload(db, 'p1', 'orphan-old', 3);
    const issueA = await groupIssue(db, 'p1', 'a-old');
    await groupIssue(db, 'p1', 'b-old');
    await addActiveRun(db, ownerId, 'p1', 'a-old', issueA);
    const { bucket, deleted } = r2Stub();

    const summaries = await purgeExpiredData(db, bucket, {} as Env, NOW);

    expect(summaries).toEqual<PurgeSummary[]>([{ ownerId, submissions: 2, objects: 2 }]);
    expect([...deleted].sort()).toEqual(['orphan-old', 'shot-b']);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions WHERE id = ?', 'a-old')).toBe(1);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions WHERE id IN (?, ?)', 'b-old', 'c-old')).toBe(0);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM uploads WHERE ref = ?', 'shot-a')).toBe(1);
    expect(await skipAudits(db)).toEqual([{ projectId: 'p1', issueId: issueA, reports: 1, reason: expect.stringContaining('a coding run is still running on this issue') }]);
    expect(await purgeAudits(db)).toEqual([{ submissions: 2, objects: 2, retentionDays: 90 }]);
  });

  it('purges an issue whose uncertain tracker link used to stall the project', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'link@x.test', 'password123', 'L');
    await addProject(db, ownerId, 'p1');
    await addSubmission(db, 'p1', 'a-old', 120, {});
    await addSubmission(db, 'p1', 'b-old', 120, {});
    const issueA = await groupIssue(db, 'p1', 'a-old');
    await groupIssue(db, 'p1', 'b-old');
    await db.prepare("INSERT INTO issue_links (issue_id, provider, destination, state, claim_token, created_at, updated_at) VALUES (?, 'github', 'acme/shop', 'uncertain', 't', ?, ?)").bind(issueA, NOW.toISOString(), NOW.toISOString()).run();
    const { bucket } = r2Stub();

    const summaries = await purgeExpiredData(db, bucket, {} as Env, NOW);

    expect(summaries).toEqual<PurgeSummary[]>([{ ownerId, submissions: 2, objects: 0 }]);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM issue_groups')).toBe(0);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM issue_links')).toBe(0);
    expect(await skipAudits(db)).toEqual([]);
  });
});

describe('purgeExpiredData lease loss', () => {
  function withLostRenewals(db: D1Database): D1Database {
    return new Proxy(db, {
      get(target, property) {
        if (property === 'prepare') {
          return (sql: string) => (sql.startsWith('UPDATE issue_group_leases SET expires_at')
            ? { bind: () => ({ run: async () => ({ meta: { changes: 0 } }) }) }
            : target.prepare(sql));
        }
        const value = Reflect.get(target, property);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  it('audits a skip when the project lease is lost before its expired reports are purged', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'lost-lease@x.test', 'password123', 'L');
    await addProject(db, ownerId, 'p1');
    await addSubmission(db, 'p1', 's-old', 120);
    await groupIssue(db, 'p1', 's-old');
    const { bucket } = r2Stub();

    const summaries = await purgeExpiredData(withLostRenewals(db), bucket, {} as Env, NOW);

    expect(summaries).toEqual<PurgeSummary[]>([{ ownerId, submissions: 0, objects: 0 }]);
    expect(await rows(db, 'SELECT COUNT(*) AS total FROM submissions')).toBe(1);
    expect(await skipAudits(db)).toEqual([{ projectId: 'p1', issueId: null, reason: 'The project lease was lost' }]);
  });
});
