import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../types';
import { DOMAIN_LIMIT, InvalidDomainError, normalizeDomainEntry, parseDomains } from '../config';
import { generateToken } from '../tokens';
import { countProjectsByOwner, createProject, listProjectsByOwner } from './projects';
import { createToken, deleteToken, findTokenSubmissionStats, listTokens, updateToken } from './tokens';
import { recordAudit } from './management-audit';
import { planForAccess } from '../plans';
import { resolveAccountAccess } from '../account-access';

export type ConfigTokenMode = 'passive' | 'active';

export interface ConfigToken {
  name: string;
  mode?: ConfigTokenMode;
  tokenId?: string;
  lastUsedAt?: string | null;
  revoked?: boolean;
}

export interface ConfigProject {
  id?: string;
  name: string;
  create?: boolean;
  domains?: string[] | null;
  distillEnabled?: boolean;
  fixMerges?: { detect?: boolean; markShipped?: boolean };
  tokens?: ConfigToken[] | null;
  pruneTokens?: boolean;
}

export interface ConfigDocument {
  version: 1;
  projects?: ConfigProject[] | null;
}

export interface MintedToken {
  name: string;
  token: string;
}

export interface ProjectDiff {
  name: string;
  changed: string[];
  tokensAdded: string[];
  tokensRemoved: string[];
}

export interface ConfigDiff {
  changed: {
    projects: ProjectDiff[];
  };
  added: string[];
  removed: string[];
  minted: MintedToken[];
}

export class ConfigApplyError extends Error {
  constructor(
    readonly code: 403 | 404 | 409 | 422,
    message: string
  ) {
    super(message);
  }
}

export function isEmptyDiff(diff: ConfigDiff): boolean {
  return (
    diff.changed.projects.length === 0 &&
    diff.added.length === 0 &&
    diff.removed.length === 0 &&
    diff.minted.length === 0
  );
}

interface NormalizedToken {
  name: string;
  mode?: ConfigTokenMode;
  tokenId?: string;
}

interface NormalizedProject {
  id: string | undefined;
  name: string;
  create: boolean;
  domains: string[] | null | undefined;
  distillEnabled: boolean | undefined;
  fixMerges: { detect?: boolean; markShipped?: boolean } | undefined;
  tokens: NormalizedToken[] | null | undefined;
  pruneTokens: boolean;
}

interface FixMergesState {
  detect: boolean;
  markShipped: boolean;
}

type TokenRow = Awaited<ReturnType<typeof listTokens>>[number];

type ProjectRow = Awaited<ReturnType<typeof listProjectsByOwner>>[number];

type TokenAction =
  | { kind: 'create'; name: string; mode?: ConfigTokenMode }
  | { kind: 'update'; row: TokenRow; name?: string; mode?: ConfigTokenMode }
  | { kind: 'delete'; row: TokenRow };

interface NormalizedDocument {
  projects: NormalizedProject[] | undefined;
}

const ACCOUNT_ORIGINS_UNSUPPORTED = "Account origins are not supported; add the hostname to the project's allowed addresses";
const PROJECT_LIMIT = 50;
const TOKENS_PER_PROJECT = 10;

function validateRawEntry(value: string): string {
  try {
    return normalizeDomainEntry(value);
  } catch (error) {
    if (error instanceof InvalidDomainError) throw new ConfigApplyError(422, error.message);
    throw error;
  }
}

function rejectAccountOrigins(account: unknown): void {
  if (account === undefined) return;
  if (account === null) throw new ConfigApplyError(422, ACCOUNT_ORIGINS_UNSUPPORTED);
  if (typeof account !== 'object' || Array.isArray(account)) throw new ConfigApplyError(422, 'invalid account');
  const origins = (account as Record<string, unknown>).origins;
  if (origins === undefined || (Array.isArray(origins) && origins.length === 0)) return;
  throw new ConfigApplyError(422, ACCOUNT_ORIGINS_UNSUPPORTED);
}

function parseProjects(value: unknown): NormalizedProject[] {
  if (value === null) throw new ConfigApplyError(422, 'project deletion not supported via API');
  if (!Array.isArray(value)) throw new ConfigApplyError(422, 'projects must be an array');
  if (value.length > PROJECT_LIMIT) throw new ConfigApplyError(422, `too many projects (max ${PROJECT_LIMIT})`);
  const names = new Set<string>();
  const ids = new Set<string>();
  return value.map((p) => {
    if (p === null) throw new ConfigApplyError(422, 'project deletion not supported via API');
    if (typeof p !== 'object' || Array.isArray(p)) throw new ConfigApplyError(422, 'invalid project');
    const raw = p as Record<string, unknown>;
    if (raw.id !== undefined && (typeof raw.id !== 'string' || raw.id.trim() === '')) throw new ConfigApplyError(422, 'project id must be a non-empty string');
    const id = raw.id === undefined ? undefined : (raw.id as string).trim();
    if (typeof raw.name !== 'string' || raw.name.trim() === '') throw new ConfigApplyError(422, 'project name required');
    const name = raw.name.trim();
    if (id === undefined) {
      if (names.has(name)) throw new ConfigApplyError(422, 'duplicate project name');
      names.add(name);
    } else {
      if (ids.has(id)) throw new ConfigApplyError(422, 'duplicate project id');
      ids.add(id);
    }
    let create = false;
    if (raw.create !== undefined) {
      if (typeof raw.create !== 'boolean') throw new ConfigApplyError(422, 'create must be a boolean');
      create = raw.create;
    }
    let distillEnabled: boolean | undefined;
    if (raw.distillEnabled !== undefined) {
      if (typeof raw.distillEnabled !== 'boolean') throw new ConfigApplyError(422, 'distillEnabled must be a boolean');
      distillEnabled = raw.distillEnabled;
    }
    let fixMerges: { detect?: boolean; markShipped?: boolean } | undefined;
    if (raw.fixMerges !== undefined) {
      if (raw.fixMerges === null || typeof raw.fixMerges !== 'object' || Array.isArray(raw.fixMerges)) throw new ConfigApplyError(422, 'fixMerges must be an object');
      const posted = raw.fixMerges as Record<string, unknown>;
      for (const member of Object.keys(posted)) {
        if (member !== 'detect' && member !== 'markShipped') throw new ConfigApplyError(422, `unknown fixMerges field: ${member}`);
      }
      fixMerges = {};
      for (const member of ['detect', 'markShipped'] as const) {
        if (posted[member] === undefined) continue;
        if (typeof posted[member] !== 'boolean') throw new ConfigApplyError(422, `fixMerges.${member} must be a boolean`);
        fixMerges[member] = posted[member] as boolean;
      }
    }
    let domains: string[] | null | undefined;
    if ('domains' in raw && raw.domains !== undefined) {
      if (raw.domains === null) {
        domains = null;
      } else {
        if (!Array.isArray(raw.domains)) throw new ConfigApplyError(422, 'domains must be an array');
        domains = [...new Set(raw.domains.map((d) => {
          if (typeof d !== 'string') throw new ConfigApplyError(422, 'domain must be a string');
          return validateRawEntry(d);
        }))];
        if (domains.length > DOMAIN_LIMIT) throw new ConfigApplyError(422, `too many domains (max ${DOMAIN_LIMIT} per project)`);
      }
    }
    let tokens: NormalizedToken[] | null | undefined;
    if ('tokens' in raw && raw.tokens !== undefined) {
      if (raw.tokens === null) {
        tokens = null;
      } else {
        if (!Array.isArray(raw.tokens)) throw new ConfigApplyError(422, 'tokens must be an array');
        const entries: NormalizedToken[] = [];
        const tokenIds = new Set<string>();
        const tokenNames = new Set<string>();
        for (const t of raw.tokens) {
          if (t === null || typeof t !== 'object' || Array.isArray(t)) throw new ConfigApplyError(422, 'invalid token');
          const tok = t as Record<string, unknown>;
          if (tok.revoked === true) continue;
          if (tok.tokenId !== undefined && (typeof tok.tokenId !== 'string' || tok.tokenId.trim() === '')) throw new ConfigApplyError(422, 'tokenId must be a non-empty string');
          if (tok.name !== undefined && typeof tok.name !== 'string') throw new ConfigApplyError(422, 'token name must be a string');
          const tokenId = tok.tokenId === undefined ? undefined : (tok.tokenId as string);
          const tokenName = typeof tok.name === 'string' ? tok.name.trim() : '';
          if (tokenId === undefined) {
            if (tokenName === '') throw new ConfigApplyError(422, 'token name required');
            if (tokenNames.has(tokenName)) throw new ConfigApplyError(409, 'token name collision within project');
            tokenNames.add(tokenName);
          } else {
            if (tokenIds.has(tokenId)) throw new ConfigApplyError(422, 'duplicate tokenId');
            tokenIds.add(tokenId);
          }
          let mode: ConfigTokenMode | undefined;
          if (tok.mode !== undefined) {
            if (tok.mode !== 'passive' && tok.mode !== 'active') throw new ConfigApplyError(422, 'invalid token mode');
            mode = tok.mode;
          }
          entries.push({ name: tokenName, mode, tokenId });
        }
        tokens = entries;
      }
    }
    let pruneTokens = false;
    if (raw.pruneTokens !== undefined) {
      if (typeof raw.pruneTokens !== 'boolean') throw new ConfigApplyError(422, 'pruneTokens must be a boolean');
      pruneTokens = raw.pruneTokens;
    }
    return { id, name, create, domains, distillEnabled, fixMerges, tokens, pruneTokens };
  });
}

function parseDocument(input: unknown): NormalizedDocument {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new ConfigApplyError(422, 'invalid document');
  const d = input as Record<string, unknown>;
  if (d.version !== 1) throw new ConfigApplyError(422, 'unsupported version');
  rejectAccountOrigins(d.account);
  let projects: NormalizedProject[] | undefined;
  if ('projects' in d && d.projects !== undefined) projects = parseProjects(d.projects);
  return { projects };
}

async function defaultProjectLimit(db: D1Database, ownerId: string): Promise<number> {
  const plan = planForAccess(await resolveAccountAccess(db, ownerId));
  return plan.projectLimit < 0 ? Number.MAX_SAFE_INTEGER : plan.projectLimit;
}

function auditPayload(diff: ConfigDiff): Record<string, unknown> {
  return {
    changed: diff.changed,
    added: diff.added,
    removed: diff.removed,
    minted: diff.minted.map((m) => ({ name: m.name }))
  };
}

function planTokens(rows: TokenRow[], entries: NormalizedToken[], prune: boolean): TokenAction[] {
  const live = rows.filter((row) => row.revoked_at === null);
  const matched = new Set<string>();
  const claimed = new Set<string>();
  const actions: TokenAction[] = [];
  let created = 0;
  for (const entry of entries) {
    let row: TokenRow | undefined;
    if (entry.tokenId !== undefined) {
      row = rows.find((candidate) => candidate.id === entry.tokenId);
      if (!row) throw new ConfigApplyError(404, `unknown token: ${entry.tokenId}`);
      if (row.revoked_at !== null) continue;
    } else {
      row = live.find((candidate) => candidate.name === entry.name);
      if (!row && rows.some((candidate) => candidate.name === entry.name)) throw new ConfigApplyError(409, 'token name collision within project');
    }
    if (!row) {
      if (claimed.has(entry.name)) throw new ConfigApplyError(409, 'token name collision within project');
      claimed.add(entry.name);
      actions.push({ kind: 'create', name: entry.name, mode: entry.mode });
      created++;
      continue;
    }
    matched.add(row.id);
    const name = entry.tokenId !== undefined && entry.name !== '' && entry.name !== row.name ? entry.name : undefined;
    if (name !== undefined) {
      if (claimed.has(name) || rows.some((candidate) => candidate.id !== row!.id && candidate.name === name)) throw new ConfigApplyError(409, 'token name collision within project');
      claimed.add(name);
    }
    const mode = entry.mode !== undefined && entry.mode !== row.mode ? entry.mode : undefined;
    if (name !== undefined || mode !== undefined) actions.push({ kind: 'update', row, name, mode });
  }
  if (prune && matched.size + created > 0) {
    for (const row of live) {
      if (!matched.has(row.id)) actions.push({ kind: 'delete', row });
    }
  }
  const remaining = live.length + created - actions.filter((action) => action.kind === 'delete').length;
  if (created > 0 && remaining > TOKENS_PER_PROJECT) throw new ConfigApplyError(422, `too many tokens (max ${TOKENS_PER_PROJECT} per project)`);
  return actions;
}

const tokenLabel = (row: TokenRow): string => row.name || row.id;

async function applyTokens(
  db: D1Database,
  ownerId: string,
  projectId: string,
  tokens: NormalizedToken[] | null,
  prune: boolean,
  projDiff: ProjectDiff,
  diff: ConfigDiff
): Promise<void> {
  const rows = await listTokens(db, projectId, ownerId);
  if (tokens === null) {
    for (const row of rows) {
      if (row.revoked_at === null) {
        await deleteToken(db, row.id, ownerId);
        projDiff.tokensRemoved.push(tokenLabel(row));
      }
    }
    if (projDiff.tokensRemoved.length > 0) projDiff.changed.push('tokens');
    return;
  }
  if (tokens.length === 0) return;
  for (const action of planTokens(rows, tokens, prune)) {
    if (action.kind === 'create') {
      const raw = generateToken();
      const created = await createToken(db, projectId, raw, action.name);
      projDiff.tokensAdded.push(action.name);
      diff.minted.push({ name: action.name, token: raw });
      if (action.mode !== undefined && action.mode !== 'passive') {
        await updateToken(db, created.id, ownerId, ['mode = ?'], [action.mode]);
      }
    } else if (action.kind === 'update') {
      const sets: string[] = [];
      const args: unknown[] = [];
      if (action.name !== undefined) {
        sets.push('name = ?');
        args.push(action.name);
        projDiff.changed.push('rename:' + action.name);
      }
      if (action.mode !== undefined) {
        sets.push('mode = ?');
        args.push(action.mode);
        projDiff.changed.push('mode:' + (action.name ?? tokenLabel(action.row)));
      }
      await updateToken(db, action.row.id, ownerId, sets, args);
    } else {
      await deleteToken(db, action.row.id, ownerId);
      projDiff.tokensRemoved.push(tokenLabel(action.row));
    }
  }
}

async function applyProjectFields(
  env: Env,
  ownerId: string,
  project: { id: string; domains: string | null; distill_enabled: number | null },
  stored: FixMergesState,
  entry: NormalizedProject,
  projDiff: ProjectDiff
): Promise<void> {
  const db = env.DB;
  const sets: string[] = [];
  const args: unknown[] = [];
  if (entry.domains !== undefined) {
    if (entry.domains === null) {
      sets.push('domains = NULL');
      projDiff.changed.push('domains');
    } else if (entry.domains.length > 0) {
      const next = entry.domains.join(', ');
      if (parseDomains(project.domains).join(', ') !== next) {
        sets.push('domains = ?');
        args.push(next);
        projDiff.changed.push('domains');
      }
    }
  }
  if (entry.distillEnabled !== undefined) {
    const current = Number(project.distill_enabled ?? 1) === 1;
    if (current !== entry.distillEnabled) {
      sets.push('distill_enabled = ?');
      args.push(entry.distillEnabled ? 1 : 0);
      projDiff.changed.push('distillEnabled');
    }
  }
  if (entry.fixMerges?.detect !== undefined && entry.fixMerges.detect !== stored.detect) {
    sets.push('merge_detection = ?');
    args.push(entry.fixMerges.detect ? 1 : 0);
    projDiff.changed.push('fixMerges.detect');
  }
  if (entry.fixMerges?.markShipped !== undefined && entry.fixMerges.markShipped !== stored.markShipped) {
    sets.push('mark_shipped_on_merge = ?');
    args.push(entry.fixMerges.markShipped ? 1 : 0);
    projDiff.changed.push('fixMerges.markShipped');
  }
  if (sets.length > 0) {
    args.push(project.id, ownerId);
    await db.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ? AND owner_id = ?`).bind(...args).run();
  }
}

function findProject(rows: ProjectRow[], entry: NormalizedProject): ProjectRow | undefined {
  if (entry.id !== undefined) {
    const byId = rows.find((row) => row.id === entry.id);
    if (!byId) throw new ConfigApplyError(404, `unknown project: ${entry.id}`);
    return byId;
  }
  const byName = rows.filter((row) => row.name === entry.name);
  if (byName.length > 1) throw new ConfigApplyError(422, `ambiguous project name: ${entry.name}; use one of these ids: ${byName.map((row) => row.id).join(', ')}`);
  return byName[0];
}

const FIX_MERGES_DEFAULT: FixMergesState = { detect: true, markShipped: false };

async function readFixMergesStates(db: D1Database, ownerId: string): Promise<Map<string, FixMergesState>> {
  const result = await db.prepare('SELECT id, merge_detection, mark_shipped_on_merge FROM projects WHERE owner_id = ?').bind(ownerId)
    .all<{ id: string; merge_detection: number; mark_shipped_on_merge: number }>();
  return new Map(result.results.map((row) => [row.id, { detect: Number(row.merge_detection) === 1, markShipped: Number(row.mark_shipped_on_merge) === 1 }]));
}

function effectiveFixMerges(stored: FixMergesState, posted: NormalizedProject['fixMerges']): FixMergesState {
  return { detect: posted?.detect ?? stored.detect, markShipped: posted?.markShipped ?? stored.markShipped };
}

function assertFixMerges(state: FixMergesState): void {
  if (state.markShipped && !state.detect) throw new ConfigApplyError(422, 'fixMerges.markShipped needs fixMerges.detect');
}

async function assertProjectsApplicable(
  db: D1Database,
  ownerId: string,
  projects: NormalizedProject[],
  projectLimit: number | undefined
): Promise<void> {
  const rows = await listProjectsByOwner(db, ownerId);
  const limit = projectLimit ?? (await defaultProjectLimit(db, ownerId));
  const createdCount = await countProjectsByOwner(db, ownerId);
  const states = await readFixMergesStates(db, ownerId);
  const resolved = new Set<string>();
  let creations = 0;
  for (const entry of projects) {
    const existing = findProject(rows, entry);
    if (existing) {
      if (resolved.has(existing.id)) throw new ConfigApplyError(422, 'duplicate project');
      resolved.add(existing.id);
      assertFixMerges(effectiveFixMerges(states.get(existing.id) ?? FIX_MERGES_DEFAULT, entry.fixMerges));
      if (Array.isArray(entry.tokens) && entry.tokens.length > 0) {
        planTokens(await listTokens(db, existing.id, ownerId), entry.tokens, entry.pruneTokens);
      }
      continue;
    }
    if (!entry.create) throw new ConfigApplyError(404, `unknown project: ${entry.name}`);
    assertFixMerges(effectiveFixMerges(FIX_MERGES_DEFAULT, entry.fixMerges));
    if (createdCount + creations >= limit) throw new ConfigApplyError(403, 'project limit reached for your plan');
    if (Array.isArray(entry.tokens) && entry.tokens.length > 0) planTokens([], entry.tokens, entry.pruneTokens);
    creations++;
  }
}

async function applyProjects(
  env: Env,
  ownerId: string,
  projects: NormalizedProject[],
  projectLimit: number | undefined,
  diff: ConfigDiff
): Promise<void> {
  const db = env.DB;
  const rows = await listProjectsByOwner(db, ownerId);
  const limit = projectLimit ?? (await defaultProjectLimit(db, ownerId));
  const createdCount = await countProjectsByOwner(db, ownerId);
  const states = await readFixMergesStates(db, ownerId);
  let creations = 0;
  const prepared: Array<{ id: string; entry: NormalizedProject; projDiff: ProjectDiff }> = [];
  for (const entry of projects) {
    const existing = findProject(rows, entry);
    const projDiff: ProjectDiff = { name: existing?.name ?? entry.name, changed: [], tokensAdded: [], tokensRemoved: [] };
    if (!existing) {
      if (createdCount + creations >= limit) throw new ConfigApplyError(403, 'project limit reached for your plan');
      const created = await createProject(db, ownerId, entry.name);
      creations++;
      diff.added.push('project:' + entry.name);
      await applyProjectFields(env, ownerId, { id: created.id, domains: null, distill_enabled: null }, FIX_MERGES_DEFAULT, entry, projDiff);
      prepared.push({ id: created.id, entry, projDiff });
    } else {
      await applyProjectFields(env, ownerId, existing, states.get(existing.id) ?? FIX_MERGES_DEFAULT, entry, projDiff);
      prepared.push({ id: existing.id, entry, projDiff });
    }
  }
  for (const { id, entry, projDiff } of prepared) {
    if (entry.tokens !== undefined) await applyTokens(db, ownerId, id, entry.tokens, entry.pruneTokens, projDiff, diff);
    if (projDiff.changed.length > 0 || projDiff.tokensAdded.length > 0 || projDiff.tokensRemoved.length > 0) {
      diff.changed.projects.push(projDiff);
    }
  }
}

export async function readConfigDocument(db: D1Database, ownerId: string): Promise<ConfigDocument> {
  const rows = [...(await listProjectsByOwner(db, ownerId))].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const states = await readFixMergesStates(db, ownerId);
  const projects: ConfigProject[] = [];
  for (const row of rows) {
    const tokens = await listTokens(db, row.id, ownerId);
    const tokenList: ConfigToken[] = [];
    const sorted = [...tokens].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const token of sorted) {
      const stats = await findTokenSubmissionStats(db, token.id);
      tokenList.push({
        name: token.name,
        mode: token.mode === 'active' ? 'active' : 'passive',
        tokenId: token.id,
        lastUsedAt: stats.last_used,
        revoked: token.revoked_at !== null
      });
    }
    projects.push({
      id: row.id,
      name: row.name,
      domains: parseDomains(row.domains),
      distillEnabled: Number(row.distill_enabled ?? 1) === 1,
      fixMerges: states.get(row.id) ?? FIX_MERGES_DEFAULT,
      tokens: tokenList
    });
  }
  return { version: 1, projects };
}

export async function applyConfigDocument(
  env: Env,
  ownerId: string,
  doc: ConfigDocument,
  keyId: string | null,
  projectLimit?: number,
  action: 'config.apply' | 'mcp.apply' = 'config.apply'
): Promise<ConfigDiff> {
  const db = env.DB;
  try {
    const parsed = parseDocument(doc as unknown);
    const diff: ConfigDiff = { changed: { projects: [] }, added: [], removed: [], minted: [] };
    if (parsed.projects !== undefined) await assertProjectsApplicable(db, ownerId, parsed.projects, projectLimit);
    if (parsed.projects !== undefined) await applyProjects(env, ownerId, parsed.projects, projectLimit, diff);
    await recordAudit(db, keyId, action, 'config', auditPayload(diff));
    return diff;
  } catch (err) {
    if (err instanceof ConfigApplyError) {
      await recordAudit(db, keyId, 'apply.rejected', 'config', { reason: err.message });
    } else {
      await recordAudit(db, keyId, 'apply.rejected', 'config', {
        reason: 'apply failed',
        message: err instanceof Error ? err.message : String(err)
      });
    }
    throw err;
  }
}
