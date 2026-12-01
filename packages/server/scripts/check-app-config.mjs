import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deployViolations,
  formatViolations,
  lockAppliedMigrations,
  migratePreflightViolations,
  migrationHash,
  migrationLockViolations,
  pendingRemoteMigrations,
  remoteMigrationViolations
} from './deploy-guard-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(serverRoot, '..', '..');
const migrationsDir = join(serverRoot, 'migrations');
const lockPath = join(serverRoot, 'migrations.lock.json');
const wranglerPath = join(serverRoot, 'wrangler.toml');
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const lockMode = process.argv.includes('--lock');
const preflightMode = process.argv.includes('--preflight');

function capture(command, args, cwd, stderr = 'pipe') {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', stderr], shell: process.platform === 'win32' });
  } catch {
    return null;
  }
}

function readMigrations() {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sha256: migrationHash(readFileSync(join(migrationsDir, name), 'utf8')) }));
}

function readLock() {
  try {
    return JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch {
    return null;
  }
}

function remoteMigrationList() {
  return capture(NPX, ['wrangler', 'd1', 'migrations', 'list', 'DB', '--remote'], serverRoot, 'inherit');
}

function remoteSecretList() {
  return capture(NPX, ['wrangler', 'secret', 'list', '--format', 'json'], serverRoot, 'inherit');
}

function block(heading, violations) {
  console.error(`${heading}\n\n${formatViolations(violations)}\n`);
  process.exit(1);
}

const missingLock = {
  problem: 'packages/server/migrations.lock.json is missing or is not valid JSON.',
  remedy: 'Restore it with `git checkout origin/master -- packages/server/migrations.lock.json`.'
};

if (lockMode) {
  const lock = readLock();
  if (lock === null) block('Lock refused.', [missingLock]);
  const files = readMigrations();
  const local = migrationLockViolations(files, lock);
  if (local.length > 0) block('Lock refused: the migrations folder breaks the frozen-migration rule.', local);
  const output = remoteMigrationList();
  const pending = output === null ? null : pendingRemoteMigrations(output);
  if (pending === null) block('Lock refused: the production migration state is unknown.', remoteMigrationViolations(output));
  const next = lockAppliedMigrations(files, lock, pending);
  const added = Object.keys(next).filter((name) => !Object.hasOwn(lock, name));
  if (added.length > 0) {
    writeFileSync(lockPath, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`Locked ${added.join(', ')} in packages/server/migrations.lock.json. Commit and push it before deploying.`);
  } else {
    console.log('packages/server/migrations.lock.json already lists every migration applied in production.');
  }
  if (pending.length > 0) {
    console.error(`Still pending in production: ${pending.join(', ')}. Commit and push migrations.lock.json, then rerun \`npm run db:migrate:remote\`.`);
    process.exit(1);
  }
  process.exit(0);
}

function gitStatus(includeIgnoredAssets) {
  const status = capture('git', ['status', '--porcelain'], repoRoot);
  if (status === null || !includeIgnoredAssets) return status;
  const assets = capture('git', ['status', '--porcelain', '--ignored', '--', 'packages/server/public'], repoRoot);
  if (assets === null) return null;
  const ignored = assets.split(/\r?\n/).filter((line) => line.startsWith('!! '));
  return [status.trimEnd(), ...ignored].filter(Boolean).join('\n');
}

function gitState(includeIgnoredAssets) {
  const status = gitStatus(includeIgnoredAssets);
  const head = capture('git', ['rev-parse', 'HEAD'], repoRoot)?.trim() ?? null;
  const fetched = capture('git', ['fetch', '--quiet', 'origin', 'master'], repoRoot) !== null;
  const originHead = fetched ? capture('git', ['rev-parse', 'refs/remotes/origin/master'], repoRoot)?.trim() ?? null : null;
  return { status, head, originHead };
}

function plural(count) {
  return `${count} problem${count === 1 ? '' : 's'}`;
}

if (preflightMode) {
  const lock = readLock();
  const violations = [
    ...(lock === null ? [missingLock] : []),
    ...migratePreflightViolations({ ...gitState(false), files: lock === null ? [] : readMigrations(), lock: lock ?? {} })
  ];
  if (violations.length > 0) {
    block(`db:migrate:remote refused (${plural(violations.length)}); nothing was backed up or applied to production. There is no override; fix each one and rerun.`, violations);
  }
  console.log('Migration preflight passed: clean tree at origin/master, applied migrations unchanged, new migrations numbered after the lock.');
  process.exit(0);
}

const { status, head, originHead } = gitState(true);
const lock = readLock();
const violations = [
  ...(lock === null ? [missingLock] : []),
  ...deployViolations({
    status,
    head,
    originHead,
    files: lock === null ? [] : readMigrations(),
    lock: lock ?? {},
    remoteList: remoteMigrationList(),
    secretList: remoteSecretList(),
    wranglerToml: readFileSync(wranglerPath, 'utf8')
  })
];

if (violations.length > 0) {
  block(`Deploy blocked (${plural(violations.length)}). There is no override; fix each one and rerun.`, violations);
}

console.log(`Deploy guard passed: clean tree at origin/master ${head}, every migration applied and locked, required secrets set, smoke env isolated, crons and APP_BASE_URL set.`);
