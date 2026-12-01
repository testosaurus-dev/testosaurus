import { beforeAll, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { issueInbox } from './issue-surface';

interface Seed {
  key: string;
  severity: 'low' | 'medium' | 'high' | 'critical' | null;
  reports: number;
  lastSeen: string;
}

const SEEDS: Seed[] = [
  { key: 'critical-one', severity: 'critical', reports: 1, lastSeen: '2026-10-01T10:00:00.000Z' },
  { key: 'critical-three', severity: 'critical', reports: 3, lastSeen: '2026-10-01T09:00:00.000Z' },
  { key: 'high-five', severity: 'high', reports: 5, lastSeen: '2026-10-01T08:00:00.000Z' },
  { key: 'low-nine', severity: 'low', reports: 9, lastSeen: '2026-10-01T07:00:00.000Z' },
  { key: 'medium-new', severity: 'medium', reports: 2, lastSeen: '2026-10-01T12:00:00.000Z' },
  { key: 'medium-old', severity: 'medium', reports: 2, lastSeen: '2026-10-01T06:00:00.000Z' }
];

async function seedIssue(db: D1Database, projectId: string, seed: Seed): Promise<void> {
  const distilled = seed.severity ? JSON.stringify({ title: seed.key, category: 'bug', severity: seed.severity, summary: 'Broken.', steps: [] }) : null;
  const context = JSON.stringify({ url: 'https://shop.example.com', title: 'Shop', userAgent: 'UA', viewport: { width: 1, height: 1 }, language: 'en', console: [] });
  for (let index = 0; index < seed.reports; index++) {
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(`${seed.key}-${index}`, projectId, 'key', `Report ${seed.key}`, context, distilled, distilled ? 'done' : 'pending', seed.lastSeen, `issue-${seed.key}`).run();
  }
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES (?, ?, ?, ?, 'done', 1, 1, ?, ?)")
    .bind(`issue-${seed.key}`, projectId, `${seed.key}-0`, distilled, seed.lastSeen, seed.lastSeen).run();
}

describe('issue inbox sorting', () => {
  let db: D1Database;
  let ownerId: string;

  beforeAll(async () => {
    db = await createTestD1();
    ownerId = await seedUser(db, 'sort@x.test', 'password-12345', 'Sort');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-1', ownerId, 'Shop', new Date().toISOString()).run();
    for (const seed of SEEDS) await seedIssue(db, 'project-1', seed);
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES ('ungrouped', 'project-1', 'key', 'Not grouped yet', '{\"console\":[]}', '2026-10-01T11:00:00.000Z')").run();
  });

  async function order(params: Record<string, string>): Promise<string[]> {
    const inbox = await issueInbox(db, ownerId, new URLSearchParams(params));
    return inbox.items.map((item) => String(item.issue_id ?? item.id).replace(/^issue-/, ''));
  }

  it('sorts by impact: severity first, then report count, then newest', async () => {
    expect(await order({ sort: 'impact' })).toEqual(['critical-three', 'critical-one', 'high-five', 'medium-new', 'medium-old', 'low-nine', 'ungrouped']);
  });

  it('reverses impact on dir=asc but still breaks ties by newest', async () => {
    expect(await order({ sort: 'impact', dir: 'asc' })).toEqual(['ungrouped', 'low-nine', 'medium-new', 'medium-old', 'high-five', 'critical-one', 'critical-three']);
  });

  it('sorts by report count, highest first, newest on ties', async () => {
    expect(await order({ sort: 'reports' })).toEqual(['low-nine', 'high-five', 'critical-three', 'medium-new', 'medium-old', 'ungrouped', 'critical-one']);
    expect((await order({ sort: 'reports', dir: 'asc' })).slice(0, 2)).toEqual(['ungrouped', 'critical-one']);
  });

  it('sorts by severity with the newest first inside one severity', async () => {
    expect(await order({ sort: 'severity' })).toEqual(['critical-one', 'critical-three', 'high-five', 'medium-new', 'medium-old', 'low-nine', 'ungrouped']);
  });

  it('keeps the newest-first default and ignores an unknown sort name', async () => {
    const newest = ['medium-new', 'ungrouped', 'critical-one', 'critical-three', 'high-five', 'low-nine', 'medium-old'];
    expect(await order({})).toEqual(newest);
    expect(await order({ sort: 'created' })).toEqual(newest);
    expect(await order({ sort: 'created; DROP TABLE submissions' })).toEqual(newest);
    expect(await order({ sort: 'constructor' })).toEqual(newest);
    expect(await order({ sort: '__proto__' })).toEqual(newest);
    expect((await db.prepare('SELECT COUNT(*) AS total FROM submissions').first<{ total: number }>())?.total).toBeGreaterThan(0);
  });

  it('returns the same order in ids as in items', async () => {
    const inbox = await issueInbox(db, ownerId, new URLSearchParams({ sort: 'impact' }));
    expect(inbox.ids).toEqual(inbox.items.map((item) => String(item.id)));
  });
});
