import * as esbuild from 'esbuild';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildOrWatch } from '../../../scripts/esbuild.mjs';
import {
  INITIAL_SCRIPT_GZIP_BUDGET_BYTES,
  SDK_ROOT,
  buildScriptTagBundle,
  chunkBuildOptions,
  esmBundleOptions,
  gzipBytes,
  scriptBundleOptions
} from './build-config.mjs';
import { SCRIPT_CHUNKS, listScriptChunkFiles } from './script-chunks.mjs';

const watch = process.argv.includes('--watch');
const dist = join(SDK_ROOT, 'dist');

await mkdir(dist, { recursive: true });
for (const stale of await listScriptChunkFiles(dist)) await rm(join(dist, stale));
await rm(join(dist, 'chunks'), { recursive: true, force: true });

const script = await buildScriptTagBundle(esbuild);
for (const { file, contents } of [script.main, ...script.chunks]) await writeFile(join(dist, file), contents);
const initialGzip = gzipBytes(script.main.contents);
console.log(`dist/testosaurus.js ${script.main.contents.length} bytes, ${initialGzip} gzipped (budget ${INITIAL_SCRIPT_GZIP_BUDGET_BYTES})`);
for (const { file, contents } of script.chunks) console.log(`dist/${file} ${contents.length} bytes, ${gzipBytes(contents)} gzipped, loaded on demand`);
if (initialGzip > INITIAL_SCRIPT_GZIP_BUDGET_BYTES) {
  console.error(`FAIL: dist/testosaurus.js is ${initialGzip} bytes gzipped, over the ${INITIAL_SCRIPT_GZIP_BUDGET_BYTES} byte budget for the script a page downloads up front.`);
  if (!watch) process.exit(1);
}

await buildOrWatch(esbuild, esmBundleOptions());

if (watch) {
  for (const chunk of SCRIPT_CHUNKS) await buildOrWatch(esbuild, chunkBuildOptions(chunk));
  await buildOrWatch(esbuild, scriptBundleOptions(script.versions));
}
