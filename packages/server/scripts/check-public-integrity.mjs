import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isScriptChunkFile } from '../../sdk/scripts/script-chunks.mjs';
import { collectFiles } from './stamp-sdk-version.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_EXTENSIONS = ['.html', '.md', '.txt', '.json', '.xml', '.js', '.mjs'];
const MARKETING_EXTENSIONS = ['.astro', '.ts', '.js', '.mjs', '.css', '.html', '.md', '.json'];
const SDK_BUNDLES = ['testosaurus.js', 'testosaurus.latest.js'];
const SOURCE_EXTENSIONS = ['.ts'];
const DOCS_SOURCE_EXTENSIONS = ['.html', '.json', '.md', '.ts', '.js', '.mjs', '.css', '.txt'];
const FORBIDDEN_HOSTS = ['workers.dev'];
const KEY_PATTERN = /pk_[0-9a-f]{48}/g;
const DOCS_LINK_PATTERNS = [/href="(\/docs\/[^"#?]*)/g, /\]\((\/docs\/[^)#?\s]*)/g];

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : resolve(process.argv[index + 1]);
}

const publicRoot = option('--public', join(serverRoot, 'public'));
const marketingRoot = option('--marketing', join(serverRoot, '..', 'marketing', 'src'));
const serverSrcRoot = option('--server-src', join(serverRoot, 'src'));
const docsSrcRoot = option('--docs-src', join(serverRoot, 'docs-src'));
const checkLinks = process.argv.includes('--links');
const denyFile = process.env.TESTOSAURUS_PUBLIC_DENY_FILE || join(homedir(), '.config', 'testosaurus', 'public-deny.txt');
const siteWidget = join(publicRoot, 'assets', 'site-widget.js');

function shipsPublicText(path) {
  const rel = relative(publicRoot, path);
  return !rel.startsWith(`dashboard${sep}`) && !SDK_BUNDLES.includes(rel) && !isScriptChunkFile(rel);
}

function resolvesInPublic(href) {
  const path = join(publicRoot, decodeURIComponent(href));
  const candidates = href.endsWith('/') ? [join(path, 'index.html')] : [path, `${path}.html`, join(path, 'index.html')];
  return candidates.some((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

const problems = [];
const demoKeys = existsSync(siteWidget) ? (await readFile(siteWidget, 'utf8')).match(KEY_PATTERN) ?? [] : [];
const demoKey = demoKeys.length === 1 ? demoKeys[0] : null;
if (!demoKey) problems.push(`${relative(publicRoot, siteWidget)} must hold exactly one pk_ demo key (found ${demoKeys.length}).`);

const publicFiles = (await collectFiles(publicRoot, PUBLIC_EXTENSIONS)).filter(shipsPublicText);
const marketingFiles = await collectFiles(marketingRoot, MARKETING_EXTENSIONS);
const LABEL_ROOTS = [
  [publicRoot, 'public'],
  [marketingRoot, 'marketing/src'],
  [serverSrcRoot, 'server/src'],
  [docsSrcRoot, 'server/docs-src']
];
const label = (file) => {
  const [root, name] = LABEL_ROOTS.find(([candidate]) => file.startsWith(candidate)) ?? [serverRoot, 'server'];
  return `${name}/${relative(root, file)}`.split(sep).join('/');
};

async function readDenyList() {
  if (!existsSync(denyFile)) return null;
  const entries = [];
  const lines = (await readFile(denyFile, 'utf8')).split(/\r?\n/);
  lines.forEach((line, index) => {
    const literal = line.trim().toLowerCase();
    if (literal !== '' && !literal.startsWith('#')) entries.push({ number: index + 1, literal });
  });
  return entries;
}

async function denyListFiles() {
  const sourceFiles = (await collectFiles(serverSrcRoot, SOURCE_EXTENSIONS)).filter((file) => !file.endsWith('.test.ts'));
  const docsFiles = await collectFiles(docsSrcRoot, DOCS_SOURCE_EXTENSIONS);
  return [...new Set([...publicFiles, ...marketingFiles, ...sourceFiles, ...docsFiles])];
}

for (const file of [...publicFiles, ...marketingFiles]) {
  const text = await readFile(file, 'utf8');
  for (const host of FORBIDDEN_HOSTS) {
    if (text.includes(host)) problems.push(`${label(file)} mentions ${host}; point it at https://testosaurus.dev or app.example.com.`);
  }
  const foreign = new Set((text.match(KEY_PATTERN) ?? []).filter((key) => key !== demoKey));
  for (const key of foreign) {
    problems.push(`${label(file)} embeds ${key.slice(0, 11)}…, which is not the site demo key in public/assets/site-widget.js.`);
  }
  if (checkLinks && file.startsWith(publicRoot) && ['.html', '.md'].includes(extname(file))) {
    for (const pattern of DOCS_LINK_PATTERNS) {
      for (const [, href] of text.matchAll(pattern)) {
        if (!resolvesInPublic(href)) problems.push(`${label(file)} links to ${href}, which does not exist in public/.`);
      }
    }
  }
}

const denyEntries = await readDenyList();
if (denyEntries === null) {
  console.log('Personal-marker check skipped: no deny-list file found (set TESTOSAURUS_PUBLIC_DENY_FILE or create ~/.config/testosaurus/public-deny.txt).');
} else {
  for (const file of await denyListFiles()) {
    const lines = (await readFile(file, 'utf8')).toLowerCase().split('\n');
    lines.forEach((line, index) => {
      for (const entry of denyEntries) {
        if (line.includes(entry.literal)) problems.push(`${label(file)}:${index + 1} matches deny-list entry ${entry.number}.`);
      }
    });
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL: ${problem}`);
  console.error(`${problems.length} public integrity check(s) failed.`);
  process.exit(1);
}

console.log(`Public files are clean: one demo key, no dead hosts${checkLinks ? ', every /docs/ link resolves' : ''} (${publicFiles.length + marketingFiles.length} files).`);
