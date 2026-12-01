import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import type { Insights, ListResponse, Submission } from './dashboard-app/api';
import { mountExportRoutes } from './routes-export';
import { mountInsightsRoutes } from './routes-insights';
import { mountSubmissionRoutes } from './routes-submissions';
import { issueInbox } from './issue-surface';
import { createTestD1 } from './test-env';
import type { Env, SessionVars } from './types';

const checkoutUrl = 'https://app.example.com/checkout?coupon=50%25_off&tab=payment';
const fullReport = { title: 'Checkout fails', category: 'bug', severity: 'high', summary: 'Payment fails', steps: [] };

describe('report queue data', () => {
  let db: D1Database;
  let app: Hono<{ Bindings: Env; Variables: SessionVars }>;

  beforeAll(async () => {
    db = await createTestD1();
    const now = new Date().toISOString();
    for (const id of ['workspace', 'other-workspace']) {
      await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 0, ?, ?)')
        .bind(id, id, `${id}@example.com`, now, now).run();
    }
    for (const [id, owner, name] of [['p1', 'workspace', 'Web app'], ['p2', 'workspace', 'Mobile app'], ['foreign', 'other-workspace', 'Foreign app']]) {
      await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
        .bind(id, owner, name, now).run();
    }
    app = new Hono<{ Bindings: Env; Variables: SessionVars }>();
    app.use('*', async (c, next) => {
      c.set('workspaceId', 'workspace');
      c.set('workspaceRole', 'member');
      await next();
    });
    mountSubmissionRoutes(app);
    mountExportRoutes(app);
    mountInsightsRoutes(app);
  });

  beforeEach(async () => {
    await db.prepare('DELETE FROM submissions').run();
    await db.prepare('DELETE FROM issue_groups').run();
  });

  async function addReport(id: string, options: {
    project?: string;
    raw?: string;
    context?: Record<string, unknown>;
    distilled?: Record<string, unknown> | null;
    state?: string;
    status?: string;
    createdAt?: string;
  } = {}): Promise<void> {
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, options.project ?? 'p1', 'app-token', options.raw ?? 'Checkout fails',
        JSON.stringify(options.context ?? { url: checkoutUrl, console: [] }, null, 2),
        options.distilled ? JSON.stringify(options.distilled) : null,
        options.state ?? 'pending', options.status ?? 'new', options.createdAt ?? new Date().toISOString()).run();
  }

  async function list(params: Record<string, string> = {}): Promise<ListResponse> {
    const response = await app.request(`/submissions?${new URLSearchParams(params)}`, {}, { DB: db } as Env);
    expect(response.status).toBe(200);
    return response.json();
  }

  async function exportIds(params: Record<string, string>): Promise<string[]> {
    const response = await app.request(`/export?${new URLSearchParams(params)}`, {}, { DB: db } as Env);
    expect(response.status).toBe(200);
    const body = (await response.text()).trim();
    return body ? body.split('\n').map((line) => JSON.parse(line).id as string) : [];
  }

  it.each(['category', 'severity'])('includes missing and null %s values when filtering undistilled', async (field) => {
    await addReport('pending');
    await addReport('failed', { state: 'failed' });
    await addReport('skipped', { state: 'skipped' });
    await addReport('missing-value', { distilled: { title: 'Partial report' }, state: 'done' });
    await addReport('null-value', { distilled: { ...fullReport, [field]: null }, state: 'done' });
    await addReport('processed', { distilled: fullReport, state: 'done' });
    await addReport('foreign-pending', { project: 'foreign' });

    const params = { project: 'p1', [field]: 'undistilled' };
    const result = await list(params);
    const expected = ['failed', 'missing-value', 'null-value', 'pending', 'skipped'];
    expect(result.items.map((item) => item.id).sort()).toEqual(expected);
    expect([...result.ids].sort()).toEqual(expected);
    expect(result.total).toBe(5);
    expect(result.stats.byStatus).toEqual({ new: 5 });
    expect((await exportIds(params)).sort()).toEqual(expected);
    expect((await list({ project: 'p1', [field]: field === 'category' ? 'bug' : 'high' })).ids).toEqual(['processed']);
  });

  it('matches an exact page URL consistently across a paged list, counts, IDs and export within the selected project', async () => {
    await addReport('match-new', { distilled: fullReport });
    await addReport('match-resolved', { distilled: fullReport, status: 'resolved' });
    await addReport('different-category', { distilled: { ...fullReport, category: 'idea' } });
    await addReport('longer-url', { distilled: fullReport, context: { url: `${checkoutUrl}&extra=1` } });
    await addReport('wildcard-lookalike', { distilled: fullReport, context: { url: checkoutUrl.replace('50%25_off', '50Xoff') } });
    await addReport('same-text', { distilled: fullReport, raw: checkoutUrl, context: { url: 'https://app.example.com/other' } });
    await addReport('other-project', { project: 'p2', distilled: fullReport });
    await addReport('foreign-project', { project: 'foreign', distilled: fullReport });

    const params = { project: 'p1', url: checkoutUrl, category: 'bug', perPage: '1' };
    const firstPage = await list(params);
    const secondPage = await list({ ...params, page: '2' });
    expect(firstPage.items).toHaveLength(1);
    expect(secondPage.items).toHaveLength(1);
    expect([firstPage.items[0].id, secondPage.items[0].id].sort()).toEqual(['match-new', 'match-resolved']);
    expect([...firstPage.ids].sort()).toEqual(['match-new', 'match-resolved']);
    expect(firstPage.total).toBe(2);
    expect(firstPage.stats).toEqual({ total: 2, byCategory: { bug: 2 }, bySeverity: { high: 2 }, byProject: { p1: 2 }, byStatus: { new: 1, resolved: 1 } });
    expect((await exportIds(params)).sort()).toEqual(['match-new', 'match-resolved']);
    expect((await list({ ...params, status: 'resolved' })).ids).toEqual(['match-resolved']);
    expect((await list({ ...params, project: 'foreign' })).total).toBe(0);
    expect(await exportIds({ ...params, project: 'foreign' })).toEqual([]);
  });

  it('returns compact original feedback, page URL and evidence flags from captured context', async () => {
    const raw = 'The save action has stopped working. '.repeat(20);
    await addReport('with-evidence', {
      raw,
      context: { url: checkoutUrl, screenshotRef: 'shots/p1/s.png', replayRef: 'replays/p1/r.json', console: [{ level: 'warn', text: 'Slow action', time: '2026-09-13T10:00:00Z' }] }
    });
    await addReport('without-evidence', { context: { screenshotRef: '', replayRef: null, console: [] } });

    const result = await list({ project: 'p1' });
    const withEvidence = result.items.find((item) => item.id === 'with-evidence');
    expect(withEvidence).toMatchObject({ project: 'Web app', raw_preview: raw.slice(0, 240), url: checkoutUrl, has_screenshot: true, has_replay: true, console_issue: true });
    expect(withEvidence).not.toHaveProperty('context');
    expect(withEvidence).not.toHaveProperty('raw');
    expect(result.items.find((item) => item.id === 'without-evidence')).toMatchObject({ raw_preview: 'Checkout fails', url: null, has_screenshot: false, has_replay: false, console_issue: false });
  });

  it('returns the report project ID alongside its name and refuses details from another workspace', async () => {
    await addReport('owned', { project: 'p2' });
    await addReport('unowned', { project: 'foreign' });
    const response = await app.request('/submissions/owned', {}, { DB: db } as Env);
    const detail: Submission = await response.json();
    expect(response.status).toBe(200);
    expect(detail).toMatchObject({ id: 'owned', projectId: 'p2', project: 'Mobile app' });
    expect((await app.request('/submissions/unowned', {}, { DB: db } as Env)).status).toBe(404);
  });

  it('preserves pending and failed processing filters independently of report status', async () => {
    await addReport('pending');
    await addReport('failed', { state: 'failed' });
    await addReport('done', { state: 'done', distilled: fullReport });
    expect((await list({ status: 'pending' })).ids).toEqual(['pending']);
    expect((await list({ status: 'failed' })).ids).toEqual(['failed']);
    expect((await list({ status: 'new' })).total).toBe(3);
  });

  it('combines processing state with triage status and applies both to export', async () => {
    await addReport('new-pending');
    await addReport('resolved-pending', { status: 'resolved' });
    await addReport('new-failed', { state: 'failed' });
    await addReport('new-skipped', { state: 'skipped' });
    await addReport('new-done', { state: 'done', distilled: fullReport });
    expect((await list({ status: 'new', processing: 'pending' })).ids).toEqual(['new-pending']);
    expect((await list({ status: 'resolved', processing: 'pending' })).ids).toEqual(['resolved-pending']);
    expect((await list({ status: 'new', processing: 'failed' })).ids).toEqual(['new-failed']);
    expect((await list({ status: 'new', processing: 'skipped' })).ids).toEqual(['new-skipped']);
    expect((await list({ status: 'new', processing: 'done' })).ids).toEqual(['new-done']);
    expect((await list({ status: 'new', processing: 'undistilled' })).total).toBe(3);
    expect(await exportIds({ status: 'resolved', processing: 'pending' })).toEqual(['resolved-pending']);
  });

  it('treats the pending processing filter as waiting or running analysis', async () => {
    await addReport('waiting');
    await addReport('running', { state: 'processing' });
    await addReport('finished', { state: 'done', distilled: fullReport });
    await addReport('broken', { state: 'failed' });
    expect((await list({ processing: 'pending' })).ids.sort()).toEqual(['running', 'waiting']);
    expect((await exportIds({ processing: 'pending' })).sort()).toEqual(['running', 'waiting']);
    expect((await list({ processing: 'done' })).ids).toEqual(['finished']);
  });

  describe('severity sort', () => {
    const createdAt = '2026-09-10T10:00:00.000Z';
    const ranked = ['critical', 'high', 'medium', 'low'];

    beforeEach(async () => {
      await addReport('sev-medium', { distilled: { ...fullReport, severity: 'medium' }, state: 'done', createdAt: '2026-09-10T09:00:00.000Z' });
      await addReport('sev-none', { createdAt: '2026-09-10T12:00:00.000Z' });
      await addReport('sev-low', { distilled: { ...fullReport, severity: 'low' }, state: 'done', createdAt: '2026-09-10T11:00:00.000Z' });
      await addReport('sev-high', { distilled: { ...fullReport, severity: 'high' }, state: 'done', createdAt });
      await addReport('sev-critical', { distilled: { ...fullReport, severity: 'critical' }, state: 'done', createdAt: '2026-09-10T08:00:00.000Z' });
    });

    const descending = [...ranked.map((severity) => `sev-${severity}`), 'sev-none'];

    it('lists reports critical first and unanalysed last, and the reverse ascending', async () => {
      const desc = await list({ project: 'p1', sort: 'severity', dir: 'desc' });
      expect(desc.items.map((item) => item.id)).toEqual(descending);
      expect(desc.ids).toEqual(descending);
      const asc = await list({ project: 'p1', sort: 'severity', dir: 'asc' });
      expect(asc.items.map((item) => item.id)).toEqual([...descending].reverse());
      expect(asc.ids).toEqual([...descending].reverse());
    });

    it('orders the issue inbox by severity rank too', async () => {
      const desc = await issueInbox(db, 'workspace', new URLSearchParams({ project: 'p1', sort: 'severity', dir: 'desc' }));
      expect(desc.items.map((item) => item.id)).toEqual(descending);
      expect(desc.ids).toEqual(descending);
      const asc = await issueInbox(db, 'workspace', new URLSearchParams({ project: 'p1', sort: 'severity', dir: 'asc' }));
      expect(asc.ids).toEqual([...descending].reverse());
    });

    it('sorts a grouped issue by its shared analysis', async () => {
      await addReport('grouped', { createdAt });
      await db.prepare(`INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, status, created_at, last_seen_at)
        VALUES ('issue-1', 'p1', 'grouped', ?, 'done', 'new', ?, ?)`).bind(JSON.stringify({ ...fullReport, severity: 'critical' }), createdAt, '2026-09-10T13:00:00.000Z').run();
      await db.prepare("UPDATE submissions SET issue_id = 'issue-1' WHERE id = 'grouped'").run();
      const inbox = await issueInbox(db, 'workspace', new URLSearchParams({ project: 'p1', sort: 'severity', dir: 'desc' }));
      expect(inbox.ids.slice(0, 2)).toEqual(['grouped', 'sev-critical']);
      const reports = await list({ project: 'p1', sort: 'severity', dir: 'desc' });
      expect(reports.ids.slice(0, 2)).toEqual(['grouped', 'sev-critical']);
    });

    it('breaks ties by creation time and then id, newest first, in the list and its ids', async () => {
      await addReport('tie-a', { distilled: { ...fullReport, severity: 'high' }, state: 'done', createdAt });
      await addReport('tie-b', { distilled: { ...fullReport, severity: 'high' }, state: 'done', createdAt });
      for (const dir of ['desc', 'asc']) {
        const result = await list({ project: 'p1', sort: 'severity', dir });
        const high = result.ids.filter((id) => ['sev-high', 'tie-a', 'tie-b'].includes(id));
        expect(high).toEqual(['tie-b', 'tie-a', 'sev-high']);
        expect(result.items.map((item) => item.id)).toEqual(result.ids);
      }
    });
  });

  it('exposes real insight distributions for the selected project and trend period', async () => {
    await addReport('recent-bug', { distilled: fullReport, state: 'done' });
    await addReport('recent-pending', { status: 'resolved' });
    await addReport('old-idea', { createdAt: new Date(Date.now() - 40 * 86400000).toISOString(), distilled: { ...fullReport, category: 'idea', severity: 'low' } });
    await addReport('other-project', { project: 'p2', distilled: { ...fullReport, severity: 'critical' } });
    await addReport('foreign-project', { project: 'foreign', distilled: { ...fullReport, severity: 'critical' } });

    const response = await app.request('/insights?project=p1&days=7', {}, { DB: db } as Env);
    expect(response.status).toBe(200);
    const insights: Insights = await response.json();
    expect(insights.byCategory).toMatchObject({ bug: 1, idea: 0, undistilled: 1 });
    expect(insights.bySeverity).toMatchObject({ high: 1, low: 0, critical: 0, undistilled: 1 });
    expect(insights.byStatus).toMatchObject({ new: 1, resolved: 1 });
    expect(insights.trend.series.reduce((total, day) => total + day.count, 0)).toBe(2);
    expect(insights.total).toBe(3);
  });
  describe('fix state on list rows', () => {
    async function groupReport(submissionId: string, issueId: string): Promise<void> {
      await addReport(submissionId, { distilled: fullReport, state: 'done' });
      await db.prepare(`INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, status, created_at, last_seen_at)
        VALUES (?, 'p1', ?, ?, 'done', 'new', ?, ?)`).bind(issueId, submissionId, JSON.stringify(fullReport), createdAtFix, createdAtFix).run();
      await db.prepare('UPDATE submissions SET issue_id = ? WHERE id = ?').bind(issueId, submissionId).run();
    }

    async function recordFix(issueId: string, state: string, createdAt: string): Promise<void> {
      await db.prepare(`INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, state, summary, tests_json, created_at)
        VALUES (?, ?, 'workspace', 'p1', NULL, ?, 'Fixed it', '[]', ?)`).bind(crypto.randomUUID(), issueId, state, createdAt).run();
    }

    const createdAtFix = '2026-10-01T10:00:00.000Z';

    beforeEach(async () => {
      await db.prepare('DELETE FROM issue_fixes').run();
    });

    it('sends the latest fix state on the reports list and the issue inbox, null without a fix', async () => {
      await groupReport('fixed', 'issue-fixed');
      await groupReport('shipped', 'issue-shipped');
      await groupReport('plain', 'issue-plain');
      await addReport('ungrouped');
      await recordFix('issue-fixed', 'proposed', '2026-10-02T10:00:00.000Z');
      await recordFix('issue-shipped', 'proposed', '2026-10-02T10:00:00.000Z');
      await recordFix('issue-shipped', 'shipped', '2026-10-03T10:00:00.000Z');
      const expected = { fixed: 'proposed', shipped: 'shipped', plain: null, ungrouped: null };

      const reports = await list({ project: 'p1' });
      const reportStates = Object.fromEntries(reports.items.map((item) => [item.id, (item as { fix_state?: string | null }).fix_state]));
      expect(reportStates).toEqual(expected);

      const inbox = await issueInbox(db, 'workspace', new URLSearchParams({ project: 'p1' }));
      const inboxStates = Object.fromEntries(inbox.items.map((item) => [item.id, item.fix_state]));
      expect(inboxStates).toEqual(expected);
    });
  });
});
