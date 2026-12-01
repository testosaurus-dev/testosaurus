import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deployArgsViolation, deploySteps, inferBump, parseChangelogCommits, releaseGateSteps, sdkRegistryLag } from '../scripts/release-lib.mjs';

const serverScripts = (JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { scripts: Record<string, string> }).scripts;

describe('inferBump', () => {
  it('is major when any commit body has BREAKING CHANGE', () => {
    const commits = [
      { subject: 'feat: add widget', body: '' },
      { subject: 'feat: remove project option', body: 'BREAKING CHANGE: the project option is gone' }
    ];
    expect(inferBump(commits)).toBe('major');
  });

  it('is minor when a feat commit exists without breaking change', () => {
    expect(inferBump([{ subject: 'feat: add esm build' }])).toBe('minor');
  });

  it('is patch for fix commits', () => {
    expect(inferBump([{ subject: 'fix: stale bundle' }])).toBe('patch');
  });

  it('is patch for unknown-prefix commits', () => {
    expect(inferBump([{ subject: 'docs: update guide' }])).toBe('patch');
  });

  it('is patch for an empty range', () => {
    expect(inferBump([])).toBe('patch');
  });
});

describe('parseChangelogCommits', () => {
  it('maps feat to Added', () => {
    expect(parseChangelogCommits(['abc1234 feat: add esm build'])).toEqual([{ text: 'Added esm build' }]);
  });

  it('maps fix to Fixed', () => {
    expect(parseChangelogCommits(['abcd234 fix: stale bundle'])).toEqual([{ text: 'Fixed stale bundle' }]);
  });

  it('maps refactor to Refactored', () => {
    expect(parseChangelogCommits(['abcd235 refactor: shared esbuild watch helper'])).toEqual([
      { text: 'Refactored shared esbuild watch helper' }
    ]);
  });

  it('strips a leading verb from the subject to avoid double verbs', () => {
    expect(parseChangelogCommits(['abcd236 fix: use npm.cmd on windows'])).toEqual([{ text: 'Fixed npm.cmd on windows' }]);
    expect(parseChangelogCommits(['abcd237 docs: align run-demo description'])).toEqual([{ text: 'Documented run-demo description' }]);
  });

  it('maps a kept docs commit to Documented', () => {
    expect(parseChangelogCommits(['abcd345 docs: note deploy flow'])).toEqual([{ text: 'Documented note deploy flow' }]);
  });

  it('skips chore, test, and ci commits', () => {
    const out = parseChangelogCommits(['abcd456 chore: rebuild bundle', 'abcd567 test: add smoke spec', 'abcd678 ci: run gate']);
    expect(out).toEqual([]);
  });

  it('keeps an unknown-prefix subject verbatim', () => {
    expect(parseChangelogCommits(['abcd789 weird thing happened'])).toEqual([{ text: 'weird thing happened' }]);
  });

  it('handles a mix and preserves order', () => {
    const out = parseChangelogCommits([
      'abcd890 feat: first',
      'abcd901 chore: skip me',
      'abcd012 fix: second'
    ]);
    expect(out).toEqual([{ text: 'Added first' }, { text: 'Fixed second' }]);
  });
});

describe('releaseGateSteps', () => {
  it('runs typecheck, tests and both sync checks in that order', () => {
    expect(releaseGateSteps()).toEqual([
      { name: 'typecheck', command: ['npm', 'run', 'typecheck'] },
      { name: 'test', command: ['npm', 'test'] },
      { name: 'check-sdk-synced', command: ['node', 'packages/server/scripts/check-sdk-synced.mjs'] },
      { name: 'check-testo-synced', command: ['node', 'packages/server/scripts/check-testo-synced.mjs'] }
    ]);
  });
});

describe('sdkRegistryLag', () => {
  it('lags when the registry is behind the workspace', () => {
    expect(sdkRegistryLag('0.2.0', '0.6.0')).toBe(true);
    expect(sdkRegistryLag('0.9.0', '0.10.0')).toBe(true);
  });

  it('passes equal versions and a registry that is ahead', () => {
    expect(sdkRegistryLag('0.6.0', '0.6.0')).toBe(false);
    expect(sdkRegistryLag('0.7.0', '0.6.0')).toBe(false);
  });

  it('rejects malformed versions', () => {
    expect(() => sdkRegistryLag('latest', '0.6.0')).toThrow();
    expect(() => sdkRegistryLag('0.6', '0.6.0')).toThrow();
    expect(() => sdkRegistryLag('0.6.0', '')).toThrow();
  });
});

describe('server deploy script', () => {
  it('runs through scripts/deploy.mjs, so npm cannot append arguments to wrangler deploy', () => {
    expect(serverScripts.deploy).toBe('node scripts/deploy.mjs');
  });

  it('runs the deploy guard, typecheck, a fresh SDK build, SDK sync, the public integrity check and the npm check before wrangler deploy', () => {
    expect(deploySteps()).toEqual([
      { name: 'deploy-guard', command: ['node', 'scripts/check-app-config.mjs'] },
      { name: 'typecheck', command: ['npm', 'run', 'typecheck'] },
      { name: 'build-sdk', command: ['npm', 'run', 'build', '-w', 'testosaurus-sdk'] },
      { name: 'check-sdk-synced', command: ['node', 'scripts/check-sdk-synced.mjs'] },
      { name: 'check-public-integrity', command: ['node', 'scripts/check-public-integrity.mjs', '--links'] },
      { name: 'check-npm-sdk', command: ['node', 'scripts/check-npm-sdk.mjs', '--warn'] },
      { name: 'wrangler-deploy', command: ['npx', 'wrangler', 'deploy'] }
    ]);
  });

  it('accepts no arguments', () => {
    expect(deployArgsViolation([])).toBeNull();
  });

  it('refuses arguments that would override the checked crons, vars, routes or config', () => {
    for (const args of [['--triggers', '0 3 * * *'], ['--var', 'APP_BASE_URL:http://localhost:8787'], ['--config', 'other.toml'], ['--routes', 'example.com/*'], ['--dry-run']]) {
      expect(deployArgsViolation(args), args.join(' ')).toContain(args[0]);
    }
  });

  it('routes remote migrations through the backup sequence', () => {
    expect(serverScripts['db:backup']).toBe('node scripts/backup-d1.mjs');
    expect(serverScripts['db:migrate:remote']).toBe('node scripts/backup-d1.mjs --migrate');
    expect(serverScripts['check:built']).toBe('node scripts/check-build-fresh.mjs');
  });
});
