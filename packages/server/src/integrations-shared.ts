import type { Env } from './types';

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveKey(env: Env): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.AUTH_SECRET ?? ''));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(secret: string, env: Env): Promise<string> {
  const key = await deriveKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(secret));
  const buf = new Uint8Array(iv.length + ct.byteLength);
  buf.set(iv, 0);
  buf.set(new Uint8Array(ct), iv.length);
  return bytesToBase64(buf);
}

export async function decryptSecret(enc: string, env: Env): Promise<string> {
  const buf = base64ToBytes(enc);
  const iv = buf.slice(0, 12);
  const key = await deriveKey(env);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, buf.slice(12));
  return new TextDecoder().decode(pt);
}

export function maskToken(token: string, kind: 'gh' | 'lin' = 'gh'): string {
  return `${kind}:\u2022\u2022\u2022\u2022\u2022\u2022${token.slice(-4)}`;
}

export function safeParse<T>(json: string | null | undefined): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface GithubConfig {
  tokenEnc: string;
  tokenLast4: string;
  scopes?: string[];
}

export interface LinearConfig {
  tokenEnc: string;
  refreshEnc: string;
  expiresAt: number;
  teamId?: string;
  tokenLast4: string;
}

export const LINEAR_TEAMS_QUERY = 'query { teams { nodes { id name } } }';

export interface LinearTeamsResponse {
  data?: {
    teams?: {
      nodes?: Array<{ id?: string; name?: string }>;
    };
  };
  errors?: Array<{ message?: string; extensions?: { code?: string } }>;
  message?: string;
}

export class LinearReconnectError extends Error {
  constructor() {
    super('Linear needs to be reconnected.');
    this.name = 'LinearReconnectError';
  }
}

export const updateLinearConfig = async (env: Env, ownerId: string, config: LinearConfig): Promise<void> => {
  await env.DB.prepare('UPDATE integrations SET config = ? WHERE owner_id = ? AND kind = ?').bind(JSON.stringify(config), ownerId, 'linear').run();
};

export async function getLinearAccessToken(env: Env, ownerId: string, config: LinearConfig, force = false): Promise<string> {
  if (force || Date.now() >= config.expiresAt - 60000) {
    const refreshToken = config.refreshEnc ? await decryptSecret(config.refreshEnc, env) : '';
    if (!refreshToken) throw new LinearReconnectError();
    let res: Response;
    try {
      res = await fetch('https://api.linear.app/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: env.LIN_CLIENT_ID ?? '', client_secret: env.LIN_CLIENT_SECRET ?? '' }),
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      throw new Error('linear token refresh failed');
    }
    let data: { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string } = {};
    try {
      data = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
    } catch {
      data = {};
    }
    if (!data.access_token && data.error === 'invalid_grant') throw new LinearReconnectError();
    if (!data.access_token) throw new Error(data.error_description ?? data.error ?? 'linear token refresh failed');
    const fresh: LinearConfig = {
      tokenEnc: await encryptSecret(data.access_token, env),
      refreshEnc: await encryptSecret(data.refresh_token ?? refreshToken, env),
      expiresAt: Date.now() + (data.expires_in ?? 86400) * 1000,
      teamId: config.teamId,
      tokenLast4: data.access_token.slice(-4)
    };
    config.tokenEnc = fresh.tokenEnc;
    config.refreshEnc = fresh.refreshEnc;
    config.expiresAt = fresh.expiresAt;
    config.tokenLast4 = fresh.tokenLast4;
    await updateLinearConfig(env, ownerId, fresh);
    return data.access_token;
  }
  return decryptSecret(config.tokenEnc, env);
}

export interface StoredIntegration {
  kind: string;
  config: string;
}

async function revokeGithubGrant(env: Env, token: string): Promise<Response | null> {
  if (!env.GH_CLIENT_ID || !env.GH_CLIENT_SECRET) return null;
  return fetch(`https://api.github.com/applications/${encodeURIComponent(env.GH_CLIENT_ID)}/grant`, {
    method: 'DELETE',
    headers: {
      authorization: `Basic ${btoa(`${env.GH_CLIENT_ID}:${env.GH_CLIENT_SECRET}`)}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'user-agent': 'testosaurus'
    },
    body: JSON.stringify({ access_token: token }),
    signal: AbortSignal.timeout(10000)
  });
}

async function revokeLinearToken(token: string, hint: 'access_token' | 'refresh_token'): Promise<Response> {
  return fetch('https://api.linear.app/oauth/revoke', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ token, token_type_hint: hint }).toString(),
    signal: AbortSignal.timeout(10000)
  });
}

async function settleRevoke(kind: string, revoke: () => Promise<Response | null>): Promise<void> {
  let response: Response | null;
  try {
    response = await revoke();
  } catch {
    console.error(JSON.stringify({ event: 'integration.revoke_failed', kind, status: null }));
    return;
  }
  await response?.body?.cancel().catch(() => undefined);
  if (response && !response.ok && response.status !== 404) console.error(JSON.stringify({ event: 'integration.revoke_failed', kind, status: response.status }));
}

function encryptedText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

async function revokeIntegrationToken(env: Env, integration: StoredIntegration): Promise<void> {
  const config = safeParse<{ tokenEnc?: unknown; refreshEnc?: unknown; expiresAt?: unknown }>(integration.config);
  const tokenEnc = encryptedText(config?.tokenEnc);
  if (integration.kind === 'github') {
    if (tokenEnc) await settleRevoke('github', async () => revokeGithubGrant(env, await decryptSecret(tokenEnc, env)));
    return;
  }
  if (integration.kind !== 'linear') return;
  const refreshEnc = encryptedText(config?.refreshEnc);
  const accessExpired = typeof config?.expiresAt === 'number' && Date.now() >= config.expiresAt;
  if (refreshEnc) await settleRevoke('linear', async () => revokeLinearToken(await decryptSecret(refreshEnc, env), 'refresh_token'));
  if (tokenEnc && !accessExpired) await settleRevoke('linear', async () => revokeLinearToken(await decryptSecret(tokenEnc, env), 'access_token'));
}

export async function revokeIntegrationTokens(env: Env, integrations: StoredIntegration[]): Promise<void> {
  await Promise.allSettled(integrations.map((integration) => revokeIntegrationToken(env, integration)));
}
