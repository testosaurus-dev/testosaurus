import { readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

export const VERSION_MARKER = '@SDK_VERSION@';
const STAMPED_EXTENSIONS = ['.html', '.txt', '.md'];
const VERSIONED_URL_PREFIX = 'testosaurus.js?v=';
const VERSION_URL_PATTERN = /testosaurus\.js\?v=(?:@SDK_VERSION@|[0-9a-f]+)/g;

export function replaceVersionRefs(html, hash) {
  return html.replace(VERSION_URL_PATTERN, `testosaurus.js?v=${hash}`);
}

export async function collectFiles(root, extensions = STAMPED_EXTENSIONS) {
  const entries = await readdir(root, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(full, extensions)));
    } else if (entry.isFile() && extensions.includes(extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}

export async function stampHash(files, hash) {
  for (const file of files) {
    const html = await readFile(file, 'utf8');
    if (!html.includes(VERSIONED_URL_PREFIX)) continue;
    const stamped = replaceVersionRefs(html, hash);
    if (stamped !== html) await writeFile(file, stamped);
  }
  const leftovers = [];
  for (const file of files) {
    if ((await readFile(file, 'utf8')).includes(VERSION_MARKER)) leftovers.push(file);
  }
  if (leftovers.length > 0) {
    throw new Error(`SDK version marker ${VERSION_MARKER} left in: ${leftovers.join(', ')}`);
  }
}
