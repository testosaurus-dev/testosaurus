import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = join(fileURLToPath(import.meta.url), '..', '..');
const marketingDir = join(serverDir, '..', 'marketing', 'src');
const manifest = JSON.parse(readFileSync(join(serverDir, 'docs-src', 'manifest.json'), 'utf8')) as { pages: Record<string, unknown> };

function article(name: string): string {
  return readFileSync(join(serverDir, 'docs-src', 'article', `${name}.html`), 'utf8');
}

function marketing(path: string): string {
  return readFileSync(join(marketingDir, path), 'utf8');
}

const sources: Record<string, string> = {
  quickstart: article('quickstart'),
  api: article('api'),
  'widget-customization': article('widget-customization'),
  dashboard: article('dashboard'),
  'index.astro': marketing('pages/index.astro'),
  'Base.astro': marketing('layouts/Base.astro'),
  'InstallSection.astro': marketing('components/InstallSection.astro')
};

const DEFERRED_TAG = '<script defer src="https://testosaurus.dev/testosaurus.js?v=@SDK_VERSION@"></script>';
const QUEUE_STUB = 'window.Testosaurus = window.Testosaurus || { q: [] }';

function unescape(html: string): string {
  return html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

describe('install documentation', () => {
  it('teaches the queue stub followed by the deferred, versioned script tag', () => {
    const quickstart = unescape(sources.quickstart);
    expect(quickstart).toContain(DEFERRED_TAG);
    expect(quickstart.indexOf(QUEUE_STUB)).toBeGreaterThan(-1);
    expect(quickstart.indexOf(QUEUE_STUB)).toBeLessThan(quickstart.indexOf(DEFERRED_TAG));
    expect(quickstart).not.toContain('ideally in your layout/head');
  });

  it('no longer presents the stale npm package as current', () => {
    expect(sources.quickstart).not.toContain('same types and behavior');
    for (const [name, text] of Object.entries(sources)) {
      expect(text, name).not.toContain('npm install testosaurus-sdk');
      expect(text, name).not.toContain("from 'testosaurus-sdk'");
    }
    expect(sources.api).not.toContain('testosaurus-sdk');
  });

  it('describes project domains as hosts without a port or path', () => {
    expect(sources.quickstart).toContain('no port or path');
  });

  it('drops the removed activation table from the dashboard guide', () => {
    expect(sources.dashboard.toLowerCase()).not.toContain('activation table');
  });

  it('links docs pages without the .html extension and only to pages that exist', () => {
    for (const [name, text] of Object.entries(sources)) {
      const links = [...text.matchAll(/(?:href=["']|https:\/\/testosaurus\.dev)(\/docs\/[^"'\s#)]*)/g)].map((match) => match[1]);
      for (const link of links) {
        const page = link.replace(/^\/docs\//, '').replace(/\/$/, '') || 'index';
        expect(link, `${name} links ${link}`).not.toMatch(/\.html$/);
        expect(page in manifest.pages || page === 'connect.md', `${name} links ${link}`).toBe(true);
      }
    }
  });
});

describe('marketing install section', () => {
  it('opens on the coding agent tab, keeps the script tag with the queue stub and a deferred, versioned bundle second and offers no npm tab', () => {
    const section = sources['InstallSection.astro'];
    expect(section).not.toMatch(/id: 'npm'/);
    expect(section.indexOf("id: 'agent'")).toBeLessThan(section.indexOf("id: 'script'"));
    expect(section).toContain(DEFERRED_TAG);
    expect(section.indexOf(QUEUE_STUB)).toBeLessThan(section.indexOf(DEFERRED_TAG));
  });
});
