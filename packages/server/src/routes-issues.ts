import { z } from 'zod';
import type { Context, Hono } from 'hono';
import { IssueGroupError } from './db/issue-groups';
import { InvalidRaisedRefError, InvalidStatusError } from './submission-status';
import { changeIssue, issueDetail, issueInbox, mergeIssues, splitIssue } from './issue-surface';
import { CodingError, readBoundedJson } from './coding-common';
import { reconcileIssueLink } from './issue-links';
import { discardIssueLink } from './issue-link-reconciliation';
import { buildIssueAgentPrompt, readIssueGuidance, saveIssueGuidance } from './issue-guidance';
import { issueFixShipSchema, markIssueFixShipped, readIssueFixes } from './issue-fixes';
import { latestFixSummaries, listRecentFixes, withKeyClient } from './db/issue-fixes';
import { newReportCounts, parseNewSince } from './user-visits';
import type { Env, SessionVars } from './types';

type IssueApp = { Bindings: Env; Variables: SessionVars };
type IssueContext = Context<IssueApp>;

const RECENT_FIXES_DEFAULT = 5;
const RECENT_FIXES_MAX = 20;
const issueRevisionSchema = z.number().int().positive();
export const issueStatusSchema = z.object({ expectedRevision: issueRevisionSchema, status: z.enum(['new', 'resolved', 'dismissed', 'raised']), ref: z.string().optional() }).strict();
export const issueMergeSchema = z.object({ expectedRevision: issueRevisionSchema, targetIssueId: z.string().min(1), expectedTargetRevision: issueRevisionSchema }).strict();
export const issueSplitSchema = z.object({ expectedRevision: issueRevisionSchema, submissionIds: z.array(z.string().min(1)).min(1).max(100) }).strict();
export const issueRefreshSchema = z.object({ expectedRevision: issueRevisionSchema }).strict();
export const issueLinkReconcileSchema = z.object({ provider: z.enum(['github', 'linear']), destination: z.string().trim().min(1), url: z.string().url() }).strict();
export const issueLinkDiscardSchema = z.object({ provider: z.enum(['github', 'linear']), destination: z.string().trim().min(1) }).strict();
const issueGuidanceRevisionSchema = z.number().int().nonnegative().safe();
export const issueGuidanceSaveSchema = z.object({ body: z.string().max(4000), expectedGuidanceRevision: issueGuidanceRevisionSchema }).strict();
export const issueAgentPromptSchema = z.object({ roleSlug: z.string().min(1).max(100).optional(), expectedGuidanceRevision: issueGuidanceRevisionSchema.optional(), expectedGuidanceIssueId: z.string().min(1).max(100).optional() }).strict();
const issueGuidanceQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(50).optional(), cursor: z.string().min(1).max(512).optional() }).strict();

async function issueGuidanceBody(c: IssueContext): Promise<unknown> {
  try {
    return await readBoundedJson<unknown>(new Response(c.req.raw.body), 20_000);
  } catch (error) {
    if (error instanceof CodingError && error.status === 502) throw new IssueGroupError('Invalid issue request.', 400);
    throw error;
  }
}

async function respond<T extends object>(c: IssueContext, action: () => Promise<T>): Promise<Response> {
  try {
    return c.json(await action());
  } catch (error) {
    if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status);
    if (error instanceof CodingError) return c.json({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json({ error: 'Invalid issue request.' }, 400);
    if (error instanceof InvalidRaisedRefError || error instanceof InvalidStatusError) return c.json({ error: error.message }, 400);
    throw error;
  }
}

export function mountIssueRoutes(router: Hono<IssueApp>): void {
  router.get('/issues/:id/guidance', (c) => respond(c, async () => {
    c.header('Cache-Control', 'no-store');
    const options = issueGuidanceQuerySchema.parse(c.req.query());
    return { ...(await readIssueGuidance(c.env.DB, c.get('workspaceId'), c.req.param('id'), options)), viewerId: c.get('session').user.id, workspaceId: c.get('workspaceId') };
  }));
  router.put('/issues/:id/guidance', (c) => respond(c, async () => {
    c.header('Cache-Control', 'no-store');
    const input = issueGuidanceSaveSchema.parse(await issueGuidanceBody(c));
    return { ...(await saveIssueGuidance(c.env.DB, c.get('workspaceId'), c.req.param('id'), input, { kind: 'user', id: c.get('session').user.id })), viewerId: c.get('session').user.id, workspaceId: c.get('workspaceId') };
  }));
  router.post('/issues/:id/agent-prompt', (c) => respond(c, async () => {
    c.header('Cache-Control', 'no-store');
    const input = issueAgentPromptSchema.parse(await issueGuidanceBody(c));
    return buildIssueAgentPrompt(c.env, c.get('workspaceId'), c.req.param('id'), input);
  }));
  router.get('/issues/:id/fixes', (c) => respond(c, async () => {
    c.header('Cache-Control', 'no-store');
    const { fixes, total } = await readIssueFixes(c.env.DB, c.get('workspaceId'), c.req.param('id'));
    return { fixes: await withKeyClient(c.env.DB, fixes), total };
  }));
  router.post('/issues/:id/fixes', (c) => respond(c, async () => {
    c.header('Cache-Control', 'no-store');
    if (c.req.header('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new IssueGroupError('JSON is required', 400);
    const input = issueFixShipSchema.parse(await c.req.json());
    const { fix, ...rest } = await markIssueFixShipped(c.env, c.get('workspaceId'), c.get('session').user.id, c.req.param('id'), input);
    return { fix: (await withKeyClient(c.env.DB, [fix]))[0], ...rest };
  }));
  router.get('/issues', (c) => respond(c, async () => {
    const ownerId = c.get('workspaceId');
    const params = new URL(c.req.url).searchParams;
    const inbox = await issueInbox(c.env.DB, ownerId, params);
    const newSince = parseNewSince(params.get('newSince'));
    const newReports = newSince ? await newReportCounts(c.env.DB, inbox.items.flatMap((item) => (typeof item.issue_id === 'string' ? [item.issue_id] : [])), newSince) : null;
    const summaries = await latestFixSummaries(c.env.DB, ownerId, inbox.items.flatMap((item) => (typeof item.issue_id === 'string' ? [item.issue_id] : [])));
    return {
      ...inbox,
      items: inbox.items.map((item) => {
        const summary = typeof item.issue_id === 'string' ? summaries.get(item.issue_id) : undefined;
        const fields = { ...item, fix_state: summary?.state ?? null, fix_agent: summary?.agent ?? null, fix_checks: summary?.checks ?? null, fix_client: summary?.client ?? null };
        if (!newSince || !newReports) return fields;
        const added = typeof item.issue_id === 'string' ? newReports.get(item.issue_id) ?? 0 : String(item.created_at) > newSince ? 1 : 0;
        return { ...fields, new_reports: added };
      })
    };
  }));
  router.get('/fixes/recent', (c) => respond(c, async () => {
    const requested = Number(c.req.query('limit'));
    const limit = Number.isFinite(requested) && c.req.query('limit') ? Math.min(RECENT_FIXES_MAX, Math.max(1, Math.trunc(requested))) : RECENT_FIXES_DEFAULT;
    return { items: await listRecentFixes(c.env.DB, c.get('workspaceId'), { projectId: c.req.query('project') || null, limit }) };
  }));
  router.get('/issues/:id', (c) => respond(c, () => issueDetail(c.env.DB, c.get('workspaceId'), c.req.param('id'), Number(c.req.query('limit')) || 25, c.req.query('cursor'))));
  router.patch('/issues/:id/status', (c) => respond(c, async () => {
    const body = issueStatusSchema.parse(await c.req.json());
    return changeIssue(c.env, c.get('workspaceId'), c.req.param('id'), body.expectedRevision, body);
  }));
  router.post('/issues/:id/re-distill', (c) => respond(c, async () => {
    const body = issueRefreshSchema.parse(await c.req.json());
    return changeIssue(c.env, c.get('workspaceId'), c.req.param('id'), body.expectedRevision, { refresh: true });
  }));
  router.post('/issues/:id/merge', (c) => respond(c, async () => {
    const body = issueMergeSchema.parse(await c.req.json());
    return mergeIssues(c.env, c.get('workspaceId'), c.req.param('id'), body.targetIssueId, body.expectedRevision, body.expectedTargetRevision);
  }));
  router.post('/issues/:id/split', (c) => respond(c, async () => {
    const body = issueSplitSchema.parse(await c.req.json());
    return splitIssue(c.env, c.get('workspaceId'), c.req.param('id'), body.expectedRevision, body.submissionIds);
  }));
  router.post('/issues/:id/links/reconcile', (c) => respond(c, async () => {
    const body = issueLinkReconcileSchema.parse(await c.req.json());
    return reconcileIssueLink(c.env, c.get('workspaceId'), c.req.param('id'), body.provider, body.destination, body.url);
  }));
  router.post('/issues/:id/links/discard', (c) => respond(c, async () => {
    const body = issueLinkDiscardSchema.parse(await c.req.json());
    return discardIssueLink(c.env, c.get('workspaceId'), c.req.param('id'), body.provider, body.destination);
  }));
}
