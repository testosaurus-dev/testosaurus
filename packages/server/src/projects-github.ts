import type { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { sessionAndId } from './dashboard';
import { decryptSecret, safeParse } from './integrations';
import type { GithubConfig } from './integrations';
import { failingMergeCheck } from './db/fix-merge-checks';

interface GithubRepositoryInfo {
  full_name?: unknown;
  private?: unknown;
  has_issues?: unknown;
  archived?: unknown;
  permissions?: unknown;
  message?: unknown;
}

const REPOSITORY_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const WRITE_PERMISSIONS = ['push', 'triage', 'maintain', 'admin'];

function failureHint(status: number): string {
  if (status === 403) return ' If the repository belongs to an organization, ask an org owner to approve the Testosaurus OAuth app.';
  if (status === 404) return ' Check the spelling and that the connected GitHub account can open the repository.';
  return '';
}

function lacksWriteAccess(permissions: unknown): boolean {
  if (!permissions || typeof permissions !== 'object') return false;
  return !WRITE_PERMISSIONS.some((name) => (permissions as Record<string, unknown>)[name] === true);
}

async function readRepositoryInfo(response: Response): Promise<GithubRepositoryInfo> {
  try {
    const body = (await response.json()) as GithubRepositoryInfo | null;
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

async function handleGithubGet(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const { ownerId, id } = sessionAndId(c);
  const row = (await c.env.DB.prepare('SELECT github_repo, github_labels FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first()) as { github_repo?: string | null; github_labels?: string | null } | null;
  if (!row) return c.json({ error: 'not found' }, 404);
  const labels = (row.github_labels ?? '').split(',').map((l) => l.trim()).filter(Boolean);
  return c.json({ repo: row.github_repo ?? '', labels, mergeCheck: await failingMergeCheck(c.env.DB, ownerId, id) });
}

async function handleGithubPut(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id');
  let body: { repo?: unknown; labels?: unknown; confirmPublic?: unknown } | null = null;
  try { body = (await c.req.json()) as { repo?: unknown; labels?: unknown; confirmPublic?: unknown } | null; } catch { body = null; }
  const repo = typeof body?.repo === 'string' ? body.repo.trim() : '';
  const labels = Array.isArray(body?.labels) ? body.labels.filter((l): l is string => typeof l === 'string').map((l) => l.trim()).filter(Boolean) : [];
  if (!repo) return c.json({ error: 'repo required' }, 400);
  if (!REPOSITORY_NAME.test(repo)) return c.json({ error: 'repo must be owner/repo' }, 400);
  const own = await c.env.DB.prepare('SELECT 1 FROM projects WHERE id = ? AND owner_id = ?').bind(id, ownerId).first();
  if (!own) return c.json({ error: 'not found' }, 404);
  const cfgRow = (await c.env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'github'")
    .bind(ownerId)
    .first()) as { config?: string } | null;
  if (!cfgRow) return c.json({ error: 'github not configured' }, 400);
  const cfg = safeParse<GithubConfig>(cfgRow.config);
  if (!cfg) return c.json({ error: 'invalid config' }, 400);
  let check: Response;
  try {
    const token = await decryptSecret(cfg.tokenEnc, c.env);
    check = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'testosaurus', Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    return c.json({ error: 'connected GitHub account cannot access that repo' }, 400);
  }
  const info = await readRepositoryInfo(check);
  if (!check.ok) {
    const reason = typeof info.message === 'string' && info.message.trim() ? info.message.trim().replace(/[.\s]+$/, '') : '';
    return c.json({ error: reason ? `GitHub could not use ${repo}: ${reason}.${failureHint(check.status)}` : 'connected GitHub account cannot access that repo' }, 400);
  }
  const canonical = typeof info.full_name === 'string' && REPOSITORY_NAME.test(info.full_name) ? info.full_name : repo;
  if (info.has_issues === false) return c.json({ error: `Issues are disabled on ${canonical}. Enable them in the repository settings or choose another repository.` }, 400);
  if (info.archived === true) return c.json({ error: `${canonical} is archived, so issues cannot be created in it. Unarchive it or choose another repository.` }, 400);
  if (lacksWriteAccess(info.permissions)) return c.json({ error: `The connected GitHub account only has read access to ${canonical}, so Testosaurus could not label issues or open pull requests there. Choose a repository where the account can push or triage.` }, 400);
  if (info.private === false && body?.confirmPublic !== true) return c.json({ ok: false, warning: `${canonical} is a public repository. Reports raised there, including what testers typed and the page they were on, are visible to anyone.` });
  await c.env.DB.prepare('UPDATE projects SET github_repo = ?, github_labels = ? WHERE id = ? AND owner_id = ?')
    .bind(canonical, labels.join(', '), id, ownerId)
    .run();
  return c.json({ ok: true });
}

async function handleGithubDelete(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id');
  await c.env.DB.prepare('UPDATE projects SET github_repo = NULL, github_labels = NULL WHERE id = ? AND owner_id = ?').bind(id, ownerId).run();
  return c.json({ ok: true });
}

export function mountGithubRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/projects/:id/github', handleGithubGet);
  r.put('/projects/:id/github', handleGithubPut);
  r.delete('/projects/:id/github', handleGithubDelete);
}
