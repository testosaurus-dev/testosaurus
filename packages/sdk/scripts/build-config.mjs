import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { SCRIPT_CHUNKS } from './script-chunks.mjs';

export const SDK_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const INITIAL_SCRIPT_GZIP_BUDGET_BYTES = 125 * 1024;

const shared = { bundle: true, target: ['es2020'], sourcemap: false, legalComments: 'eof', logLevel: 'info', absWorkingDir: SDK_ROOT };

export function gzipBytes(contents) {
  return gzipSync(contents, { level: 9 }).length;
}

export function chunkVersion(contents) {
  return createHash('sha256').update(contents).digest('hex').slice(0, 12);
}

function scriptVendorPlugin(versions) {
  return {
    name: 'script-vendor',
    setup(build) {
      build.onResolve({ filter: /^\.\/vendor$/ }, () => ({ path: 'vendor', namespace: 'script-vendor' }));
      build.onLoad({ filter: /.*/, namespace: 'script-vendor' }, () => ({
        loader: 'js',
        resolveDir: join(SDK_ROOT, 'src'),
        contents: [
          "import { loadChunk } from './chunk-loader';",
          ...SCRIPT_CHUNKS.map(
            (chunk) =>
              `export const ${chunk.loader} = () => loadChunk(${JSON.stringify(chunk.name)}, ${JSON.stringify(chunk.file)}, ${JSON.stringify(versions[chunk.name])});`
          )
        ].join('\n')
      }));
    }
  };
}

export function chunkBuildOptions(chunk, overrides = {}) {
  return { ...shared, entryPoints: [chunk.entry], format: 'iife', outfile: `dist/${chunk.file}`, minify: true, ...overrides };
}

export function scriptBundleOptions(versions, overrides = {}) {
  return {
    ...shared,
    entryPoints: ['src/index.ts'],
    format: 'iife',
    globalName: 'Testosaurus',
    outfile: 'dist/testosaurus.js',
    minify: true,
    metafile: true,
    plugins: [scriptVendorPlugin(versions)],
    ...overrides
  };
}

export function esmBundleOptions(overrides = {}) {
  return {
    ...shared,
    entryPoints: { 'testosaurus.esm': 'src/index.ts' },
    format: 'esm',
    splitting: true,
    outdir: 'dist',
    chunkNames: 'chunks/[name]-[hash]',
    minify: false,
    ...overrides
  };
}

export async function buildScriptTagBundle(esbuild, overrides = {}) {
  const chunks = await Promise.all(
    SCRIPT_CHUNKS.map(async (chunk) => {
      const result = await esbuild.build(chunkBuildOptions(chunk, { write: false, ...overrides }));
      return { name: chunk.name, file: chunk.file, contents: result.outputFiles[0].contents };
    })
  );
  const versions = Object.fromEntries(chunks.map((chunk) => [chunk.name, chunkVersion(chunk.contents)]));
  const result = await esbuild.build(scriptBundleOptions(versions, { write: false, ...overrides }));
  return {
    versions,
    chunks: chunks.map(({ file, contents }) => ({ file, contents })),
    main: { file: 'testosaurus.js', contents: result.outputFiles[0].contents, metafile: result.metafile }
  };
}
