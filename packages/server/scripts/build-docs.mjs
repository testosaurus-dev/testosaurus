import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocs, stripHeadingLinks } from './build-docs-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = join(serverRoot, 'docs-src');
const publicRoot = join(serverRoot, 'public');
const publicDocs = join(publicRoot, 'docs');

const manifest = JSON.parse(await readFile(join(srcRoot, 'manifest.json'), 'utf8'));
const skeleton = await readFile(join(srcRoot, 'skeleton.html'), 'utf8');
const { hash: sdkHash } = JSON.parse(await readFile(join(publicRoot, 'testosaurus.version.json'), 'utf8'));

async function readArticle(key, page) {
  if (page.preserveArticle) {
    try {
      const existing = await readFile(join(publicDocs, `${key}.html`), 'utf8');
      const match = existing.match(/<article>([\s\S]*?)<\/article>/);
      if (!match) throw new Error(`existing ${key}.html has no <article>`);
      return stripHeadingLinks(match[1]).trim();
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  return readFile(join(srcRoot, 'article', `${key}.html`), 'utf8');
}

const articles = {};
for (const key of Object.keys(manifest.pages)) {
  articles[key] = await readArticle(key, manifest.pages[key]);
}

const docs = buildDocs({ manifest, skeleton, articles, sdkHash });
for (const page of docs.pages) {
  await writeFile(join(publicDocs, `${page.key}.html`), page.html);
}
await writeFile(join(publicDocs, 'search-index.json'), JSON.stringify(docs.searchIndex, null, 2) + '\n');
await writeFile(join(publicRoot, 'llms.txt'), docs.llms);
await writeFile(join(publicRoot, 'llms-full.txt'), docs.llmsFull);

console.log(`generated ${docs.pages.length} docs pages + search index + llms files`);
