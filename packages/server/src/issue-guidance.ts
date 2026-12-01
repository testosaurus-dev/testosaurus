import type { D1Database } from '@cloudflare/workers-types';
import { acquireProjectIssueLease, getIssueGroup, releaseProjectIssueLease } from './db/issue-groups';
import { IssueGroupError, requireIssueMutation, runIssueMutation } from './db/issue-group-internals';
import { formatIssueAgentPrompt } from './issue-agent-prompt';
import type { IssueAgentPrompt, IssueAgentPromptLink, IssueAgentPromptReport } from './issue-agent-prompt';
import type { AiRoleSettings, AiSettings } from './project-settings';
import type { Env } from './types';

export type IssueGuidanceActorKind = 'user' | 'agent';

export interface IssueGuidanceActor {
  kind: IssueGuidanceActorKind;
  id: string;
}

export interface IssueGuidanceAuthor extends IssueGuidanceActor {
  label: string;
}

export interface IssueGuidanceSnapshot {
  issueId: string;
  revision: number;
  body: string;
  author: IssueGuidanceAuthor | null;
  createdAt: string | null;
}

export interface IssueGuidanceHistoryEntry extends IssueGuidanceSnapshot {
  merged: boolean;
}

export interface IssueGuidanceView {
  issueId: string;
  guidance: IssueGuidanceSnapshot;
  history: IssueGuidanceHistoryEntry[];
  nextCursor: string | null;
  roles: { slug: string; label: string }[];
}

export interface IssueGuidanceReadOptions {
  limit?: number;
  cursor?: string;
}

export interface IssueGuidanceInput {
  body: string;
  expectedGuidanceRevision: number;
}

export interface IssueAgentPromptOptions {
  roleSlug?: string;
  expectedGuidanceRevision?: number;
  expectedGuidanceIssueId?: string;
}

export interface IssueAgentPromptResult extends IssueAgentPrompt {
  issueId: string;
  guidanceRevision: number;
  evidenceRevision: number;
}

export interface GuidanceProject {
  id: string;
  name: string;
  github_repo: string | null;
  ai_settings: string | null;
}

interface GuidanceRevisionRow {
  issue_id: string;
  revision: number;
  body: string;
  actor_kind: IssueGuidanceActorKind;
  actor_id: string;
  actor_label: string;
  created_at: string;
}

interface GuidanceHistoryCursor {
  createdAt: string;
  issueId: string;
  revision: number;
}

function snapshot(row: GuidanceRevisionRow): IssueGuidanceSnapshot {
  return { issueId: row.issue_id, revision: row.revision, body: row.body, author: { kind: row.actor_kind, id: row.actor_id, label: row.actor_label }, createdAt: row.created_at };
}

function roleSettings(project: GuidanceProject): AiRoleSettings[] {
  const settings: AiSettings = project.ai_settings ? JSON.parse(project.ai_settings) : {};
  return (settings.roles ?? []).filter((role) => role.kind === 'coding' && role.coding);
}

async function guidanceProject(db: D1Database, projectId: string, ownerId: string): Promise<GuidanceProject> {
  const project = await db.prepare('SELECT id,name,github_repo,ai_settings FROM projects WHERE id = ? AND owner_id = ?').bind(projectId, ownerId).first<GuidanceProject>();
  if (!project) throw new IssueGroupError('Issue not found.', 404);
  return project;
}

function expectedRevision(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new IssueGroupError('Invalid guidance revision.', 400);
}

function historyCursor(value: string | undefined): GuidanceHistoryCursor | null {
  if (value === undefined) return null;
  try {
    if (value.length > 512) throw new Error();
    const cursor: { createdAt?: unknown; issueId?: unknown; revision?: unknown } = JSON.parse(atob(value));
    if (typeof cursor.createdAt !== 'string' || !cursor.createdAt || cursor.createdAt.length > 40 || typeof cursor.issueId !== 'string' || !cursor.issueId || cursor.issueId.length > 100 || !Number.isSafeInteger(cursor.revision) || Number(cursor.revision) < 1) throw new Error();
    return { createdAt: cursor.createdAt, issueId: cursor.issueId, revision: Number(cursor.revision) };
  } catch {
    throw new IssueGroupError('Invalid guidance history cursor.', 400);
  }
}

export async function getIssueGuidanceSnapshot(db: D1Database, canonicalIssueId: string): Promise<IssueGuidanceSnapshot> {
  const row = await db.prepare('SELECT * FROM issue_guidance_revisions WHERE issue_id = ? ORDER BY revision DESC LIMIT 1').bind(canonicalIssueId).first<GuidanceRevisionRow>();
  return row ? snapshot(row) : { issueId: canonicalIssueId, revision: 0, body: '', author: null, createdAt: null };
}

export async function readIssueGuidance(db: D1Database, ownerId: string, issueId: string, options: IssueGuidanceReadOptions = {}): Promise<IssueGuidanceView> {
  const issue = await getIssueGroup(db, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  const limit = options.limit ?? 20;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new IssueGroupError('Guidance history limit must be between 1 and 50.', 400);
  const cursor = historyCursor(options.cursor);
  const args: (string | number)[] = [issue.id, issue.id];
  const page = cursor ? ' AND (r.created_at < ? OR (r.created_at = ? AND r.issue_id < ?) OR (r.created_at = ? AND r.issue_id = ? AND r.revision < ?))' : '';
  if (cursor) args.push(cursor.createdAt, cursor.createdAt, cursor.issueId, cursor.createdAt, cursor.issueId, cursor.revision);
  const [guidance, history, project] = await Promise.all([
    getIssueGuidanceSnapshot(db, issue.id),
    db.prepare(`SELECT r.* FROM issue_guidance_revisions r WHERE r.issue_id IN
      (SELECT id FROM issue_groups WHERE id = ? OR merged_into_id = ?)${page}
      ORDER BY r.created_at DESC,r.issue_id DESC,r.revision DESC LIMIT ?`).bind(...args, limit + 1).all<GuidanceRevisionRow>(),
    guidanceProject(db, issue.project_id, ownerId)
  ]);
  const visible = history.results.slice(0, limit);
  const last = visible.at(-1);
  return {
    issueId: issue.id,
    guidance,
    history: visible.map((row) => ({ ...snapshot(row), merged: row.issue_id !== issue.id })),
    nextCursor: history.results.length > limit && last ? btoa(JSON.stringify({ createdAt: last.created_at, issueId: last.issue_id, revision: last.revision })) : null,
    roles: roleSettings(project).map((role) => ({ slug: role.slug, label: role.label }))
  };
}

export async function saveIssueGuidance(db: D1Database, ownerId: string, issueId: string, input: IssueGuidanceInput, actor: IssueGuidanceActor): Promise<IssueGuidanceView> {
  expectedRevision(input.expectedGuidanceRevision);
  if (typeof input.body !== 'string' || input.body.length > 4000) throw new IssueGroupError('Developer guidance must be at most 4000 characters.', 400);
  const body = input.body.trim();
  const issue = await getIssueGroup(db, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  if (issue.id !== issueId) throw new IssueGroupError('This issue was merged. Refresh before saving developer guidance.');
  const lease = await acquireProjectIssueLease(db, issue.project_id);
  if (!lease) throw new IssueGroupError('This app is being analyzed or changed. Retry shortly.');
  try {
    const actorCondition = actor.kind === 'user' ? "EXISTS (SELECT 1 FROM user u WHERE u.id = ? AND (u.id = ? OR EXISTS (SELECT 1 FROM workspace_members m WHERE m.user_id = u.id AND m.owner_id = ? AND m.status = 'active')))" : actor.kind === 'agent' ? 'EXISTS (SELECT 1 FROM management_keys k WHERE k.id = ? AND k.owner_id = ? AND k.revoked_at IS NULL AND k.readonly = 0)' : '0';
    const actorArgs = actor.kind === 'user' ? [actor.id, ownerId, ownerId] : actor.kind === 'agent' ? [actor.id, ownerId] : [];
    const author = await db.prepare(`SELECT name AS label FROM ${actor.kind === 'user' ? 'user' : 'management_keys'} WHERE id = ? AND ${actorCondition}`).bind(actor.id, ...actorArgs).first<{ label: string }>();
    if (!author) throw new IssueGroupError('You cannot edit guidance in this workspace.', 403);
    const current = await getIssueGuidanceSnapshot(db, issue.id);
    if (current.revision !== input.expectedGuidanceRevision) throw new IssueGroupError('Developer guidance changed. Keep your draft and refresh the saved version before retrying.');
    const condition = `EXISTS (SELECT 1 FROM issue_groups g JOIN projects p ON p.id = g.project_id
      WHERE g.id = ? AND g.merged_into_id IS NULL AND p.owner_id = ?)
      AND COALESCE((SELECT MAX(revision) FROM issue_guidance_revisions WHERE issue_id = ?),0) = ? AND ${actorCondition}`;
    const label = author.label.trim().slice(0, 160) || (actor.kind === 'user' ? 'Workspace member' : 'Management agent');
    requireIssueMutation(await runIssueMutation(db, lease, condition, [issue.id, ownerId, issue.id, current.revision, ...actorArgs], (fence) => current.body === body ? [] : [
      db.prepare(`INSERT INTO issue_guidance_revisions(issue_id,revision,body,actor_kind,actor_id,actor_label,created_at)
        SELECT ?,?,?,?,?,?,? WHERE ${fence.sql}`).bind(issue.id, current.revision + 1, body, actor.kind, actor.id, label, new Date().toISOString(), ...fence.values)
    ]));
  } finally {
    await releaseProjectIssueLease(db, lease);
  }
  return readIssueGuidance(db, ownerId, issue.id);
}

export async function buildIssueAgentPrompt(env: Env, ownerId: string, issueId: string, options: IssueAgentPromptOptions = {}): Promise<IssueAgentPromptResult> {
  if (options.expectedGuidanceRevision !== undefined) expectedRevision(options.expectedGuidanceRevision);
  if (options.expectedGuidanceIssueId !== undefined && (typeof options.expectedGuidanceIssueId !== 'string' || !options.expectedGuidanceIssueId || options.expectedGuidanceIssueId.length > 100)) throw new IssueGroupError('Invalid guidance issue identity.', 400);
  const issue = await getIssueGroup(env.DB, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  if (options.expectedGuidanceIssueId !== undefined && options.expectedGuidanceIssueId !== issue.id) throw new IssueGroupError('This issue was merged or its report moved. Refresh developer guidance before copying a prompt.');
  const [guidance, project, report, links, runs] = await Promise.all([
    getIssueGuidanceSnapshot(env.DB, issue.id),
    guidanceProject(env.DB, issue.project_id, ownerId),
    env.DB.prepare("SELECT id,substr(raw,1,2001) AS raw,json_extract(context,'$.url') AS url,json_extract(context,'$.title') AS title FROM submissions WHERE id = ? AND issue_id = ?").bind(issue.representative_submission_id, issue.id).first<IssueAgentPromptReport>(),
    env.DB.prepare("SELECT provider,url FROM issue_links WHERE issue_id IN (SELECT id FROM issue_groups WHERE id = ? OR merged_into_id = ?) AND state = 'created' AND url IS NOT NULL ORDER BY created_at DESC LIMIT 11").bind(issue.id, issue.id).all<IssueAgentPromptLink>(),
    env.DB.prepare('SELECT pull_request_url FROM coding_runs WHERE owner_id = ? AND issue_id IN (SELECT id FROM issue_groups WHERE id = ? OR merged_into_id = ?) AND pull_request_url IS NOT NULL ORDER BY created_at DESC LIMIT 11').bind(ownerId, issue.id, issue.id).all<{ pull_request_url: string | null }>()
  ]);
  if (options.expectedGuidanceRevision !== undefined && guidance.revision !== options.expectedGuidanceRevision) throw new IssueGroupError('Developer guidance changed. Refresh the saved version before copying a prompt.');
  const role = options.roleSlug === undefined ? undefined : roleSettings(project).find((candidate) => candidate.slug === options.roleSlug);
  if (options.roleSlug !== undefined && !role) throw new IssueGroupError('Choose an available coding role or copy without a role.', 400);
  return {
    issueId: issue.id,
    guidanceRevision: guidance.revision,
    evidenceRevision: issue.evidence_revision,
    ...formatIssueAgentPrompt({ baseUrl: env.APP_BASE_URL, issue, guidance, project, report, links: links.results, pullRequests: runs.results.map((run) => run.pull_request_url), role })
  };
}
