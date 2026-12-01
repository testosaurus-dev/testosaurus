const FEAT_PREFIX = 'feat:';
const FIX_PREFIX = 'fix:';
const DOCS_PREFIX = 'docs:';
const REFACTOR_PREFIX = 'refactor:';
const SKIP_PREFIXES = ['chore:', 'test:', 'ci:', 'build:'];
const LEADING_VERBS = ['add', 'fix', 'update', 'use', 'align', 'remove', 'rename', 'move', 'change', 'improve', 'document', 'record', 'wire'];

function stripLeadingVerb(text) {
  const first = text.split(' ')[0];
  if (LEADING_VERBS.includes(first.toLowerCase())) {
    const rest = text.slice(first.length).trim();
    if (rest) return rest;
  }
  return text;
}

export function inferBump(commits) {
  for (const commit of commits) {
    if ((commit.body ?? '').includes('BREAKING CHANGE:')) return 'major';
  }
  for (const commit of commits) {
    if (commit.subject.startsWith(FEAT_PREFIX)) return 'minor';
  }
  return 'patch';
}

export function parseChangelogCommits(lines) {
  const entries = [];
  for (const line of lines) {
    const subject = line.replace(/^[0-9a-f]{7,}\s+/, '');
    const lower = subject.toLowerCase();
    if (SKIP_PREFIXES.some((p) => lower.startsWith(p))) continue;
    if (lower.startsWith(FEAT_PREFIX)) {
      entries.push({ text: `Added ${stripLeadingVerb(subject.slice(FEAT_PREFIX.length).trim())}` });
    } else if (lower.startsWith(FIX_PREFIX)) {
      entries.push({ text: `Fixed ${stripLeadingVerb(subject.slice(FIX_PREFIX.length).trim())}` });
    } else if (lower.startsWith(DOCS_PREFIX)) {
      entries.push({ text: `Documented ${stripLeadingVerb(subject.slice(DOCS_PREFIX.length).trim())}` });
    } else if (lower.startsWith(REFACTOR_PREFIX)) {
      entries.push({ text: `Refactored ${stripLeadingVerb(subject.slice(REFACTOR_PREFIX.length).trim())}` });
    } else {
      entries.push({ text: subject });
    }
  }
  return entries;
}

export function releaseGateSteps() {
  return [
    { name: 'typecheck', command: ['npm', 'run', 'typecheck'] },
    { name: 'test', command: ['npm', 'test'] },
    { name: 'check-sdk-synced', command: ['node', 'packages/server/scripts/check-sdk-synced.mjs'] },
    { name: 'check-testo-synced', command: ['node', 'packages/server/scripts/check-testo-synced.mjs'] }
  ];
}

export function deploySteps() {
  return [
    { name: 'deploy-guard', command: ['node', 'scripts/check-app-config.mjs'] },
    { name: 'typecheck', command: ['npm', 'run', 'typecheck'] },
    { name: 'build-sdk', command: ['npm', 'run', 'build', '-w', 'testosaurus-sdk'] },
    { name: 'check-sdk-synced', command: ['node', 'scripts/check-sdk-synced.mjs'] },
    { name: 'check-public-integrity', command: ['node', 'scripts/check-public-integrity.mjs', '--links'] },
    { name: 'check-npm-sdk', command: ['node', 'scripts/check-npm-sdk.mjs', '--warn'] },
    { name: 'wrangler-deploy', command: ['npx', 'wrangler', 'deploy'] }
  ];
}

export function deployArgsViolation(args) {
  if (args.length === 0) return null;
  return `npm run deploy takes no arguments (got: ${args.join(' ')}). They would reach wrangler deploy after the guard and could override the crons, vars, routes or config it checked. Change wrangler.toml, commit, push and rerun \`npm run deploy\` without arguments.`;
}

function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`not a release version: ${JSON.stringify(version)}`);
  return match.slice(1).map(Number);
}

export function sdkRegistryLag(published, local) {
  const registry = parseVersion(published);
  const workspace = parseVersion(local);
  for (let index = 0; index < 3; index++) {
    if (registry[index] !== workspace[index]) return registry[index] < workspace[index];
  }
  return false;
}
