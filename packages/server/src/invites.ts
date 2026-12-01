import { Hono } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import { createInvite } from './db/auth';

function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function invitesRouter(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);
  r.use('/invites/*', guard, requireOwner);

  r.post('/invites', async (c) => {
    let body: { expiresInMs?: unknown } = {};
    try { body = (await c.req.json()) as { expiresInMs?: unknown }; } catch { body = {}; }
    const expiresInMs = typeof body.expiresInMs === 'number' && body.expiresInMs > 0 ? body.expiresInMs : null;
    const now = new Date();
    const expiresAt = expiresInMs === null ? undefined : new Date(now.getTime() + expiresInMs).toISOString();
    const code = generateCode();
    await createInvite(c.env.DB, c.get('session').user.id, code, expiresAt);
    return c.json({ code }, 201);
  });

  return r;
}
