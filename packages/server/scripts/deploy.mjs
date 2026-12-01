import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSteps } from './backup-d1-lib.mjs';
import { deployArgsViolation, deploySteps } from './release-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';
const executables = { node: process.execPath, npm: windows ? 'npm.cmd' : 'npm', npx: windows ? 'npx.cmd' : 'npx' };

const refused = deployArgsViolation(process.argv.slice(2));
if (refused) {
  console.error(refused);
  process.exit(1);
}

const result = runSteps(deploySteps(), (step) => {
  const [command, ...args] = step.command;
  console.log(`\n== deploy: ${step.name} ==`);
  const executable = executables[command] ?? command;
  return spawnSync(executable, args, { cwd: serverRoot, stdio: 'inherit', shell: windows && command !== 'node' }).status ?? 1;
});
if (result.failed === 'wrangler-deploy') console.error('wrangler deploy failed; check its output above.');
else if (result.failed) console.error(`Deploy stopped at "${result.failed}"; nothing was deployed.`);
process.exit(result.status);
