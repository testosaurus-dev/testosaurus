import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const resRoot = new URL('../../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const testoRoot = join(resRoot, 'res', 'testo');

function pngInfo(file) {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47) return { ok: false, reason: 'not a PNG' };
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  const ct = b[25];
  const hasAlpha = ct === 4 || ct === 6 || (ct === 3 && b.includes(Buffer.from([0x74, 0x52, 0x4e, 0x53]), 8));
  return { ok: true, w, h, ct, hasAlpha };
}

function collect(root, out = []) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const p = join(root, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'candidates' || entry.name === 'probes' || entry.name === '.tasks') continue;
      collect(p, out);
    } else if (entry.name.endsWith('.png') && !entry.name.startsWith('preview-') && !entry.name.startsWith('probe-')) out.push(p);
  }
  return out;
}

const targets = process.argv.slice(2).length ? process.argv.slice(2) : collect(testoRoot);
let failed = 0;
for (const file of targets) {
  const info = pngInfo(file);
  if (!info.ok) { console.error(`FAIL ${file}: ${info.reason}`); failed++; continue; }
  if (info.w !== 512 || info.h !== 512) { console.error(`FAIL ${file}: ${info.w}x${info.h} (expected 512x512)`); failed++; continue; }
  if (!info.hasAlpha) { console.error(`FAIL ${file}: no alpha channel (colorType=${info.ct})`); failed++; continue; }
  console.log(`OK   ${file}`);
}
if (failed) { console.error(`${failed} asset(s) failed validation`); process.exit(1); }
if (!targets.length) console.log('no assets to validate');
