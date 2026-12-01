import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assemblePage, buildDocs, buildPageNavigation, buildSearchIndex, buildSidebar, docsPath, docsUrl, rewriteDocsLinks } from '../scripts/build-docs-lib.mjs';

const groups: { name: string; pages: string[] }[] = [
  { name: 'Getting Started', pages: ['index', 'quickstart'] }
];
const pages: Record<string, { title: string; excerpt: string }> = {
  index: { title: 'Documentation', excerpt: 'Overview.' },
  quickstart: { title: 'Quickstart', excerpt: 'Two lines.' }
};

describe('buildSidebar', () => {
  it('renders a group with its links', () => {
    const html = buildSidebar(groups, pages, 'index');
    expect(html).toContain('<h4>Getting Started</h4>');
    expect(html).toContain('<a href="/docs/" class="active" aria-current="page">Documentation</a>');
    expect(html).toContain('<a href="/docs/quickstart">Quickstart</a>');
    expect(html).not.toContain('.html');
  });

  it('marks only the active page', () => {
    const html = buildSidebar(groups, pages, 'quickstart');
    expect(html).toContain('<a href="/docs/quickstart" class="active" aria-current="page">Quickstart</a>');
    expect(html).not.toContain('<a href="/docs/" class="active"');
  });

  it('renders multiple groups in order', () => {
    const html = buildSidebar(
      [
        { name: 'A', pages: ['index'] },
        { name: 'B', pages: ['quickstart'] }
      ],
      pages,
      'index'
    );
    expect(html.indexOf('<h4>A</h4>')).toBeLessThan(html.indexOf('<h4>B</h4>'));
  });
});

describe('buildSearchIndex', () => {
  it('maps pages to index entries in order', () => {
    expect(buildSearchIndex(pages)).toEqual([
      { title: 'Documentation', url: '/docs/', excerpt: 'Overview.' },
      { title: 'Quickstart', url: '/docs/quickstart', excerpt: 'Two lines.' }
    ]);
  });

  it('links sections to extensionless pages', () => {
    const index = buildSearchIndex(pages, { quickstart: [{ id: 'install', title: 'Install', content: 'Add the script.' }], index: [{ id: 'start', title: 'Start', content: 'Read on.' }] });
    expect(index.map((entry) => entry.url)).toEqual(['/docs/', '/docs/#start', '/docs/quickstart', '/docs/quickstart#install']);
  });
});

describe('buildPageNavigation', () => {
  it('links previous and next pages without .html', () => {
    const html = buildPageNavigation([{ name: 'Getting Started', pages: ['index', 'quickstart', 'live-demo'] }], { ...pages, 'live-demo': { title: 'Live demo', excerpt: 'Try it.' } }, 'quickstart');
    expect(html).toContain('<a href="/docs/">');
    expect(html).toContain('<a href="/docs/live-demo">');
    expect(html).not.toContain('.html');
  });
});

describe('docs URLs', () => {
  it('serves the index at /docs/ and every other page without an extension', () => {
    expect(docsPath('index')).toBe('/docs/');
    expect(docsPath('quickstart')).toBe('/docs/quickstart');
    expect(docsUrl('index')).toBe('https://testosaurus.dev/docs/');
    expect(docsUrl('live-demo')).toBe('https://testosaurus.dev/docs/live-demo');
  });

  it('rewrites internal .html hrefs and keeps fragments, other files and external links', () => {
    const html = [
      '<a href="/docs/quickstart.html">Q</a>',
      '<a href="/docs/mcp.html#get-report">R</a>',
      '<a href="/docs/index.html">D</a>',
      '<a href="/docs/index.html#start">S</a>',
      '<a href="/docs/agent-skill.md">A</a>',
      '<link rel="stylesheet" href="/docs/assets/docs.css" />',
      '<a href="https://example.com/docs/page.html">E</a>',
      '<code>/docs/quickstart.html</code>'
    ].join('\n');
    expect(rewriteDocsLinks(html)).toBe([
      '<a href="/docs/quickstart">Q</a>',
      '<a href="/docs/mcp#get-report">R</a>',
      '<a href="/docs/">D</a>',
      '<a href="/docs/#start">S</a>',
      '<a href="/docs/agent-skill.md">A</a>',
      '<link rel="stylesheet" href="/docs/assets/docs.css" />',
      '<a href="https://example.com/docs/page.html">E</a>',
      '<code>/docs/quickstart.html</code>'
    ].join('\n'));
  });
});

describe('buildDocs', () => {
  const skeleton = [
    '<html><head><title>{{TITLE}}</title><meta name="description" content="{{DESCRIPTION}}" /><link rel="canonical" href="{{CANONICAL}}" /></head>',
    '<body><nav><a href="/docs/index.html">Documentation</a> / {{GROUP}}</nav>{{SIDEBAR_GROUPS}}<nav>{{TOC}}</nav><article>{{ARTICLE}}</article><nav>{{PAGE_NAVIGATION}}</nav>',
    '<footer><a href="/docs/changelog.html">Changelog</a></footer></body></html>'
  ].join('\n');
  const manifest = {
    groups: [{ name: 'Getting Started', pages: ['index', 'quickstart'] }],
    pages: {
      index: { title: 'Documentation', excerpt: 'Overview.' },
      quickstart: { title: 'Quickstart', excerpt: 'Two lines.' }
    }
  };
  const articles = {
    index: '<h1>Documentation</h1>\n<p>Start with <a href="/docs/quickstart.html">the quickstart</a>.</p>',
    quickstart: '<h1>Quickstart</h1>\n<h2>Install</h2>\n<pre><code>&lt;script src="https://testosaurus.dev/testosaurus.js?v=@SDK_VERSION@"&gt;&lt;/script&gt;</code></pre>\n<p>Back to <a href="/docs/index.html">the docs</a> or read <a href="/docs/agent-skill.md">the agent skill</a>.</p>'
  };
  const docs = buildDocs({ manifest, skeleton, articles, sdkHash: 'abc123def456' });
  const page = (key: string): string => docs.pages.find((candidate) => candidate.key === key)?.html ?? '';
  const breadcrumb = (key: string): { itemListElement: Array<{ name: string; item: string }> } =>
    JSON.parse(page(key).match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ?? '{}');

  it('writes the fresh SDK hash into llms-full.txt and the pages', () => {
    expect(docs.llmsFull).toContain('testosaurus.js?v=abc123def456');
    expect(docs.llmsFull).not.toContain('@SDK_VERSION@');
    expect(page('quickstart')).toContain('testosaurus.js?v=abc123def456');
  });

  it('gives the index the /docs/ canonical, breadcrumb and llms URL', () => {
    expect(page('index')).toContain('<link rel="canonical" href="https://testosaurus.dev/docs/" />');
    expect(breadcrumb('index').itemListElement.map((item) => item.item)).toEqual(['https://testosaurus.dev/', 'https://testosaurus.dev/docs/', 'https://testosaurus.dev/docs/']);
    expect(breadcrumb('quickstart').itemListElement.map((item) => item.item)).toEqual(['https://testosaurus.dev/', 'https://testosaurus.dev/docs/', 'https://testosaurus.dev/docs/quickstart']);
    expect(docs.llms).toContain('- [Documentation](https://testosaurus.dev/docs/): Overview.');
    expect(docs.llms).toContain('- [Quickstart](https://testosaurus.dev/docs/quickstart): Two lines.');
    expect(`${docs.llms}${docs.llmsFull}`).not.toContain('/docs/index');
  });

  it('leaves no .html docs links in the assembled pages', () => {
    for (const { key, html } of docs.pages) {
      expect(html, key).not.toMatch(/href="\/docs\/[^"]*\.html/);
    }
    expect(page('index')).toContain('<a href="/docs/quickstart">the quickstart</a>');
    expect(page('quickstart')).toContain('<a href="/docs/">the docs</a>');
    expect(page('quickstart')).toContain('<a href="/docs/agent-skill.md">the agent skill</a>');
    expect(page('quickstart')).toContain('<a href="/docs/changelog">Changelog</a>');
  });

  it('opens llms.txt with the tagline and the summary of the product', () => {
    const summary = 'Testers report. Your agent fixes. A feedback widget for web apps in alpha and beta: testers report, Testosaurus groups and ranks the reports, and your coding agent fixes them over MCP. Optional managed coding runs open draft PRs in your GitHub Actions (beta, Node.js 22).';
    expect(docs.llms.split('\n').slice(0, 4)).toEqual(['# Testosaurus', '', `> ${summary}`, '']);
    expect(docs.llms).not.toContain('User feedback');
    expect(docs.llmsFull).not.toContain('User feedback');
  });

  it('lists the connect instructions for agents right after the header of llms.txt', () => {
    const line = '- [Connect your coding agent (instructions for agents)](https://testosaurus.dev/docs/connect.md): the human signs up or signs in, checks the code and clicks Allow in the browser; the agent sets up the project and the widget and connects itself with a Triage key.';
    expect(docs.llms.split('\n')[4]).toBe(line);
    expect(docs.llms.split('\n').filter((entry) => entry.includes('/docs/connect.md'))).toEqual([line]);
    expect(docs.llmsFull).not.toContain('/docs/connect.md');
  });

  it('builds the search index with extensionless URLs', () => {
    expect(docs.searchIndex.map((entry) => entry.url)).toEqual(['/docs/', '/docs/quickstart', '/docs/quickstart#install']);
  });
});

describe('docs build order', () => {
  const build = (JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { scripts: { build: string } }).scripts.build;
  const step = (script: string): number => build.indexOf(`node scripts/${script}`);

  it('stamps the SDK before generating the docs and llms files', () => {
    expect(step('copy-sdk.mjs')).toBeGreaterThan(-1);
    expect(step('copy-sdk.mjs')).toBeLessThan(step('build-docs.mjs'));
  });

  it('checks public integrity after every output is written', () => {
    const checks = build.split(' && ');
    expect(checks.at(-1)).toBe('node scripts/check-public-integrity.mjs --links');
    expect(step('check-public-integrity.mjs')).toBeGreaterThan(step('build-docs.mjs'));
    expect(step('check-public-integrity.mjs')).toBeGreaterThan(step('copy-testo.mjs'));
  });
});

describe('assemblePage', () => {
  const skeleton = '<title>{{TITLE}}</title>\n<meta name="description" content="{{DESCRIPTION}}">\n<link rel="canonical" href="{{CANONICAL}}">\n{{SIDEBAR_GROUPS}}\n{{ARTICLE}}';

  it('replaces all five placeholders', () => {
    const out = assemblePage(skeleton, 'Quickstart', '<h4>B</h4>', '<h1>Quickstart</h1>', 'Two lines.', 'https://testosaurus.dev/docs/quickstart');
    expect(out).toBe('<title>Quickstart</title>\n<meta name="description" content="Two lines.">\n<link rel="canonical" href="https://testosaurus.dev/docs/quickstart">\n<h4>B</h4>\n<h1>Quickstart</h1>');
  });

  it('throws when a placeholder is missing from the skeleton', () => {
    expect(() => assemblePage('<title>{{TITLE}}</title>', 'X', 'side', 'art', 'Description', 'https://testosaurus.dev/docs/index')).toThrow(/placeholder|missing/i);
  });
});
