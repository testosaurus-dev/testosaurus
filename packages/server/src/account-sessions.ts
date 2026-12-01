import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Auth } from './auth';
import { sessionGuard } from './dashboard';
import type { Env, SessionVars } from './types';

export interface UserSession {
  id: string;
  current: boolean;
  userAgent: string | null;
  createdAt: string;
  lastRefreshedAt: string;
  lastSeenAt: string | null;
}

interface SessionRow {
  id: string;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string | null;
}

export async function listUserSessions(db: D1Database, userId: string, currentSessionId: string): Promise<UserSession[]> {
  const rows = await db.prepare('SELECT id, userAgent, createdAt, updatedAt, lastSeenAt FROM session WHERE userId = ? AND expiresAt > ? ORDER BY COALESCE(lastSeenAt, updatedAt) DESC, id')
    .bind(userId, new Date().toISOString())
    .all<SessionRow>();
  return rows.results.map((row) => ({ id: row.id, current: row.id === currentSessionId, userAgent: row.userAgent, createdAt: row.createdAt, lastRefreshedAt: row.updatedAt, lastSeenAt: row.lastSeenAt ?? null }));
}

export function accountSessionRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);
  r.use('/account/sessions', guard);
  r.use('/account/sessions/*', guard);

  r.get('/account/sessions', async (c) => {
    const { user, session } = c.get('session');
    return c.json({ items: await listUserSessions(c.env.DB, user.id, session.id) });
  });

  r.delete('/account/sessions/:id', async (c) => {
    const { user, session } = c.get('session');
    const id = c.req.param('id') ?? '';
    if (id === session.id) return c.json({ error: 'Use log out to end this session.' }, 400);
    const target = await c.env.DB.prepare('SELECT token FROM session WHERE id = ? AND userId = ? AND expiresAt > ?')
      .bind(id, user.id, new Date().toISOString())
      .first<{ token: string }>();
    if (!target) return c.json({ error: 'not found' }, 404);
    await (auth ?? (c.get('auth') as Auth)).api.revokeSession({ headers: c.req.raw.headers, body: { token: target.token } });
    return c.json({ ok: true });
  });

  return r;
}
