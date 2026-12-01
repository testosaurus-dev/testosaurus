import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONNECT_FUNNEL_QUERY, buildConnectFunnel, excludedByPrefix, formatConnectFunnel, parseExcludePrefixes, parseTimestamp } from './scoreboard-lib.mjs';

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXCLUDE_PATH = join(homedir(), '.config', 'testosaurus', 'scoreboard-exclude');
const DAY = 86_400_000;

const QUERIES = {
  tables: "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('issue_fixes', 'coding_runs', 'account_access')",
  users: "SELECT u.id, u.email, u.createdAt, u.plan, a.kind AS access_kind, a.expires_at AS access_expires FROM user u LEFT JOIN account_access a ON a.owner_id = u.id",
  signups: "SELECT user_id, json_extract(meta_json, '$.source') AS source, json_extract(meta_json, '$.invite') AS invite, created_at FROM activation_events WHERE event = 'signup'",
  milestones: "SELECT user_id, event, MIN(created_at) AS first_at FROM activation_events WHERE event IN ('project_created', 'token_minted', 'first_submit', 'first_distill', 'first_resolve', 'mcp_key_created') GROUP BY user_id, event",
  projects: "SELECT id, owner_id, name, created_at, domains, archived FROM projects",
  reportsByProjectDay: "SELECT project, substr(created_at, 1, 10) AS day, COUNT(*) AS reports, SUM(CASE WHEN json_extract(context, '$.url') LIKE 'http://localhost%' OR json_extract(context, '$.url') LIKE 'http://127.%' THEN 1 ELSE 0 END) AS local_reports FROM submissions GROUP BY project, substr(created_at, 1, 10)",
  keys: "SELECT id, owner_id, created_at, revoked_at, last_used_at, readonly FROM management_keys",
  keyWrites: "SELECT k.owner_id, a.action, COUNT(*) AS n, MAX(a.created_at) AS last_at FROM management_audit a JOIN management_keys k ON k.id = a.key_id GROUP BY k.owner_id, a.action",
  codingRuns: "SELECT owner_id, status, COUNT(*) AS n, SUM(spent_micros) AS spent_micros, SUM(CASE WHEN pull_request_url IS NOT NULL THEN 1 ELSE 0 END) AS prs FROM coding_runs GROUP BY owner_id, status",
  issueFixes: "SELECT owner_id, state, COUNT(*) AS n, MAX(created_at) AS last_at FROM issue_fixes GROUP BY owner_id, state",
  billing: "SELECT plan, COUNT(*) AS n FROM billing_state GROUP BY plan",
  topups: "SELECT COUNT(*) AS n, COALESCE(SUM(micros), 0) AS micros FROM billing_topups",
  connectFunnel: CONNECT_FUNNEL_QUERY
};

function assertReadOnly(sql) {
  const normalized = sql.trim().toUpperCase();
  if (!normalized.startsWith('SELECT ') || sql.includes(';')) throw new Error(`refusing non-SELECT query: ${sql.slice(0, 60)}`);
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|PRAGMA|ATTACH|VACUUM)\b/.test(normalized)) throw new Error(`refusing query with a write keyword: ${sql.slice(0, 60)}`);
}

function run(sql) {
  assertReadOnly(sql);
  const env = { ...process.env };
  delete env.CLOUDFLARE_API_TOKEN;
  const result = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--json', '--config', 'wrangler.toml', '--command', sql], { cwd: serverDir, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`wrangler failed: ${(result.stderr || result.stdout).slice(-400)}`);
  const parsed = JSON.parse(result.stdout);
  return parsed[0]?.results ?? [];
}

function readExcludePrefixes() {
  try {
    return parseExcludePrefixes(readFileSync(EXCLUDE_PATH, 'utf8'));
  } catch {
    return [];
  }
}

function mask(email) {
  const [local, domain] = String(email).split('@');
  return `${local.slice(0, 2)}…@${domain ?? '?'}`;
}

const args = new Set(process.argv.slice(2));
const now = Date.now();
const weekAgo = now - 7 * DAY;
const excludedPrefixes = readExcludePrefixes();
if (excludedPrefixes.length === 0) {
  console.error(`Scoreboard refused: ${EXCLUDE_PATH} is missing or lists no email prefixes. Create it with one prefix per line (your own test accounts), then rerun.`);
  process.exit(1);
}
const tables = new Set(run(QUERIES.tables).map((row) => row.name));
const users = run(QUERIES.users);
const internal = new Set(users.filter((user) => user.access_kind === 'internal').map((user) => user.id));
const excluded = new Set((process.env.SCOREBOARD_EXCLUDE_EMAILS ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean));
const external = users.filter((user) => !internal.has(user.id) && !excluded.has(String(user.email).toLowerCase()) && !excludedByPrefix(user.email, excludedPrefixes));
const externalIds = new Set(external.map((user) => user.id));

const signups = run(QUERIES.signups).filter((row) => externalIds.has(row.user_id));
const sources = {};
for (const row of signups) sources[row.source ?? 'direct'] = (sources[row.source ?? 'direct'] ?? 0) + 1;

const milestones = {};
for (const row of run(QUERIES.milestones)) {
  if (!externalIds.has(row.user_id)) continue;
  milestones[row.event] = (milestones[row.event] ?? 0) + 1;
}

const projects = run(QUERIES.projects).filter((project) => externalIds.has(project.owner_id) && !project.archived);
const projectIds = new Set(projects.map((project) => project.id));
const perProject = new Map(projects.map((project) => [project.id, { project, days: [] }]));
for (const row of run(QUERIES.reportsByProjectDay)) {
  if (!projectIds.has(row.project)) continue;
  perProject.get(row.project).days.push(row);
}

const projectRows = [];
let installs = 0;
let activated = 0;
for (const { project, days } of perProject.values()) {
  const publicDays = days.filter((day) => day.reports > day.local_reports).sort((a, b) => a.day.localeCompare(b.day));
  const installDay = publicDays[0]?.day ?? null;
  const installMs = installDay ? Date.parse(`${installDay}T00:00:00Z`) : null;
  const window = installMs === null ? [] : days.filter((day) => {
    const dayMs = Date.parse(`${day.day}T00:00:00Z`);
    return dayMs > installMs && dayMs <= installMs + 14 * DAY;
  });
  const windowReports = window.reduce((sum, day) => sum + day.reports - day.local_reports, 0);
  const lastWeek = days.filter((day) => Date.parse(`${day.day}T00:00:00Z`) >= weekAgo).reduce((sum, day) => sum + day.reports, 0);
  const total = days.reduce((sum, day) => sum + day.reports, 0);
  if (installDay) installs += 1;
  if (windowReports >= 3) activated += 1;
  const owner = external.find((user) => user.id === project.owner_id);
  projectRows.push({ owner: mask(owner?.email ?? '?'), project: project.name, created: String(project.created_at).slice(0, 10), installDay, reportsTotal: total, reportsLast7d: lastWeek, reportsInActivationWindow: windowReports, activated: windowReports >= 3 });
}

const keys = run(QUERIES.keys).filter((key) => externalIds.has(key.owner_id));
const keyWrites = run(QUERIES.keyWrites).filter((row) => externalIds.has(row.owner_id));
const codingRuns = tables.has('coding_runs') ? run(QUERIES.codingRuns).filter((row) => externalIds.has(row.owner_id)) : [];
const fixes = tables.has('issue_fixes') ? run(QUERIES.issueFixes).filter((row) => externalIds.has(row.owner_id)) : null;

const connect = buildConnectFunnel(run(QUERIES.connectFunnel), externalIds, now);

const report = {
  generatedAt: new Date(now).toISOString(),
  accounts: { total: users.length, internal: internal.size, ownerTestAccounts: users.length - internal.size - external.length, external: external.length, externalNewLast7d: external.filter((user) => (parseTimestamp(user.createdAt) ?? 0) >= weekAgo).length, betaAccess: external.filter((user) => user.access_kind === 'beta').length },
  signupSources: sources,
  milestones,
  connect,
  installs,
  activated,
  projects: projectRows.sort((a, b) => b.reportsLast7d - a.reportsLast7d),
  mcp: { keys: keys.length, activeKeys: keys.filter((key) => !key.revoked_at).length, usedLast7d: keys.filter((key) => (parseTimestamp(key.last_used_at) ?? 0) >= weekAgo).length, writes: keyWrites.reduce((acc, row) => ({ ...acc, [row.action]: (acc[row.action] ?? 0) + row.n }), {}) },
  recordedFixes: fixes === null ? 'issue_fixes table not deployed yet' : fixes.reduce((acc, row) => ({ ...acc, [row.state]: (acc[row.state] ?? 0) + row.n }), {}),
  codingRuns: codingRuns.reduce((acc, row) => ({ ...acc, [row.status]: { runs: (acc[row.status]?.runs ?? 0) + row.n, prs: (acc[row.status]?.prs ?? 0) + row.prs, spentEur: Number((((acc[row.status]?.spentEur ?? 0) * 1e6 + (row.spent_micros ?? 0)) / 1e6).toFixed(2)) } }), {}),
  billing: { plans: run(QUERIES.billing), topups: run(QUERIES.topups)[0] ?? null }
};

if (args.has('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Testosaurus scoreboard ${report.generatedAt}`);
  console.log(`Accounts: ${report.accounts.external} external (${report.accounts.externalNewLast7d} new in 7 days, ${report.accounts.betaAccess} on beta access), ${report.accounts.internal} internal`);
  console.log(`Sign-up sources: ${JSON.stringify(report.signupSources)}`);
  console.log(`Milestones (external accounts): ${JSON.stringify(report.milestones)}`);
  console.log(formatConnectFunnel(report.connect));
  console.log(`Installs: ${report.installs}  Activated: ${report.activated}`);
  for (const row of report.projects) console.log(`  ${row.owner} ${row.project}: install ${row.installDay ?? '-'}, ${row.reportsTotal} reports (${row.reportsLast7d} in 7 days, ${row.reportsInActivationWindow} in activation window)${row.activated ? ' ACTIVATED' : ''}`);
  console.log(`MCP: ${report.mcp.activeKeys} active keys, ${report.mcp.usedLast7d} used in 7 days, writes ${JSON.stringify(report.mcp.writes)}`);
  console.log(`Recorded fixes: ${JSON.stringify(report.recordedFixes)}`);
  console.log(`Coding runs: ${JSON.stringify(report.codingRuns)}`);
  console.log(`Billing: ${JSON.stringify(report.billing)}`);
}
