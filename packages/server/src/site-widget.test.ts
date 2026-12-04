import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const marketingSrc = join(serverRoot, '..', 'marketing', 'src');
const siteWidget = join(serverRoot, 'public', 'assets', 'site-widget.js');
const demoWidget = join(serverRoot, 'public', 'assets', 'demo-widget.js');
const marketingWidget = join(marketingSrc, 'scripts', 'widget.js');
const pagesWithWidget = ['docs-src/skeleton.html', 'public/404.html', 'public/deleted.html'];
const publicPagesWithWidget = pagesWithWidget.slice(1).map((page) => join(serverRoot, page));
const KEY_PATTERN = /pk_[0-9a-f]{48}/g;
const REVOKED_KEY_PREFIX = 'pk_be22f993';

async function filesUnder(root: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) out.push(...(await filesUnder(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

async function keysIn(files: string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  for (const file of files) {
    for (const [key] of (await readFile(file, 'utf8')).matchAll(KEY_PATTERN)) {
      found.set(key, [...(found.get(key) ?? []), file]);
    }
  }
  return found;
}

async function demoKey(): Promise<string> {
  const keys = [...(await readFile(demoWidget, 'utf8')).matchAll(KEY_PATTERN)].map((match) => match[0]);
  expect(keys).toHaveLength(1);
  const [key = ''] = keys;
  return key;
}

describe('site widget', () => {
  it('fetches the dogfood key at runtime and initialises the widget only on a 200', async () => {
    const source = await readFile(siteWidget, 'utf8');
    expect(source).toContain("fetch('/api/site-feedback-key', { credentials: 'omit' })");
    expect(source).toContain('response.status === 200');
    expect(source.match(/Testosaurus\.init\(/g)).toHaveLength(1);
    expect(source).toContain('endpoint: location.origin');
    expect(source).toContain('apiKey: body.apiKey');
    expect(source).toContain('showWelcome: false');
    expect(source).toContain('.catch(() => {})');
    expect(source).not.toMatch(KEY_PATTERN);
  });

  it('initialises the demo widget once with the demo key', async () => {
    const source = await readFile(demoWidget, 'utf8');
    expect(source.match(/Testosaurus\.init\(/g)).toHaveLength(1);
    expect(source).toContain('endpoint: location.origin');
    expect(source).toContain(`apiKey: '${await demoKey()}'`);
    expect(source).toContain('showWelcome: false');
  });

  it('keeps the landing page script identical in behaviour to the site widget', async () => {
    expect(await readFile(marketingWidget, 'utf8')).toBe(await readFile(siteWidget, 'utf8'));
  });

  it('holds the demo key only in the demo widget, never in docs sources, the 404 and deleted pages or the marketing sources', async () => {
    const files = [
      ...(await filesUnder(join(serverRoot, 'docs-src'))),
      ...publicPagesWithWidget,
      siteWidget,
      ...(await filesUnder(marketingSrc))
    ];
    const keys = await keysIn(files);
    expect([...keys.keys()], JSON.stringify(Object.fromEntries(keys))).toEqual([]);
  });

  it('never mentions the revoked key in the sources', async () => {
    const files = [...(await filesUnder(join(serverRoot, 'docs-src'))), ...publicPagesWithWidget, siteWidget, demoWidget, ...(await filesUnder(marketingSrc))];
    for (const file of files) {
      expect(await readFile(file, 'utf8'), file).not.toContain(REVOKED_KEY_PREFIX);
    }
  });

  it('does not claim the docs widget uses the quickstart script tag or init call', async () => {
    const article = await readFile(join(serverRoot, 'docs-src', 'article', 'live-demo.html'), 'utf8');
    expect(article).not.toMatch(/same script tag|init call as the quickstart/);
    expect(article).toContain('the same SDK the quickstart installs');
  });

  it('loads the demo widget on the live demo page and the site widget everywhere else', async () => {
    const { buildDocs } = await import('../scripts/build-docs-lib.mjs');
    const manifest = JSON.parse(await readFile(join(serverRoot, 'docs-src', 'manifest.json'), 'utf8'));
    const skeleton = await readFile(join(serverRoot, 'docs-src', 'skeleton.html'), 'utf8');
    const articles: Record<string, string> = {};
    for (const key of Object.keys(manifest.pages)) articles[key] = key === 'changelog' ? '<h1>Changelog</h1>' : await readFile(join(serverRoot, 'docs-src', 'article', `${key}.html`), 'utf8');
    const { pages } = buildDocs({ manifest, skeleton, articles, sdkHash: 'testhash' });
    for (const page of pages) {
      if (page.key === 'live-demo') {
        expect(page.html).toContain('<script src="/assets/demo-widget.js" defer></script>');
        expect(page.html).not.toContain('/assets/site-widget.js');
      } else {
        expect(page.html, page.key).toContain('<script src="/assets/site-widget.js" defer></script>');
        expect(page.html, page.key).not.toContain('demo-widget.js');
      }
    }
  });

  it.each(pagesWithWidget)('%s loads the shared widget after the SDK with no inline init', async (page) => {
    const html = await readFile(join(serverRoot, page), 'utf8');
    expect(html).not.toContain('Testosaurus.init');
    expect(html).not.toMatch(KEY_PATTERN);
    const widgetTag = html.indexOf('<script src="/assets/site-widget.js" defer></script>');
    const sdkTag = html.indexOf('<script src="/testosaurus.latest.js"></script>');
    expect(widgetTag).toBeGreaterThan(-1);
    expect(sdkTag).toBeGreaterThan(-1);
    expect(sdkTag).toBeLessThan(widgetTag);
  });
});

const tokensScript = join(serverRoot, 'scripts', 'check-public-tokens.mjs');
const fixtureKey = `pk_${'a'.repeat(48)}`;
const dirs: string[] = [];
const servers: Server[] = [];

interface StubRequest {
  url: string;
  headers: IncomingHttpHeaders;
}

async function stubConfig(status: number, body: unknown): Promise<{ baseUrl: string; requests: StubRequest[] }> {
  const requests: StubRequest[] = [];
  const server = createServer((req, res) => {
    requests.push({ url: req.url ?? '', headers: req.headers });
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests };
}

async function fixtureRoots(): Promise<string[]> {
  const root = await mkdtemp(join(tmpdir(), 'public-tokens-'));
  dirs.push(root);
  const files: Record<string, string> = {
    'public/assets/site-widget.js': `window.Testosaurus.init({ endpoint: location.origin, apiKey: '${fixtureKey}', showWelcome: false });\n`,
    'public/docs/quickstart.html': "<pre>apiKey: 'pk_your_app_token'</pre>",
    'marketing/scripts/widget.js': `window.Testosaurus.init({ endpoint: location.origin, apiKey: '${fixtureKey}', showWelcome: false });\n`
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return ['--public', join(root, 'public'), '--marketing', join(root, 'marketing')];
}

function runTokens(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(execPath, [tokensScript, ...args], (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('check-public-tokens', () => {
  it('exits non-zero when /api/config rejects a public key', async () => {
    const { baseUrl, requests } = await stubConfig(401, { error: 'unauthorized' });
    const result = await runTokens([baseUrl, ...(await fixtureRoots())]);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('401');
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('/api/config');
    expect(requests[0].headers['x-api-key']).toBe(fixtureKey);
  });

  it('exits non-zero when the config has no Turnstile sitekey', async () => {
    const { baseUrl } = await stubConfig(200, { mode: 'active', turnstileSiteKey: null });
    const result = await runTokens([baseUrl, ...(await fixtureRoots())]);
    expect(result.code).not.toBe(0);
  });

  it('passes when every public key gets a config with a sitekey', async () => {
    const { baseUrl, requests } = await stubConfig(200, { mode: 'active', turnstileSiteKey: '1x00000000000000000000AA' });
    const result = await runTokens([baseUrl, ...(await fixtureRoots())]);
    expect(result.output).toContain('200');
    expect(result.code).toBe(0);
    expect(requests).toHaveLength(1);
    expect(requests[0].headers.origin).toBe(baseUrl);
  });
});
