import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCRIPT_CHUNKS, listScriptChunkFiles } from '../../sdk/scripts/script-chunks.mjs';
import { collectFiles, replaceVersionRefs, VERSION_MARKER } from './stamp-sdk-version.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(serverRoot, '..', '..');
const publicRoot = join(serverRoot, 'public');
const sdkDistDir = join(repoRoot, 'packages', 'sdk', 'dist');
const sdkDist = join(sdkDistDir, 'testosaurus.js');
const bundlePath = join(publicRoot, 'testosaurus.js');
const versionJsonPath = join(publicRoot, 'testosaurus.version.json');
const versionRefPages = ['docs/quickstart.html', 'llms.txt', 'llms-full.txt'];
const guardPaths = [
  'packages/server/public/testosaurus.js',
  'packages/server/public/testosaurus.latest.js',
  'packages/server/public/testosaurus-*.js',
  'packages/server/public/testosaurus.version.json',
  'packages/server/public/docs',
  'packages/server/public/llms.txt',
  'packages/server/public/llms-full.txt'
];

const sdkContents = await readFile(sdkDist);
const hash = createHash('sha256').update(sdkContents).digest('hex').slice(0, 12);

const bundleContents = await readFile(bundlePath);
if (!bundleContents.equals(sdkContents)) {
  console.error(`FAIL: ${bundlePath} differs from a fresh build of the SDK. Run \`npm run build\` and commit the rebuilt bundle.`);
  process.exit(1);
}

const chunkFiles = SCRIPT_CHUNKS.map((chunk) => chunk.file);
for (const file of chunkFiles) {
  let fresh;
  try {
    fresh = await readFile(join(sdkDistDir, file));
  } catch {
    console.error(`FAIL: ${file} is missing from packages/sdk/dist, so the script cannot load it. Run \`npm run build\` and commit the rebuilt chunk files.`);
    process.exit(1);
  }
  let committed = null;
  try {
    committed = await readFile(join(publicRoot, file));
  } catch {}
  if (!committed?.equals(fresh)) {
    console.error(`FAIL: ${join(publicRoot, file)} ${committed ? 'differs from' : 'is missing next to'} a fresh build of the SDK. Run \`npm run build\` and commit the rebuilt chunk files.`);
    process.exit(1);
  }
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', '--', relative(repoRoot, join(publicRoot, file))], { cwd: repoRoot, stdio: 'pipe' });
  } catch {
    console.error(`FAIL: ${join(publicRoot, file)} matches a fresh build of the SDK but git does not track it, so a deploy from git would ship a script that cannot load it. Run \`git add\` on it and commit the rebuilt chunk files.`);
    process.exit(1);
  }
}

for (const file of await listScriptChunkFiles(publicRoot)) {
  if (!chunkFiles.includes(file)) {
    console.error(`FAIL: ${join(publicRoot, file)} is not produced by the SDK build any more. Delete it and run \`npm run build\`.`);
    process.exit(1);
  }
}

for (const file of await collectFiles(publicRoot)) {
  if ((await readFile(file, 'utf8')).includes(VERSION_MARKER)) {
    console.error(`FAIL: un-stamped SDK version marker in ${file}. Run \`npm run build\`.`);
    process.exit(1);
  }
}

const versionJson = JSON.parse(await readFile(versionJsonPath, 'utf8'));
if (versionJson.hash !== hash) {
  console.error(`FAIL: ${versionJsonPath} hash ${versionJson.hash} != freshly built ${hash}. Run \`npm run build\` and commit.`);
  process.exit(1);
}

for (const rel of versionRefPages) {
  let content;
  try {
    content = await readFile(join(publicRoot, rel), 'utf8');
  } catch {
    console.error(`FAIL: ${rel} is missing from ${publicRoot}. Run \`npm run build\` and commit.`);
    process.exit(1);
  }
  if (replaceVersionRefs(content, hash) !== content) {
    console.error(`FAIL: ${rel} does not reference the current SDK hash (expected ${hash}). Run \`npm run build\` and commit.`);
    process.exit(1);
  }
}

try {
  execFileSync('git', ['diff', '--quiet', '--exit-code', '--', ...guardPaths], { cwd: repoRoot, stdio: 'pipe' });
} catch {
  console.error(
    'FAIL: committed SDK artifacts or docs pages differ from a fresh build. Run `npm run build` and commit the rebuilt testosaurus.js, version.json, public/docs and llms files; never hand-merge generated pages.'
  );
  process.exit(1);
}

console.log(`SDK bundle, version.json, and page references are in sync (${hash}).`);
