import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { connectRoutes } from './connect';
import { createTestD1 } from './test-env';
import type { Env } from './types';

export const BASE = 'http://localhost:8787';
export const SECRET = 'test-secret-0123456789abcdefghijklmnop';
export const VERSION = { hash: '0e2e4b4a5f9f', url: '/testosaurus.js?v=0e2e4b4a5f9f' };

export interface Sent {
  to: string;
  from: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
}

export interface TestLimiter {
  ok: boolean;
  capacity: number | null;
  blocked: string[];
  keys: string[];
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export interface TestUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export interface KitRequest {
  method?: string;
  json?: unknown;
  body?: string;
  headers?: Record<string, string>;
  ip?: string;
  cf?: { country?: string; city?: string };
}

export const USERS = {
  owner: { id: 'user-owner', email: 'owner@example.com', emailVerified: true },
  other: { id: 'user-other', email: 'other@example.com', emailVerified: true },
  member: { id: 'user-member', email: 'member@example.com', emailVerified: true },
  unverified: { id: 'user-unverified', email: 'unverified@example.com', emailVerified: false }
} satisfies Record<string, TestUser>;

const RESET_TABLES = ['issue_fixes', 'issue_groups', 'submissions', 'connect_requests', 'app_tokens', 'projects', 'management_audit', 'management_keys', 'activation_events', 'email_sends', 'email_request_marks', 'workspace_members'];

function limiter(): TestLimiter {
  const state: TestLimiter = {
    ok: true,
    capacity: null,
    blocked: [],
    keys: [],
    async limit({ key }) {
      state.keys.push(key);
      const used = state.keys.filter((seen) => seen === key).length;
      return { success: state.ok && !state.blocked.some((prefix) => key.startsWith(prefix)) && (state.capacity === null || used <= state.capacity) };
    }
  };
  return state;
}

export interface ConnectKit {
  db: D1Database;
  env: Env;
  limiters: { rate: TestLimiter; mint: TestLimiter; bootstrap: TestLimiter; apiV1: TestLimiter; mcp: TestLimiter };
  sent: Sent[];
  assets: { fail: boolean };
  mail: { fail: boolean };
  reset(overrides?: Record<string, string | undefined>): Promise<void>;
  settle(): Promise<void>;
  agent(path: string, request?: KitRequest): Promise<Response>;
  browser(user: TestUser | null, path: string, request?: KitRequest): Promise<Response>;
  insertUser(user: TestUser): Promise<void>;
}

function buildRequest(path: string, request: KitRequest): Request {
  const headers = new Headers(request.headers);
  headers.set('cf-connecting-ip', request.ip ?? '203.0.113.7');
  const method = request.method ?? (request.json !== undefined || request.body !== undefined ? 'POST' : 'GET');
  let body: string | undefined = request.body;
  if (request.json !== undefined) {
    body = JSON.stringify(request.json);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  }
  const built = new Request(new URL(path, BASE), { method, headers, body });
  if (request.cf) Object.defineProperty(built, 'cf', { value: request.cf });
  return built;
}

export async function createKit(): Promise<ConnectKit> {
  const db = await createTestD1();
  const limiters = { rate: limiter(), mint: limiter(), bootstrap: limiter(), apiV1: limiter(), mcp: limiter() };
  const sent: Sent[] = [];
  const assets = { fail: false };
  const mail = { fail: false };
  const pending: Promise<unknown>[] = [];
  const executionCtx = { waitUntil: (promise: Promise<unknown>) => void pending.push(promise), passThroughOnException: () => undefined } as never;
  const kit: ConnectKit = {
    db,
    env: {} as Env,
    limiters,
    sent,
    assets,
    mail,
    async insertUser(user) {
      const now = new Date().toISOString();
      await db.prepare('INSERT OR REPLACE INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(user.id, user.email, user.email, user.emailVerified ? 1 : 0, now, now)
        .run();
    },
    async reset(overrides = {}) {
      await kit.settle();
      for (const table of RESET_TABLES) await db.prepare(`DELETE FROM ${table}`).run();
      await db.prepare('DELETE FROM user').run();
      for (const user of Object.values(USERS)) await kit.insertUser(user);
      for (const item of Object.values(limiters)) {
        item.ok = true;
        item.capacity = null;
        item.blocked.length = 0;
        item.keys.length = 0;
      }
      sent.length = 0;
      assets.fail = false;
      mail.fail = false;
      kit.env = {
        DB: db,
        AUTH_SECRET: SECRET,
        APP_BASE_URL: BASE,
        ALLOWED_ORIGINS: 'https://testosaurus.dev',
        CONNECT_FLOW: 'on',
        PLAN_PROJECT_LIMIT_FREE: '5',
        RATE_LIMITER: limiters.rate,
        MINT_LIMITER: limiters.mint,
        BOOTSTRAP_LIMITER: limiters.bootstrap,
        API_V1_LIMITER: limiters.apiV1,
        MCP_LIMITER: limiters.mcp,
        DISTILL_QUEUE: { send: async () => undefined },
        EMAIL: {
          send: async (message: Sent) => {
            if (mail.fail) throw new Error('mail down');
            sent.push(message);
          }
        },
        ASSETS: {
          fetch: async () => (assets.fail ? new Response('unavailable', { status: 503 }) : Response.json(VERSION))
        },
        ...overrides
      } as unknown as Env;
    },
    async settle() {
      while (pending.length > 0) await Promise.all(pending.splice(0));
    },
    agent(path, request = {}) {
      return Promise.resolve(createApp().request(buildRequest(path, request), undefined, kit.env, executionCtx));
    },
    browser(user, path, request = {}) {
      const auth = {
        api: {
          getSession: async () => (user ? { user, session: { id: 'session-1', expiresAt: new Date(Date.now() + 3_600_000) } } : null)
        }
      };
      const app = new Hono<{ Bindings: Env }>();
      app.route('/api', connectRoutes(auth as never));
      return Promise.resolve(app.request(buildRequest(path, request), undefined, kit.env, executionCtx));
    }
  };
  await kit.reset();
  return kit;
}
