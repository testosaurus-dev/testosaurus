import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const articles = import.meta.glob<string>('../docs-src/article/*.html', { query: '?raw', import: 'default', eager: true });

function readSdk(path: string): string {
  return readFileSync(fileURLToPath(new URL(`../../sdk/${path}`, import.meta.url)), 'utf8');
}

function decodeEntities(html: string): string {
  return html.replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function documentedImports(): Map<string, string[]> {
  const imports = new Map<string, string[]>();
  for (const [path, html] of Object.entries(articles)) {
    const page = path.slice(path.lastIndexOf('/') + 1);
    for (const match of decodeEntities(html).matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]testosaurus-sdk['"]/g)) {
      for (const specifier of match[1].split(',')) {
        const name = specifier.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
        if (name) imports.set(name, [...(imports.get(name) ?? []), page]);
      }
    }
  }
  return imports;
}

function exportedNames(source: string): Set<string> {
  const names = new Set<string>();
  for (const match of source.matchAll(/export\s+(?:declare\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const specifier of match[1].split(',')) {
      const parts = specifier.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
      const name = (parts[1] ?? parts[0]).trim();
      if (name) names.add(name);
    }
  }
  return names;
}

describe('SDK imports shown in the docs', () => {
  const imports = documentedImports();

  it('reads the docs articles it checks', () => {
    expect(Object.keys(articles).length).toBeGreaterThan(0);
  });

  it.each([
    ['packages/sdk/index.d.ts', 'index.d.ts'],
    ['packages/sdk/src/index.ts', 'src/index.ts']
  ])('are exported by %s', (_label, path) => {
    const exported = exportedNames(readSdk(path));
    const missing = [...imports].filter(([name]) => !exported.has(name)).map(([name, pages]) => `${name} (${pages.join(', ')})`);
    expect(missing).toEqual([]);
  });
});

describe('init options shown in the API reference', () => {
  it('lists reporterEmail, which the SDK type declares', () => {
    const api = decodeEntities(articles['../docs-src/article/api.html']);
    expect(api).toContain('reporterEmail?: string');
    expect(readSdk('index.d.ts')).toContain('reporterEmail');
  });
});
