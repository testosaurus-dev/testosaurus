import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

process.env.FORCE_COLOR = '3';
process.env.FORCE_COLOR_FOR_INTRO = '1';

await new Promise((resolve) => {
  const intro = spawn(process.execPath, [join(here, 'dev-intro.mjs')], {
    stdio: 'inherit',
    cwd: root
  });
  intro.on('exit', resolve);
});

const args = [
  './node_modules/concurrently/dist/bin/concurrently.js',
  '-k',
  '-n', 'sdk,dashboard,server,demo',
  '-c', 'cyan,magenta,green,yellow',
  '--kill-others-on-fail',
  'npm run watch -w testosaurus-sdk',
  'npm run watch:build -w @testosaurus/server',
  'npm run dev -w @testosaurus/server',
  'npm run demo -w testosaurus-sdk'
];

const proc = spawn(process.execPath, args, {
  stdio: 'inherit',
  cwd: root,
  env: { ...process.env, FORCE_COLOR: '3' }
});

proc.on('exit', (code) => process.exit(code ?? 0));
