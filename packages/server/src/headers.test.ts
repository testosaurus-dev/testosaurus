import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type HeaderRules = Map<string, Map<string, string>>;

function parseHeadersFile(text: string): HeaderRules {
  const rules: HeaderRules = new Map();
  let current: Map<string, string> | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = new Map();
      rules.set(line.trim(), current);
      continue;
    }
    if (!current) throw new Error(`Header line outside a rule: ${line}`);
    const entry = line.trim();
    if (entry.startsWith('!')) continue;
    const colon = entry.indexOf(':');
    current.set(entry.slice(0, colon).trim().toLowerCase(), entry.slice(colon + 1).trim());
  }
  return rules;
}

const rules = parseHeadersFile(readFileSync(fileURLToPath(new URL('../public/_headers', import.meta.url)), 'utf8'));

function header(path: string, name: string): string {
  const rule = rules.get(path);
  if (!rule) throw new Error(`No _headers rule for ${path}`);
  return rule.get(name) ?? '';
}

function directives(csp: string): Map<string, string[]> {
  const parsed = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) parsed.set(name, sources);
  }
  return parsed;
}

describe('public/_headers', () => {
  it('lets dashboard replays load the tester site images, fonts, styles and media while scripts stay same-origin', () => {
    const csp = directives(header('/dashboard/*', 'content-security-policy'));
    expect(csp.get('img-src')).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:', 'https:']));
    expect(csp.get('font-src')).toEqual(expect.arrayContaining(["'self'", 'data:', 'https:']));
    expect(csp.get('style-src')).toEqual(expect.arrayContaining(["'self'", "'unsafe-inline'", 'https:']));
    expect(csp.get('media-src')).toEqual(expect.arrayContaining(["'self'", 'blob:', 'https:']));
    expect(csp.get('script-src')).toEqual(["'self'"]);
    expect(csp.get('connect-src')).toEqual(["'self'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
  });

  it('forbids framing the dashboard in its policy as well as with X-Frame-Options, so no page can overlay the approval buttons', () => {
    expect(directives(header('/dashboard/*', 'content-security-policy')).get('frame-ancestors')).toEqual(["'none'"]);
    expect(header('/*', 'x-frame-options')).toBe('DENY');
  });

  it('marks only the dashboard, integration and Turnstile HTML documents no-transform so no analytics beacon is injected', () => {
    const htmlDocuments = ['/dashboard/', '/dashboard/index.html', '/integration', '/integration.html', '/turnstile*'];
    for (const path of htmlDocuments) {
      expect(header(path, 'cache-control').split(',').map((part) => part.trim())).toContain('no-transform');
    }
    for (const path of ['/dashboard/*', '/integration', '/integration.html', '/turnstile*']) {
      expect(header(path, 'content-security-policy')).not.toContain('cloudflareinsights');
    }
    expect(header('/turnstile*', 'cache-control')).toBe('no-cache, no-transform');
    for (const path of ['/dashboard/', '/dashboard/index.html', '/integration', '/integration.html']) {
      expect(header(path, 'cache-control')).toBe('public, max-age=0, must-revalidate, no-transform');
    }
    const noTransformRules = [...rules].filter(([, headers]) => (headers.get('cache-control') ?? '').includes('no-transform')).map(([path]) => path);
    expect(noTransformRules.sort()).toEqual([...htmlDocuments].sort());
  });

  it('leaves the dashboard script and style bundles compressible', () => {
    expect(header('/dashboard/*', 'cache-control')).toBe('');
  });

  it('caches the hashed dashboard chunks for a year as immutable, and leaves them compressible', () => {
    expect(header('/dashboard/chunks/*', 'cache-control')).toBe('public, max-age=31536000, immutable');
    expect(header('/dashboard/chunks/*', 'cache-control')).not.toContain('no-transform');
    expect([...rules.get('/dashboard/chunks/*')!.keys()]).toEqual(['cache-control']);
  });

  it('caches hashed Astro assets for a year and fonts for a week', () => {
    expect(header('/_astro/*', 'cache-control')).toBe('public, max-age=31536000, immutable');
    expect(header('/assets/fonts/*', 'cache-control')).toBe('public, max-age=604800');
  });

  it('serves the SDK bundles to any origin for SRI and COEP hosts', () => {
    for (const path of ['/testosaurus.js', '/testosaurus.latest.js']) {
      expect(header(path, 'access-control-allow-origin')).toBe('*');
      expect(header(path, 'cross-origin-resource-policy')).toBe('cross-origin');
    }
    expect(header('/testosaurus.js', 'cache-control')).toBe('public, max-age=31556952, immutable');
    expect(header('/testosaurus.latest.js', 'cache-control')).toBe('no-cache');
  });

  it('keeps the site-wide security headers', () => {
    expect(header('/*', 'x-content-type-options')).toBe('nosniff');
    expect(header('/*', 'strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
    expect(header('/*', 'x-frame-options')).toBe('DENY');
  });
});
