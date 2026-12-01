import { apiFetch, apiUrl, AuthError, readApiError } from './http';

export interface WebhookState {
  url: string | null;
  host: string | null;
  secretSet: boolean;
}

export interface WebhookSaved {
  ok: boolean;
  secret: string | null;
}

export interface WebhookDelivery {
  delivered: boolean;
  status: number | null;
  statusText: string | null;
  ms: number | null;
  error: 'timeout' | 'network' | null;
}

export type WebhookTestResult =
  | { limited: false; delivery: WebhookDelivery }
  | { limited: true; retryAfterSeconds: number };

const RATE_LIMITED = 429;

function webhookPath(projectId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/webhook`;
}

export function fetchWebhook(projectId: string): Promise<WebhookState> {
  return apiFetch(webhookPath(projectId));
}

export function saveWebhook(projectId: string, body: { url: string; secret?: string }): Promise<WebhookSaved> {
  return apiFetch(webhookPath(projectId), undefined, { method: 'PATCH', body: JSON.stringify(body) });
}

export async function testWebhook(projectId: string): Promise<WebhookTestResult> {
  const res = await fetch(apiUrl(`${webhookPath(projectId)}/test`), { credentials: 'same-origin', method: 'POST' });
  if (res.status === 401) throw new AuthError();
  if (res.status === RATE_LIMITED) {
    let wait = 0;
    try {
      const body = (await res.json()) as { retryAfterSeconds?: unknown } | null;
      wait = typeof body?.retryAfterSeconds === 'number' ? body.retryAfterSeconds : 0;
    } catch {
      wait = 0;
    }
    return { limited: true, retryAfterSeconds: Math.max(1, Math.ceil(wait)) };
  }
  if (!res.ok) throw await readApiError(res);
  return { limited: false, delivery: (await res.json()) as WebhookDelivery };
}

export function newSigningSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
