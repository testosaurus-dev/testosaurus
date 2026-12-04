import type { AttachmentKind, ReportGrant, SubmitPayload, SubmitResponse, WidgetTheme } from '@testosaurus/shared';

export type WidgetConfig = {
  mode: 'passive' | 'active';
  turnstileSiteKey: string | null;
  turnstileCData?: string | null;
  showBranding?: boolean;
  theme?: Partial<WidgetTheme>;
  captures?: boolean;
  reporterContact?: { appName: string; privacyUrl: string } | null;
};

export interface Transport {
  submit(payload: SubmitPayload, turnstileToken?: string): Promise<SubmitResponse>;
  requestGrant(turnstileToken: string, clientSubmissionId: string, attachments: AttachmentKind[]): Promise<ReportGrant>;
  uploadScreenshot(dataUrl: string, ticket: string): Promise<string>;
  uploadReplay(blob: Blob, ticket: string): Promise<string>;
  getConfig(): Promise<WidgetConfig>;
}

const SUBMIT_TIMEOUT_MS = 30_000;
const SCREENSHOT_UPLOAD_TIMEOUT_MS = 60_000;
const REPLAY_UPLOAD_TIMEOUT_MS = 120_000;

export const QUOTA_REJECTION_CODES = ['quota_exceeded', 'balance_exhausted', 'daily_limit'] as const;

export type RejectionKind = 'quota' | 'rate_limited' | 'verification' | 'invalid' | 'transient';

export function isQuotaRejection(err: unknown): boolean {
  const candidate = err as { status?: number; code?: string };
  return (
    candidate?.status === 429 &&
    typeof candidate.code === 'string' &&
    (QUOTA_REJECTION_CODES as readonly string[]).includes(candidate.code)
  );
}

export function classifyRejection(err: unknown): RejectionKind {
  const { status, code } = (err ?? {}) as { status?: unknown; code?: unknown };
  if (typeof status !== 'number') return 'transient';
  if (isQuotaRejection(err)) return 'quota';
  if (status === 429) return 'rate_limited';
  if (status === 403 && (code === 'verification_required' || code === 'verification_failed')) return 'verification';
  if (status === 408 || status >= 500) return 'transient';
  if (status >= 400 && status < 500) return 'invalid';
  return 'transient';
}

function apiUrl(endpoint: string, apiKey: string, path: string): string {
  return `${endpoint}${path}?apiKey=${encodeURIComponent(apiKey)}`;
}

export function createTransport(endpoint: string, apiKey: string): Transport {
  return {
    async submit(payload: SubmitPayload, turnstileToken?: string): Promise<SubmitResponse> {
      const body = JSON.stringify({ ...payload, turnstileToken: turnstileToken ?? undefined, hp: '' });
      return withTimeout(SUBMIT_TIMEOUT_MS, async (signal) => {
        const res = await fetch(apiUrl(endpoint, apiKey, '/api/submit'), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey
          },
          body,
          signal
        });
        if (!res.ok) throw await rejectionFrom(res, `submit failed: ${res.status}`);
        return (await res.json()) as SubmitResponse;
      });
    },

    async requestGrant(turnstileToken: string, clientSubmissionId: string, attachments: AttachmentKind[]): Promise<ReportGrant> {
      return withTimeout(SUBMIT_TIMEOUT_MS, async (signal) => {
        const res = await fetch(apiUrl(endpoint, apiKey, '/api/report-grant'), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey
          },
          body: JSON.stringify({ turnstileToken, clientSubmissionId, attachments }),
          signal
        });
        if (!res.ok) throw await rejectionFrom(res, `report grant failed: ${res.status}`);
        const grant = (await res.json()) as Partial<ReportGrant> | null;
        if (!grant || typeof grant.grant !== 'string' || !grant.tickets || typeof grant.tickets !== 'object') throw new Error('report grant malformed');
        return grant as ReportGrant;
      });
    },

    async uploadScreenshot(dataUrl: string, ticket: string): Promise<string> {
      return uploadRaw(endpoint, apiKey, '/api/screenshot', ticket, 'image/png', dataUrlToBlob(dataUrl), 'screenshot', SCREENSHOT_UPLOAD_TIMEOUT_MS);
    },

    async uploadReplay(blob: Blob, ticket: string): Promise<string> {
      return uploadRaw(endpoint, apiKey, '/api/replay', ticket, 'application/json', blob, 'replay', REPLAY_UPLOAD_TIMEOUT_MS);
    },

    async getConfig(): Promise<WidgetConfig> {
      const res = await fetch(apiUrl(endpoint, apiKey, '/api/config'), {
        headers: { 'x-api-key': apiKey }
      });
      if (!res.ok) {
        const err = new Error(`config fetch failed: ${res.status}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return (await res.json()) as WidgetConfig;
    }
  };
}

async function rejectionFrom(res: Response, fallbackMessage: string): Promise<Error> {
  let errorBody: { error?: string; code?: string } | null = null;
  try { errorBody = (await res.json()) as { error?: string; code?: string } | null; } catch { errorBody = null; }
  const message = errorBody && typeof errorBody.error === 'string' && errorBody.error.length > 0 ? errorBody.error : fallbackMessage;
  const err = new Error(message) as Error & { status?: number; code?: string };
  err.status = res.status;
  if (typeof errorBody?.code === 'string') err.code = errorBody.code;
  return err;
}

async function withTimeout<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function uploadRaw(
  endpoint: string,
  apiKey: string,
  path: string,
  ticket: string,
  contentType: string,
  body: BodyInit,
  label: string,
  timeoutMs: number
): Promise<string> {
  return withTimeout(timeoutMs, async (signal) => {
    const res = await fetch(`${apiUrl(endpoint, apiKey, path)}&ticket=${encodeURIComponent(ticket)}`, {
      method: 'PUT',
      headers: { 'x-api-key': apiKey, 'content-type': contentType },
      body,
      signal
    });
    if (!res.ok) {
      const err = new Error(`${label} upload failed: ${res.status}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const parsed = (await res.json()) as { key: string };
    return parsed.key;
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(',');
  const mime = (meta.match(/^data:(.*?);base64$/) ?? [])[1] ?? 'image/png';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}