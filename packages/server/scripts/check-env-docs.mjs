import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(serverRoot, '..', '..');
const KEY = '[A-Z][A-Z0-9_]*';

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : resolve(process.argv[index + 1]);
}

const typesPath = option('--types', join(serverRoot, 'src', 'types.ts'));
const configPath = option('--config', join(serverRoot, 'src', 'config.ts'));
const wranglerPath = option('--wrangler', join(serverRoot, 'wrangler.toml'));
const docPath = option('--doc', join(repoRoot, 'docs', 'deployment.md'));

const problems = [];

function readOrReport(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    problems.push(`cannot read ${path}`);
    return '';
  }
}

function envInterfaceKeys(source) {
  const body = new RegExp('export interface Env \\{([\\s\\S]*?)\\n\\}').exec(source)?.[1] ?? '';
  return [...body.matchAll(new RegExp(`^\\s+(${KEY})\\??:`, 'gm'))].map((match) => match[1]);
}

function secretsKeys(source) {
  const aliases = [...source.matchAll(/const (\w+) = secretsOf\(/g)].map((match) => match[1]);
  const direct = [...source.matchAll(new RegExp(`secretsOf\\([^)]*\\)\\.(${KEY})`, 'g'))].map((match) => match[1]);
  const aliased = aliases.flatMap((alias) => [...source.matchAll(new RegExp(`\\b${alias}\\.(${KEY})`, 'g'))].map((match) => match[1]));
  return [...direct, ...aliased];
}

function wranglerKeys(text) {
  let config;
  try {
    config = parse(text);
  } catch (error) {
    problems.push(`${wranglerPath} is not valid TOML: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
    return [];
  }
  const names = (entries, field) => (Array.isArray(entries) ? entries : []).map((entry) => entry?.[field]).filter((value) => typeof value === 'string');
  return [
    ...Object.keys(config.vars ?? {}),
    ...names(config.d1_databases, 'binding'),
    ...names(config.r2_buckets, 'binding'),
    ...names(config.ratelimits, 'name'),
    ...names(config.queues?.producers, 'binding'),
    ...names(config.send_email, 'name'),
    ...(typeof config.assets?.binding === 'string' ? [config.assets.binding] : [])
  ];
}

function documentedKeys(text) {
  return new Set([...text.matchAll(new RegExp(`^\\|\\s*\`(${KEY})\`\\s*\\|`, 'gm'))].map((match) => match[1]));
}

const required = new Map();
function addRequired(keys, source) {
  for (const key of keys) if (!required.has(key)) required.set(key, source);
}

addRequired(envInterfaceKeys(readOrReport(typesPath)), 'a key of the Env interface in types.ts');
addRequired(secretsKeys(readOrReport(configPath)), 'a key read through secretsOf in config.ts');
addRequired(wranglerKeys(readOrReport(wranglerPath)), 'a variable or binding in wrangler.toml');
const documented = documentedKeys(readOrReport(docPath));

for (const [key, source] of required) {
  if (!documented.has(key)) problems.push(`${key} is missing from the variables table in ${docPath} (${source}).`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL: ${problem}`);
  console.error(`${problems.length} environment documentation check(s) failed. Add a table row whose first cell is the backticked key.`);
  process.exit(1);
}

console.log(`Every variable, secret and binding is documented (${required.size} keys in ${docPath}).`);
