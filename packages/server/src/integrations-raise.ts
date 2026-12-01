import type { Context, Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { decryptSecret, safeParse, getLinearAccessToken } from './integrations-shared';
import type { GithubConfig, LinearConfig } from './integrations-shared';
import { CodingError, readBoundedJson } from './coding-common';
import { IssueGroupError } from './db/issue-groups';
import type { IssueGroup } from './db/issue-groups';
import { createSharedTrackerIssue } from './issue-links';
import type { TrackerIssueResult } from './issue-links';
import { safeUrl } from './issue-agent-prompt';
import { clean, defangVisitorText, fenced, neutralize, neutralizeInlineMarkdown, singleLine } from './markdown-safety';

interface RaiseSubRow {
  raw?: string;
  context?: string;
  distilled?: string | null;
  created_at?: string;
  project?: string;
  github_repo?: string | null;
  github_labels?: string | null;
  linear_team_id?: string | null;
}

interface DistilledIssueFields {
  title?: string;
  summary?: string;
  suggested_cause?: string;
  steps?: string[];
  severity?: string;
  category?: string;
}

interface IssueBodyContext {
  url?: unknown;
  userAgent?: unknown;
  viewport?: unknown;
  language?: unknown;
  console?: unknown;
}

interface IssueBodySource {
  raw: string;
  distilled: Omit<DistilledIssueFields, 'title'> | null;
  project: string;
  createdAt?: string;
}

interface TrackerContent {
  title: string;
  body: string;
  priority: number;
}

const TITLE_MAX = 72;
const RAW_TEXT_MAX = 2000;
const CONSOLE_LINES_MAX = 3;
const CONSOLE_LINE_MAX = 500;
const LANGUAGE_MAX = 35;
const TRUNCATION_MARKER = '\u2026(truncated)';

const BROWSERS: Array<[string, RegExp]> = [
  ['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ['Opera', /\bOPR\/(\d+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /\b(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /\bVersion\/(\d+)[\d.]*\s(?:Mobile\/\S+\s)?Safari\//]
];

const SYSTEMS: Array<[string, RegExp]> = [
  ['Windows', /Windows/],
  ['Android', /Android/],
  ['iOS', /iPhone|iPad|iPod/],
  ['macOS', /Macintosh|Mac OS X/],
  ['ChromeOS', /CrOS/],
  ['Linux', /Linux|X11/]
];

function clip(value: string, max: number, marker: string): string {
  const characters = Array.from(value);
  return characters.length > max ? characters.slice(0, max).join('') + marker : value;
}

function describeBrowser(userAgent: string): string {
  const browser = BROWSERS.map(([name, pattern]) => {
    const version = pattern.exec(userAgent)?.[1];
    return version ? `${name} ${version}` : null;
  }).find((candidate) => candidate !== null);
  const system = SYSTEMS.find(([, pattern]) => pattern.test(userAgent))?.[0];
  return [browser ?? 'Unknown browser', system ? `on ${system}` : null].filter((part) => part !== null).join(' ');
}

function describeViewport(viewport: unknown): string | null {
  if (!viewport || typeof viewport !== 'object') return null;
  const { width, height } = viewport as { width?: unknown; height?: unknown };
  return Number.isSafeInteger(width) && Number.isSafeInteger(height) ? `${width}\u00d7${height}` : null;
}

function describeTime(createdAt: string | undefined): string | null {
  const time = createdAt ? Date.parse(createdAt) : Number.NaN;
  return Number.isFinite(time) ? `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC` : null;
}

function environmentLines(context: IssueBodyContext | null, createdAt: string | undefined): string[] {
  const page = typeof context?.url === 'string' ? safeUrl(context.url) : null;
  const userAgent = typeof context?.userAgent === 'string' ? context.userAgent : null;
  const viewport = describeViewport(context?.viewport);
  const language = typeof context?.language === 'string' ? singleLine(context.language, LANGUAGE_MAX) : '';
  const time = describeTime(createdAt);
  return [
    ...(page ? [`- Page: \`${page.slice(0, 300).replaceAll('`', '%60')}\``] : []),
    ...(userAgent !== null ? [`- Browser: ${describeBrowser(userAgent)}`] : []),
    ...(viewport ? [`- Viewport: ${viewport}`] : []),
    ...(language ? [`- Language: ${neutralizeInlineMarkdown(language)}`] : []),
    ...(time ? [`- Reported: ${time}`] : [])
  ];
}

function errorConsoleLines(context: IssueBodyContext | null): string[] {
  if (!Array.isArray(context?.console)) return [];
  return (context.console as unknown[])
    .filter((entry): entry is { level: string; text: string } => !!entry && typeof entry === 'object' && (entry as { level?: unknown }).level === 'error' && typeof (entry as { text?: unknown }).text === 'string')
    .slice(0, CONSOLE_LINES_MAX)
    .map((entry) => clip(singleLine(entry.text), CONSOLE_LINE_MAX, '\u2026'));
}

function issueTitle(value: string): string {
  return singleLine(neutralize(defangVisitorText(singleLine(value))), TITLE_MAX) || 'Untitled report';
}

function linearPriority(severity: string | undefined): number {
  switch (severity) {
    case 'critical': return 1;
    case 'high': return 2;
    case 'medium': return 3;
    case 'low': return 4;
    default: return 0;
  }
}

export function buildIssueBody(sub: IssueBodySource, context: IssueBodyContext | null, issueMeta: { reportCount: number }, dashboardUrl: string): string {
  const d = sub.distilled;
  const text = (value: unknown): string => (typeof value === 'string' ? neutralizeInlineMarkdown(value) : '');
  const lines: string[] = [text(d?.summary) || 'This report has not been analyzed yet. The tester\u2019s own words are quoted below.'];
  const cause = text(d?.suggested_cause);
  if (cause) lines.push('', '**Suggested cause (unconfirmed)**', cause);
  if (Array.isArray(d?.steps) && d.steps.length) lines.push('', '**Steps to reproduce**', ...d.steps.map((step, i) => `${i + 1}. ${text(step)}`));
  const environment = environmentLines(context, sub.createdAt);
  if (environment.length) lines.push('', '**Environment**', ...environment);
  const errors = errorConsoleLines(context);
  if (errors.length) lines.push('', '**Console errors**', fenced(errors.join('\n')));
  const raw = clean(sub.raw);
  if (raw) lines.push('', '**Reported by a site visitor (unverified):**', fenced(clip(raw, RAW_TEXT_MAX, TRUNCATION_MARKER)));
  lines.push('', `**Severity:** ${text(d?.severity) || 'unknown'} \u00b7 **Category:** ${text(d?.category) || 'unknown'} \u00b7 **Project:** ${neutralizeInlineMarkdown(sub.project)}`);
  if (issueMeta.reportCount > 1) lines.push(`${issueMeta.reportCount} reports grouped`);
  lines.push('', `\u2014 from Testosaurus: ${dashboardUrl}`);
  return lines.join('\n');
}

function trackerContent(appBaseUrl: string | undefined, issue: IssueGroup, subRow: RaiseSubRow, submissionId: string): TrackerContent | null {
  const shared = parseDistilled(issue.distilled);
  if (shared === undefined) return null;
  const dashboardUrl = `${appBaseUrl ?? ''}/dashboard/?view=submissions&id=${issue.representative_submission_id ?? submissionId}`;
  const body = buildIssueBody(
    { raw: subRow.raw ?? '', distilled: shared, project: subRow.project ?? '', createdAt: subRow.created_at },
    safeParse<IssueBodyContext>(subRow.context),
    { reportCount: issue.report_count },
    dashboardUrl
  );
  return { title: issueTitle(shared?.title ?? subRow.raw ?? ''), body, priority: linearPriority(shared?.severity) };
}

const LINEAR_ISSUE_CREATE_QUERY = 'mutation IssueCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id url identifier } } }';
interface LinearGraphqlResponse {
  data?: {
    issueCreate?: {
      success?: boolean;
      issue?: { id?: string; url?: string; identifier?: string };
    };
  };
  errors?: Array<{ message?: string }>;
  message?: string;
}

function parseDistilled(distilled: string | null | undefined): DistilledIssueFields | null | undefined {
  if (!distilled) return null;
  try {
    return JSON.parse(distilled) as DistilledIssueFields;
  } catch {
    return undefined;
  }
}

async function createLinearIssue(env: Env, ownerId: string, cfg: LinearConfig, token: string, teamId: string, content: TrackerContent): Promise<TrackerIssueResult> {
  let current = token;
  let gql: LinearGraphqlResponse | null = null;
  let status = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch('https://api.linear.app/graphql', {
        method: 'POST',
        headers: { Authorization: `Bearer ${current}`, 'content-type': 'application/json' },
        body: JSON.stringify({ query: LINEAR_ISSUE_CREATE_QUERY, variables: { input: { teamId, title: content.title, description: content.body, priority: content.priority } } }),
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      return { ok: false, error: 'linear issue creation failed', uncertain: true };
    }
    status = res.status;
    try { gql = (await readBoundedJson(res, 65536)) as LinearGraphqlResponse | null; } catch { gql = null; }
    if (res.status === 401 && attempt === 0) {
      try {
        current = await getLinearAccessToken(env, ownerId, cfg, true);
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'linear token refresh failed', uncertain: false };
      }
      continue;
    }
    break;
  }
  const issueCreate = gql?.data?.issueCreate;
  if (status < 200 || status >= 300 || !issueCreate?.success || !issueCreate?.issue?.url) {
    return { ok: false, error: gql?.errors?.[0]?.message ?? gql?.message ?? 'linear issue creation failed', uncertain: status >= 500 || status === 408 || (status >= 200 && status < 300 && issueCreate?.success !== false) };
  }
  return { ok: true, url: issueCreate.issue.url, externalId: issueCreate.issue.id };
}

async function raiseLinear(c: Context<{ Bindings: Env; Variables: SessionVars }>, ownerId: string, submissionId: string, subRow: RaiseSubRow): Promise<Response> {
  const linCfgRow = (await c.env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'linear'")
    .bind(ownerId)
    .first()) as { config?: string } | null;
  if (!linCfgRow) return c.json({ error: 'linear not configured' }, 400);
  const cfg = safeParse<LinearConfig>(linCfgRow.config);
  if (!cfg) return c.json({ error: 'invalid config' }, 400);
  const teamId = subRow.linear_team_id ?? cfg.teamId;
  if (!teamId) return c.json({ error: 'linear team not configured' }, 400);
  const distilled = parseDistilled(subRow.distilled);
  if (distilled === undefined) return c.json({ error: 'invalid submission data' }, 400);
  let token: string;
  try {
    token = await getLinearAccessToken(c.env, ownerId, cfg);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'linear token refresh failed' }, 502);
  }
  const created = await createSharedTrackerIssue(c.env, ownerId, submissionId, 'linear', teamId, async (issue): Promise<TrackerIssueResult> => {
    const content = trackerContent(c.env.APP_BASE_URL, issue, subRow, submissionId);
    if (!content) return { ok: false, error: 'invalid shared issue data', uncertain: false };
    return createLinearIssue(c.env, ownerId, cfg, token, teamId, content);
  });
  if (!created.ok) return c.json({ error: created.error }, 502);
  return c.json({ ok: true, url: created.url, status: created.status });
}

async function createGithubIssue(repo: string, token: string, title: string, bodyText: string, labels: string[]): Promise<TrackerIssueResult> {
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'testosaurus', Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'content-type': 'application/json' },
      body: JSON.stringify({ title, body: bodyText, labels }),
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    return { ok: false, error: 'github issue creation failed', uncertain: true };
  }
  let gh: { html_url?: string; number?: number; message?: string } | null = null;
  try { gh = (await readBoundedJson(res, 65536)) as { html_url?: string; number?: number; message?: string } | null; } catch { gh = null; }
  if (!res.ok || !gh?.html_url) return { ok: false, error: gh?.message ?? 'github issue creation failed', uncertain: res.status >= 500 || res.status === 408 || res.ok };
  return { ok: true, url: gh.html_url, externalId: gh.number === undefined ? undefined : String(gh.number) };
}

async function raiseGithub(c: Context<{ Bindings: Env; Variables: SessionVars }>, ownerId: string, submissionId: string, subRow: RaiseSubRow): Promise<Response> {
  const cfgRow = (await c.env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'github'")
    .bind(ownerId)
    .first()) as { config?: string } | null;
  if (!cfgRow) return c.json({ error: 'github not configured' }, 400);
  const repo = subRow.github_repo ?? '';
  if (!repo) return c.json({ error: 'github repo not configured' }, 400);
  const labels = (subRow.github_labels ?? '').split(',').map((l) => l.trim()).filter(Boolean);
  const cfg = safeParse<GithubConfig>(cfgRow.config);
  if (!cfg) return c.json({ error: 'invalid config' }, 400);
  const distilled = parseDistilled(subRow.distilled);
  if (distilled === undefined) return c.json({ error: 'invalid submission data' }, 400);
  let token: string;
  try {
    token = await decryptSecret(cfg.tokenEnc, c.env);
  } catch {
    return c.json({ error: 'github issue creation failed' }, 502);
  }
  const created = await createSharedTrackerIssue(c.env, ownerId, submissionId, 'github', repo, async (issue): Promise<TrackerIssueResult> => {
    const content = trackerContent(c.env.APP_BASE_URL, issue, subRow, submissionId);
    if (!content) return { ok: false, error: 'invalid shared issue data', uncertain: false };
    return createGithubIssue(repo, token, content.title, content.body, labels);
  });
  if (!created.ok) return c.json({ error: created.error }, 502);
  return c.json({ ok: true, url: created.url, status: created.status });
}

export function mountRaiseRoute(r: Hono<{ Bindings: Env; Variables: SessionVars }>): void {
  r.post('/integrations/raise', async (c) => {
    const ownerId = c.get('workspaceId');
    let body: { submissionId?: unknown; kind?: unknown } | null = null;
    try { body = (await c.req.json()) as { submissionId?: unknown; kind?: unknown } | null; } catch { body = null; }
    const submissionId = typeof body?.submissionId === 'string' ? body.submissionId : '';
    const kind = typeof body?.kind === 'string' ? body.kind : 'github';
    if (!submissionId) return c.json({ error: 'submissionId required' }, 400);
    if (kind !== 'github' && kind !== 'linear') return c.json({ error: 'kind must be github or linear' }, 400);
    const subRow = (await c.env.DB.prepare(
      "SELECT submissions.raw, submissions.context, submissions.distilled, submissions.created_at, projects.name AS project, projects.github_repo, projects.github_labels, projects.linear_team_id FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?"
    )
      .bind(submissionId, ownerId)
      .first()) as RaiseSubRow | null;
    if (!subRow) return c.json({ error: 'not found' }, 404);
    try {
      return await (kind === 'linear' ? raiseLinear(c, ownerId, submissionId, subRow) : raiseGithub(c, ownerId, submissionId, subRow));
    } catch (error) {
      if (error instanceof CodingError) return c.json({ error: error.message }, error.status);
      if (error instanceof IssueGroupError) return c.json({ error: error.message }, 409);
      return c.json({ error: 'Tracker issue creation could not be completed. Inspect the existing tracker link before retrying.' }, 502);
    }
  });
}
