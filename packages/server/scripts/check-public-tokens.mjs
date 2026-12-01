import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectFiles } from './stamp-sdk-version.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEY_PATTERN = /pk_[0-9a-f]{48}/g;
const TEXT_EXTENSIONS = ['.html', '.md', '.txt', '.json', '.xml', '.js', '.mjs', '.astro', '.ts', '.css'];

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : resolve(process.argv[index + 1]);
}

const baseUrl = new URL(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'https://testosaurus.dev');
const roots = [option('--public', join(serverRoot, 'public')), option('--marketing', join(serverRoot, '..', 'marketing', 'src'))];

const keys = new Set();
for (const root of roots) {
  for (const file of await collectFiles(root, TEXT_EXTENSIONS)) {
    for (const [key] of (await readFile(file, 'utf8')).matchAll(KEY_PATTERN)) keys.add(key);
  }
}

if (keys.size === 0) {
  console.error('FAIL: no pk_ key found in the public files or the marketing sources.');
  process.exit(1);
}

let failed = 0;
for (const key of keys) {
  const label = `${key.slice(0, 11)}…`;
  let status = 0;
  let sitekey = null;
  try {
    const response = await fetch(new URL('/api/config', baseUrl), {
      headers: { 'x-api-key': key, Origin: baseUrl.origin },
      signal: AbortSignal.timeout(10_000)
    });
    status = response.status;
    if (response.ok) sitekey = (await response.json()).turnstileSiteKey ?? null;
  } catch (err) {
    console.error(`FAIL: ${label} could not reach ${baseUrl.origin}/api/config: ${err instanceof Error ? err.message : String(err)}`);
    failed++;
    continue;
  }
  if (status !== 200) {
    console.error(`FAIL: ${label} -> ${status} from ${baseUrl.origin}/api/config; replace it with a live key from the site demo project.`);
    failed++;
  } else if (!sitekey) {
    console.error(`FAIL: ${label} -> 200 but no Turnstile sitekey, so the widget cannot send; check the project's widget verification.`);
    failed++;
  } else {
    console.log(`OK: ${label} -> 200 with sitekey ${sitekey}`);
  }
}

if (failed) {
  console.error(`${failed} of ${keys.size} public key(s) failed against ${baseUrl.origin}.`);
  process.exit(1);
}

console.log(`All ${keys.size} public key(s) answer 200 with a sitekey on ${baseUrl.origin}.`);
