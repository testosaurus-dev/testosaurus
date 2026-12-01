import type { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { findWebhookSettings, saveWebhookKeepingSecret, updateWebhook } from './db/projects';
import { allowEmail, windowEndsAt } from './db/email-sends';
import { deliverWebhookTest } from './notify';

type WebhookContext = Context<{ Bindings: Env; Variables: SessionVars }>;

const TEST_LIMIT = 5;
const TEST_WINDOW = { minutes: 10 };

function generateSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function webhookHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

async function handleWebhookUpdate(c: WebhookContext): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id') ?? '';
  let body: unknown = null;
  try { body = await c.req.json(); } catch { body = null; }
  const raw = (body ?? {}) as { url?: unknown; secret?: unknown };
  if (typeof raw.url !== 'string') return c.json({ error: 'url required' }, 400);
  if (raw.secret !== undefined && typeof raw.secret !== 'string') return c.json({ error: 'invalid secret' }, 400);
  let parsed: URL;
  try {
    parsed = new URL(raw.url);
  } catch {
    return c.json({ error: 'invalid url' }, 400);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return c.json({ error: 'invalid url' }, 400);
  c.header('Cache-Control', 'no-store');
  if (typeof raw.secret === 'string') {
    if (!await updateWebhook(c.env.DB, id, ownerId, parsed.href, raw.secret)) return c.json({ error: 'not found' }, 404);
    return c.json({ ok: true, secret: null });
  }
  const candidate = generateSecret();
  const saved = await saveWebhookKeepingSecret(c.env.DB, id, ownerId, parsed.href, candidate);
  if (!saved.found) return c.json({ error: 'not found' }, 404);
  return c.json({ ok: true, secret: saved.generated ? candidate : null });
}

async function handleWebhookRead(c: WebhookContext): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  const row = await findWebhookSettings(c.env.DB, c.req.param('id') ?? '', c.get('workspaceId'));
  if (!row) return c.json({ error: 'not found' }, 404);
  return c.json({ url: row.webhook_url || null, host: webhookHost(row.webhook_url), secretSet: Boolean(row.webhook_secret) });
}

async function handleWebhookTest(c: WebhookContext): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  const id = c.req.param('id') ?? '';
  const row = await findWebhookSettings(c.env.DB, id, c.get('workspaceId'));
  if (!row) return c.json({ error: 'not found' }, 404);
  if (!row.webhook_url || !row.webhook_secret) return c.json({ error: 'no webhook' }, 404);
  const now = new Date();
  if (!await allowEmail(c.env.DB, 'webhook_test', id, TEST_LIMIT, TEST_WINDOW, now)) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowEndsAt(TEST_WINDOW, now).getTime() - now.getTime()) / 1000));
    return c.json({ error: 'rate_limited', retryAfterSeconds }, 429);
  }
  return c.json(await deliverWebhookTest(row.webhook_url, row.webhook_secret));
}

export function mountWebhookRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/projects/:id/webhook', handleWebhookRead);
  r.patch('/projects/:id/webhook', handleWebhookUpdate);
  r.post('/projects/:id/webhook/test', handleWebhookTest);
}
