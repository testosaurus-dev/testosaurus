import type { Env } from './types';
import { platformTurnstileWidget } from './config';
import type { TurnstileKeyPair } from './config';

const API_BASE = 'https://api.cloudflare.com/client/v4';
const LEGACY_WIDGET_PREFIX = 'testosaurus-';
const WIDGET_PAGE_SIZE = 100;
const WIDGET_PAGE_LIMIT = 50;

export const SITEKEY_RE = /^[0-3]x[0-9A-Za-z_-]{16,64}$/;

export function isTurnstileTestKey(sitekey: string): boolean {
  return SITEKEY_RE.test(sitekey) && !sitekey.startsWith('0x');
}

export type TurnstileMode = 'invisible' | 'managed';

const TURNSTILE_MODES: readonly TurnstileMode[] = ['invisible', 'managed'];

export class ProjectTurnstileError extends Error {
  constructor(
    readonly code: 400 | 404 | 503,
    message: string
  ) {
    super(message);
  }
}

export interface TurnstileRow {
  turnstile_source?: string | null;
  turnstile_sitekey?: string | null;
  turnstile_secret?: string | null;
  turnstile_mode?: string | null;
}

export function turnstileModeOf(value: string | null | undefined): TurnstileMode {
  return value === 'managed' ? 'managed' : 'invisible';
}

export function effectiveTurnstileKeys(env: Env, row: TurnstileRow): TurnstileKeyPair | null {
  if (row.turnstile_source === 'byok') {
    return row.turnstile_sitekey && row.turnstile_secret ? { sitekey: row.turnstile_sitekey, secret: row.turnstile_secret } : null;
  }
  return platformTurnstileWidget(env, turnstileModeOf(row.turnstile_mode));
}

export function effectiveTurnstileSitekey(env: Env, row: TurnstileRow): string | null {
  if (row.turnstile_source === 'byok') return row.turnstile_sitekey ?? null;
  return platformTurnstileWidget(env, turnstileModeOf(row.turnstile_mode))?.sitekey ?? null;
}

export function platformWidgetsConfigured(env: Env): boolean {
  return TURNSTILE_MODES.every((mode) => platformTurnstileWidget(env, mode) !== null);
}

function platformSitekeys(env: Env): Set<string> {
  const keys = TURNSTILE_MODES.map((mode) => platformTurnstileWidget(env, mode)?.sitekey);
  return new Set(keys.filter((key): key is string => Boolean(key)));
}

export async function provisionProjectTurnstile(env: Env, id: string, ownerId: string): Promise<string> {
  const row = await env.DB.prepare('SELECT turnstile_source, turnstile_mode FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first<TurnstileRow>();
  if (!row) throw new ProjectTurnstileError(404, 'not found');
  if (row.turnstile_source === 'byok') throw new ProjectTurnstileError(400, 'BYOK apps do not auto-provision');
  const sitekey = effectiveTurnstileSitekey(env, row);
  if (!sitekey) throw new ProjectTurnstileError(503, 'Bot protection is not available yet. Try again later.');
  return sitekey;
}

function apiHeaders(env: Env): HeadersInit {
  return { 'content-type': 'application/json', Authorization: `Bearer ${env.TURNSTILE_API_TOKEN}` };
}

function isTestMode(env: Env): boolean {
  return !env.TURNSTILE_API_TOKEN;
}

function widgetUrl(env: Env, sitekey: string): string {
  if (!SITEKEY_RE.test(sitekey)) throw new Error('invalid turnstile sitekey');
  return `${API_BASE}/accounts/${env.TURNSTILE_ACCOUNT_ID}/challenges/widgets/${encodeURIComponent(sitekey)}`;
}

export interface TurnstileWidget {
  sitekey: string;
  name: string;
}

export async function listWidgets(env: Env): Promise<TurnstileWidget[]> {
  const widgets: TurnstileWidget[] = [];
  for (let page = 1; page <= WIDGET_PAGE_LIMIT; page++) {
    const res = await fetch(`${API_BASE}/accounts/${env.TURNSTILE_ACCOUNT_ID}/challenges/widgets?page=${page}&per_page=${WIDGET_PAGE_SIZE}`, { headers: apiHeaders(env) });
    const body = (await res.json()) as { success: boolean; result?: Array<{ sitekey?: unknown; name?: unknown }>; result_info?: { total_count?: unknown }; errors?: Array<{ message: string }> };
    if (!body.success || !Array.isArray(body.result)) throw new Error(body.errors?.[0]?.message ?? 'turnstile widget listing failed');
    for (const item of body.result) {
      if (typeof item.sitekey === 'string') widgets.push({ sitekey: item.sitekey, name: typeof item.name === 'string' ? item.name : '' });
    }
    const total = Number(body.result_info?.total_count);
    if (body.result.length < WIDGET_PAGE_SIZE || (Number.isFinite(total) && widgets.length >= total)) break;
  }
  return widgets;
}

export async function deleteWidget(env: Env, sitekey: string): Promise<void> {
  if (isTestMode(env)) return;
  const res = await fetch(widgetUrl(env, sitekey), {
    method: 'DELETE',
    headers: apiHeaders(env)
  });
  const body = (await res.json()) as { success: boolean; errors?: Array<{ message: string }> };
  if (!body.success) {
    throw new Error(body.errors?.[0]?.message ?? 'turnstile widget deletion failed');
  }
}

export async function deleteAutoProjectWidget(env: Env, source: string | null | undefined, sitekey: string | null | undefined): Promise<void> {
  if (source !== 'auto' || !sitekey || !SITEKEY_RE.test(sitekey) || platformSitekeys(env).has(sitekey)) return;
  await deleteWidget(env, sitekey);
}

export interface LegacyTurnstileWidget extends TurnstileWidget {
  projectIds: string[];
}

export async function findLegacyTurnstileWidgets(env: Env): Promise<LegacyTurnstileWidget[]> {
  const widgets = await listWidgets(env);
  const rows = (await env.DB.prepare('SELECT id, turnstile_sitekey, turnstile_source FROM projects WHERE turnstile_sitekey IS NOT NULL')
    .bind()
    .all<{ id: string; turnstile_sitekey: string; turnstile_source: string | null }>()).results;
  const platform = platformSitekeys(env);
  return widgets.flatMap((widget) => {
    if (platform.has(widget.sitekey) || !SITEKEY_RE.test(widget.sitekey)) return [];
    const referencing = rows.filter((row) => row.turnstile_sitekey === widget.sitekey);
    if (referencing.some((row) => row.turnstile_source !== 'auto')) return [];
    if (referencing.length === 0 && !widget.name.startsWith(LEGACY_WIDGET_PREFIX)) return [];
    return [{ ...widget, projectIds: referencing.map((row) => row.id) }];
  });
}

export async function removeLegacyTurnstileWidget(env: Env, sitekey: string): Promise<void> {
  await deleteWidget(env, sitekey);
  await env.DB.prepare("UPDATE projects SET turnstile_sitekey = NULL, turnstile_secret = NULL WHERE turnstile_source = 'auto' AND turnstile_sitekey = ?")
    .bind(sitekey)
    .run();
}

export async function swallowRejection<T>(promise: Promise<T>): Promise<T | undefined> {
  try {
    return await promise;
  } catch {
    return undefined;
  }
}
