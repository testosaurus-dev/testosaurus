import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inferBump, releaseGateSteps, sdkRegistryLag } from './release-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(serverRoot, '..', '..');
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));
const dryRun = flags.has('--dry-run');
const flagBump = flags.has('--major') ? 'major' : flags.has('--minor') ? 'minor' : flags.has('--patch') ? 'patch' : null;

function run(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', ...opts });
}

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runNpm(args) {
  execFileSync(NPM, args, { cwd: repoRoot, stdio: 'inherit', shell: process.platform === 'win32' });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function runGate() {
  for (const step of releaseGateSteps()) {
    const [command, ...args] = step.command;
    console.log(`Release gate: ${step.name}`);
    try {
      execFileSync(command === 'npm' ? NPM : command === 'node' ? process.execPath : command, args, { cwd: repoRoot, stdio: 'inherit', shell: process.platform === 'win32' && command === 'npm' });
    } catch {
      fail(`release gate failed at ${step.name}; nothing was committed or tagged. Fix it, discard the uncommitted version bump with \`git restore .\`, and rerun.`);
    }
  }
}

function npmPublishStep(version) {
  const publish = 'npm pack --dry-run -w testosaurus-sdk (check dist/testosaurus.esm.js, index.d.ts and README.md), then npm publish -w testosaurus-sdk';
  try {
    const published = execFileSync(NPM, ['view', 'testosaurus-sdk', 'version'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }).trim();
    return sdkRegistryLag(published, version) ? `npm testosaurus-sdk is ${published}. The owner publishes v${version} before deploying: ${publish}` : null;
  } catch {
    return `Could not read testosaurus-sdk from npm. If it is behind v${version}, the owner publishes it before deploying: ${publish}`;
  }
}

let lastTag;
try {
  lastTag = run(['describe', '--tags', '--abbrev=0']).trim();
} catch {
  fail('tag the baseline first: git tag v0.1.0');
}

const dirty = run(['status', '--porcelain']).trim();
if (dirty) {
  fail('working tree not clean; commit or stash first');
}

const subjects = run(['log', '--oneline', `${lastTag}..HEAD`]).trim().split('\n').filter(Boolean);
const bodyParts = run(['log', '--format=%b%x00%x1e', `${lastTag}..HEAD`]).trim().split('\x1e');
bodyParts.pop();
const bodyList = bodyParts.map((s) => s.replace(/\x00$/, ''));
const commits = subjects.map((line, i) => {
  const subject = line.replace(/^[0-9a-f]{7,}\s+/, '');
  const body = bodyList[i] ?? '';
  return { subject, body };
});

const bump = flagBump ?? inferBump(commits);
const [major, minor, patch] = (await readFile(join(repoRoot, 'package.json'), 'utf8')).match(/"version": "(\d+)\.(\d+)\.(\d+)"/).slice(1).map(Number);
const next = bump === 'major' ? `${major + 1}.0.0` : bump === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
const date = new Date().toISOString().slice(0, 10);

const UNRELEASED_HEADING = /<h2(?: id="unreleased")?>Unreleased(?:<a class="heading-link"[^>]*>[\s\S]*?<\/a>)?<\/h2>\s*/;
const UNRELEASED_PATTERN = new RegExp(`${UNRELEASED_HEADING.source}<ul>[\\s\\S]*?<\\/ul>`);
const changelogPath = join(serverRoot, 'public', 'docs', 'changelog.html');
const unreleasedSection = (await readFile(changelogPath, 'utf8')).match(UNRELEASED_PATTERN);
if (!unreleasedSection) {
  fail('no <h2>Unreleased</h2> section in changelog.html — write the public release notes first');
}
const notesHtml = `<h2>${date} · v${next}</h2>\n${unreleasedSection[0].replace(UNRELEASED_HEADING, '')}`;
const noteCount = (notesHtml.match(/<li>/g) ?? []).length;
if (noteCount === 0) fail('the Unreleased section has no notes');

console.log(`Release v${next} (${bump})`);
console.log(`Changelog notes: ${noteCount} curated entries from the Unreleased section`);
console.log(`Commit message: chore: release v${next}`);
console.log(`Tag: v${next}`);
console.log(`Gate after the build: ${releaseGateSteps().map((step) => step.command.join(' ')).join(' && ')}`);
if (dryRun) {
  console.log('DRY RUN — no files or git were modified.');
  process.exit(0);
}

try {
  for (const pkgPath of ['package.json', 'packages/sdk/package.json', 'packages/server/package.json', 'packages/shared/package.json']) {
    const abs = join(repoRoot, pkgPath);
    const content = await readFile(abs, 'utf8');
    await writeFile(abs, content.replace(/"version": "\d+\.\d+\.\d+"/, `"version": "${next}"`));
  }

  runNpm(['install', '--package-lock-only', '--ignore-scripts']);
  runNpm(['run', 'build']);
  runGate();

  const html = await readFile(changelogPath, 'utf8');
  const marker = '<h1>Changelog</h1>';
  if (!html.includes(marker)) fail('changelog.html does not contain <h1>Changelog</h1>');
  if (!UNRELEASED_PATTERN.test(html)) fail('the Unreleased section disappeared while releasing');
  await writeFile(changelogPath, html.replace(UNRELEASED_PATTERN, '').replace(marker, `${marker}\n${notesHtml}`));

  run(['add', '-A'], { cwd: repoRoot });
  run(['commit', '-m', `chore: release v${next}`], { cwd: repoRoot, stdio: 'inherit' });
  run(['tag', `v${next}`], { cwd: repoRoot });
} catch (err) {
  fail(`release step failed: ${err.message}`);
}

console.log(`Release v${next} committed and tagged.`);
const publishStep = npmPublishStep(next);
if (publishStep) console.log(publishStep);
console.log('Push master and the tag (git push origin master --follow-tags), then deploy with: cd packages/server && npm run deploy');
