import { vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { createTestD1, seedUser } from './test-env';
import { reporterEmailHash } from './reporter-contacts';

export const AUTH_SECRET = 'test-secret-test-secret-test-secret-0123';
export const ORIGIN = 'http://localhost:5173';
export const REPORTER_EMAIL = 'reporter@person.test';

export interface SentEmail {
  to: string;
  from: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
  replyTo?: string;
}

export interface ReporterFixture {
  db: D1Database;
  env: Env & { sent: SentEmail[] };
  ownerId: string;
  ownerEmail: string;
  projectId: string;
  token: string;
}

export interface FixtureOptions {
  enabled?: boolean;
  plan?: 'free' | 'pro';
  projectName?: string;
  envOverrides?: Partial<Env>;
}

export async function reporterFixture(options: FixtureOptions = {}): Promise<ReporterFixture> {
  const db = await createTestD1();
  const ownerEmail = `${crypto.randomUUID()}@owner.test`;
  const ownerId = await seedUser(db, ownerEmail, 'password123', 'Owner Person');
  if (options.plan === 'pro') await db.prepare("UPDATE user SET plan = 'pro' WHERE id = ?").bind(ownerId).run();
  const projectId = crypto.randomUUID();
  const token = `pk_${crypto.randomUUID()}`;
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains, reporter_contact_enabled, reporter_privacy_url) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(projectId, ownerId, options.projectName ?? 'Acme Shop', new Date().toISOString(), 'localhost', options.enabled === false ? 0 : 1, options.enabled === false ? null : 'https://acme.test/privacy')
    .run();
  await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), projectId, token, 'reporter', 'passive', new Date().toISOString())
    .run();
  const sent: SentEmail[] = [];
  const env = {
    DB: db,
    SCREENSHOTS: {},
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: vi.fn().mockResolvedValue(undefined) },
    EMAIL: { send: vi.fn(async (message: SentEmail) => { sent.push(message); return { messageId: 'm' }; }) },
    AUTH_SECRET,
    APP_BASE_URL: 'https://testosaurus.dev',
    BILLING_MODE: 'sandbox',
    STRIPE_SECRET_KEY: 'sk_test_123',
    sent,
    ...options.envOverrides
  } as unknown as ReporterFixture['env'];
  return { db, env, ownerId, ownerEmail, projectId, token };
}

export const REPORT_CONTEXT = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

export function reporterPayload(email = REPORTER_EMAIL): { email: string; consent: true; consentVersion: 1 } {
  return { email, consent: true, consentVersion: 1 };
}

export async function submitReport(f: ReporterFixture, extra: Record<string, unknown> = {}): Promise<Response> {
  const { createApp } = await import('./index');
  return createApp().request('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': f.token, origin: ORIGIN },
    body: JSON.stringify({ raw: 'The checkout button does nothing', context: REPORT_CONTEXT, turnstileToken: 'test-token', ...extra })
  }, f.env);
}

export async function insertReport(f: ReporterFixture, id: string, options: { email?: string; issueId?: string | null; enabledContact?: boolean } = {}): Promise<string | null> {
  const now = new Date().toISOString();
  await f.db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, f.projectId, 'tok', 'It broke', '{}', now, options.issueId ?? null)
    .run();
  if (options.email === undefined) return null;
  const contactId = `contact-${id}`;
  await f.db.prepare('INSERT INTO reporter_contacts (id, submission_id, project_id, email, email_hash, consent_version, consented_at, stop_token_hash) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .bind(contactId, id, f.projectId, options.email, await reporterEmailHash(AUTH_SECRET, options.email), now, `hash-${contactId}`)
    .run();
  return contactId;
}

export async function insertIssue(f: ReporterFixture, id: string, options: { status?: string; mergedInto?: string | null } = {}): Promise<void> {
  const now = new Date().toISOString();
  await f.db.prepare('INSERT INTO issue_groups (id, project_id, status, created_at, last_seen_at, merged_into_id) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, f.projectId, options.status ?? 'new', now, now, options.mergedInto ?? null)
    .run();
}

export async function countRows(db: D1Database, sql: string, ...args: unknown[]): Promise<number> {
  return Number((await db.prepare(sql).bind(...args).first<{ c: number }>())?.c ?? 0);
}
