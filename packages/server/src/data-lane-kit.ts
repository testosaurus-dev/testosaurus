import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { SANDBOX_BILLING_ENV, seedUser } from './test-members';
import type { Env } from './types';

export const BASE = 'http://localhost:8787';

export function sessionEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return { DB: db, AUTH_SECRET: 'data-lane-secret-0123456789abcdefghijklmnop', APP_BASE_URL: BASE, ...SANDBOX_BILLING_ENV, ...overrides } as unknown as Env;
}

export interface Login {
  app: Hono<AppContext>;
  cookie: string;
  userId: string;
  env: Env;
}

export async function signIn(db: D1Database, email: string, overrides: Record<string, unknown> = {}, existingUserId?: string): Promise<Login> {
  const userId = existingUserId ?? await seedUser(db, email, 'password123', 'Lane');
  const app = createApp();
  const env = sessionEnv(db, overrides);
  const response = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' })
  }, env);
  if (response.status !== 200) throw new Error(`sign-in failed: ${response.status}`);
  return { app, cookie: response.headers.get('set-cookie')!.split(';')[0], userId, env };
}

export function send(login: Login, path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Response> | Response {
  return login.app.request(path, {
    method: init.method ?? 'GET',
    headers: { cookie: login.cookie, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...init.headers },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) })
  }, login.env);
}

export async function getJson<T>(login: Login, path: string): Promise<{ status: number; body: T; headers: Headers }> {
  const response = await send(login, path);
  return { status: response.status, body: (await response.json()) as T, headers: response.headers };
}

export async function seedProject(db: D1Database, id: string, ownerId: string, extra: { domains?: string } = {}): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)')
    .bind(id, ownerId, `App ${id}`, '2026-10-01T00:00:00.000Z', extra.domains ?? null).run();
}

export async function seedReport(db: D1Database, projectId: string, id: string, status: string, issueId: string | null, createdAt = '2026-10-05T00:00:00.000Z'): Promise<void> {
  const context = JSON.stringify({ url: 'https://app.example.com/', console: [] });
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, status, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, projectId, 'key', `Report ${id}`, context, 'pending', status, createdAt, issueId).run();
}

export async function seedIssue(db: D1Database, projectId: string, id: string, representative: string, status: string, createdAt = '2026-10-05T00:00:00.000Z'): Promise<void> {
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, status, created_at, last_seen_at) VALUES (?, ?, ?, 'pending', ?, ?, ?)")
    .bind(id, projectId, representative, status, createdAt, createdAt).run();
}
