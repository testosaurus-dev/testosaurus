import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampHash } from './stamp-sdk-version.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const publicRoot = join(here, '..', 'public');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

execFileSync(npm, ['run', 'build', '-w', '@testosaurus/marketing'], { cwd: join(here, '..', '..', '..'), stdio: 'inherit', shell: process.platform === 'win32' });
const { hash } = JSON.parse(await readFile(join(publicRoot, 'testosaurus.version.json'), 'utf8'));
await stampHash([join(publicRoot, 'index.html')], hash);
console.log('marketing built and copied');
