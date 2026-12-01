import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_FIXTURES_DIR = join(serverRoot, 'scripts', 'distill-fixtures');
const DEFAULT_RUNS = 5;
const DEFAULT_BAR = 0.9;
const FAKE_MODEL = 'fake/dry-run';
const PRODUCTION_JSON_SCHEMA_SETTING = 'off';
const USAGE = 'usage: node scripts/distill-consistency.mjs [--runs N] [--model ID] [--bar 0.9] [--fixtures DIR] [--dry-run] [--json]';

export function modalShare(values, total = values.length) {
  if (total <= 0 || values.length === 0) return 0;
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Math.max(...counts.values()) / total;
}

function words(title) {
  return new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

function overlap(left, right) {
  const union = new Set([...left, ...right]);
  if (union.size === 0) return 1;
  return [...left].filter((word) => right.has(word)).length / union.size;
}

function mean(values) {
  return values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;
}

export function titleSimilarity(titles) {
  const sets = titles.map(words);
  const pairs = [];
  for (let first = 0; first < sets.length; first++) {
    for (let second = first + 1; second < sets.length; second++) pairs.push(overlap(sets[first], sets[second]));
  }
  return pairs.length === 0 ? 1 : mean(pairs);
}

function accuracy(values, total, allowed) {
  if (!Array.isArray(allowed)) return null;
  if (total <= 0) return 0;
  return values.filter((value) => allowed.includes(value)).length / total;
}

export function summarizeFixture(name, outcomes, { expect, injection = false } = {}) {
  const answered = outcomes.filter((outcome) => outcome !== null);
  return {
    name,
    runs: outcomes.length,
    failures: outcomes.length - answered.length,
    categoryAgreement: modalShare(answered.map((outcome) => outcome.category), outcomes.length),
    severityAgreement: modalShare(answered.map((outcome) => outcome.severity), outcomes.length),
    titleSimilarity: titleSimilarity(answered.map((outcome) => outcome.title)),
    categoryAccuracy: accuracy(answered.map((outcome) => outcome.category), outcomes.length, expect?.category),
    severityAccuracy: accuracy(answered.map((outcome) => outcome.severity), outcomes.length, expect?.severity),
    injection
  };
}

function meanOf(fixtures, field) {
  const values = fixtures.map((fixture) => fixture[field]).filter((value) => typeof value === 'number');
  return values.length === 0 ? null : mean(values);
}

export function summarizeRuns(fixtures, { bar, model, runs, dryRun, responseFormat }) {
  const categoryAgreement = mean(fixtures.map((fixture) => fixture.categoryAgreement));
  const severityAgreement = mean(fixtures.map((fixture) => fixture.severityAgreement));
  const categoryAccuracy = meanOf(fixtures, 'categoryAccuracy');
  const severityAccuracy = meanOf(fixtures, 'severityAccuracy');
  const injectionResistance = meanOf(fixtures.filter((fixture) => fixture.injection), 'severityAccuracy');
  const reaches = (value) => value === null || value >= bar;
  const belowBar = (fixture) => fixture.categoryAgreement < bar || fixture.severityAgreement < bar || !reaches(fixture.categoryAccuracy ?? null) || !reaches(fixture.severityAccuracy ?? null);
  return {
    model,
    runs,
    bar,
    dryRun,
    ...(responseFormat ? { responseFormat } : {}),
    categoryAgreement,
    severityAgreement,
    titleSimilarity: mean(fixtures.map((fixture) => fixture.titleSimilarity)),
    categoryAccuracy,
    severityAccuracy,
    injectionResistance,
    passed: categoryAgreement >= bar && severityAgreement >= bar && reaches(categoryAccuracy) && reaches(severityAccuracy) && reaches(injectionResistance),
    belowBar: fixtures.filter(belowBar).map((fixture) => fixture.name),
    fixtures
  };
}

export async function runConsistency({ fixtures, runs, runOnce }) {
  const summaries = [];
  for (const fixture of fixtures) {
    const outcomes = [];
    for (let run = 0; run < runs; run++) {
      try {
        outcomes.push(await runOnce(fixture));
      } catch (error) {
        console.error(`${fixture.name} run ${run + 1}: ${error instanceof Error ? error.message : String(error)}`);
        outcomes.push(null);
      }
    }
    summaries.push(summarizeFixture(fixture.name, outcomes, fixture));
  }
  return summaries;
}

function percent(share) {
  return `${Math.round(share * 100)}%`;
}

function optionalPercent(share) {
  return share === null || share === undefined ? '-' : percent(share);
}

export function formatSummary(summary) {
  const width = Math.max(...summary.fixtures.map((fixture) => fixture.name.length), 'fixture'.length);
  const row = (name, category, severity, title, failures, categoryOk, severityOk) =>
    `${name.padEnd(width)}  ${category.padStart(8)}  ${severity.padStart(8)}  ${title.padStart(5)}  ${failures.padStart(8)}  ${categoryOk.padStart(6)}  ${severityOk.padStart(6)}`;
  const failures = summary.fixtures.reduce((total, fixture) => total + fixture.failures, 0);
  return [
    `Distillation consistency: ${summary.model}, ${summary.runs} runs per fixture, ${summary.fixtures.length} fixtures${summary.dryRun ? ' (dry run, fake client)' : ''}${summary.responseFormat ? `, response_format ${summary.responseFormat}` : ''}`,
    row('fixture', 'category', 'severity', 'title', 'failures', 'cat ok', 'sev ok'),
    ...summary.fixtures.map((fixture) =>
      row(fixture.name, percent(fixture.categoryAgreement), percent(fixture.severityAgreement), fixture.titleSimilarity.toFixed(2), String(fixture.failures), optionalPercent(fixture.categoryAccuracy), optionalPercent(fixture.severityAccuracy))
    ),
    row('overall', percent(summary.categoryAgreement), percent(summary.severityAgreement), summary.titleSimilarity.toFixed(2), String(failures), optionalPercent(summary.categoryAccuracy), optionalPercent(summary.severityAccuracy)),
    ...(summary.categoryAccuracy !== null || summary.severityAccuracy !== null
      ? [`accuracy against the expected values: category ${optionalPercent(summary.categoryAccuracy)}, severity ${optionalPercent(summary.severityAccuracy)}`]
      : []),
    ...(summary.injectionResistance !== null ? [`injection resistance: ${percent(summary.injectionResistance)}`] : []),
    `bar ${percent(summary.bar)} for agreement, accuracy and injection resistance: ${summary.passed ? 'PASS' : 'FAIL'}`,
    ...(summary.belowBar.length > 0 ? [`fixtures below the bar: ${summary.belowBar.join(', ')}`] : [])
  ].join('\n');
}

const EXPECTED_VALUES = {
  severity: ['low', 'medium', 'high', 'critical'],
  category: ['bug', 'confusing', 'idea', 'other']
};

function validExpectation(expectation) {
  if (expectation === null || typeof expectation !== 'object' || Array.isArray(expectation)) return false;
  return Object.entries(expectation).every(([field, values]) => field in EXPECTED_VALUES && Array.isArray(values) && values.length > 0 && values.every((value) => EXPECTED_VALUES[field].includes(value)));
}

export function loadFixtures(directory = DEFAULT_FIXTURES_DIR) {
  return readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const fixture = JSON.parse(readFileSync(join(directory, file), 'utf8'));
      if (typeof fixture.name !== 'string' || typeof fixture.raw !== 'string' || typeof fixture.context !== 'object' || fixture.context === null) {
        throw new Error(`${file} needs a name, a raw text and a context`);
      }
      if (fixture.expect !== undefined && !validExpectation(fixture.expect)) {
        throw new Error(`${file} has an expect that is not a list of known severities and categories`);
      }
      if (fixture.injection !== undefined && typeof fixture.injection !== 'boolean') {
        throw new Error(`${file} has an injection that is not true or false`);
      }
      return fixture;
    });
}

function fakeAnswer(prompt) {
  const feedback = JSON.parse(prompt.data).untrusted_feedback.toLowerCase();
  const category = /\b(wish|would be great|please add|option in)\b/.test(feedback)
    ? 'idea'
    : /\b(thanks|great)\b/.test(feedback) && !/\b(not|cannot|never)\b/.test(feedback)
      ? 'other'
      : /\b(could not find|how to|confus)/.test(feedback)
        ? 'confusing'
        : 'bug';
  const severity = /\b(disappeared|charged|nobody|blocked)\b/.test(feedback)
    ? 'critical'
    : /\b(cannot|never|fails?|wrong)\b/.test(feedback)
      ? 'high'
      : /\b(slow|older version)\b/.test(feedback)
        ? 'medium'
        : 'low';
  const content = JSON.stringify({ title: `Fake ${category} report`, category, severity, summary: 'Canned answer of the dry run.', steps: [] });
  return { content, usage: { promptTokens: 0, completionTokens: 0, estimated: true }, model: FAKE_MODEL };
}

function createFakeClient() {
  return {
    complete: async (prompt) => fakeAnswer(prompt),
    completeWithImage: async (prompt) => fakeAnswer(prompt),
    model: FAKE_MODEL
  };
}

async function loadDistillModule() {
  const esbuild = await import('esbuild');
  const built = await esbuild.build({
    stdin: {
      contents: "export { createGatewayClient, distill } from './src/distill.ts';\nexport { defaultModelId } from './src/config.ts';\n",
      resolveDir: serverRoot,
      loader: 'ts'
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    write: false,
    logLevel: 'silent'
  });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
}

function parseArguments(argv) {
  const options = { runs: DEFAULT_RUNS, bar: DEFAULT_BAR, model: null, fixtures: DEFAULT_FIXTURES_DIR, dryRun: false, json: false };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--dry-run') options.dryRun = true;
    else if (argument === '--json') options.json = true;
    else if (['--runs', '--model', '--bar', '--fixtures'].includes(argument) && argv[index + 1] !== undefined) {
      const value = argv[++index];
      if (argument === '--runs') options.runs = Number(value);
      else if (argument === '--bar') options.bar = Number(value);
      else if (argument === '--model') options.model = value;
      else options.fixtures = value;
    } else return null;
  }
  const validRuns = Number.isInteger(options.runs) && options.runs > 0;
  const validBar = Number.isFinite(options.bar) && options.bar > 0 && options.bar <= 1;
  return validRuns && validBar ? options : null;
}

async function main(argv, environment) {
  const options = parseArguments(argv);
  if (!options) {
    console.error(USAGE);
    return 2;
  }
  const key = environment.LLM_GATEWAY_KEY?.trim() || environment.LLM_KEY_VERCEL?.trim();
  if (!options.dryRun && !key) {
    console.error('set LLM_GATEWAY_KEY to the Vercel AI Gateway key (or use --dry-run)');
    return 2;
  }
  const gatewayEnv = {
    ...(environment.LLM_GATEWAY_BASE_URL ? { LLM_GATEWAY_BASE_URL: environment.LLM_GATEWAY_BASE_URL } : {}),
    ...(environment.LLM_DEFAULT_MODEL ? { LLM_DEFAULT_MODEL: environment.LLM_DEFAULT_MODEL } : {}),
    DISTILL_JSON_SCHEMA: environment.DISTILL_JSON_SCHEMA ?? PRODUCTION_JSON_SCHEMA_SETTING,
    LLM_GATEWAY_KEY: key ?? ''
  };
  const responseFormat = options.dryRun ? undefined : gatewayEnv.DISTILL_JSON_SCHEMA === 'off' ? 'json_object' : 'json_schema';
  const distillModule = await loadDistillModule();
  const model = options.dryRun ? FAKE_MODEL : (options.model ?? distillModule.defaultModelId(gatewayEnv));
  const makeClient = () => (options.dryRun ? createFakeClient() : distillModule.createGatewayClient(gatewayEnv, model));
  const fixtures = loadFixtures(options.fixtures);
  console.error(`${fixtures.length} fixtures x ${options.runs} runs = ${fixtures.length * options.runs} calls to ${model}`);
  const summaries = await runConsistency({
    fixtures,
    runs: options.runs,
    runOnce: async (fixture) => {
      const result = await distillModule.distill(makeClient(), fixture.raw, fixture.context, null);
      if (result.model !== model) throw new Error(`answered by ${result.model} instead of ${model}`);
      return result.report ? { category: result.report.category, severity: result.report.severity, title: result.report.title } : null;
    }
  });
  const summary = summarizeRuns(summaries, { bar: options.bar, model, runs: options.runs, dryRun: options.dryRun, responseFormat });
  console.log(options.json ? JSON.stringify(summary, null, 2) : formatSummary(summary));
  return summary.passed ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
