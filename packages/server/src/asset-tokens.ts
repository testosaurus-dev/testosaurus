import { Hono } from 'hono';
import type { Env } from './types';

export const ASSET_TOKEN_TTL_MS = 15 * 60 * 1000;

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function signAssetToken(secret: string, ref: string, expiresAt: number): Promise<string> {
  return `${expiresAt}.${await hmacHex(secret, `${ref}.${expiresAt}`)}`;
}

export async function verifyAssetToken(secret: string, ref: string, token: string, now = Date.now()): Promise<boolean> {
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expiresAt = Number(token.slice(0, dot));
  if (!Number.isFinite(expiresAt) || expiresAt < now) return false;
  return token.slice(dot + 1) === (await hmacHex(secret, `${ref}.${expiresAt}`));
}

export function assetRoutes(): Hono<{ Bindings: Env }> {
  const r = new Hono<{ Bindings: Env }>();
  r.get('/v1/assets/*', async (c) => {
    const marker = '/v1/assets/';
    const markerAt = c.req.path.indexOf(marker);
    const ref = markerAt === -1 ? '' : decodeURIComponent(c.req.path.slice(markerAt + marker.length));
    const token = new URL(c.req.url).searchParams.get('token') ?? '';
    const secret = c.env.AUTH_SECRET ?? '';
    if (!secret || !ref || !(await verifyAssetToken(secret, ref, token))) {
      return c.json({ error: 'invalid token' }, 403);
    }
    const meta = (await c.env.DB.prepare('SELECT kind FROM uploads WHERE ref = ?').bind(ref).first()) as { kind?: string | null } | null;
    const obj = await c.env.SCREENSHOTS.get(ref);
    if (!obj) return c.json({ error: 'not found' }, 404);
    const contentType = meta?.kind === 'replays' ? 'application/json' : 'image/png';
    return new Response(obj.body as unknown as BodyInit, { headers: { 'content-type': contentType } });
  });
  return r;
}
