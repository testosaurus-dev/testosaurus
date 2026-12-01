import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const script = join(serverRoot, 'scripts', 'check-env-docs.mjs');
const dirs: string[] = [];

interface RunResult {
  code: number;
  output: string;
}

function run(args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(execPath, [script, ...args], (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

const TYPES = `export interface Env {
  DB: D1Database;
  AUTH_SECRET?: string;
  FREE_THING?: string;
}

export interface Other {
  NOT_AN_ENV_KEY: string;
}
`;

const CONFIG = `type Secrets = Record<string, string | undefined>;
function secretsOf(env: Env): Secrets {
  return env as unknown as Secrets;
}
export function widgets(env: Env): string | undefined {
  return secretsOf(env).EXTRA_WIDGETS;
}
export function other(env: Env): string | undefined {
  const secrets = secretsOf(env);
  return secrets.OTHER_SECRET;
}
`;

const WRANGLER = `name = "demo"

[[d1_databases]]
binding = "DB"

[[ratelimits]]
name = "BURST_LIMITER"
namespace_id = "1"

[vars]
DEMO_VAR = "x"
`;

function row(key: string): string {
  return `| \`${key}\` | var | none | no | what it does |`;
}

async function fixture(documented: string[]): Promise<string[]> {
  const root = await mkdtemp(join(tmpdir(), 'check-env-docs-'));
  dirs.push(root);
  await writeFile(join(root, 'types.ts'), TYPES);
  await writeFile(join(root, 'config.ts'), CONFIG);
  await writeFile(join(root, 'wrangler.toml'), WRANGLER);
  await writeFile(join(root, 'deployment.md'), `# Deployment\n\n| Key | Kind | Default | Required | Purpose |\n| --- | --- | --- | --- | --- |\n${documented.map(row).join('\n')}\n`);
  return ['--types', join(root, 'types.ts'), '--config', join(root, 'config.ts'), '--wrangler', join(root, 'wrangler.toml'), '--doc', join(root, 'deployment.md')];
}

const ALL_KEYS = ['DB', 'AUTH_SECRET', 'FREE_THING', 'EXTRA_WIDGETS', 'OTHER_SECRET', 'BURST_LIMITER', 'DEMO_VAR'];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('check-env-docs', () => {
  it('passes the real deployment guide, including the keys read through secretsOf', async () => {
    const result = await run([]);
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('passes a fixture that documents every key', async () => {
    const result = await run(await fixture(ALL_KEYS));
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('ignores interfaces other than Env', async () => {
    const result = await run(await fixture(ALL_KEYS));
    expect(result.output).not.toContain('NOT_AN_ENV_KEY');
  });

  it.each(ALL_KEYS)('fails when %s is missing from the table', async (missing) => {
    const result = await run(await fixture(ALL_KEYS.filter((key) => key !== missing)));
    expect(result.code).toBe(1);
    expect(result.output).toContain(`FAIL: ${missing}`);
  });

  it('does not count a key that is only mentioned in prose', async () => {
    const args = await fixture(ALL_KEYS.filter((key) => key !== 'DEMO_VAR'));
    const doc = args[args.indexOf('--doc') + 1];
    await writeFile(doc, `Set \`DEMO_VAR\` somewhere.\n\n${ALL_KEYS.filter((key) => key !== 'DEMO_VAR').map(row).join('\n')}\n`);
    const result = await run(args);
    expect(result.code).toBe(1);
    expect(result.output).toContain('FAIL: DEMO_VAR');
  });

  it('fails when a file it is pointed at does not exist', async () => {
    const args = await fixture(ALL_KEYS);
    args[args.indexOf('--doc') + 1] = join(tmpdir(), 'check-env-docs-missing', 'deployment.md');
    const result = await run(args);
    expect(result.code).toBe(1);
    expect(result.output).toContain('FAIL');
  });
});
