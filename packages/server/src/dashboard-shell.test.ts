import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const html = readFileSync(fileURLToPath(new URL('../public/dashboard/index.html', import.meta.url)), 'utf8');

function meta(attribute: 'name' | 'property', key: string): string | null {
  const tag = html.match(new RegExp(`<meta\\s+${attribute}="${key}"\\s+content="([^"]*)"\\s*/?>`));
  return tag ? tag[1] : null;
}

function staticClosure(): string[] {
  const read = (name: string): string => readFileSync(fileURLToPath(new URL(`../public/dashboard/${name}`, import.meta.url)), 'utf8');
  const seen = new Set<string>();
  const visit = (name: string): void => {
    const text = read(name);
    const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : '';
    for (const match of text.matchAll(/(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"'\s]+\.js)["']/g)) {
      const parts = `${dir}${match[1]}`.split('/').filter((part) => part !== '.');
      const resolved: string[] = [];
      for (const part of parts) {
        if (part === '..') resolved.pop();
        else resolved.push(part);
      }
      const target = resolved.join('/');
      if (target === 'app.js' || seen.has(target)) continue;
      seen.add(target);
      visit(target);
    }
  };
  visit('app.js');
  return [...seen].sort();
}

describe('dashboard shell', () => {
  it('describes the page for search results and link previews', () => {
    expect(meta('name', 'description')).toBe('Create your free Testosaurus account. Testers report, your coding agent fixes.');
    expect(meta('property', 'og:title')).toBe('Testosaurus: testers report, your agent fixes');
    expect(meta('property', 'og:description')).toBe('Create your free Testosaurus account. Testers report, your coding agent fixes.');
    expect(meta('property', 'og:image')).toBe('https://testosaurus.dev/assets/og.png');
    expect(meta('property', 'og:type')).toBe('website');
    expect(meta('name', 'twitter:card')).toBe('summary_large_image');
    expect(meta('name', 'twitter:image')).toBe('https://testosaurus.dev/assets/og.png');
  });

  it('keeps the document title', () => {
    expect(html).toContain('<title>Testosaurus dashboard</title>');
  });

  it('loads the entry as a module script, after the root it mounts into', () => {
    expect(html).toContain('<script type="module" src="./app.js"></script>');
    expect(html).not.toMatch(/<script\s+src=/);
    expect(html.indexOf('<div id="root">')).toBeLessThan(html.indexOf('<script type="module"'));
  });

  it('preloads exactly the static closure of app.js between the two markers in the head', () => {
    const start = html.indexOf('<!-- modulepreload:start -->');
    const end = html.indexOf('<!-- modulepreload:end -->');
    expect(start).toBeGreaterThan(html.indexOf('JetBrainsMono-Variable.woff2'));
    expect(end).toBeGreaterThan(start);
    expect(end).toBeLessThan(html.indexOf('</head>'));
    const block = html.slice(start, end);
    const listed = [...block.matchAll(/<link rel="modulepreload" href="(\.\/chunks\/[^"]+\.js)" \/>/g)].map((match) => match[1].slice(2));
    expect(block.replace(/<!-- modulepreload:start -->/, '').replace(/<link rel="modulepreload" href="[^"]+" \/>/g, '').trim()).toBe('');
    expect(listed).toEqual([...listed].sort());
    expect(listed).toEqual(staticClosure());
  });

  it('shows static fallback text with the support address inside the root, revealed after a few seconds by CSS alone', () => {
    const root = html.match(/<div id="root">([\s\S]*?)<\/div>/);
    expect(root).not.toBeNull();
    expect(root![1]).toContain('If this page stays empty, reload. If it keeps happening, write to <a href="mailto:support@testosaurus.dev">support@testosaurus.dev</a>.');
    const style = html.match(/<style>([\s\S]*?)<\/style>/)![1];
    const rule = style.match(/#root > \.boot-fallback \{([^}]*)\}/)![1];
    expect(rule).toMatch(/visibility:\s*hidden/);
    const delay = rule.match(/animation:\s*boot-fallback-reveal\s+[\d.]+m?s\s+linear\s+([\d.]+)s\s+forwards/);
    expect(delay).not.toBeNull();
    expect(Number(delay![1])).toBeGreaterThanOrEqual(3);
    expect(Number(delay![1])).toBeLessThanOrEqual(4.5);
    expect(style).toMatch(/@keyframes boot-fallback-reveal\s*\{\s*to\s*\{\s*visibility:\s*visible;\s*\}\s*\}/);
    expect(html).not.toMatch(/<script>[^<]/);
  });
});
