import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { runCodingGatewayCall } from './coding-gateway';
import type { CodingRole } from './coding-common';
import type { Env } from './types';

const role = {
  slug: 'fixer',
  label: 'Fixer',
  model: 'alibaba/qwen-3-14b',
  kind: 'coding',
  coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 }
} as CodingRole;

let db: D1Database;
let env: Env;
let upstream: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  db = await createTestD1();
  env = { DB: db, LLM_GATEWAY_KEY: 'gateway-key' } as unknown as Env;
  const ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, created_at, updated_at, expires_at) VALUES ('run-1', ?, 'project-1', 'submission-1', 'fixer', ?, 'owner/repo', ?, ?, 'investigating', 1000000, ?, ?, ?)")
    .bind(ownerId, JSON.stringify(role), 'b'.repeat(40), now.slice(0, 7), now, now, new Date(Date.now() + 600_000).toISOString()).run();
  upstream = vi.fn(async () => new Response(JSON.stringify({ usage: { prompt_tokens: 100, completion_tokens: 10 }, choices: [{ message: { role: 'assistant', content: 'ok' } }] }), { status: 200 }));
  vi.stubGlobal('fetch', upstream);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function conversation(count: number): { role: string; content: string }[] {
  return Array.from({ length: count }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `message ${index}` }));
}

describe('runCodingGatewayCall conversation limits', () => {
  it('accepts a 200-message conversation', async () => {
    const response = await runCodingGatewayCall(env, 'run-1', { requestId: 'request-200', messages: conversation(200), maxTokens: 1024 });
    expect(upstream).toHaveBeenCalledOnce();
    expect(response.choices?.[0]?.message).toMatchObject({ content: 'ok' });
  });

  it('accepts 450 messages and rejects 451', async () => {
    await runCodingGatewayCall(env, 'run-1', { requestId: 'request-450', messages: conversation(450), maxTokens: 1024 });
    await expect(runCodingGatewayCall(env, 'run-1', { requestId: 'request-451', messages: conversation(451), maxTokens: 1024 })).rejects.toMatchObject({ message: 'Invalid gateway messages', status: 400 });
  });

  it('still rejects a conversation over 131072 bytes', async () => {
    const messages = [{ role: 'user', content: 'x'.repeat(132_000) }];
    await expect(runCodingGatewayCall(env, 'run-1', { requestId: 'request-big', messages, maxTokens: 1024 })).rejects.toMatchObject({ message: 'Conversation exceeds the size limit', status: 413 });
    expect(upstream).not.toHaveBeenCalled();
  });
});
