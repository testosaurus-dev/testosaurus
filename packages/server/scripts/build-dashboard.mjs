import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { buildOrWatch } from '../../../scripts/esbuild.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const playerStyles = readFileSync(require.resolve('rrweb-player/dist/style.css'), 'utf8');
const outdir = join(root, 'public/dashboard');
const indexPath = join(outdir, 'index.html');
const PRELOAD_START = '<!-- modulepreload:start -->';
const PRELOAD_END = '<!-- modulepreload:end -->';

function entryClosure(metafile) {
  const outputs = {};
  for (const [key, value] of Object.entries(metafile.outputs)) outputs[relative(outdir, resolve(root, key)).split('\\').join('/')] = value;
  const seen = new Set(['app.js']);
  const queue = ['app.js'];
  while (queue.length) {
    for (const edge of outputs[queue.shift()]?.imports ?? []) {
      if (edge.external || edge.kind !== 'import-statement') continue;
      const next = relative(outdir, resolve(root, edge.path)).split('\\').join('/');
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  seen.delete('app.js');
  return [...seen].sort();
}

function writePreloads(files) {
  const html = readFileSync(indexPath, 'utf8');
  const start = html.indexOf(PRELOAD_START);
  const end = html.indexOf(PRELOAD_END);
  if (start < 0 || end < start) throw new Error(`index.html needs ${PRELOAD_START} and ${PRELOAD_END} in order`);
  const indent = html.slice(html.lastIndexOf('\n', start) + 1, start);
  const lines = files.map((file) => `${indent}<link rel="modulepreload" href="./${file}" />`);
  const block = lines.length ? `\n${lines.join('\n')}\n${indent}` : `\n${indent}`;
  const next = html.slice(0, start + PRELOAD_START.length) + block + html.slice(end);
  if (next !== html) writeFileSync(indexPath, next);
}

const preloadPlugin = {
  name: 'modulepreload-list',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length === 0 && result.metafile) writePreloads(entryClosure(result.metafile));
    });
  }
};

rmSync(join(outdir, 'chunks'), { recursive: true, force: true });

await buildOrWatch(esbuild, {
  entryPoints: { app: join(root, 'src/dashboard-app/main.ts') },
  bundle: true,
  format: 'esm',
  splitting: true,
  outdir,
  entryNames: '[name]',
  chunkNames: 'chunks/[name]-[hash]',
  absWorkingDir: root,
  metafile: true,
  plugins: [preloadPlugin],
  target: ['es2020'],
  minify: true,
  sourcemap: false,
  logLevel: 'info',
  define: { __PLAYER_STYLES__: JSON.stringify(playerStyles) }
});
console.log('built dashboard to', join(outdir, 'app.js'));
