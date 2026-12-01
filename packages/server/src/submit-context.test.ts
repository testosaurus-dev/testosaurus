import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import type { Env } from './types';
import { withD1Batch } from './test-env';

type Call = { sql: string; args: unknown[] };

function makeEnv(): Env & { calls: Call[] } {
  const calls: Call[] = [];
  const routes: Record<string, Record<string, unknown>> = {
    app_tokens: { id: 'tok-1', project_id: 'demo', mode: 'passive' },
    projects: { turnstile_secret: '1x0000000000000000000000000000000AA', domains: 'localhost' }
  };
  const db = withD1Batch({
    calls,
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { success: true, meta: { changes: 1 } };
            },
            async first() {
              calls.push({ sql, args });
              return Object.entries(routes).find(([key]) => sql.includes(key))?.[1] ?? null;
            },
            async all() {
              calls.push({ sql, args });
              return { results: [] };
            }
          };
        }
      };
    }
  });
  return {
    DB: db,
    SCREENSHOTS: {},
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: vi.fn().mockResolvedValue({ metadata: { metrics: {} } }) },
    calls
  } as unknown as Env & { calls: Call[] };
}

const baseContext = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: [] as Array<{ level: string; text: string; time: string }>
};

async function submit(env: Env, payload: unknown): Promise<Response> {
  return createApp().request('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo', origin: 'http://localhost:5173' },
    body: JSON.stringify(payload)
  }, env);
}

function storedSubmission(env: { calls: Call[] }): { raw: string; context: typeof baseContext } {
  const insert = env.calls.find((call) => call.sql.includes('INSERT INTO submissions'));
  expect(insert).toBeDefined();
  return { raw: insert!.args[3] as string, context: JSON.parse(insert!.args[4] as string) };
}

describe('POST /api/submit context bounds and redaction', () => {
  it('clamps an oversized console line, URL and title instead of rejecting the report', async () => {
    const env = makeEnv();
    const res = await submit(env, {
      raw: 'The checkout button does nothing',
      turnstileToken: 'test-token',
      context: {
        ...baseContext,
        url: `https://app.example.com/${'p'.repeat(2500)}`,
        title: 't'.repeat(700),
        console: [{ level: 'error', text: 'x'.repeat(2600), time: '2026-10-10T00:00:00.000Z' }]
      }
    });
    expect(res.status).toBe(201);
    const { context } = storedSubmission(env);
    expect(context.url).toHaveLength(2000);
    expect(context.title).toHaveLength(500);
    expect(context.console[0].text).toHaveLength(2000);
  });

  it('accepts a full 5000-character message with the tag suffix', async () => {
    const env = makeEnv();
    const raw = `${'a'.repeat(5000)}\n\n[tags: bug, ui]`;
    const res = await submit(env, { raw, turnstileToken: 'test-token', context: baseContext });
    expect(res.status).toBe(201);
    expect(storedSubmission(env).raw).toBe(raw);
  });

  it('stores redacted URLs, console text and revealed invisible characters', async () => {
    const env = makeEnv();
    const res = await submit(env, {
      raw: 'Pay button does nothing.\u{E0049}\u{E0067}',
      turnstileToken: 'test-token',
      context: {
        ...baseContext,
        url: 'https://app.example.com/auth/callback?token=abc&tab=2#access_token=t',
        title: 'Inbox \u{202E} jane@example.com',
        console: [{ level: 'warn', text: 'Authorization: Bearer abcdef1234567890 for jane@example.com', time: '2026-10-10T00:00:00.000Z' }]
      }
    });
    expect(res.status).toBe(201);
    const { raw, context } = storedSubmission(env);
    expect(raw).toBe('Pay button does nothing.[U+E0049][U+E0067]');
    expect(context.url).toBe('https://app.example.com/auth/callback?token=redacted&tab=2');
    expect(context.title).toBe('Inbox [U+202E] [redacted]');
    expect(context.console[0].text).toBe('Authorization: Bearer [redacted] for [redacted]');
  });
});
