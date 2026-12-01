import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_DAILY_CAP_MICROS,
  DEFAULT_AI_PRICE_MULTIPLIER,
  DEFAULT_AI_UNBILLED_DAILY_CAP_MICROS,
  DEFAULT_GATEWAY_BASE_URL,
  aiDailyCapMicros,
  aiPriceMultiplier,
  aiUnbilledDailyCapMicros,
  defaultModelId,
  gatewayApiKey,
  gatewayBaseUrl,
  InvalidDomainError,
  normalizeDomainEntry,
  originMatchesDomains,
  parseConfig,
  parseDomains,
  platformHost,
  platformOrigin,
  platformTurnstileWidget
} from './config';
import { resolveAllowedOrigins } from './middleware-cors';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';

const baseEnv = {
  DB: {} as Env['DB'],
  SCREENSHOTS: {} as Env['SCREENSHOTS'],
  RATE_LIMITER: {} as Env['RATE_LIMITER']
};

function envOf(overrides: Record<string, string | undefined> = {}): Env {
  return { ...baseEnv, ...overrides } as unknown as Env;
}

describe('parseConfig', () => {
  it('defaults origins to *', () => {
    const cfg = parseConfig(baseEnv as Env);
    expect(cfg.allowedOrigins).toEqual(['*']);
  });

  it('parses allowed origins', () => {
    const cfg = parseConfig({ ...baseEnv, ALLOWED_ORIGINS: 'https://a.com, https://b.com' } as Env);
    expect(cfg.allowedOrigins).toEqual(['https://a.com', 'https://b.com']);
  });
});

describe('gatewayBaseUrl', () => {
  it('defaults to the Vercel AI Gateway', () => {
    expect(gatewayBaseUrl(envOf())).toBe(DEFAULT_GATEWAY_BASE_URL);
    expect(DEFAULT_GATEWAY_BASE_URL).toBe('https://ai-gateway.vercel.sh/v1');
  });

  it('honors LLM_GATEWAY_BASE_URL and trims a trailing slash', () => {
    expect(gatewayBaseUrl(envOf({ LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1/' }))).toBe('https://gw.example.com/v1');
  });

  it('falls back to the default on a blank value', () => {
    expect(gatewayBaseUrl(envOf({ LLM_GATEWAY_BASE_URL: '   ' }))).toBe(DEFAULT_GATEWAY_BASE_URL);
  });
});

describe('gatewayApiKey', () => {
  it('prefers LLM_GATEWAY_KEY', () => {
    expect(gatewayApiKey(envOf({ LLM_GATEWAY_KEY: 'sk-new', LLM_KEY_VERCEL: 'sk-old' }))).toBe('sk-new');
  });

  it('falls back to the deployed LLM_KEY_VERCEL secret', () => {
    expect(gatewayApiKey(envOf({ LLM_KEY_VERCEL: 'sk-old' }))).toBe('sk-old');
  });

  it('is undefined when no key is configured', () => {
    expect(gatewayApiKey(envOf())).toBeUndefined();
    expect(gatewayApiKey(envOf({ LLM_GATEWAY_KEY: '  ' }))).toBeUndefined();
  });
});

describe('defaultModelId', () => {
  it('defaults to the catalog default model', () => {
    expect(defaultModelId(envOf())).toBe('openai/gpt-4o-mini');
  });

  it('honors LLM_DEFAULT_MODEL', () => {
    expect(defaultModelId(envOf({ LLM_DEFAULT_MODEL: 'google/gemini-2.5-flash' }))).toBe('google/gemini-2.5-flash');
  });

  it('falls back on a blank value', () => {
    expect(defaultModelId(envOf({ LLM_DEFAULT_MODEL: '' }))).toBe('openai/gpt-4o-mini');
  });
});

describe('aiPriceMultiplier', () => {
  it('defaults to the 5 percent platform fee', () => {
    expect(aiPriceMultiplier(envOf())).toBe(DEFAULT_AI_PRICE_MULTIPLIER);
    expect(DEFAULT_AI_PRICE_MULTIPLIER).toBe(1.05);
  });

  it('honors a valid override', () => {
    expect(aiPriceMultiplier(envOf({ AI_PRICE_MULTIPLIER: '1.1' }))).toBe(1.1);
  });

  it('rejects invalid overrides', () => {
    for (const bad of ['0', '-1', 'nope', '']) {
      expect(aiPriceMultiplier(envOf({ AI_PRICE_MULTIPLIER: bad }))).toBe(DEFAULT_AI_PRICE_MULTIPLIER);
    }
  });
});

describe('aiDailyCapMicros', () => {
  it('defaults to 2 euros per day in micros', () => {
    expect(aiDailyCapMicros(envOf())).toBe(DEFAULT_AI_DAILY_CAP_MICROS);
    expect(DEFAULT_AI_DAILY_CAP_MICROS).toBe(2_000_000);
  });

  it('honors a valid override', () => {
    expect(aiDailyCapMicros(envOf({ AI_DAILY_CAP_MICROS: '500' }))).toBe(500);
  });

  it('floors fractional overrides and rejects invalid ones', () => {
    expect(aiDailyCapMicros(envOf({ AI_DAILY_CAP_MICROS: '10.9' }))).toBe(10);
    for (const bad of ['0', '-5', 'nope']) {
      expect(aiDailyCapMicros(envOf({ AI_DAILY_CAP_MICROS: bad }))).toBe(DEFAULT_AI_DAILY_CAP_MICROS);
    }
  });
});

describe('aiUnbilledDailyCapMicros', () => {
  it('defaults to 50 cents per day in micros', () => {
    expect(aiUnbilledDailyCapMicros(envOf())).toBe(DEFAULT_AI_UNBILLED_DAILY_CAP_MICROS);
    expect(DEFAULT_AI_UNBILLED_DAILY_CAP_MICROS).toBe(500_000);
  });

  it('honors a valid override and floors fractions', () => {
    expect(aiUnbilledDailyCapMicros(envOf({ AI_UNBILLED_DAILY_CAP_MICROS: '1234' }))).toBe(1234);
    expect(aiUnbilledDailyCapMicros(envOf({ AI_UNBILLED_DAILY_CAP_MICROS: '10.9' }))).toBe(10);
  });

  it('rejects invalid overrides', () => {
    for (const bad of ['0', '-5', 'nope', '']) {
      expect(aiUnbilledDailyCapMicros(envOf({ AI_UNBILLED_DAILY_CAP_MICROS: bad }))).toBe(DEFAULT_AI_UNBILLED_DAILY_CAP_MICROS);
    }
  });
});

describe('resolveAllowedOrigins', () => {
  it('returns the env list when the DB query throws', async () => {
    const db = {
      prepare() {
        return {
          bind() {
            return {
              async all() {
                throw new Error('db down');
              }
            };
          }
        };
      }
    } as unknown as D1Database;
    const env = { ...baseEnv, ALLOWED_ORIGINS: 'https://a.com, https://b.com' } as Env;
    const origins = await resolveAllowedOrigins(env, db);
    expect(origins).toEqual(['https://a.com', 'https://b.com']);
  });
});

describe('normalizeDomainEntry', () => {
  it('reduces an entry to its lowercase host without scheme, userinfo, port, path or trailing dot', () => {
    expect(normalizeDomainEntry('http://LocalHost:3000/x')).toBe('localhost');
    expect(normalizeDomainEntry('App.Example.com.')).toBe('app.example.com');
    expect(normalizeDomainEntry('https://App.Example.com:8443/x?y=1#z')).toBe('app.example.com');
    expect(normalizeDomainEntry('localhost:3000')).toBe('localhost');
    expect(normalizeDomainEntry('  user:pass@shop.example.org  ')).toBe('shop.example.org');
    expect(normalizeDomainEntry('127.0.0.1:8080')).toBe('127.0.0.1');
    expect(normalizeDomainEntry('intranet')).toBe('intranet');
  });

  it('keeps the wildcard', () => {
    expect(normalizeDomainEntry('*')).toBe('*');
  });

  it('rejects entries that are not a host with an error naming the entry', () => {
    for (const bad of ['not a host!', 'http://', 'ftp://files.example', '*.example.com', 'exa mple.com', '[::1]', 'bad_host.example.com', '-lead.example.com', '']) {
      expect(() => normalizeDomainEntry(bad)).toThrow(InvalidDomainError);
      if (bad.trim()) expect(() => normalizeDomainEntry(bad)).toThrow(bad.trim());
    }
  });
});

describe('parseDomains', () => {
  it('normalizes stored entries on read so legacy rows with schemes and ports still match', () => {
    expect(parseDomains('https://App.Example.com, localhost:3000, app.example.com')).toEqual(['app.example.com', 'localhost']);
  });

  it('drops entries that cannot be normalized and handles empty values', () => {
    expect(parseDomains('not a host!, ok.example.com')).toEqual(['ok.example.com']);
    expect(parseDomains(null)).toEqual([]);
    expect(parseDomains('')).toEqual([]);
  });
});

describe('originMatchesDomains', () => {
  const cases: Array<[string, string[], boolean]> = [
    ['https://app.example.com', ['app.example.com'], true],
    ['http://app.example.com:8080', ['app.example.com'], true],
    ['http://localhost:5173', ['localhost'], true],
    ['http://localhost:4321', ['localhost'], true],
    ['http://localhost:5173', ['localhost:5173'], true],
    ['https://app.example.com', ['https://app.example.com'], true],
    ['https://anything.example', ['*'], true],
    ['https://app.example.com.evil.com', ['app.example.com'], false],
    ['https://sub.app.example.com', ['app.example.com'], false],
    ['https://evil.com', ['app.example.com'], false],
    ['null', ['app.example.com'], false],
    ['null', ['*'], false],
    ['not a url', ['app.example.com'], false],
    ['ftp://app.example.com', ['app.example.com'], false],
    ['', ['app.example.com'], false],
    ['https://app.example.com', [], false]
  ];
  it.each(cases)('%s against %j is %s', (origin, domains, expected) => {
    expect(originMatchesDomains(origin, domains)).toBe(expected);
  });
});

describe('platformHost', () => {
  it('is the APP_BASE_URL hostname', () => {
    expect(platformHost(envOf({ APP_BASE_URL: 'https://testosaurus.dev' }))).toBe('testosaurus.dev');
    expect(platformHost(envOf({ APP_BASE_URL: 'http://localhost:8787' }))).toBe('localhost');
  });

  it('falls back to localhost when APP_BASE_URL is missing or invalid', () => {
    expect(platformHost(envOf())).toBe('localhost');
    expect(platformHost(envOf({ APP_BASE_URL: 'not a url' }))).toBe('localhost');
  });
});

describe('platformOrigin', () => {
  it('is the APP_BASE_URL origin', () => {
    expect(platformOrigin(envOf({ APP_BASE_URL: 'https://testosaurus.dev' }))).toBe('https://testosaurus.dev');
    expect(platformOrigin(envOf({ APP_BASE_URL: 'https://feedback.example.org:8443/path' }))).toBe('https://feedback.example.org:8443');
  });

  it('falls back to the local dev origin when APP_BASE_URL is missing or invalid', () => {
    expect(platformOrigin(envOf())).toBe('http://localhost:8787');
    expect(platformOrigin(envOf({ APP_BASE_URL: 'not a url' }))).toBe('http://localhost:8787');
  });
});

describe('platformTurnstileWidget', () => {
  const widgets = JSON.stringify({
    invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: '0xPLATFORM-INVISIBLE-SECRET' },
    managed: { sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: '0xPLATFORM-MANAGED-SECRET' }
  });

  it('serves the Cloudflare test keys only when neither the platform widgets nor the Turnstile API token are configured', () => {
    for (const mode of ['invisible', 'managed'] as const) {
      expect(platformTurnstileWidget(envOf(), mode)).toEqual({ sitekey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA' });
    }
  });

  it('serves the configured platform widgets when the Turnstile API token is removed', () => {
    const env = envOf({ TURNSTILE_PLATFORM_WIDGETS: widgets });
    expect(platformTurnstileWidget(env, 'invisible')).toEqual({ sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: '0xPLATFORM-INVISIBLE-SECRET' });
    expect(platformTurnstileWidget(env, 'managed')).toEqual({ sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: '0xPLATFORM-MANAGED-SECRET' });
  });

  it('fails closed without the token when the platform widgets are set but malformed', () => {
    expect(platformTurnstileWidget(envOf({ TURNSTILE_PLATFORM_WIDGETS: 'not json' }), 'invisible')).toBeNull();
    expect(platformTurnstileWidget(envOf({ TURNSTILE_PLATFORM_WIDGETS: JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: 's' } }) }), 'managed')).toBeNull();
  });

  it('rejects a real sitekey stored with a Cloudflare test secret', () => {
    for (const secret of ['1x0000000000000000000000000000000AA', '2x0000000000000000000000000000000AA', '3x0000000000000000000000000000000AA']) {
      const stored = JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret } });
      expect(platformTurnstileWidget(envOf({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: stored }), 'invisible')).toBeNull();
      expect(platformTurnstileWidget(envOf({ TURNSTILE_PLATFORM_WIDGETS: stored }), 'invisible')).toBeNull();
    }
  });

  it('fails closed when the token is set but the platform widgets are missing or malformed', () => {
    expect(platformTurnstileWidget(envOf({ TURNSTILE_API_TOKEN: 'token' }), 'invisible')).toBeNull();
    expect(platformTurnstileWidget(envOf({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: 'not json' }), 'invisible')).toBeNull();
    expect(platformTurnstileWidget(envOf({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: 's' } }) }), 'managed')).toBeNull();
    expect(platformTurnstileWidget(envOf({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: JSON.stringify({ invisible: { sitekey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA' } }) }), 'invisible')).toBeNull();
    expect(platformTurnstileWidget(envOf({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: '' } }) }), 'invisible')).toBeNull();
  });

  it('serves the configured widget for each mode when both the token and the widgets are set', () => {
    const env = envOf({ TURNSTILE_API_TOKEN: 'token', TURNSTILE_PLATFORM_WIDGETS: widgets });
    expect(platformTurnstileWidget(env, 'invisible')).toEqual({ sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: '0xPLATFORM-INVISIBLE-SECRET' });
    expect(platformTurnstileWidget(env, 'managed')).toEqual({ sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: '0xPLATFORM-MANAGED-SECRET' });
  });
});
