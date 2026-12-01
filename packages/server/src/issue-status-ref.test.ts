import { beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { acquireProjectIssueLease, attachSubmissionToIssue, createIssueForSubmission, getIssueGroup, releaseProjectIssueLease } from './db/issue-groups';
import type { IssueGroup } from './issue-group-types';
import { changeIssue } from './issue-surface';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

const PRE_GROUPING_REF = 'https://tracker.example.com/legacy/1';
const REF_A = 'https://github.com/acme/app/issues/1';
const REF_B = 'https://github.com/acme/app/issues/2';

describe('issue status and the tracker link', () => {
  let db: D1Database;
  let ownerId: string;
  let env: Env;
  let issue: IssueGroup;

  beforeEach(async () => {
    db = await createTestD1();
    ownerId = await seedUser(db, `owner-${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'Web app', new Date().toISOString()).run();
    for (const id of ['s1', 's2', 's3']) {
      await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, raised_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, 'p1', 'token', `Feedback ${id}`, JSON.stringify({ url: 'https://app.example.com/', console: [] }), 'pending', id === 's2' ? PRE_GROUPING_REF : null, new Date().toISOString())
        .run();
    }
    env = { DB: db, DISTILL_QUEUE: { send: async () => undefined } } as unknown as Env;
    const lease = await acquireProjectIssueLease(db, 'p1');
    try {
      issue = await createIssueForSubmission(db, { lease: lease!, submissionId: 's1', fingerprint: 'fp-s1', reason: 'No confident match to an open issue' });
      for (const id of ['s2', 's3']) {
        await attachSubmissionToIssue(db, { lease: lease!, submissionId: id, issueId: issue.id, fingerprint: `fp-${id}`, reason: 'Same feedback, page and error evidence', evidenceChanged: false });
      }
    } finally {
      await releaseProjectIssueLease(db, lease!);
    }
  });

  async function change(status: string, ref?: unknown): Promise<void> {
    const current = (await getIssueGroup(db, issue.id))!;
    await changeIssue(env, ownerId, issue.id, current.revision, { status, ref });
  }

  async function raisedRef(id: string): Promise<string | null> {
    return (await db.prepare('SELECT raised_ref FROM submissions WHERE id = ?').bind(id).first<{ raised_ref: string | null }>())?.raised_ref ?? null;
  }

  async function status(id: string): Promise<string | undefined> {
    return (await db.prepare('SELECT status FROM submissions WHERE id = ?').bind(id).first<{ status: string }>())?.status;
  }

  it('links the representative report to the tracker issue', async () => {
    await change('raised', REF_A);
    expect(await raisedRef('s1')).toBe(REF_A);
    expect(await status('s1')).toBe('raised');
    expect(await status('s2')).toBe('raised');
    expect(await status('s3')).toBe('raised');
  });

  it('replaces the link when the issue is raised again with another tracker url', async () => {
    await change('raised', REF_A);
    await change('raised', REF_B);
    expect(await raisedRef('s1')).toBe(REF_B);
  });

  it('clears the link when the issue is reopened', async () => {
    await change('raised', REF_A);
    await change('new');
    expect(await raisedRef('s1')).toBeNull();
    expect(await status('s1')).toBe('new');
    expect(await status('s2')).toBe('new');
  });

  it('keeps the link while the issue is resolved', async () => {
    await change('raised', REF_A);
    await change('resolved');
    expect(await raisedRef('s1')).toBe(REF_A);
    expect(await raisedRef('s3')).toBe(REF_A);
    expect(await raisedRef('s2')).toBe(PRE_GROUPING_REF);
    expect(await status('s3')).toBe('resolved');
  });

  it('leaves a link an other report already had untouched through every transition', async () => {
    await change('raised', REF_A);
    expect(await raisedRef('s2')).toBe(PRE_GROUPING_REF);
    await change('raised', REF_B);
    expect(await raisedRef('s2')).toBe(PRE_GROUPING_REF);
    await change('new');
    expect(await raisedRef('s2')).toBe(PRE_GROUPING_REF);
  });

  it('shows the link on the other reports that had none, replaces it with the representative and clears it on reopen', async () => {
    await change('raised', REF_A);
    expect(await raisedRef('s3')).toBe(REF_A);
    await change('raised', REF_B);
    expect(await raisedRef('s3')).toBe(REF_B);
    await change('new');
    expect(await raisedRef('s3')).toBeNull();
    expect(await raisedRef('s1')).toBeNull();
  });
});
