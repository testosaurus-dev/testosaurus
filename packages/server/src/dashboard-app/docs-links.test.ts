import { describe, expect, it, vi } from 'vitest';

interface NodeFs {
  existsSync(path: URL): boolean;
  readdirSync(path: URL): string[];
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const appDir = new URL('./', import.meta.url);
const serverDir = new URL('../../', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('docs-src/manifest.json', serverDir), 'utf8')) as { pages: Record<string, unknown> };

function resolves(href: string): boolean {
  const target = href.replace(/^\/docs\//, '').replace(/[?#].*$/, '');
  if (target === '' || !target.includes('.') || target.endsWith('.html')) {
    const page = target === '' ? 'index' : target.replace(/\.html$/, '');
    return page in manifest.pages && fs.existsSync(new URL(`docs-src/article/${page}.html`, serverDir));
  }
  return fs.existsSync(new URL(`public/docs/${target}`, serverDir));
}

function dashboardDocsLinks(): Array<{ file: string; href: string }> {
  return fs.readdirSync(appDir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .flatMap((file) => [...fs.readFileSync(new URL(file, appDir), 'utf8').matchAll(/['"`](\/docs\/[^'"`\s]*)['"`]/g)].map((match) => ({ file, href: match[1] })));
}

describe('dashboard documentation links', () => {
  it('finds the documentation links the dashboard renders', () => {
    expect(dashboardDocsLinks().map((link) => link.href)).toContain('/docs/quickstart');
  });

  it('point at pages that exist in the docs sources', () => {
    expect(dashboardDocsLinks().filter((link) => !resolves(link.href))).toEqual([]);
  });

  it('use the extensionless address of a docs page', () => {
    expect(dashboardDocsLinks().filter((link) => /\.html(?:[?#]|$)/.test(link.href))).toEqual([]);
  });

  it('rejects a link to a page that has no docs source', () => {
    expect(resolves('/docs/sdk-guide.html')).toBe(false);
    expect(resolves('/docs/quickstart')).toBe(true);
    expect(resolves('/docs/quickstart.html')).toBe(true);
    expect(resolves('/docs/')).toBe(true);
    expect(resolves('/docs/agent-skill.md')).toBe(true);
  });
});
