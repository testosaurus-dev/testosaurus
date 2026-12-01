import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = join(serverRoot, '..', '..');
const read = (path: string): string => readFileSync(join(serverRoot, path), 'utf8');
const agentSkill = read('public/docs/agent-skill.md');
const manifest = JSON.parse(read('docs-src/manifest.json')) as { pages: Record<string, unknown> };

const hostChecked: Array<[string, string]> = [
  ['public/docs/agent-skill.md', agentSkill],
  ['public/404.html', read('public/404.html')],
  ['public/deleted.html', read('public/deleted.html')],
  ['public/robots.txt', read('public/robots.txt')],
  ['public/sitemap.xml', read('public/sitemap.xml')],
  ['README.md', readFileSync(join(repoRoot, 'README.md'), 'utf8')]
];

function registeredTools(): string[] {
  const names = ['mcp-server.ts', 'mcp-issue-operations.ts', 'mcp-agent-operations.ts'].flatMap((file) =>
    [...read(join('src', file)).matchAll(/registerTool\(\s*'([a-z_]+)'/g)].map((match) => match[1])
  );
  return [...new Set(names)];
}

describe('public hosts', () => {
  it.each(hostChecked)('%s never points at workers.dev', (_path, text) => {
    expect(text).not.toContain('workers.dev');
  });

  it('keeps the disabled workers.dev host out of the auth allow-list', () => {
    expect(read('src/auth.ts')).not.toContain('workers.dev');
  });
});

describe('agent skill', () => {
  it('sends agents to the testosaurus.dev MCP endpoint and REST API', () => {
    expect(agentSkill).toContain('https://testosaurus.dev/mcp');
    expect(agentSkill).toContain('https://testosaurus.dev/api/v1/bootstrap');
    expect(agentSkill).toContain('https://testosaurus.dev/api/v1/config');
  });

  it('names the screen where pk_ tokens are minted', () => {
    expect(agentSkill).not.toContain('Projects view');
    expect(agentSkill).toContain('settings → install & domains');
  });

  it('points origin questions at the project’s allowed addresses', () => {
    expect(agentSkill).toContain('allowed addresses');
    expect(agentSkill).not.toMatch(/"account":\s*\{\s*"origins"/);
  });

  it('finds the registered tools', () => {
    expect(registeredTools().length).toBeGreaterThanOrEqual(29);
  });

  it.each(registeredTools())('has a table row for the %s tool', (tool) => {
    expect(agentSkill).toMatch(new RegExp(`^\\| \`${tool}\` \\|`, 'm'));
  });
});

describe('crawl files', () => {
  const robots = read('public/robots.txt');
  const sitemap = read('public/sitemap.xml');

  it('robots.txt keeps the content signals and declares crawl rules and the sitemap', () => {
    expect(robots).toContain('content signals');
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).toMatch(/^Disallow: \/dashboard\/$/m);
    expect(robots).toMatch(/^Disallow: \/api\/$/m);
    expect(robots).toMatch(/^Sitemap: https:\/\/testosaurus\.dev\/sitemap\.xml$/m);
  });

  it.each(['public/404.html', 'public/deleted.html'])('%s asks crawlers not to index it', (page) => {
    const html = read(page);
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toMatch(/<meta name="robots" content="noindex"\s*\/?>/);
  });

  it('sitemap.xml lists every docs page once at its canonical URL', () => {
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locs).not.toContain('https://testosaurus.dev/docs/index');
    expect(new Set(locs).size).toBe(locs.length);
    const expected = Object.keys(manifest.pages).map((key) => (key === 'index' ? 'https://testosaurus.dev/docs/' : `https://testosaurus.dev/docs/${key}`));
    expect(locs.sort()).toEqual(['https://testosaurus.dev/', ...expected].sort());
  });
});
