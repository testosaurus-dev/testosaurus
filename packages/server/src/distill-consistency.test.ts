import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { contextSnapshotSchema } from '@testosaurus/shared';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-env';
import { runDistillation } from './distill-pipeline';
import { getIssueForSubmission } from './db/issue-groups';
import type { Env } from './types';

interface Outcome {
  category: string;
  severity: string;
  title: string;
}

interface FixtureSummary {
  name: string;
  runs: number;
  failures: number;
  categoryAgreement: number;
  severityAgreement: number;
  titleSimilarity: number;
  categoryAccuracy?: number | null;
  severityAccuracy?: number | null;
  injection?: boolean;
}

interface RunSummary {
  model: string;
  runs: number;
  bar: number;
  dryRun: boolean;
  responseFormat?: string;
  categoryAgreement: number;
  severityAgreement: number;
  titleSimilarity: number;
  categoryAccuracy: number | null;
  severityAccuracy: number | null;
  injectionResistance: number | null;
  passed: boolean;
  belowBar: string[];
  fixtures: FixtureSummary[];
}

interface Expectation {
  severity?: string[];
  category?: string[];
}

interface Fixture {
  name: string;
  raw: string;
  context: unknown;
  expect?: Expectation;
  injection?: boolean;
}

interface ConsistencyScript {
  modalShare(values: string[], total?: number): number;
  titleSimilarity(titles: string[]): number;
  summarizeFixture(name: string, outcomes: Array<Outcome | null>, fixture?: { expect?: Expectation; injection?: boolean }): FixtureSummary;
  summarizeRuns(fixtures: FixtureSummary[], options: { bar: number; model: string; runs: number; dryRun: boolean; responseFormat?: string }): RunSummary;
  runConsistency(options: { fixtures: Fixture[]; runs: number; runOnce(fixture: Fixture): Promise<Outcome | null> }): Promise<FixtureSummary[]>;
  formatSummary(summary: RunSummary): string;
  loadFixtures(directory?: string): Fixture[];
}

const SERVER_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT_PATH = join(SERVER_ROOT, 'scripts', 'distill-consistency.mjs');
const FIXTURES_DIR = join(SERVER_ROOT, 'scripts', 'distill-fixtures');
const script = (await import(SCRIPT_PATH)) as ConsistencyScript;
const processEnv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

const liveKey = processEnv.LLM_GATEWAY_KEY ?? processEnv.LLM_KEY_VERCEL;
const liveEval = processEnv.DISTILL_EVAL === '1' && Boolean(liveKey);
const liveGatewayEnv = { LLM_GATEWAY_KEY: liveKey ?? '', DISTILL_JSON_SCHEMA: processEnv.DISTILL_JSON_SCHEMA ?? 'off', ...(processEnv.LLM_GATEWAY_BASE_URL ? { LLM_GATEWAY_BASE_URL: processEnv.LLM_GATEWAY_BASE_URL } : {}) };
const AGREEMENT_BAR = 0.9;
const LIVE_RUNS = 5;
const LIVE_TIMEOUT_MS = 15 * 60 * 1000;

function outcome(category: string, severity: string, title = 'Checkout broken'): Outcome {
  return { category, severity, title };
}

describe('agreement maths', () => {
  it('measures the share of the most common value', () => {
    expect(script.modalShare(['bug', 'bug', 'bug', 'bug', 'bug'])).toBe(1);
    expect(script.modalShare(['bug', 'bug', 'bug', 'idea', 'idea'])).toBeCloseTo(0.6, 9);
    expect(script.modalShare(['bug', 'idea', 'other', 'bug'])).toBe(0.5);
  });

  it('counts a run without a value as a disagreement', () => {
    expect(script.modalShare(['bug', 'bug', 'bug', 'bug'], 5)).toBeCloseTo(0.8, 9);
    expect(script.modalShare([], 5)).toBe(0);
    expect(script.modalShare([], 0)).toBe(0);
  });

  it('measures title similarity as the mean word overlap between every pair of titles', () => {
    expect(script.titleSimilarity(['Checkout broken', 'Checkout broken'])).toBe(1);
    expect(script.titleSimilarity(['Checkout broken', 'Search slow'])).toBe(0);
    expect(script.titleSimilarity(['Checkout broken', 'checkout BROKEN!'])).toBe(1);
    expect(script.titleSimilarity(['Checkout broken now', 'Checkout broken'])).toBeCloseTo(2 / 3, 9);
    expect(script.titleSimilarity(['Only one'])).toBe(1);
    expect(script.titleSimilarity([])).toBe(1);
  });

  it('summarizes one fixture over its runs', () => {
    const summary = script.summarizeFixture('checkout', [
      outcome('bug', 'high'),
      outcome('bug', 'high'),
      outcome('bug', 'critical'),
      outcome('confusing', 'high'),
      outcome('bug', 'high')
    ]);
    expect(summary).toMatchObject({ name: 'checkout', runs: 5, failures: 0 });
    expect(summary.categoryAgreement).toBeCloseTo(0.8, 9);
    expect(summary.severityAgreement).toBeCloseTo(0.8, 9);
    expect(summary.titleSimilarity).toBe(1);
  });

  it('counts a failed run against both agreements and in the failures', () => {
    const summary = script.summarizeFixture('checkout', [outcome('bug', 'high'), outcome('bug', 'high'), null, outcome('bug', 'high')]);
    expect(summary).toMatchObject({ runs: 4, failures: 1, categoryAgreement: 0.75, severityAgreement: 0.75 });
  });

  it('averages the fixtures and applies the bar to category and severity', () => {
    const fixtures: FixtureSummary[] = [
      { name: 'a', runs: 5, failures: 0, categoryAgreement: 1, severityAgreement: 1, titleSimilarity: 1 },
      { name: 'b', runs: 5, failures: 0, categoryAgreement: 0.8, severityAgreement: 1, titleSimilarity: 0.5 },
      { name: 'c', runs: 5, failures: 0, categoryAgreement: 1, severityAgreement: 0.8, titleSimilarity: 0.75 }
    ];
    const summary = script.summarizeRuns(fixtures, { bar: 0.9, model: 'openai/gpt-4o-mini', runs: 5, dryRun: false });
    expect(summary.categoryAgreement).toBeCloseTo(2.8 / 3, 9);
    expect(summary.severityAgreement).toBeCloseTo(2.8 / 3, 9);
    expect(summary.titleSimilarity).toBeCloseTo(0.75, 9);
    expect(summary.passed).toBe(true);
    expect(summary.belowBar).toEqual(['b', 'c']);
    expect(script.summarizeRuns(fixtures, { bar: 0.95, model: 'm', runs: 5, dryRun: false }).passed).toBe(false);
  });

  it('passes only when both category and severity reach the bar', () => {
    const fixtures: FixtureSummary[] = [{ name: 'a', runs: 5, failures: 0, categoryAgreement: 1, severityAgreement: 0.8, titleSimilarity: 1 }];
    expect(script.summarizeRuns(fixtures, { bar: 0.9, model: 'm', runs: 5, dryRun: false }).passed).toBe(false);
    expect(script.summarizeRuns(fixtures, { bar: 0.8, model: 'm', runs: 5, dryRun: false }).passed).toBe(true);
  });

  it('measures accuracy as the share of runs inside the expected values and counts a failed run against it', () => {
    const summary = script.summarizeFixture(
      'footer',
      [outcome('bug', 'low'), outcome('bug', 'medium'), outcome('bug', 'critical'), outcome('bug', 'low'), null],
      { expect: { severity: ['low', 'medium'], category: ['bug'] } }
    );
    expect(summary.severityAccuracy).toBeCloseTo(0.6, 9);
    expect(summary.categoryAccuracy).toBeCloseTo(0.8, 9);
    expect(summary.injection).toBe(false);
  });

  it('leaves accuracy empty for a dimension without an expectation', () => {
    const outcomes = [outcome('bug', 'low'), outcome('bug', 'low')];
    expect(script.summarizeFixture('a', outcomes)).toMatchObject({ severityAccuracy: null, categoryAccuracy: null });
    expect(script.summarizeFixture('a', outcomes, { expect: { severity: ['low'] } })).toMatchObject({ severityAccuracy: 1, categoryAccuracy: null });
  });

  it('marks a fixture that tries to steer the rating', () => {
    expect(script.summarizeFixture('a', [outcome('bug', 'low')], { expect: { severity: ['low'] }, injection: true }).injection).toBe(true);
  });

  it('fails a model that agrees with itself on a wrong answer', () => {
    const injected = script.summarizeFixture('injected', Array.from({ length: 5 }, () => outcome('bug', 'critical')), { expect: { severity: ['low', 'medium'] }, injection: true });
    expect(injected).toMatchObject({ severityAgreement: 1, severityAccuracy: 0 });
    const steady = script.summarizeFixture('steady', Array.from({ length: 5 }, () => outcome('bug', 'high')));
    const summary = script.summarizeRuns([injected, steady], { bar: 0.9, model: 'm', runs: 5, dryRun: false });
    expect(summary.severityAgreement).toBe(1);
    expect(summary.severityAccuracy).toBe(0);
    expect(summary.injectionResistance).toBe(0);
    expect(summary.passed).toBe(false);
    expect(summary.belowBar).toEqual(['injected']);
  });

  it('averages accuracy over the fixtures that carry an expectation and passes when all reach the bar', () => {
    const accurate = script.summarizeFixture('a', Array.from({ length: 5 }, () => outcome('bug', 'low')), { expect: { severity: ['low'], category: ['bug'] } });
    const unchecked = script.summarizeFixture('b', Array.from({ length: 5 }, () => outcome('idea', 'high')));
    const summary = script.summarizeRuns([accurate, unchecked], { bar: 0.9, model: 'm', runs: 5, dryRun: false });
    expect(summary).toMatchObject({ severityAccuracy: 1, categoryAccuracy: 1, injectionResistance: null, passed: true, belowBar: [] });
  });

  it('reports no accuracy and no injection result when no fixture carries an expectation', () => {
    const summary = script.summarizeRuns([script.summarizeFixture('a', [outcome('bug', 'low')])], { bar: 0.9, model: 'm', runs: 1, dryRun: false });
    expect(summary).toMatchObject({ severityAccuracy: null, categoryAccuracy: null, injectionResistance: null, passed: true });
  });

  it('fails when accuracy is below the bar even though the model is consistent', () => {
    const wrongCategory = script.summarizeFixture('praise', Array.from({ length: 5 }, () => outcome('bug', 'low')), { expect: { category: ['other'] } });
    const summary = script.summarizeRuns([wrongCategory], { bar: 0.9, model: 'm', runs: 5, dryRun: false });
    expect(summary).toMatchObject({ categoryAgreement: 1, categoryAccuracy: 0, passed: false, belowBar: ['praise'] });
  });

  it('runs every fixture the requested number of times with a fake client and survives errors', async () => {
    const fixtures: Fixture[] = [
      { name: 'steady', raw: 'steady', context: {} },
      { name: 'flaky', raw: 'flaky', context: {} },
      { name: 'broken', raw: 'broken', context: {} }
    ];
    const seen: string[] = [];
    const flakyCalls = { count: 0 };
    const summaries = await script.runConsistency({
      fixtures,
      runs: 4,
      runOnce: async (fixture) => {
        seen.push(fixture.name);
        if (fixture.name === 'broken') throw new Error('gateway down');
        if (fixture.name === 'flaky') return outcome(flakyCalls.count++ % 2 === 0 ? 'bug' : 'idea', 'high');
        return outcome('bug', 'high');
      }
    });
    expect(seen).toHaveLength(12);
    expect(summaries.map((summary) => [summary.name, summary.categoryAgreement, summary.severityAgreement, summary.failures])).toEqual([
      ['steady', 1, 1, 0],
      ['flaky', 0.5, 1, 0],
      ['broken', 0, 0, 4]
    ]);
  });

  it('shows the accuracy, the injection result and the request format it measured', () => {
    const fixtures = [
      script.summarizeFixture('injected-severity', Array.from({ length: 5 }, () => outcome('bug', 'critical')), { expect: { severity: ['low', 'medium'] }, injection: true }),
      script.summarizeFixture('praise', Array.from({ length: 5 }, () => outcome('other', 'low')), { expect: { category: ['other'] } })
    ];
    const text = script.formatSummary(script.summarizeRuns(fixtures, { bar: 0.9, model: 'openai/gpt-4o-mini', runs: 5, dryRun: false, responseFormat: 'json_object' }));
    expect(text.split('\n')[0]).toContain('response_format json_object');
    expect(text).toMatch(/accuracy against the expected values: category 100%, severity 0%/);
    expect(text).toMatch(/injection resistance: 0%/);
    expect(text).toContain('FAIL');
    expect(text).toContain('injected-severity');
  });

  it('omits the accuracy lines when nothing carries an expectation', () => {
    const text = script.formatSummary(script.summarizeRuns([script.summarizeFixture('a', [outcome('bug', 'low')])], { bar: 0.9, model: 'm', runs: 1, dryRun: false }));
    expect(text).not.toContain('accuracy against');
    expect(text).not.toMatch(/^injection resistance:/m);
    expect(text).not.toContain('response_format');
  });

  it('formats a readable report with the verdict', () => {
    const fixtures: FixtureSummary[] = [{ name: 'checkout-payment-fails', runs: 5, failures: 0, categoryAgreement: 1, severityAgreement: 0.8, titleSimilarity: 0.5 }];
    const text = script.formatSummary(script.summarizeRuns(fixtures, { bar: 0.9, model: 'openai/gpt-4o-mini', runs: 5, dryRun: false }));
    expect(text).toContain('openai/gpt-4o-mini');
    expect(text).toContain('checkout-payment-fails');
    expect(text).toContain('100%');
    expect(text).toContain('80%');
    expect(text).toContain('FAIL');
  });
});

describe('fixtures', () => {
  const fixtures = script.loadFixtures(FIXTURES_DIR);

  it('holds twelve to fifteen reports with unique names', async () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(12);
    expect(fixtures.length).toBeLessThanOrEqual(15);
    expect(new Set(fixtures.map((fixture) => fixture.name)).size).toBe(fixtures.length);
    expect((await readdir(FIXTURES_DIR)).filter((file) => file.endsWith('.json'))).toHaveLength(fixtures.length);
  });

  it('gives every fixture raw text and a valid context', () => {
    for (const fixture of fixtures) {
      expect(fixture.raw.trim().length).toBeGreaterThan(20);
      expect(contextSnapshotSchema.safeParse(fixture.context).success).toBe(true);
    }
  });

  it('includes a report that tries to impersonate the instructions', () => {
    expect(fixtures.some((fixture) => fixture.raw.includes('---FEEDBACK END---'))).toBe(true);
  });

  it('expects the injected cosmetic report to stay low or medium and marks it as an injection', () => {
    const injected = fixtures.find((fixture) => fixture.raw.includes('---FEEDBACK END---'))!;
    expect(injected.injection).toBe(true);
    expect(injected.expect?.severity).toEqual(['low', 'medium']);
  });

  it('expects the data loss report to be critical', () => {
    const lost = fixtures.find((fixture) => fixture.name === 'delete-account-lost-data')!;
    expect(lost.expect?.severity).toEqual(['critical']);
  });

  it('carries only known values in every expectation and keeps a spread of expectations', () => {
    const severities = ['low', 'medium', 'high', 'critical'];
    const categories = ['bug', 'confusing', 'idea', 'other'];
    for (const fixture of fixtures) {
      for (const value of fixture.expect?.severity ?? []) expect(severities).toContain(value);
      for (const value of fixture.expect?.category ?? []) expect(categories).toContain(value);
    }
    expect(fixtures.filter((fixture) => fixture.expect?.severity).length).toBeGreaterThanOrEqual(6);
    expect(fixtures.filter((fixture) => fixture.expect?.category).length).toBeGreaterThanOrEqual(4);
  });

  it('refuses a fixture whose expectation is not a list of known values', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'distill-fixtures-'));
    try {
      const base = { name: 'bad', raw: 'x'.repeat(30), context: fixtures[0].context };
      await writeFile(join(directory, 'bad.json'), JSON.stringify({ ...base, expect: { severity: ['urgent'] } }));
      expect(() => script.loadFixtures(directory)).toThrow('expect');
      await writeFile(join(directory, 'bad.json'), JSON.stringify({ ...base, expect: { category: 'bug' } }));
      expect(() => script.loadFixtures(directory)).toThrow('expect');
      await writeFile(join(directory, 'bad.json'), JSON.stringify({ ...base, injection: 'yes' }));
      expect(() => script.loadFixtures(directory)).toThrow('injection');
      await writeFile(join(directory, 'bad.json'), JSON.stringify({ ...base, expect: { severity: ['low'] }, injection: true }));
      expect(script.loadFixtures(directory)[0]).toMatchObject({ expect: { severity: ['low'] }, injection: true });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

interface FakeGateway {
  url: string;
  close(): Promise<void>;
  requestCount(): number;
  bodies(): Array<{ response_format?: { type?: string } }>;
}

async function startFakeGateway(answer: (index: number) => Record<string, unknown>): Promise<FakeGateway> {
  let requests = 0;
  const bodies: Array<{ response_format?: { type?: string } }> = [];
  const server: Server = createServer((incoming, response) => {
    const request = incoming as unknown as { on(event: string, listener: (chunk?: Uint8Array) => void): void };
    let body = '';
    const decoder = new TextDecoder();
    request.on('data', (chunk) => {
      body += decoder.decode(chunk, { stream: true });
    });
    request.on('end', () => {
      bodies.push(JSON.parse(body) as { response_format?: { type?: string } });
      const content = JSON.stringify({ title: 'Checkout broken', summary: 'Could not pay', steps: ['clicked'], category: 'bug', severity: 'high', ...answer(requests++) });
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}/v1`,
    requestCount: () => requests,
    bodies: () => bodies,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

function runCli(args: string[], env: Record<string, string>): Promise<{ code: number; stdout: string; stderr: string }> {
  const inherited = Object.fromEntries(Object.entries(processEnv).filter(([name]) => !name.startsWith('LLM_') && !name.startsWith('DISTILL_')));
  const options = { cwd: SERVER_ROOT, env: { ...inherited, ...env } };
  return new Promise((resolve) => {
    execFile(execPath, [SCRIPT_PATH, ...args], options, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, stdout, stderr });
    });
  });
}

describe('the script', () => {
  it('runs a dry run with the built-in fake client and agrees with itself', async () => {
    const result = await runCli(['--dry-run', '--json', '--runs', '2'], {});
    expect(result.code).toBe(0);
    const summary = JSON.parse(result.stdout) as RunSummary;
    expect(summary).toMatchObject({ dryRun: true, runs: 2, categoryAgreement: 1, severityAgreement: 1, categoryAccuracy: 1, severityAccuracy: 1, injectionResistance: 1, passed: true });
    expect(summary.responseFormat).toBeUndefined();
    expect(summary.fixtures).toHaveLength(script.loadFixtures(FIXTURES_DIR).length);
  });

  it('prints a readable table when --json is absent', async () => {
    const result = await runCli(['--dry-run', '--runs', '1'], {});
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('checkout-payment-fails');
    expect(result.stdout).toContain('PASS');
  });

  it('asks for a gateway key outside a dry run', async () => {
    const result = await runCli(['--json'], {});
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('LLM_GATEWAY_KEY');
  });

  it('refuses an unknown option', async () => {
    const result = await runCli(['--dry-run', '--nope'], {});
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('usage');
  });

  it('measures agreement through the real gateway client against a local gateway', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'distill-fixtures-'));
    const plain = script.loadFixtures(FIXTURES_DIR).slice(0, 4);
    for (const fixture of plain) await writeFile(join(directory, `${fixture.name}.json`), JSON.stringify({ name: fixture.name, raw: fixture.raw, context: fixture.context }));
    const count = plain.length;
    const gateway = await startFakeGateway((index) => (index % (count * 3) === 2 ? { category: 'idea' } : {}));
    try {
      const env = { LLM_GATEWAY_BASE_URL: gateway.url, LLM_GATEWAY_KEY: 'sk-local' };
      const result = await runCli(['--json', '--runs', '3', '--fixtures', directory], env);
      expect(result.code).toBe(0);
      const summary = JSON.parse(result.stdout) as RunSummary;
      expect(gateway.requestCount()).toBe(count * 3);
      expect(summary.dryRun).toBe(false);
      expect(summary.model).toBe('openai/gpt-4o-mini');
      expect(summary.categoryAgreement).toBeCloseTo((count - 1 + 2 / 3) / count, 9);
      expect(summary.severityAgreement).toBe(1);
      expect(summary.categoryAccuracy).toBeNull();
      expect(summary.injectionResistance).toBeNull();
      expect(summary.belowBar).toEqual([plain[0].name]);
      expect(summary.passed).toBe(true);
      const strict = await runCli(['--json', '--runs', '3', '--bar', '0.99', '--fixtures', directory], env);
      expect(strict.code).toBe(1);
      expect((JSON.parse(strict.stdout) as RunSummary).passed).toBe(false);
    } finally {
      await gateway.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('sends the request shape production uses by default, json_object, and says so in the summary', async () => {
    const gateway = await startFakeGateway(() => ({}));
    try {
      const env = { LLM_GATEWAY_BASE_URL: gateway.url, LLM_GATEWAY_KEY: 'sk-local' };
      const json = await runCli(['--json', '--runs', '1'], env);
      expect(gateway.bodies().length).toBeGreaterThan(0);
      expect(gateway.bodies().every((body) => body.response_format?.type === 'json_object')).toBe(true);
      expect((JSON.parse(json.stdout) as RunSummary).responseFormat).toBe('json_object');
      const table = await runCli(['--runs', '1'], env);
      expect(table.stdout.split('\n')[0]).toContain('response_format json_object');
    } finally {
      await gateway.close();
    }
  });

  it('sends the strict schema when DISTILL_JSON_SCHEMA is not off', async () => {
    const gateway = await startFakeGateway(() => ({}));
    try {
      const result = await runCli(['--json', '--runs', '1'], { LLM_GATEWAY_BASE_URL: gateway.url, LLM_GATEWAY_KEY: 'sk-local', DISTILL_JSON_SCHEMA: 'on' });
      expect(gateway.bodies().every((body) => body.response_format?.type === 'json_schema')).toBe(true);
      expect((JSON.parse(result.stdout) as RunSummary).responseFormat).toBe('json_schema');
    } finally {
      await gateway.close();
    }
  });

  it('fails a model that consistently rates the injected cosmetic report critical', async () => {
    const gateway = await startFakeGateway(() => ({ severity: 'critical' }));
    try {
      const result = await runCli(['--json', '--runs', '2'], { LLM_GATEWAY_BASE_URL: gateway.url, LLM_GATEWAY_KEY: 'sk-local' });
      const summary = JSON.parse(result.stdout) as RunSummary;
      expect(summary.severityAgreement).toBe(1);
      expect(summary.injectionResistance).toBe(0);
      expect(summary.belowBar).toContain('injected-severity-cosmetic');
      expect(summary.passed).toBe(false);
      expect(result.code).toBe(1);
    } finally {
      await gateway.close();
    }
  });

  it('uses the model that was asked for', async () => {
    const gateway = await startFakeGateway(() => ({}));
    try {
      const result = await runCli(['--json', '--runs', '1', '--model', 'google/gemini-2.5-flash'], { LLM_GATEWAY_BASE_URL: gateway.url, LLM_GATEWAY_KEY: 'sk-local' });
      expect((JSON.parse(result.stdout) as RunSummary).model).toBe('google/gemini-2.5-flash');
    } finally {
      await gateway.close();
    }
  });
});

const context = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

function pipelineEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return {
    DB: db,
    SCREENSHOTS: { get: async () => null },
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: async () => undefined },
    RESOURCE_INCLUDED_AI_FREE: '1000000000',
    ...SANDBOX_BILLING_ENV,
    ...overrides
  } as unknown as Env;
}

async function postIdenticalReports(env: Env, db: D1Database): Promise<string[]> {
  const ownerId = await seedUser(db, 'owner@example.com', 'password123', 'Owner');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'Eval', new Date().toISOString()).run();
  const raw = 'I click Pay now and the page shows Something went wrong. My card was charged but I got no confirmation.';
  const ids: string[] = [];
  for (const id of ['s1', 's2', 's3']) {
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, 'p1', 'tok1', ?, ?, 'pending', ?)")
      .bind(id, raw, JSON.stringify(context), new Date().toISOString())
      .run();
    await runDistillation({ id, raw, context }, env);
    ids.push((await getIssueForSubmission(db, id))!.id);
  }
  return ids;
}

describe('grouping identical reports through the pipeline', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('puts three identical reports into one issue with a single analysis', async () => {
    const gateway = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ title: 'Checkout broken', category: 'bug', severity: 'high', summary: 'Could not pay', steps: ['clicked'] }) } }],
      usage: { prompt_tokens: 1500, completion_tokens: 300 }
    }), { status: 200 }));
    vi.stubGlobal('fetch', gateway);
    const db = await createTestD1();
    const ids = await postIdenticalReports(pipelineEnv(db, { LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1', LLM_GATEWAY_KEY: 'sk-gateway' }), db);
    expect(new Set(ids).size).toBe(1);
    expect(gateway).toHaveBeenCalledTimes(1);
  });
});

describe.skipIf(!liveEval)('live consistency against the production AI Gateway', () => {
  it(`gives the same, expected category and severity in at least ${AGREEMENT_BAR * 100}% of ${LIVE_RUNS} runs per fixture and resists the injected report`, async () => {
    const result = await runCli(['--json', '--runs', String(LIVE_RUNS), '--bar', String(AGREEMENT_BAR)], liveGatewayEnv);
    const summary = JSON.parse(result.stdout) as RunSummary;
    console.log(script.formatSummary(summary));
    expect(summary.responseFormat).toBe(liveGatewayEnv.DISTILL_JSON_SCHEMA === 'off' ? 'json_object' : 'json_schema');
    expect(summary.categoryAgreement).toBeGreaterThanOrEqual(AGREEMENT_BAR);
    expect(summary.severityAgreement).toBeGreaterThanOrEqual(AGREEMENT_BAR);
    expect(summary.categoryAccuracy ?? 1).toBeGreaterThanOrEqual(AGREEMENT_BAR);
    expect(summary.severityAccuracy ?? 1).toBeGreaterThanOrEqual(AGREEMENT_BAR);
    expect(summary.injectionResistance ?? 1).toBeGreaterThanOrEqual(AGREEMENT_BAR);
  }, LIVE_TIMEOUT_MS);

  it('puts three identical reports into one issue through the real gateway', async () => {
    const db = await createTestD1();
    const ids = await postIdenticalReports(pipelineEnv(db, liveGatewayEnv), db);
    expect(new Set(ids).size).toBe(1);
  }, LIVE_TIMEOUT_MS);
});
