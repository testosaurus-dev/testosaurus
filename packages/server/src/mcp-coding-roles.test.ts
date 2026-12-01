import { beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { createManagementKey } from './db/management-keys';
import { createApp } from './index';
import type { Env } from './types';

const allow = { limit: async () => ({ success: true }) };
const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' };

function codingRole(slug: string, allowedPaths: string[]) {
  return {
    slug,
    label: slug,
    model: 'alibaba/qwen-3-14b',
    kind: 'coding',
    coding: { baseBranch: 'main', allowedPaths, testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 }
  };
}

interface RolesResult {
  projectId: string;
  etag: string;
  roles: { slug: string; coding: { allowedPaths: string[] } }[];
  invalidRoles?: { slug: string | null; error: string }[];
}

let db: D1Database;
let env: Env;
let ownerId: string;

async function tool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const key = await createManagementKey(db, ownerId, 'ci');
  const response = await createApp().request('/mcp', { method: 'POST', headers: { ...headers, authorization: `Bearer ${key.key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }, env);
  const body = (await response.json()) as { result: { content: { text: string }[] } };
  const text = body.result.content[0].text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function storedRoles(): Promise<{ slug: string; coding: { allowedPaths: string[] } }[]> {
  const row = await db.prepare("SELECT ai_settings FROM projects WHERE id = 'project-1'").first<{ ai_settings: string }>();
  return (JSON.parse(row!.ai_settings) as { roles: { slug: string; coding: { allowedPaths: string[] } }[] }).roles;
}

async function setStored(roles: unknown[]): Promise<void> {
  await db.prepare("UPDATE projects SET ai_settings = ? WHERE id = 'project-1'").bind(JSON.stringify({ roles })).run();
}

beforeEach(async () => {
  db = await createTestD1();
  env = { DB: db, AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop', APP_BASE_URL: 'https://testosaurus.dev', SCREENSHOTS: {}, RATE_LIMITER: allow, MINT_LIMITER: allow, BOOTSTRAP_LIMITER: allow, API_V1_LIMITER: allow, MCP_LIMITER: allow, PLAN_PROJECT_LIMIT_FREE: '50' } as unknown as Env;
  ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)').bind('project-1', ownerId, 'Project', new Date().toISOString(), 'shop.example.com').run();
});

describe('coding roles whose stored settings no longer validate', () => {
  beforeEach(async () => {
    await setStored([codingRole('fixer', ['src']), codingRole('legacy', ['src/*.ts'])]);
  });

  it('get_coding_roles lists the valid roles and names the invalid one instead of failing', async () => {
    const result = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    expect(result.roles.map((role) => role.slug)).toEqual(['fixer']);
    expect(result.invalidRoles).toEqual([{ slug: 'legacy', error: expect.stringMatching(/glob patterns are not supported/) }]);
    expect(result.etag).toBeTruthy();
  });

  it('get_project_readiness reports the invalid role as a blocker for that role', async () => {
    const readiness = (await tool('get_project_readiness', { projectId: 'project-1' })) as { blockers: { code: string; roleSlug?: string; message: string }[] };
    const blocker = readiness.blockers.find((item) => item.code === 'coding_role_invalid');
    expect(blocker).toMatchObject({ roleSlug: 'legacy' });
    expect(blocker?.message).toMatch(/upsert_coding_role/);
  });

  it('upsert_coding_role replaces the invalid role in place with a corrected one', async () => {
    const before = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    const result = (await tool('upsert_coding_role', { projectId: 'project-1', expectedEtag: before.etag, role: codingRole('legacy', ['src']) })) as RolesResult;
    expect(result.invalidRoles).toBeUndefined();
    expect(result.roles.map((role) => role.slug)).toEqual(['fixer', 'legacy']);
    expect((await storedRoles()).map((role) => [role.slug, role.coding.allowedPaths])).toEqual([['fixer', ['src']], ['legacy', ['src']]]);
  });

  it('upsert_coding_role does not silently drop an invalid role it was not asked to replace', async () => {
    const before = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    const message = await tool('upsert_coding_role', { projectId: 'project-1', expectedEtag: before.etag, role: codingRole('other', ['lib']) });
    expect(message).toMatch(/legacy/);
    expect(message).toMatch(/glob patterns are not supported/);
    expect((await storedRoles()).map((role) => role.slug)).toEqual(['fixer', 'legacy']);
  });

  it('upsert_coding_role still rejects a stale etag', async () => {
    const before = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    await setStored([codingRole('fixer', ['src'])]);
    expect(await tool('upsert_coding_role', { projectId: 'project-1', expectedEtag: before.etag, role: codingRole('legacy', ['src']) })).toBe('etag mismatch');
  });
});

describe('coding roles that validate', () => {
  it('leaves invalidRoles out of get_coding_roles', async () => {
    await setStored([codingRole('fixer', ['src'])]);
    const result = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    expect(result.roles.map((role) => role.slug)).toEqual(['fixer']);
    expect(result).not.toHaveProperty('invalidRoles');
  });

  it('adds a new role next to the existing ones', async () => {
    await setStored([codingRole('fixer', ['src'])]);
    const before = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    const result = (await tool('upsert_coding_role', { projectId: 'project-1', expectedEtag: before.etag, role: codingRole('docs', ['docs']) })) as RolesResult;
    expect(result.roles.map((role) => role.slug)).toEqual(['fixer', 'docs']);
  });

  it('refuses to turn an analysis role slug into a coding role', async () => {
    await db.prepare("UPDATE projects SET ai_settings = ? WHERE id = 'project-1'").bind(JSON.stringify({ roles: [{ slug: 'triage', label: 'Triage', model: 'alibaba/qwen-3-14b', kind: 'analysis' }] })).run();
    const before = (await tool('get_coding_roles', { projectId: 'project-1' })) as RolesResult;
    expect(await tool('upsert_coding_role', { projectId: 'project-1', expectedEtag: before.etag, role: codingRole('triage', ['src']) })).toMatch(/belongs to an analysis role/);
  });
});
