export class AuthError extends Error {}

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string | null, message: string, readonly body?: unknown) {
    super(message);
  }
}

export const OWNER_ONLY_MESSAGE = 'Only the workspace owner can change this.';
const OWNER_ONLY_CODE = 'owner_only';
const OWNER_ONLY_SERVER_TEXT = 'owner role required';

interface ErrorBody {
  error?: unknown;
  message?: unknown;
  code?: unknown;
}

export function apiUrl(path: string, params?: Record<string, string>): string {
  const url = new URL(path, location.origin);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) url.searchParams.set(k, v);
    }
  }
  return url.toString();
}

export async function readApiError(res: Response): Promise<ApiError> {
  let body: ErrorBody | null = null;
  try { body = (await res.json()) as ErrorBody | null; } catch { body = null; }
  const text = typeof body?.error === 'string' ? body.error : typeof body?.message === 'string' ? body.message : `http ${res.status}`;
  if (res.status === 403 && text === OWNER_ONLY_SERVER_TEXT) return new ApiError(403, OWNER_ONLY_CODE, OWNER_ONLY_MESSAGE, body);
  return new ApiError(res.status, typeof body?.code === 'string' ? body.code : null, text, body);
}

export async function apiFetch<T>(path: string, params?: Record<string, string>, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path, params), { credentials: 'same-origin', ...init });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) throw await readApiError(res);
  return (await res.json()) as T;
}
