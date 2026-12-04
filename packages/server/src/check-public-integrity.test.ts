import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const script = join(serverRoot, 'scripts', 'check-public-integrity.mjs');
const demoKey = `pk_${'d'.repeat(48)}`;
const foreignKey = `pk_${'b'.repeat(48)}`;
const dirs: string[] = [];

interface RunResult {
  code: number;
  output: string;
}

const processEnv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const NO_DENY_LIST = join(tmpdir(), 'public-integrity-no-such-deny-list.txt');

function run(args: string[], denyFile: string = NO_DENY_LIST): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(execPath, [script, ...args], { env: { ...processEnv, TESTOSAURUS_PUBLIC_DENY_FILE: denyFile } }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

async function put(root: string, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}

async function cleanTree(): Promise<{ publicRoot: string; marketingRoot: string; args: string[] }> {
  const root = await mkdtemp(join(tmpdir(), 'public-integrity-'));
  dirs.push(root);
  const publicRoot = join(root, 'public');
  const marketingRoot = join(root, 'marketing-src');
  await put(publicRoot, 'assets/demo-widget.js', `window.Testosaurus.init({ endpoint: location.origin, apiKey: '${demoKey}', showWelcome: false });\n`);
  await put(publicRoot, 'index.html', '<a href="/docs/">Docs</a><a href="/docs/quickstart">Quickstart</a><script src="/assets/demo-widget.js" defer></script>');
  await put(publicRoot, 'docs/index.html', '<a href="/docs/quickstart#install">Install</a><a href="/docs/agent-skill.md">Skill</a><link rel="stylesheet" href="/docs/assets/docs.css">');
  await put(publicRoot, 'docs/quickstart.html', '<a href="/docs/quickstart.html">Self</a>');
  await put(publicRoot, 'docs/agent-skill.md', 'Connect to https://testosaurus.dev/mcp. See the [quickstart](/docs/quickstart).\n');
  await put(publicRoot, 'docs/assets/docs.css', 'body{}');
  await put(publicRoot, 'robots.txt', 'User-agent: *\nSitemap: https://testosaurus.dev/sitemap.xml\n');
  await put(publicRoot, 'dashboard/app.js', 'const example = "https://testosaurus.example.workers.dev"; const placeholder = "https://app.example.com";');
  await put(publicRoot, 'dashboard/index.html', `<a href="/docs/nowhere">Docs</a><p>${foreignKey}</p>`);
  await put(publicRoot, 'testosaurus.js', `var example="${foreignKey}";`);
  await put(marketingRoot, 'scripts/widget.js', `window.Testosaurus.init({ endpoint: location.origin, apiKey: '${demoKey}', showWelcome: false });\n`);
  await put(marketingRoot, 'components/Install.astro', "<code>apiKey: 'pk_YOUR_PROJECT_KEY'</code>");
  return { publicRoot, marketingRoot, args: ['--public', publicRoot, '--marketing', marketingRoot] };
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('check-public-integrity', () => {
  it('passes a clean tree, ignoring public/dashboard and the SDK bundles', async () => {
    const { args } = await cleanTree();
    const result = await run(args);
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('passes a clean tree in --links mode', async () => {
    const { args } = await cleanTree();
    const result = await run([...args, '--links']);
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('fails on a workers.dev host in a public text file', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'docs/agent-skill.md', 'claude mcp add --transport http testosaurus https://testosaurus.example.workers.dev/mcp\n');
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/docs\/agent-skill\.md.*workers\.dev/);
  });

  it('fails on a workers.dev host in public text and marketing sources', async () => {
    const { publicRoot, marketingRoot, args } = await cleanTree();
    await put(publicRoot, 'sitemap.xml', '<urlset><url><loc>https://testosaurus.example.workers.dev/</loc></url></urlset>');
    await put(marketingRoot, 'pages/index.astro', '<p>Try it on https://testosaurus.example.workers.dev</p>');
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/sitemap\.xml.*workers\.dev/);
    expect(result.output).toMatch(/index\.astro.*workers\.dev/);
  });

  it('fails on a pk_ key other than the site demo key', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, '404.html', `<script>Testosaurus.init({ apiKey: '${foreignKey}' });</script>`);
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/404\.html/);
    expect(result.output).not.toContain(foreignKey);
  });

  it('fails on a foreign key in a public _astro chunk', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, '_astro/Base.astro_astro_type_script_index_0_lang.old.js', `window.Testosaurus.init({apiKey:"${foreignKey}"});`);
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/_astro/);
  });

  it('fails on a foreign key in the marketing sources', async () => {
    const { marketingRoot, args } = await cleanTree();
    await put(marketingRoot, 'scripts/widget.js', `window.Testosaurus.init({ endpoint: location.origin, apiKey: '${foreignKey}' });\n`);
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/widget\.js/);
  });

  it('fails when the demo widget holds no demo key', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'assets/demo-widget.js', 'window.Testosaurus.init({ endpoint: location.origin });\n');
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/demo-widget\.js/);
  });

  it('accepts a _redirects file beside the public pages', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, '_redirects', '/docs/connect /docs/connect.md 301\n');
    const result = await run(args);
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('keeps the connect redirect in the shipped _redirects file', async () => {
    const shipped = await readFile(join(serverRoot, 'public', '_redirects'), 'utf8');
    expect(shipped.split('\n')).toContain('/docs/connect /docs/connect.md 301');
  });

  it('ignores a dead /docs/ href without --links', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'docs/index.html', '<a href="/docs/sdk-guide.html">SDK guide</a>');
    const result = await run(args);
    expect(result.code).toBe(0);
  });

  it('ignores the SDK chunk files beside the SDK bundles', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'testosaurus-replay.js', `var host="https://x.workers.dev",key="${foreignKey}";`);
    await put(publicRoot, 'testosaurus-screenshot.js', `var host="https://x.workers.dev",key="${foreignKey}";`);
    const result = await run(args);
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('still scans a chunk-named script that is not an SDK chunk next to the bundle', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'assets/testosaurus-embed.js', `window.Testosaurus.init({ apiKey: '${foreignKey}' });`);
    const result = await run(args);
    expect(result.code).not.toBe(0);
    expect(result.output).toMatch(/testosaurus-embed\.js/);
  });

  it('fails on a dead /docs/ href in --links mode', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'docs/index.html', '<a href="/docs/sdk-guide.html">SDK guide</a>');
    const result = await run([...args, '--links']);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('/docs/sdk-guide.html');
  });

  it('fails on a dead /docs/ link in a public markdown file in --links mode', async () => {
    const { publicRoot, args } = await cleanTree();
    await put(publicRoot, 'docs/agent-skill.md', 'See the [SDK guide](/docs/sdk-guide).\n');
    const result = await run([...args, '--links']);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('/docs/sdk-guide');
  });
});

describe('check-public-integrity deny-list', () => {
  const marker = 'zq-marker-7';

  async function treeWithSources(): Promise<{ args: string[]; publicRoot: string; marketingRoot: string; serverSrc: string; docsSrc: string; denyFile: string }> {
    const { publicRoot, marketingRoot, args } = await cleanTree();
    const root = dirname(publicRoot);
    const serverSrc = join(root, 'server-src');
    const docsSrc = join(root, 'docs-src');
    await put(serverSrc, 'index.ts', 'export const clean = true;\n');
    await put(docsSrc, 'article/quickstart.html', '<p>Clean</p>');
    return { args: [...args, '--server-src', serverSrc, '--docs-src', docsSrc], publicRoot, marketingRoot, serverSrc, docsSrc, denyFile: join(root, 'deny.txt') };
  }

  it('fails on a hit with the file, the line and the entry number and never prints the literal', async () => {
    const tree = await treeWithSources();
    await writeFile(tree.denyFile, `# markers\nfirst-unused\n\n${marker.toUpperCase()}\n`);
    await put(tree.publicRoot, 'docs/agent-skill.md', `line one\nsee ${marker} here\n`);
    const result = await run(tree.args, tree.denyFile);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('public/docs/agent-skill.md:2 matches deny-list entry 4');
    expect(result.output).not.toContain(marker);
    expect(result.output).not.toContain(marker.toUpperCase());
  });

  it('also scans marketing sources, server source files and docs sources but not server tests', async () => {
    const tree = await treeWithSources();
    await writeFile(tree.denyFile, `${marker}\n`);
    await put(tree.marketingRoot, 'pages/index.astro', `<p>${marker}</p>`);
    await put(tree.serverSrc, 'routes.ts', `export const name = '${marker}';\n`);
    await put(tree.serverSrc, 'routes.test.ts', `expect('${marker}');\n`);
    await put(tree.docsSrc, 'article/agents.html', `<p>${marker}</p>`);
    const result = await run(tree.args, tree.denyFile);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('marketing/src/pages/index.astro:1 matches deny-list entry 1');
    expect(result.output).toContain('server/src/routes.ts:1 matches deny-list entry 1');
    expect(result.output).toContain('server/docs-src/article/agents.html:1 matches deny-list entry 1');
    expect(result.output).not.toContain('routes.test.ts');
    expect(result.output).not.toContain(marker);
  });

  it('ignores comment lines and blank lines in the deny-list', async () => {
    const tree = await treeWithSources();
    await writeFile(tree.denyFile, `# ${marker}\n\n   \n`);
    await put(tree.publicRoot, 'docs/agent-skill.md', `see ${marker} here\n`);
    const result = await run(tree.args, tree.denyFile);
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('passes a clean tree against a deny-list', async () => {
    const tree = await treeWithSources();
    await writeFile(tree.denyFile, `${marker}\n`);
    const result = await run(tree.args, tree.denyFile);
    expect(result.output).not.toContain('FAIL');
    expect(result.output).not.toContain('skipped');
    expect(result.code).toBe(0);
  });

  it('passes and says it skipped the personal-marker check when the deny-list file is missing', async () => {
    const tree = await treeWithSources();
    const result = await run(tree.args, join(dirname(tree.denyFile), 'missing.txt'));
    expect(result.code).toBe(0);
    expect(result.output).toContain('Personal-marker check skipped');
  });
});
