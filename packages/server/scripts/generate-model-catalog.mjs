import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingRequiredModels, parseModelIdList, priceChanges, selectCatalogEntries } from './model-catalog-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const sharedSrc = join(here, '..', '..', 'shared', 'src');
const outPath = join(sharedSrc, 'model-catalog.generated.json');
const gateway = process.env.LLM_GATEWAY_BASE_URL ?? 'https://ai-gateway.vercel.sh/v1';
const eurRate = Number(process.env.EUR_RATE ?? '0.92');
const usage = 'usage: node scripts/generate-model-catalog.mjs [--in-use <file>] [--baseline <file>] [--dry-run]';

if (!Number.isFinite(eurRate) || eurRate <= 0) {
  console.error(`EUR_RATE must be a positive number, got "${process.env.EUR_RATE}"`);
  process.exit(1);
}

function parseArguments(argv) {
  const options = { dryRun: false, inUsePath: null, baselinePath: outPath };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--dry-run') options.dryRun = true;
    else if ((argument === '--in-use' || argument === '--baseline') && argv[index + 1] !== undefined) {
      const value = argv[++index];
      if (argument === '--in-use') options.inUsePath = value;
      else options.baselinePath = value;
    } else return null;
  }
  return options;
}

const options = parseArguments(process.argv.slice(2));
if (!options) {
  console.error(usage);
  process.exit(1);
}
const { dryRun, inUsePath, baselinePath } = options;

function defaultModelId() {
  const source = readFileSync(join(sharedSrc, 'model-catalog.ts'), 'utf8');
  const match = /DEFAULT_MODEL_ID\s*=\s*'([^']+)'/.exec(source);
  if (!match) throw new Error('DEFAULT_MODEL_ID not found in packages/shared/src/model-catalog.ts');
  return match[1];
}

function formatPrice(prices) {
  return `in ${prices.inMicrosPerTok.toFixed(4)} / out ${prices.outMicrosPerTok.toFixed(4)} micro EUR per token`;
}

const defaultModel = defaultModelId();
const inUse = inUsePath ? parseModelIdList(readFileSync(inUsePath, 'utf8')) : [];
if (!inUsePath) {
  console.warn('warning: no --in-use list given; only the default model is protected from removal');
}
const protectedIds = [...new Set([defaultModel, ...inUse])];

const res = await fetch(`${gateway.replace(/\/+$/, '')}/models`);
if (!res.ok) {
  console.error(`gateway responded ${res.status}`);
  process.exit(1);
}
const data = await res.json();
const models = Array.isArray(data?.data) ? data.data : [];
const entries = selectCatalogEntries(models, { eurRate });

const missing = missingRequiredModels(entries, protectedIds);
if (missing.length > 0) {
  console.error(`refusing to write: the new catalog drops ${missing.length} model(s) that are the default or in use:`);
  for (const id of missing) console.error(`  ${id}`);
  process.exit(1);
}
const defaultEntry = entries.find((entry) => entry.id === defaultModel);
if (!defaultEntry.structuredOutput) {
  console.error(`refusing to write: the default model ${defaultModel} is not tagged structured-output`);
  process.exit(1);
}

function readBaseline() {
  try {
    const parsed = JSON.parse(readFileSync(baselinePath, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('not a JSON array of catalog entries');
    return parsed;
  } catch (error) {
    console.error(`cannot use baseline ${baselinePath}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

const previous = readBaseline();
const previousIds = new Set(previous.map((entry) => entry.id));
const nextIds = new Set(entries.map((entry) => entry.id));
const dropped = previous.filter((entry) => !nextIds.has(entry.id));
const added = entries.filter((entry) => !previousIds.has(entry.id));
console.log(`baseline: ${baselinePath}`);
console.log(`catalog: ${previous.length} -> ${entries.length} models (${added.length} added, ${dropped.length} dropped)`);
if (dropped.length > 0) console.log(`dropped: ${dropped.map((entry) => entry.id).join(', ')}`);

const changes = priceChanges(previous, entries, protectedIds);
if (changes.length === 0) {
  console.log('price changes for models in use: none');
} else {
  console.log('price changes for models in use (these change billing):');
  for (const change of changes) {
    console.log(`  ${change.id}: ${formatPrice(change.before)} -> ${formatPrice(change.after)}`);
  }
}

if (dryRun) {
  console.log('dry run: nothing written');
} else {
  writeFileSync(outPath, `${JSON.stringify(entries, null, 2)}\n`);
  console.log(`wrote ${entries.length} models to ${outPath}`);
}
