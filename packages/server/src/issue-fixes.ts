import { z } from 'zod';
import { sanitizeUrl } from '@testosaurus/shared';
import type { Env } from './types';
import { getIssueGroup } from './db/issue-groups';
import { IssueGroupError } from './db/issue-group-internals';
import { countIssueFixes, latestProposedIssueFix, listIssueFixes, prepareIssueFix, readIssueFix, userMayRecordFix } from './db/issue-fixes';
import type { IssueFix, PreparedIssueFix } from './db/issue-fixes';
import { changeIssue } from './issue-surface';
import type { IssueChangeResult, PublicIssue } from './issue-surface';

export const ISSUE_FIXES_IN_DETAIL = 5;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

const issueFixTestSchema = z.object({
  command: z.string().min(1).max(200),
  passed: z.boolean(),
  note: z.string().max(500).optional()
}).strict();

export const issueFixSchema = z.object({
  state: z.enum(['proposed', 'shipped']),
  summary: z.string().trim().min(1).max(2000),
  prUrl: z.string().max(500).refine(isHttpsUrl, 'prUrl must be an https URL').optional(),
  commit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(),
  tests: z.array(issueFixTestSchema).max(5).optional(),
  resolve: z.boolean().optional(),
  expectedRevision: z.number().int().positive().optional()
}).strict();

export type IssueFixInput = z.infer<typeof issueFixSchema>;

export const SHIPPED_FROM_DASHBOARD_SUMMARY = 'Marked as shipped from the dashboard.';

export const issueFixShipSchema = z.object({
  summary: issueFixSchema.shape.summary.optional(),
  resolve: z.boolean().optional(),
  expectedRevision: issueFixSchema.shape.expectedRevision
}).strict();

export type IssueFixShipInput = z.infer<typeof issueFixShipSchema>;

export type IssueFixActor = { kind: 'key'; keyId: string } | { kind: 'user'; userId: string };

export interface RecordedIssueFix {
  fix: IssueFix;
  issue?: { id: string; status: string; revision: number };
}

function storedPrUrl(value: string | undefined): string | null {
  if (value === undefined) return null;
  const sanitized = sanitizeUrl(value);
  if (!isHttpsUrl(sanitized)) throw new IssueGroupError('prUrl must be an https URL.', 400);
  return sanitized;
}

async function resolveWithFix(env: Env, ownerId: string, actor: IssueFixActor, issueId: string, expectedRevision: number, prepared: PreparedIssueFix, forbidden: IssueGroupError): Promise<IssueChangeResult> {
  try {
    return await changeIssue(env, ownerId, issueId, expectedRevision, { status: 'resolved', alongside: prepared.statements, requireRow: prepared.id });
  } catch (error) {
    if (error instanceof IssueGroupError && actor.kind === 'user' && !(await userMayRecordFix(env.DB, actor.userId, ownerId))) throw forbidden;
    throw error;
  }
}

export async function recordIssueFix(env: Env, ownerId: string, actor: IssueFixActor, issueId: string, input: IssueFixInput): Promise<RecordedIssueFix> {
  if (input.resolve && input.state !== 'shipped') throw new IssueGroupError('Only a shipped fix can resolve an issue.', 400);
  if (input.resolve && input.expectedRevision === undefined) throw new IssueGroupError('expectedRevision is required when resolve is true.', 400);
  const prUrl = storedPrUrl(input.prUrl);
  const issue = await getIssueGroup(env.DB, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  const forbidden = new IssueGroupError('You cannot record a fix in this workspace.', 403);
  if (actor.kind === 'user' && !(await userMayRecordFix(env.DB, actor.userId, ownerId))) throw forbidden;
  const audit = actor.kind === 'key'
    ? { keyId: actor.keyId, action: 'mcp.issue.fix_recorded', payload: { state: input.state, resolved: Boolean(input.resolve) } }
    : { keyId: null, action: 'dashboard.issue.fix_shipped', payload: { state: input.state, resolved: Boolean(input.resolve), userId: actor.userId } };
  const prepared = prepareIssueFix(
    env.DB,
    { issueId: issue.id, ownerId, projectId: issue.project_id, keyId: actor.kind === 'key' ? actor.keyId : null, userId: actor.kind === 'user' ? actor.userId : null, state: input.state, summary: input.summary, prUrl, commit: input.commit ?? null, tests: input.tests ?? [] },
    { revision: input.resolve ? input.expectedRevision : undefined, audit }
  );
  let resolved: PublicIssue | undefined;
  if (input.resolve) resolved = (await resolveWithFix(env, ownerId, actor, issueId, input.expectedRevision!, prepared, forbidden)).issue;
  else await env.DB.batch(prepared.statements);
  const fix = await readIssueFix(env.DB, prepared.id);
  if (!fix) throw forbidden;
  return { fix, ...(resolved ? { issue: { id: resolved.id, status: resolved.status, revision: resolved.revision } } : {}) };
}

export async function markIssueFixShipped(env: Env, ownerId: string, userId: string, issueId: string, input: IssueFixShipInput): Promise<RecordedIssueFix> {
  const issue = await getIssueGroup(env.DB, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  const proposal = await latestProposedIssueFix(env.DB, ownerId, issue.id);
  return recordIssueFix(env, ownerId, { kind: 'user', userId }, issueId, {
    state: 'shipped',
    summary: input.summary ?? SHIPPED_FROM_DASHBOARD_SUMMARY,
    ...(proposal?.prUrl ? { prUrl: proposal.prUrl } : {}),
    ...(proposal?.commit ? { commit: proposal.commit } : {}),
    resolve: input.resolve,
    expectedRevision: input.expectedRevision
  });
}

export async function readIssueFixes(db: Env['DB'], ownerId: string, issueId: string): Promise<{ fixes: IssueFix[]; total: number }> {
  const issue = await getIssueGroup(db, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  const [fixes, total] = await Promise.all([listIssueFixes(db, ownerId, issue.id, ISSUE_FIXES_IN_DETAIL), countIssueFixes(db, ownerId, issue.id)]);
  return { fixes, total };
}
