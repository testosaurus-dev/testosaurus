import { execFileSync } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(serverRoot, '..', '..');
const catalogPath = join(repoRoot, 'docs', 'testo-catalog.md');
const resTesto = join(repoRoot, 'res', 'testo');
const resPoses = join(resTesto, 'poses');
const resProps = join(resTesto, 'props');
const publicTesto = join(serverRoot, 'public', 'assets', 'testo');
const sourceScanPaths = [
  join(repoRoot, 'packages', 'marketing', 'src'),
  join(repoRoot, 'packages', 'server', 'src'),
  join(repoRoot, 'packages', 'sdk', 'src'),
  join(repoRoot, 'packages', 'server', 'docs-src'),
  join(serverRoot, 'public', 'deleted.html')
];
const guardPaths = ['packages/server/public/assets/testo'];
const skipDirs = new Set(['node_modules', 'dist', '.git', '.tasks', '.marketing-build', 'candidates', 'probes', '__pycache__']);
const textExts = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.astro', '.html', '.css', '.md', '.json', '.yml', '.yaml', '.txt']);

function pngInfo(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) return { ok: false, reason: 'not a PNG' };
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const ct = buf[25];
  const hasAlpha = ct === 4 || ct === 6 || (ct === 3 && buf.includes(Buffer.from([0x74, 0x52, 0x4e, 0x53]), 8));
  return { ok: true, w, h, hasAlpha };
}

async function parseCatalog() {
  const text = await readFile(catalogPath, 'utf8');
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    const slug = (cells[1] ?? '').replace(/`/g, '');
    const file = (cells[2] ?? '').replace(/`/g, '');
    const status = (cells[5] ?? '').replace(/`/g, '');
    if (!slug || !file || !status) continue;
    if (slug === 'Pose' || slug === 'Prop' || slug.startsWith('-')) continue;
    if (!['pending', 'generated', 'supplied'].includes(status)) {
      throw new Error(`docs/testo-catalog.md row '${slug}' has unknown status '${status}' (expected pending|generated|supplied)`);
    }
    rows.push({ slug, file, status });
  }
  return rows;
}

async function collectTextFiles(target) {
  const out = [];
  const st = await stat(target);
  if (st.isFile()) {
    if (textExts.has(extname(target))) out.push(target);
    return out;
  }
  const entries = await readdir(target, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      out.push(...(await collectTextFiles(join(target, entry.name))));
    } else if (textExts.has(extname(entry.name))) {
      out.push(join(target, entry.name));
    }
  }
  return out;
}

let failed = 0;
const fail = (message) => {
  console.error(message);
  failed++;
};

const rows = await parseCatalog();
const supplied = rows.filter((r) => r.status === 'supplied');
const catalogFiles = new Set(rows.map((r) => basename(r.file)));

for (const row of supplied) {
  const rel = row.file.replace('res/testo/', '');
  const resPath = join(resTesto, rel);
  const publicPath = join(publicTesto, basename(rel));
  let resBuf;
  try {
    resBuf = await readFile(resPath);
  } catch {
    fail(`FAIL: ${row.file} listed as supplied in docs/testo-catalog.md but is missing from res/testo.`);
    continue;
  }
  const info = pngInfo(resBuf);
  if (!info.ok) {
    fail(`FAIL: ${row.file} is not a valid PNG.`);
    continue;
  }
  if (info.w !== 512 || info.h !== 512) {
    fail(`FAIL: ${row.file} is ${info.w}x${info.h}, expected 512x512.`);
    continue;
  }
  if (!info.hasAlpha) {
    fail(`FAIL: ${row.file} has no alpha channel (colorType=${info.ct}), expected transparency.`);
    continue;
  }
  let publicBuf;
  try {
    publicBuf = await readFile(publicPath);
  } catch {
    fail(`FAIL: ${publicPath} is missing. Run \`npm run build\` to copy the Testo assets.`);
    continue;
  }
  if (!publicBuf.equals(resBuf)) {
    fail(`FAIL: ${publicPath} differs from ${row.file}. Run \`npm run build\` and commit the rebuilt copies.`);
  }
}

const sourceTexts = [];
for (const target of sourceScanPaths) {
  for (const file of await collectTextFiles(target)) {
    sourceTexts.push(await readFile(file, 'utf8'));
  }
}
const sourceBlob = sourceTexts.join('\n');

if (sourceBlob.includes('testo-slot')) {
  fail('FAIL: a placeholder <div class="testo-slot"> still exists in the wired sources. Replace it with <img class="testo" src="/assets/testo/...">.');
}

for (const row of supplied) {
  const imgRef = `/assets/testo/${basename(row.file)}`;
  if (!sourceBlob.includes(imgRef) && !sourceBlob.includes(basename(row.file))) {
    fail(`FAIL: ${imgRef} (${row.slug}) is not referenced by any wired source page.`);
  }
}

for (const dir of [resPoses, resProps]) {
  let entries;
  try {
    entries = await readdir(dir);
  } catch {
    continue;
  }
  for (const entry of entries) {
    if (!entry.endsWith('.png')) continue;
    if (!catalogFiles.has(entry)) {
      fail(`FAIL: ${join(dir, entry)} is not listed in docs/testo-catalog.md.`);
    }
  }
}

try {
  execFileSync('git', ['diff', '--quiet', '--exit-code', '--', ...guardPaths], { cwd: repoRoot, stdio: 'pipe' });
} catch {
  fail('FAIL: committed Testo asset copies in packages/server/public/assets/testo/ differ from res/testo. Run `npm run build` and commit the rebuilt copies.');
}

if (failed) {
  console.error(`${failed} Testo sync check(s) failed.`);
  process.exit(1);
}

console.log(`Testo assets are in sync (${supplied.length} supplied poses/props wired, catalog matches res/testo, no placeholders remain).`);
