import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BACKUP_BUCKET,
  backupArtifactName,
  backupLogEntry,
  exportCommand,
  migrateRemoteSteps,
  parseBookmark,
  redactExportOutput,
  runSteps,
  timeTravelInfoCommand,
  uploadCommand,
  verifyCommand,
  wranglerEnv
} from './backup-d1-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = realpathSync(resolve(serverRoot, '..', '..'));
const windows = process.platform === 'win32';
const NPX = windows ? 'npx.cmd' : 'npx';

if (process.argv.includes('--migrate')) {
  const result = runSteps(migrateRemoteSteps(), (step) => {
    console.log(`\n== db:migrate:remote: ${step.name} ==`);
    const [command, ...args] = step.command;
    const executable = command === 'node' ? process.execPath : command === 'npx' ? NPX : command;
    return spawnSync(executable, args, { cwd: serverRoot, stdio: 'inherit', shell: windows && executable === NPX }).status ?? 1;
  });
  if (result.failed === 'preflight') console.error('db:migrate:remote stopped before the backup: nothing was applied to production.');
  else if (result.failed === 'backup') console.error('db:migrate:remote stopped: the backup failed, so nothing was applied to production.');
  else if (result.failed) console.error(`db:migrate:remote stopped at "${result.failed}"; later steps did not run.`);
  process.exit(result.status);
}

function wrangler(args, capture) {
  return execFileSync(NPX, args, {
    cwd: serverRoot,
    env: wranglerEnv(process.env),
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
    maxBuffer: 1024 * 1024 * 1024,
    shell: windows
  });
}

function wranglerExport(args) {
  const result = spawnSync(NPX, args, {
    cwd: serverRoot,
    env: wranglerEnv(process.env),
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: windows
  });
  process.stdout.write(redactExportOutput(result.stdout ?? ''));
  process.stderr.write(redactExportOutput(result.stderr ?? ''));
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`wrangler d1 export exited with ${result.status ?? result.signal}`);
}

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

const backupDir = join(homedir(), 'testosaurus-backups');
mkdirSync(backupDir, { recursive: true, mode: 0o700 });
chmodSync(backupDir, 0o700);
const realBackupDir = realpathSync(backupDir);
const logPath = join(realBackupDir, 'backups.jsonl');

let exportPath = null;
try {
  const gitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  const bookmark = parseBookmark(wrangler(timeTravelInfoCommand(), true).toString('utf8'));
  console.log(`Time Travel bookmark: ${bookmark}`);
  const name = backupArtifactName(new Date(), bookmark);
  const target = join(realBackupDir, name);
  const command = exportCommand(target, repoRoot);
  exportPath = target;
  writeFileSync(exportPath, '', { mode: 0o600 });
  wranglerExport(command);
  chmodSync(exportPath, 0o600);
  if (statSync(exportPath).size === 0) throw new Error(`the export ${exportPath} is empty`);
  const localHash = sha256(readFileSync(exportPath));
  wrangler(uploadCommand(name, exportPath), false);
  const uploadedHash = sha256(wrangler(verifyCommand(name), true));
  if (uploadedHash !== localHash) throw new Error(`the uploaded ${BACKUP_BUCKET}/${name} does not match the export (sha256 ${uploadedHash} != ${localHash})`);
  rmSync(exportPath, { force: true });
  exportPath = null;
  const time = new Date().toISOString();
  appendFileSync(logPath, backupLogEntry({ bookmark, object: `${BACKUP_BUCKET}/${name}`, gitSha, time }), { mode: 0o600 });
  console.log(`Backup stored: ${BACKUP_BUCKET}/${name} (sha256 ${localHash}, git ${gitSha}).`);
  console.log(`Logged to ${logPath}. Point-in-time restore: npx wrangler d1 time-travel restore testosaurus --bookmark=${bookmark} (see docs/deployment.md first).`);
} catch (err) {
  console.error(`Backup failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
} finally {
  if (exportPath) rmSync(exportPath, { force: true });
}
