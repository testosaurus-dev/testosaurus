import { access, copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const [srcArg, destArg] = process.argv.slice(2);
const src = srcArg ? resolve(srcArg) : join(serverRoot, '..', '..', 'res', 'testo');
const dest = destArg ? resolve(destArg) : join(serverRoot, 'public', 'assets', 'testo');

function isShippedArtwork(file) {
  return file.endsWith('.png') && !/-raw(-|$)/.test(basename(file, '.png'));
}

async function copyDirFlat(from, label) {
  let entries;
  try {
    entries = await readdir(from);
  } catch {
    return;
  }
  for (const entry of entries.filter(isShippedArtwork)) {
    await copyFile(join(from, entry), join(dest, entry));
  }
  if (entries.some((e) => e.endsWith('.png'))) console.log(`copied ${label} artwork to`, dest);
}

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
try {
  await access(src);
} catch {
  console.log('no res/testo artwork yet; Testo slots stay as placeholders');
  process.exit(0);
}
const poses = join(src, 'poses');
const props = join(src, 'props');
const dynamicPoint = join(src, 'dynamic', 'point');
for (const [dir, label] of [[poses, 'pose'], [props, 'prop'], [dynamicPoint, 'dynamic-point']]) {
  await copyDirFlat(dir, label);
}
