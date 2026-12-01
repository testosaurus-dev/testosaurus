import { Hono } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requirePlatformOperator, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import { listOrigins, addOrigin, removeOrigin } from './db/origins';
import { requireOperatorStepUp } from './operator-step-up';

export function normalizeOrigin(value: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.hostname === '') return null;
  return parsed.origin;
}

export function originsRouter(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);
  r.use('/origins/*', guard);
  r.use('/origins/*', requirePlatformOperator);
  r.use('/origins/*', requireOperatorStepUp);

  r.get('/origins', async (c) => {
    const items = await listOrigins(c.env.DB);
    return c.json({ items });
  });

  r.post('/origins', async (c) => {
    let body: unknown = null;
    try { body = await c.req.json(); } catch { body = null; }
    const origin = (body as { origin?: unknown } | null)?.origin;
    if (typeof origin !== 'string') return c.json({ error: 'invalid origin' }, 400);
    const normalized = normalizeOrigin(origin);
    if (normalized === null) return c.json({ error: 'invalid origin' }, 400);
    await addOrigin(c.env.DB, normalized);
    return c.json({ ok: true });
  });

  r.delete('/origins/:origin', async (c) => {
    await removeOrigin(c.env.DB, c.req.param('origin'));
    return c.json({ ok: true });
  });

  return r;
}
