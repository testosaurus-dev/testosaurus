import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { announceNewReport, deliverWebhook } from './notify';
import { createApp } from './index';
import { dashboardRoutes } from './dashboard';
import { projectsRouter } from './projects';
import { createManagementKey } from './db/management-keys';
import { REPORTER_EMAIL, insertIssue, reporterFixture, reporterPayload, submitReport } from './reporter-test-kit';
import type { Env, SessionVars } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const allow = { limit: async () => ({ success: true }) };

describe('the reporter address stays out of every other surface', () => {
  it('is absent from webhooks, MCP output, console list endpoints, logs and the analysis queue', async () => {
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const f = await reporterFixture({ envOverrides: { MCP_LIMITER: allow, API_V1_LIMITER: allow } as Partial<Env> });
    await f.db.prepare("UPDATE projects SET webhook_url = 'https://hook.example.com/in', webhook_secret = 'a2V5' WHERE id = ?").bind(f.projectId).run();
    await insertIssue(f, 'issue1');
    const res = await submitReport(f, { reporter: reporterPayload() });
    const { id } = (await res.json()) as { id: string };
    await f.db.prepare('UPDATE submissions SET issue_id = ?, distilled = ?, distill_state = ? WHERE id = ?')
      .bind('issue1', JSON.stringify({ title: 'T', category: 'bug', severity: 'high', summary: 's', steps: [] }), 'done', id)
      .run();
    await f.db.prepare("UPDATE issue_groups SET representative_submission_id = ?, distilled = ?, distill_state = 'done' WHERE id = 'issue1'")
      .bind(id, JSON.stringify({ title: 'T', category: 'bug', severity: 'high', summary: 's', steps: [] }))
      .run();
    expect(await f.db.prepare('SELECT COUNT(*) AS c FROM reporter_contacts').first<{ c: number }>()).toEqual({ c: 1 });

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await deliverWebhook(f.env, id, 'issue1', { title: 'T', category: 'bug', severity: 'high', summary: 's', steps: [] });
    await announceNewReport(f.env, id, 'issue1', null);
    const webhookBody = String((fetchMock.mock.calls[0][1] as RequestInit).body);

    const queued = JSON.stringify((f.env.DISTILL_QUEUE.send as unknown as ReturnType<typeof vi.fn>).mock.calls);

    const key = await createManagementKey(f.db, f.ownerId, 'ci');
    const mcp = async (name: string, args: Record<string, unknown>): Promise<string> => {
      const response = await createApp().request('/mcp', {
        method: 'POST',
        headers: { authorization: `Bearer ${key.key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
      }, f.env);
      return response.text();
    };
    const mcpOutputs = [await mcp('get_report', { id }), await mcp('list_reports', {}), await mcp('get_issue', { id: 'issue1' }), await mcp('list_issues', {})];
    expect(mcpOutputs[0]).toContain(id);

    const auth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: f.ownerId, email: f.ownerEmail, emailVerified: true }, session: { id: 's', expiresAt: new Date() } }) } } as never;
    const console_ = new Hono<{ Bindings: Env; Variables: SessionVars }>();
    console_.route('/api', dashboardRoutes(auth));
    console_.route('/api', projectsRouter(auth));
    const listed: string[] = [];
    for (const path of ['/api/submissions', `/api/submissions/${id}`, '/api/issues', '/api/issues/issue1', '/api/export', `/api/projects`]) {
      const response = await console_.request(path, {}, f.env);
      expect(response.status).toBe(200);
      listed.push(await response.text());
    }

    const surfaces = [webhookBody, queued, ...mcpOutputs, ...listed, ...logs.mock.calls.map((call) => String(call[0]))];
    for (const surface of surfaces) {
      expect(surface.toLowerCase()).not.toContain(REPORTER_EMAIL);
      expect(surface.toLowerCase()).not.toContain('person.test');
    }
  });

  it('is part of the project export, the one place the customer receives it', async () => {
    const f = await reporterFixture();
    await submitReport(f, { reporter: reporterPayload() });
    await f.db.prepare("UPDATE reporter_contacts SET fixed_sent_at = '2026-12-05T00:00:00.000Z'").run();
    const auth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: f.ownerId, email: f.ownerEmail, emailVerified: true }, session: { id: 's', expiresAt: new Date() } }) } } as never;
    const response = await projectsRouter(auth).request(`/projects/${f.projectId}/export`, {}, f.env);
    const body = (await response.json()) as {
      project: { notifications: { notifyEveryReport: boolean }; settings: { reporterContact: Record<string, unknown> } };
      reporterContacts: Array<Record<string, unknown>>;
      reporterMessages: Array<Record<string, unknown>>;
      submissions: Array<{ id: string }>;
    };
    expect(body.reporterContacts).toEqual([
      expect.objectContaining({ submissionId: body.submissions[0].id, email: REPORTER_EMAIL, consentVersion: 1, fixedSentAt: '2026-12-05T00:00:00.000Z', unsubscribedAt: null, ackSentAt: expect.any(String) })
    ]);
    expect(body.reporterMessages).toEqual([expect.objectContaining({ submissionId: body.submissions[0].id, kind: 'ack', body: null, sentAt: expect.any(String) })]);
    expect(body.project.notifications.notifyEveryReport).toBe(true);
    expect(body.project.settings.reporterContact).toEqual({ enabled: true, privacyUrl: 'https://acme.test/privacy', fixedNotice: true });
  });
});
