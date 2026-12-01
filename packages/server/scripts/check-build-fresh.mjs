import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(serverRoot, '..', '..');

let status;
try {
  status = execFileSync('git', ['status', '--porcelain', '--', 'packages/server/public'], { cwd: repoRoot, encoding: 'utf8' });
} catch (err) {
  console.error(`FAIL: git status failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

if (status.trim() !== '') {
  console.error(
    'FAIL: packages/server/public differs from the committed generated outputs after `npm run build`:\n' +
    status.trimEnd() + '\n' +
    'Commit the regenerated files from this build. Resolve conflicts in generated files by rebuilding, never by hand-merging.'
  );
  process.exit(1);
}

console.log('packages/server/public matches the committed generated outputs.');
