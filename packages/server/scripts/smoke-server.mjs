import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serverRoot = join(here, '..');
const logFile = process.argv[2];
const PORT = 8787;
const LOOPBACK_HOSTS = ['127.0.0.1', '::1'];
const MAX_RESTARTS = 3;
const PORT_RELEASE_WAIT_MS = 15_000;
const PORT_POLL_MS = 250;
const STREAM_DRAIN_MS = 2_000;

if (!logFile) {
  console.error('usage: node scripts/smoke-server.mjs <log file for the smoke server output>');
  process.exit(2);
}

let stopping = false;
let child = null;

const record = (text) => {
  process.stdout.write(text);
  appendFileSync(logFile, text);
};

const accepts = (host) =>
  new Promise((resolve) => {
    const socket = connect({ port: PORT, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

const portInUse = async () => {
  for (const host of LOOPBACK_HOSTS) {
    if (await accepts(host)) return true;
  }
  return false;
};

const portReleased = async () => {
  const deadline = Date.now() + PORT_RELEASE_WAIT_MS;
  while (await portInUse()) {
    if (Date.now() >= deadline) return false;
    await delay(PORT_POLL_MS);
  }
  return true;
};

const runServer = () =>
  new Promise((resolve) => {
    child = spawn(`npm run dev -- --env smoke --port ${PORT} 2>&1`, { cwd: serverRoot, shell: true, stdio: ['inherit', 'pipe', 'inherit'] });
    child.stdout.on('data', (chunk) => record(chunk.toString()));
    const drained = new Promise((done) => child.once('close', done));
    child.once('exit', (code) => {
      void Promise.race([drained, delay(STREAM_DRAIN_MS)]).then(() => resolve(code ?? 1));
    });
  });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    child?.kill(signal);
  });
}

if (await portInUse()) {
  console.error(`[smoke-server] port ${PORT} is already taken (an earlier smoke server or an orphaned workerd?); stop that process first, the suite only talks to port ${PORT}`);
  process.exit(1);
}

mkdirSync(dirname(logFile), { recursive: true });
writeFileSync(logFile, '');
execFileSync(process.execPath, [join(here, 'seed.mjs')], { stdio: 'inherit' });

for (let restarts = 0; ; restarts++) {
  const code = await runServer();
  if (stopping) process.exit(0);
  if (!(await portReleased())) {
    record(`[smoke-server] wrangler dev exited with code ${code} but port ${PORT} is still taken (an orphaned workerd?); not restarting, a restart would drift to another port while the suite keeps talking to ${PORT}\n`);
    process.exit(code || 1);
  }
  if (restarts >= MAX_RESTARTS) {
    record(`[smoke-server] wrangler dev exited with code ${code} and the ${MAX_RESTARTS} restarts are used up\n`);
    process.exit(code || 1);
  }
  record(`[smoke-server] wrangler dev exited with code ${code}, restarting (${restarts + 1} of ${MAX_RESTARTS})\n`);
}
