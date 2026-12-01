import { DEFAULT_MODEL_ID } from '@testosaurus/shared';
import type { Env } from './types';
import type { TurnstileMode } from './provision';

export interface Config {
  allowedOrigins: string[];
}

export const DEFAULT_GATEWAY_BASE_URL = 'https://ai-gateway.vercel.sh/v1';
export const DEFAULT_AI_PRICE_MULTIPLIER = 1.05;
export const DEFAULT_AI_DAILY_CAP_MICROS = 2_000_000;
export const DEFAULT_AI_UNBILLED_DAILY_CAP_MICROS = 500_000;
const LOCAL_APP_BASE_URL = 'http://localhost:8787';
export const DOMAIN_LIMIT = 20;
export const TURNSTILE_TEST_KEYS: TurnstileKeyPair = { sitekey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA' };

export interface TurnstileKeyPair {
  sitekey: string;
  secret: string;
}

export class InvalidDomainError extends Error {}

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const PLATFORM_SITEKEY = /^0x[0-9A-Za-z_-]{16,64}$/;
const TEST_SECRET = /^[1-3]x0{10,}/;

type Secrets = Record<string, string | undefined>;

function secretsOf(env: Env): Secrets {
  return env as unknown as Secrets;
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function gatewayBaseUrl(env: Env): string {
  return nonEmpty(secretsOf(env).LLM_GATEWAY_BASE_URL)?.replace(/\/+$/, '') ?? DEFAULT_GATEWAY_BASE_URL;
}

export function gatewayApiKey(env: Env): string | undefined {
  return nonEmpty(secretsOf(env).LLM_GATEWAY_KEY) ?? nonEmpty(secretsOf(env).LLM_KEY_VERCEL);
}

export function defaultModelId(env: Env): string {
  return nonEmpty(secretsOf(env).LLM_DEFAULT_MODEL) ?? DEFAULT_MODEL_ID;
}

export function aiPriceMultiplier(env: Env): number {
  const parsed = Number(secretsOf(env).AI_PRICE_MULTIPLIER);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_AI_PRICE_MULTIPLIER;
}

export function aiDailyCapMicros(env: Env): number {
  const parsed = Number(secretsOf(env).AI_DAILY_CAP_MICROS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_AI_DAILY_CAP_MICROS;
}

export function aiUnbilledDailyCapMicros(env: Env): number {
  const parsed = Number(secretsOf(env).AI_UNBILLED_DAILY_CAP_MICROS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_AI_UNBILLED_DAILY_CAP_MICROS;
}

export function parseConfig(env: Env): Config {
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return { allowedOrigins };
}

function isHost(host: string): boolean {
  if (host === 'localhost' || IPV4.test(host)) return true;
  return host.length <= 253 && host.split('.').every((label) => LABEL.test(label));
}

export function normalizeDomainEntry(raw: string): string {
  const entry = raw.trim();
  if (entry === '*') return '*';
  const invalid = new InvalidDomainError(`"${entry}" is not a valid domain. Hosts only, no port or path: app.example.com, localhost`);
  if (!entry || /[\s\u0000-\u001F\u007F-\u009F]/.test(entry)) throw invalid;
  let url: URL;
  try {
    url = new URL(entry.includes('://') ? entry : `http://${entry}`);
  } catch {
    throw invalid;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw invalid;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!isHost(host)) throw invalid;
  return host;
}

function tryNormalizeDomainEntry(raw: string): string | null {
  try {
    return normalizeDomainEntry(raw);
  } catch {
    return null;
  }
}

export function parseDomains(raw: string | null | undefined): string[] {
  const hosts = (raw ?? '').split(',').map(tryNormalizeDomainEntry).filter((host): host is string => host !== null);
  return [...new Set(hosts)];
}

export function originMatchesDomains(origin: string, domains: string[]): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return domains.some((domain) => {
    const normalized = tryNormalizeDomainEntry(domain);
    return normalized === '*' || normalized === host;
  });
}

function platformBaseUrl(env: Pick<Env, 'APP_BASE_URL'>): URL {
  try {
    return new URL(nonEmpty(env.APP_BASE_URL) ?? LOCAL_APP_BASE_URL);
  } catch {
    return new URL(LOCAL_APP_BASE_URL);
  }
}

export function platformHost(env: Pick<Env, 'APP_BASE_URL'>): string {
  return platformBaseUrl(env).hostname;
}

export function platformOrigin(env: Pick<Env, 'APP_BASE_URL'>): string {
  return platformBaseUrl(env).origin;
}

export function platformTurnstileWidget(env: Env, mode: TurnstileMode): TurnstileKeyPair | null {
  const secrets = secretsOf(env);
  const raw = nonEmpty(secrets.TURNSTILE_PLATFORM_WIDGETS);
  if (!raw) return secrets.TURNSTILE_API_TOKEN ? null : TURNSTILE_TEST_KEYS;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const entry = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)[mode] : undefined;
  if (!entry || typeof entry !== 'object') return null;
  const { sitekey, secret } = entry as { sitekey?: unknown; secret?: unknown };
  if (typeof sitekey !== 'string' || !PLATFORM_SITEKEY.test(sitekey)) return null;
  const trimmed = typeof secret === 'string' ? secret.trim() : '';
  if (!trimmed || TEST_SECRET.test(trimmed)) return null;
  return { sitekey, secret: trimmed };
}
