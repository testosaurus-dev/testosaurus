import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sdkTarballPaths, sdkTarballProblems } from './sdk-tarball-lib.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const report = execFileSync(NPM, ['pack', '--dry-run', '--json', '-w', 'testosaurus-sdk'], {
  cwd: repoRoot,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
  shell: process.platform === 'win32'
});
const paths = sdkTarballPaths(JSON.parse(report));
const problems = sdkTarballProblems(paths);

if (problems.length > 0) {
  console.error(`FAIL: the testosaurus-sdk tarball is not what the build should publish. Run \`npm run build\` first.\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}

console.log(`testosaurus-sdk tarball holds the expected ${paths.length} files.`);
