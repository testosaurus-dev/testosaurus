import { execFileSync } from 'node:child_process';
import { cp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pkgRoot = join(here, '..');
const staging = join(pkgRoot, '..', 'server', '.marketing-build');
const publicDir = join(pkgRoot, '..', 'server', 'public');

const astroPkg = require('astro/package.json');
const astroBin = join(dirname(require.resolve('astro/package.json')), astroPkg.bin.astro);
execFileSync(process.execPath, [astroBin, 'build'], { cwd: pkgRoot, stdio: 'inherit' });

await Promise.all([
  rm(join(publicDir, 'index.html'), { force: true }),
  rm(join(publicDir, '_astro'), { recursive: true, force: true })
]);
await cp(staging, publicDir, { recursive: true, force: true });
await Promise.all([
  rm(join(publicDir, 'content-assets.mjs'), { force: true }),
  rm(join(publicDir, 'content-modules.mjs'), { force: true })
]);
console.log('marketing site copied to', publicDir);
