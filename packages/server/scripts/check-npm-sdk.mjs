import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sdkRegistryLag } from './release-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const sdkPackagePath = join(serverRoot, '..', 'sdk', 'package.json');
const warnOnly = process.argv.includes('--warn');
const PUBLISH_STEPS = 'npm pack --dry-run -w testosaurus-sdk (check dist/testosaurus.esm.js, index.d.ts and README.md are in the tarball), then npm publish -w testosaurus-sdk';

function report(message) {
  if (warnOnly) {
    console.warn(`WARNING: ${message}`);
    process.exit(0);
  }
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

const local = JSON.parse(readFileSync(sdkPackagePath, 'utf8')).version;

let published;
try {
  const response = await fetch('https://registry.npmjs.org/testosaurus-sdk', { headers: { accept: 'application/vnd.npm.install-v1+json' } });
  if (!response.ok) throw new Error(`registry answered ${response.status}`);
  published = (await response.json())['dist-tags']?.latest;
} catch (err) {
  report(`could not read testosaurus-sdk from the npm registry (${err instanceof Error ? err.message : String(err)}); packages/sdk is ${local}.`);
}

let lagging;
try {
  lagging = sdkRegistryLag(published, local);
} catch (err) {
  report(`cannot compare npm testosaurus-sdk ${published} with packages/sdk ${local}: ${err instanceof Error ? err.message : String(err)}`);
}

if (lagging) {
  report(`npm testosaurus-sdk is ${published} but packages/sdk is ${local}, so npm installs get an old widget. The owner publishes it: ${PUBLISH_STEPS}.`);
}

console.log(`npm testosaurus-sdk ${published} is current with packages/sdk ${local}.`);
