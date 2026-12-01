import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { IssueFixSource } from '../fix-merge-types';

export type IssueFixState = 'proposed' | 'shipped';

export interface IssueFixTest {
  command: string;
  passed: boolean;
  note?: string;
}

export interface IssueFix {
  id: string;
  issueId: string;
  state: IssueFixState;
  summary: string;
  prUrl: string | null;
  commit: string | null;
  tests: IssueFixTest[];
  keyId: string | null;
  keyName: string | null;
  userId: string | null;
  userName: string | null;
  source: IssueFixSource | null;
  createdAt: string;
}

export interface NewIssueFix {
  issueId: string;
  ownerId: string;
  projectId: string;
  keyId: string | null;
  userId: string | null;
  state: IssueFixState;
  summary: string;
  prUrl: string | null;
  commit: string | null;
  tests: IssueFixTest[];
}

interface IssueFixRow {
  id: string;
  issue_id: string;
  state: IssueFixState;
  summary: string;
  pr_url: string | null;
  commit_sha: string | null;
  tests_json: string;
  key_id: string | null;
  key_name: string | null;
  user_id: string | null;
  user_name: string | null;
  source: IssueFixSource | null;
  created_at: string;
}

const FIX_USER_NAME = "CASE WHEN f.user_id IS NULL THEN NULL ELSE COALESCE(NULLIF(SUBSTR(TRIM(u.name), 1, 160), ''), 'Workspace member') END";

const TESTOSAURUS_AGENT = "CASE WHEN f.source IS NOT NULL THEN 'Testosaurus' END";

export function notClosedProposal(alias: string): string {
  return `NOT (${alias}.state = 'proposed' AND EXISTS (SELECT 1 FROM fix_merge_checks c WHERE c.fix_id = ${alias}.id AND c.outcome = 'closed'))`;
}

const FIX_QUERY = `SELECT f.id, f.issue_id, f.state, f.summary, f.pr_url, f.commit_sha, f.tests_json, f.key_id, COALESCE(k.name, ${TESTOSAURUS_AGENT}) AS key_name,
    f.user_id, ${FIX_USER_NAME} AS user_name, f.source, f.created_at
  FROM issue_fixes f LEFT JOIN management_keys k ON k.id = f.key_id LEFT JOIN user u ON u.id = f.user_id`;
const ISSUE_FAMILY = 'SELECT id FROM issue_groups WHERE id = ? OR merged_into_id = ?';

function toFix(row: IssueFixRow): IssueFix {
  return {
    id: row.id,
    issueId: row.issue_id,
    state: row.state,
    summary: row.summary,
    prUrl: row.pr_url,
    commit: row.commit_sha,
    tests: JSON.parse(row.tests_json) as IssueFixTest[],
    keyId: row.key_id,
    keyName: row.key_name,
    userId: row.user_id,
    userName: row.user_name,
    source: row.source,
    createdAt: row.created_at
  };
}

export interface IssueFixAudit {
  keyId: string | null;
  action: string;
  payload: Record<string, unknown>;
}

export interface PrepareIssueFixOptions {
  revision?: number;
  audit?: IssueFixAudit;
}

export interface PreparedIssueFix {
  id: string;
  statements: D1PreparedStatement[];
}

const USER_IN_WORKSPACE = "EXISTS (SELECT 1 FROM user u WHERE u.id = ? AND (u.id = ? OR EXISTS (SELECT 1 FROM workspace_members m WHERE m.user_id = u.id AND m.owner_id = ? AND m.status = 'active')))";
const ISSUE_AT_REVISION = 'EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND revision = ? AND merged_into_id IS NULL AND project_id IN (SELECT id FROM projects WHERE owner_id = ?))';

export async function userMayRecordFix(db: D1Database, userId: string, ownerId: string): Promise<boolean> {
  return (await db.prepare(`SELECT 1 AS allowed WHERE ${USER_IN_WORKSPACE}`).bind(userId, ownerId, ownerId).first()) !== null;
}

export function prepareIssueFix(db: D1Database, fix: NewIssueFix, options: PrepareIssueFixOptions = {}): PreparedIssueFix {
  const id = crypto.randomUUID();
  const conditions: string[] = [];
  const guardValues: unknown[] = [];
  if (fix.userId) {
    conditions.push(USER_IN_WORKSPACE);
    guardValues.push(fix.userId, fix.ownerId, fix.ownerId);
  }
  if (options.revision !== undefined) {
    conditions.push(ISSUE_AT_REVISION);
    guardValues.push(fix.issueId, options.revision, fix.ownerId);
  }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const now = new Date().toISOString();
  const insert = db.prepare(`INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${where}`)
    .bind(id, fix.issueId, fix.ownerId, fix.projectId, fix.keyId, fix.userId, fix.state, fix.summary, fix.prUrl, fix.commit, JSON.stringify(fix.tests), now, ...guardValues);
  if (!options.audit) return { id, statements: [insert] };
  const { audit } = options;
  const entry = db.prepare('INSERT INTO management_audit (id, key_id, action, target, payload_json, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM issue_fixes WHERE id = ?)')
    .bind(crypto.randomUUID(), audit.keyId, audit.action, fix.issueId, JSON.stringify({ fixId: id, ...audit.payload }), now, id);
  return { id, statements: [insert, entry] };
}

export async function readIssueFix(db: D1Database, id: string): Promise<IssueFix | null> {
  const row = await db.prepare(`${FIX_QUERY} WHERE f.id = ?`).bind(id).first<IssueFixRow>();
  return row ? toFix(row) : null;
}

export async function insertIssueFix(db: D1Database, fix: NewIssueFix): Promise<IssueFix> {
  const { id, statements } = prepareIssueFix(db, fix);
  await statements[0].run();
  return (await readIssueFix(db, id))!;
}

export async function listIssueFixes(db: D1Database, ownerId: string, issueId: string, limit: number): Promise<IssueFix[]> {
  const rows = await db.prepare(`${FIX_QUERY} WHERE f.owner_id = ? AND f.issue_id IN (${ISSUE_FAMILY}) ORDER BY f.created_at DESC, f.rowid DESC LIMIT ?`)
    .bind(ownerId, issueId, issueId, limit)
    .all<IssueFixRow>();
  return rows.results.map(toFix);
}

export async function latestProposedIssueFix(db: D1Database, ownerId: string, issueId: string): Promise<IssueFix | null> {
  const row = await db.prepare(`${FIX_QUERY} WHERE f.owner_id = ? AND f.state = 'proposed' AND ${notClosedProposal('f')} AND f.issue_id IN (${ISSUE_FAMILY}) ORDER BY f.created_at DESC, f.rowid DESC LIMIT 1`)
    .bind(ownerId, issueId, issueId)
    .first<IssueFixRow>();
  return row ? toFix(row) : null;
}

export async function countIssueFixes(db: D1Database, ownerId: string, issueId: string): Promise<number> {
  const row = await db.prepare(`SELECT COUNT(*) AS total FROM issue_fixes f WHERE f.owner_id = ? AND f.issue_id IN (${ISSUE_FAMILY})`)
    .bind(ownerId, issueId, issueId)
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function latestFixStates(db: D1Database, ownerId: string, issueIds: string[]): Promise<Map<string, IssueFixState>> {
  const states = new Map<string, IssueFixState>();
  if (!issueIds.length) return states;
  const rows = await db.prepare(`SELECT g.id AS issue_id, (SELECT f.state FROM issue_fixes f
      WHERE f.owner_id = ? AND ${notClosedProposal('f')} AND f.issue_id IN (SELECT id FROM issue_groups WHERE id = g.id OR merged_into_id = g.id)
      ORDER BY f.created_at DESC, f.rowid DESC LIMIT 1) AS state
    FROM issue_groups g WHERE g.id IN (SELECT value FROM json_each(?))`)
    .bind(ownerId, JSON.stringify(issueIds))
    .all<{ issue_id: string; state: IssueFixState | null }>();
  for (const row of rows.results) if (row.state) states.set(row.issue_id, row.state);
  return states;
}

export type FixKeyClient = 'claude-code' | 'codex' | 'cursor' | 'other';

export interface IssueFixSummary {
  state: IssueFixState;
  agent: string | null;
  client: FixKeyClient | null;
  checks: { failed: number; total: number } | null;
}

export interface RecentFixRow {
  id: string;
  issueId: string;
  submissionId: string | null;
  title: string | null;
  state: IssueFixState;
  agent: string | null;
  client: FixKeyClient | null;
  createdAt: string;
}

const FIX_AGENT = `COALESCE(k.name, ${FIX_USER_NAME}, ${TESTOSAURUS_AGENT})`;

function checksOf(testsJson: string): IssueFixSummary['checks'] {
  const tests = JSON.parse(testsJson) as IssueFixTest[];
  if (tests.length === 0) return null;
  return { failed: tests.filter((test) => test.passed === false).length, total: tests.length };
}

export async function latestFixSummaries(db: D1Database, ownerId: string, issueIds: string[]): Promise<Map<string, IssueFixSummary>> {
  const summaries = new Map<string, IssueFixSummary>();
  if (!issueIds.length) return summaries;
  const rows = await db.prepare(`SELECT g.id AS issue_id, f.state AS state, f.tests_json AS tests_json, ${FIX_AGENT} AS agent, k.client AS client
    FROM issue_groups g
    JOIN issue_fixes f ON f.rowid = (SELECT l.rowid FROM issue_fixes l
      WHERE l.owner_id = ? AND ${notClosedProposal('l')} AND l.issue_id IN (SELECT id FROM issue_groups WHERE id = g.id OR merged_into_id = g.id)
      ORDER BY l.created_at DESC, l.rowid DESC LIMIT 1)
    LEFT JOIN management_keys k ON k.id = f.key_id
    LEFT JOIN user u ON u.id = f.user_id
    WHERE g.id IN (SELECT value FROM json_each(?))`)
    .bind(ownerId, JSON.stringify(issueIds))
    .all<{ issue_id: string; state: IssueFixState; tests_json: string; agent: string | null; client: FixKeyClient | null }>();
  for (const row of rows.results) summaries.set(row.issue_id, { state: row.state, agent: row.agent, client: row.client ?? null, checks: checksOf(row.tests_json) });
  return summaries;
}

export async function listRecentFixes(db: D1Database, ownerId: string, options: { projectId: string | null; limit: number }): Promise<RecentFixRow[]> {
  const rows = await db.prepare(`SELECT f.id AS id, cur.id AS issue_id, cur.representative_submission_id AS submission_id,
      json_extract(cur.distilled, '$.title') AS title, f.state AS state, ${FIX_AGENT} AS agent, k.client AS client, f.created_at AS created_at
    FROM issue_fixes f
    JOIN issue_groups origin ON origin.id = f.issue_id
    JOIN issue_groups cur ON cur.id = COALESCE(origin.merged_into_id, origin.id)
    LEFT JOIN management_keys k ON k.id = f.key_id
    LEFT JOIN user u ON u.id = f.user_id
    WHERE f.owner_id = ? AND (? IS NULL OR f.project = ?)
    ORDER BY f.created_at DESC, f.rowid DESC LIMIT ?`)
    .bind(ownerId, options.projectId, options.projectId, options.limit)
    .all<{ id: string; issue_id: string; submission_id: string | null; title: unknown; state: IssueFixState; agent: string | null; client: FixKeyClient | null; created_at: string }>();
  return rows.results.map((row) => ({
    id: row.id,
    issueId: row.issue_id,
    submissionId: row.submission_id,
    title: typeof row.title === 'string' ? row.title : null,
    state: row.state,
    agent: row.agent,
    client: row.client ?? null,
    createdAt: row.created_at
  }));
}

export async function keyClientsOf(db: D1Database, keyIds: string[]): Promise<Map<string, FixKeyClient>> {
  const clients = new Map<string, FixKeyClient>();
  if (!keyIds.length) return clients;
  const rows = await db.prepare('SELECT id, client FROM management_keys WHERE client IS NOT NULL AND id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(keyIds))
    .all<{ id: string; client: FixKeyClient }>();
  for (const row of rows.results) clients.set(row.id, row.client);
  return clients;
}

export async function withKeyClient<T extends { keyId: string | null }>(db: D1Database, fixes: T[]): Promise<Array<T & { keyClient: FixKeyClient | null }>> {
  const clients = await keyClientsOf(db, fixes.flatMap((fix) => (fix.keyId ? [fix.keyId] : [])));
  return fixes.map((fix) => ({ ...fix, keyClient: fix.keyId ? clients.get(fix.keyId) ?? null : null }));
}
