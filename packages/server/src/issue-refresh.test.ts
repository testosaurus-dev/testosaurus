import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';
import { runDistillation } from './distill-pipeline';
import { IssueGroupError, acquireProjectIssueLease, attachSubmissionToIssue, createIssueForSubmission, deleteIssueEvidence, getIssueForSubmission, getIssueGroup, markIssueAnalyzing, releaseProjectIssueLease, storeIssueAnalysis } from './db/issue-groups';
import type { IssueGroup } from './issue-group-types';
import { changeIssue, mergeIssues, splitIssue } from './issue-surface';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

const HOOK_URL = 'https://hook.example.com/in';

function contextFor(id: string): ContextSnapshot {
  return { url: `https://app.example.com/${id}`, title: 't', userAgent: 'ua', viewport: { width: 800, height: 600 }, language: 'en', console: [] };
}

function reportContent(severity: string): string {
  return `{"title":"Checkout broken","category":"bug","severity":"${severity}","summary":"Could not pay","steps":["clicked"]}`;
}

function report(severity: 'low' | 'medium' | 'high' | 'critical') {
  return { title: 'Checkout broken', category: 'bug' as const, severity, summary: 'Could not pay', steps: ['clicked'] };
}

describe('issue refresh side effects', () => {
  let db: D1Database;
  let ownerId: string;
  let env: Env;
  let queueSend: ReturnType<typeof vi.fn>;
  let emailSend: ReturnType<typeof vi.fn>;
  let hook: ReturnType<typeof vi.fn>;
  let answer: string;

  beforeEach(async () => {
    db = await createTestD1();
    ownerId = await seedUser(db, `owner-${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, webhook_url, webhook_secret, notify_every_report) VALUES (?, ?, ?, ?, ?, ?, 0)')
      .bind('p1', ownerId, 'Web app', new Date().toISOString(), HOOK_URL, 'a2V5')
      .run();
    for (const id of ['s1', 's2']) {
      await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, 'p1', 'token', `Feedback ${id}`, JSON.stringify(contextFor(id)), 'pending', new Date().toISOString())
        .run();
    }
    queueSend = vi.fn().mockResolvedValue(undefined);
    emailSend = vi.fn().mockResolvedValue({ messageId: 'm1' });
    hook = vi.fn(async () => new Response(null, { status: 200 }));
    answer = reportContent('high');
    vi.stubGlobal('fetch', vi.fn((input: string | URL | Request) => (String(input).startsWith('https://hook.example.com') ? hook() : Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }), { status: 200 })))));
    env = {
      DB: db,
      SCREENSHOTS: { get: async () => null },
      DISTILL_QUEUE: { send: queueSend },
      EMAIL: { send: emailSend },
      LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1',
      LLM_GATEWAY_KEY: 'sk-test',
      LLM_DEFAULT_MODEL: 'openai/gpt-4o-mini'
    } as unknown as Env;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function issueFor(submissionId: string): Promise<IssueGroup> {
    const lease = await acquireProjectIssueLease(db, 'p1');
    try {
      return await createIssueForSubmission(db, { lease: lease!, submissionId, fingerprint: `fp-${submissionId}`, reason: 'No confident match to an open issue' });
    } finally {
      await releaseProjectIssueLease(db, lease!);
    }
  }

  async function analyzed(submissionId: string, severity: 'low' | 'medium' | 'high' | 'critical'): Promise<IssueGroup> {
    const issue = await issueFor(submissionId);
    const lease = await acquireProjectIssueLease(db, 'p1');
    try {
      await markIssueAnalyzing(db, { lease: lease!, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision });
      await storeIssueAnalysis(db, { lease: lease!, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, distilled: report(severity) });
    } finally {
      await releaseProjectIssueLease(db, lease!);
    }
    return (await getIssueGroup(db, issue.id))!;
  }

  async function withSecondReport(issueId: string): Promise<void> {
    const lease = await acquireProjectIssueLease(db, 'p1');
    try {
      await attachSubmissionToIssue(db, { lease: lease!, submissionId: 's2', issueId, fingerprint: 'fp-s2', reason: 'Same feedback, page and error evidence', evidenceChanged: false });
    } finally {
      await releaseProjectIssueLease(db, lease!);
    }
  }

  async function refreshAndProcess(submissionId: string, severity: string): Promise<void> {
    answer = reportContent(severity);
    const issue = (await getIssueForSubmission(db, submissionId))!;
    await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    const queued = queueSend.mock.calls.at(-1)![0] as { id: string; raw: string; context: ContextSnapshot; reason?: 'refresh' };
    await db.prepare('UPDATE submissions SET webhook_sent_at = NULL').run();
    await runDistillation(queued, env);
  }

  async function conflict(work: Promise<unknown>): Promise<IssueGroupError> {
    const error = await work.then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(IssueGroupError);
    expect((error as IssueGroupError).status).toBe(409);
    return error as IssueGroupError;
  }

  it('queues the first refresh with the refresh reason and refuses a second one while it is pending', async () => {
    const issue = await analyzed('s1', 'high');
    const first = await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    expect(first).toMatchObject({ queued: true, issue: { distillState: 'pending' } });
    expect(queueSend).toHaveBeenCalledTimes(1);
    expect(queueSend.mock.calls[0][0]).toEqual({ id: 's1', raw: 'Feedback s1', context: contextFor('s1'), reason: 'refresh' });
    const error = await conflict(changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true }));
    expect(error.message).toBe('Analysis is already queued for this issue.');
    await conflict(changeIssue(env, ownerId, issue.id, issue.revision + 1, { refresh: true }));
    expect(queueSend).toHaveBeenCalledTimes(1);
    expect((await getIssueGroup(db, issue.id))!.evidence_revision).toBe(issue.evidence_revision + 1);
  });

  it('refuses a refresh while the analysis is processing', async () => {
    const issue = await issueFor('s1');
    const lease = await acquireProjectIssueLease(db, 'p1');
    await markIssueAnalyzing(db, { lease: lease!, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision });
    await releaseProjectIssueLease(db, lease!);
    const error = await conflict(changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true }));
    expect(error.message).toBe('Analysis is already queued for this issue.');
    expect(queueSend).not.toHaveBeenCalled();
  });

  it('fails the analysis with a Re-analyze message when the refresh cannot be queued, so the next refresh is accepted', async () => {
    const issue = await analyzed('s1', 'high');
    queueSend.mockRejectedValueOnce(new Error('queue down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    expect(result.queued).toBe(false);
    const failed = (await getIssueGroup(db, issue.id))!;
    expect(failed).toMatchObject({ distill_state: 'failed', distill_error: 'Could not queue analysis. Use Re-analyze.' });
    const retry = await changeIssue(env, ownerId, issue.id, failed.revision, { refresh: true });
    expect(retry.queued).toBe(true);
  });

  it('accepts a refresh after evidence deletion left the summary outdated with nothing queued, then refuses a second one', async () => {
    const issue = await analyzed('s1', 'high');
    await withSecondReport(issue.id);
    await deleteIssueEvidence(db, { projectId: 'p1', submissionIds: ['s2'] });
    const stranded = (await getIssueGroup(db, issue.id))!;
    expect(stranded.distill_state).toBe('done');
    expect(stranded.analyzed_evidence_revision).toBeLessThan(stranded.evidence_revision);
    expect(queueSend).not.toHaveBeenCalled();
    const first = await changeIssue(env, ownerId, issue.id, stranded.revision, { refresh: true });
    expect(first).toMatchObject({ queued: true, issue: { distillState: 'pending' } });
    expect(queueSend).toHaveBeenCalledTimes(1);
    const error = await conflict(changeIssue(env, ownerId, issue.id, first.issue.revision, { refresh: true }));
    expect(error.message).toBe('Analysis is already queued for this issue.');
    expect(queueSend).toHaveBeenCalledTimes(1);
  });

  it('re-analyzing a summary that quoted a deleted report sends the model no previous summary and stores a summary without the quote', async () => {
    const issue = await analyzed('s1', 'high');
    await withSecondReport(issue.id);
    const quoting = JSON.stringify({ ...report('high'), summary: 'TESTER-SECRET my email is jane@tester.example' });
    await db.prepare('UPDATE issue_groups SET distilled = ? WHERE id = ?').bind(quoting, issue.id).run();
    await db.prepare('UPDATE submissions SET distilled = ? WHERE issue_id = ?').bind(quoting, issue.id).run();
    await deleteIssueEvidence(db, { projectId: 'p1', submissionIds: ['s2'] });
    expect((await getIssueGroup(db, issue.id))!.distilled).toContain('TESTER-SECRET');
    const gateway = vi.mocked(fetch);
    gateway.mockClear();

    await refreshAndProcess('s1', 'high');

    const sent = gateway.mock.calls.filter(([input]) => String(input).startsWith('https://gw.example.com')).map(([, init]) => String(init?.body));
    expect(sent.length).toBeGreaterThan(0);
    for (const body of sent) {
      expect(body).not.toContain('TESTER-SECRET');
      expect(body).not.toContain('Preserve supported existing facts');
    }
    const stored = (await getIssueGroup(db, issue.id))!;
    expect(stored).toMatchObject({ distill_state: 'done' });
    expect(stored.distilled).not.toContain('TESTER-SECRET');
    expect(stored.analyzed_evidence_revision).toBe(stored.evidence_revision);
  });

  it('refuses a refresh while a queued refresh is retrying after a transient failure', async () => {
    const issue = await analyzed('s1', 'high');
    await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    const queued = queueSend.mock.calls[0][0] as { id: string; raw: string; context: ContextSnapshot; reason: 'refresh' };
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('gateway down');
    }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await runDistillation(queued, env)).toMatchObject({ action: 're-enqueue', attempt: 1 });
    const retrying = (await getIssueGroup(db, issue.id))!;
    expect(retrying).toMatchObject({ distill_state: 'pending', distill_error: 'gateway down' });
    await conflict(changeIssue(env, ownerId, issue.id, retrying.revision, { refresh: true }));
    expect(queueSend).toHaveBeenCalledTimes(1);
  });

  it('fails the analysis instead of leaving it pending when the queue is down and another worker holds the project lease', async () => {
    const issue = await analyzed('s1', 'high');
    let holder: Awaited<ReturnType<typeof acquireProjectIssueLease>> = null;
    queueSend.mockImplementationOnce(async () => {
      holder = await acquireProjectIssueLease(db, 'p1');
      throw new Error('queue down');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    expect(result.queued).toBe(false);
    expect(holder).not.toBeNull();
    const failed = (await getIssueGroup(db, issue.id))!;
    expect(failed).toMatchObject({ distill_state: 'failed', distill_error: 'Could not queue analysis. Use Re-analyze.' });
    expect((await db.prepare('SELECT distill_state FROM submissions WHERE id = ?').bind('s1').first<{ distill_state: string }>())?.distill_state).toBe('failed');
    await releaseProjectIssueLease(db, holder!);
    const retry = await changeIssue(env, ownerId, issue.id, failed.revision, { refresh: true });
    expect(retry.queued).toBe(true);
  });

  it('fails the analysis when the representative report is gone and nothing can be queued', async () => {
    const issue = await analyzed('s1', 'high');
    await db.prepare('UPDATE issue_groups SET representative_submission_id = NULL WHERE id = ?').bind(issue.id).run();
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    expect(result.queued).toBe(false);
    expect(queueSend).not.toHaveBeenCalled();
    expect((await getIssueGroup(db, issue.id))!).toMatchObject({ distill_state: 'failed', distill_error: 'Could not queue analysis. Use Re-analyze.' });
  });

  it('queues a merge and both halves of a split with the refresh reason', async () => {
    const source = await analyzed('s1', 'high');
    const target = await analyzed('s2', 'high');
    const merged = await mergeIssues(env, ownerId, source.id, target.id, source.revision, target.revision);
    expect(merged.queued).toBe(true);
    expect(queueSend.mock.calls.map((call) => (call[0] as { id: string; reason?: string }).reason)).toEqual(['refresh']);
    const current = (await getIssueGroup(db, target.id))!;
    await conflict(changeIssue(env, ownerId, current.id, current.revision, { refresh: true }));
    queueSend.mockClear();
    const split = await splitIssue(env, ownerId, current.id, current.revision, ['s1']);
    expect(split.queued).toBe(true);
    expect(queueSend.mock.calls.map((call) => (call[0] as { reason?: string }).reason)).toEqual(['refresh', 'refresh']);
  });

  it('sends no email and no webhook when a refresh keeps the same severity', async () => {
    answer = reportContent('high');
    await runDistillation({ id: 's1', raw: 'Feedback s1', context: contextFor('s1') }, env);
    expect(emailSend).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledTimes(1);
    await refreshAndProcess('s1', 'high');
    expect(emailSend).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledTimes(1);
    expect((await getIssueGroup(db, (await getIssueForSubmission(db, 's1'))!.id))!.distill_state).toBe('done');
  });

  it('sends one email, and still no webhook, when a refresh raises medium to critical', async () => {
    answer = reportContent('medium');
    await runDistillation({ id: 's1', raw: 'Feedback s1', context: contextFor('s1') }, env);
    expect(emailSend).not.toHaveBeenCalled();
    expect(hook).toHaveBeenCalledTimes(1);
    await refreshAndProcess('s1', 'critical');
    expect(emailSend).toHaveBeenCalledTimes(1);
    expect((emailSend.mock.calls[0][0] as { subject: string }).subject).toContain('[Critical]');
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('sends no second email when a split source is analyzed again at the same severity', async () => {
    answer = reportContent('critical');
    await runDistillation({ id: 's1', raw: 'Feedback s1', context: contextFor('s1') }, env);
    expect(emailSend).toHaveBeenCalledTimes(1);
    const issue = (await getIssueForSubmission(db, 's1'))!;
    await withSecondReport(issue.id);
    const current = (await getIssueGroup(db, issue.id))!;
    const split = await splitIssue(env, ownerId, current.id, current.revision, ['s2']);
    expect(split.queued).toBe(true);
    const sourceMessage = queueSend.mock.calls.map((call) => call[0] as { id: string; raw: string; context: ContextSnapshot; reason?: 'refresh' }).find((message) => message.id === 's1')!;
    expect((await getIssueGroup(db, issue.id))!.distilled).toBeNull();
    await runDistillation(sourceMessage, env);
    expect((await getIssueGroup(db, issue.id))!.distill_state).toBe('done');
    expect(emailSend).toHaveBeenCalledTimes(1);
  });

  it('sends no email when a refresh lowers the severity', async () => {
    answer = reportContent('critical');
    await runDistillation({ id: 's1', raw: 'Feedback s1', context: contextFor('s1') }, env);
    expect(emailSend).toHaveBeenCalledTimes(1);
    await refreshAndProcess('s1', 'high');
    expect(emailSend).toHaveBeenCalledTimes(1);
  });

  it('still sends both the email and the webhook for a first analysis', async () => {
    answer = reportContent('critical');
    await runDistillation({ id: 's1', raw: 'Feedback s1', context: contextFor('s1') }, env);
    expect(emailSend).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledTimes(1);
  });
});
