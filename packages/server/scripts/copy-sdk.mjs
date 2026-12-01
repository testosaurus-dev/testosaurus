import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCRIPT_CHUNKS, listScriptChunkFiles } from '../../sdk/scripts/script-chunks.mjs';
import { collectFiles, stampHash } from './stamp-sdk-version.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const sdkDir = join(serverRoot, '..', 'sdk');
const sdkDistDir = join(serverRoot, '..', 'sdk', 'dist');
const sdkDist = join(sdkDistDir, 'testosaurus.js');
const publicDir = join(serverRoot, 'public');
const dest = join(publicDir, 'testosaurus.js');
const latestDest = join(publicDir, 'testosaurus.latest.js');
const integrationHtml = join(serverRoot, 'public', 'integration.html');

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(NPM, ['run', 'build'], { cwd: sdkDir, stdio: 'inherit', shell: process.platform === 'win32' });

const contents = await readFile(sdkDist);
const hash = createHash('sha256').update(contents).digest('hex').slice(0, 12);

await mkdir(dirname(dest), { recursive: true });
await copyFile(sdkDist, dest);
await copyFile(sdkDist, latestDest);
const chunkFiles = SCRIPT_CHUNKS.map((chunk) => chunk.file);
for (const file of chunkFiles) await copyFile(join(sdkDistDir, file), join(publicDir, file));
for (const file of await listScriptChunkFiles(publicDir)) {
  if (!chunkFiles.includes(file)) await rm(join(publicDir, file));
}
await writeFile(join(serverRoot, 'public', 'testosaurus.version.json'), JSON.stringify({ hash, url: `/testosaurus.js?v=${hash}` }, null, 2));

await stampHash(await collectFiles(join(serverRoot, 'public')), hash);
await stampHash([integrationHtml], hash);

console.log('copied SDK to', dest);
console.log('latest copy at', latestDest);
console.log('copied SDK chunks:', chunkFiles.join(', '));
console.log('sdk version:', hash);
console.log('serve it as: /testosaurus.js?v=' + hash);
