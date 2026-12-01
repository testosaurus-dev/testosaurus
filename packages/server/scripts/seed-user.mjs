import { execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from 'better-auth/crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const config = join(root, 'packages/server/wrangler.toml');

const users = [
  { id: 'smoke-detail', email: 'smoke-detail@testosaurus.local', name: 'Smoke Detail' },
  { id: 'smoke-replay', email: 'smoke-replay@testosaurus.local', name: 'Smoke Replay' },
  { id: 'smoke-token', email: 'smoke-token@testosaurus.local', name: 'Smoke Token' },
  { id: 'smoke-export', email: 'smoke-export@testosaurus.local', name: 'Smoke Export' },
  { id: 'smoke-gate', email: 'smoke-gate@testosaurus.local', name: 'Smoke Gate' },
  { id: 'smoke-search', email: 'smoke-search@testosaurus.local', name: 'Smoke Search' },
  { id: 'smoke-picker', email: 'smoke-picker@testosaurus.local', name: 'Smoke Picker' },
  { id: 'smoke-deeplink', email: 'smoke-deeplink@testosaurus.local', name: 'Smoke DeepLink' },
  { id: 'smoke-integration', email: 'smoke-integration@testosaurus.local', name: 'Smoke Integration' },
  { id: 'smoke-integration-csp', email: 'smoke-integration-csp@testosaurus.local', name: 'Smoke Integration CSP' },
  { id: 'smoke-theme', email: 'smoke-theme@testosaurus.local', name: 'Smoke Theme' },
  { id: 'smoke-turnstile-engage', email: 'smoke-turnstile-engage@testosaurus.local', name: 'Smoke Turnstile Engage' },
  { id: 'smoke-turnstile-real', email: 'smoke-turnstile-real@testosaurus.local', name: 'Smoke Turnstile Real' },
  { id: 'smoke-bulk', email: 'smoke-bulk@testosaurus.local', name: 'Smoke Bulk' },
  { id: 'smoke-drafts', email: 'smoke-drafts@testosaurus.local', name: 'Smoke Drafts' },
  { id: 'smoke-workspace', email: 'smoke-workspace@testosaurus.local', name: 'Smoke Workspace' },
  { id: 'smoke-navigation', email: 'smoke-navigation@testosaurus.local', name: 'Smoke Navigation' },
  { id: 'smoke-agent', email: 'smoke-agent@testosaurus.local', name: 'Smoke Agent' },
  { id: 'smoke-usage', email: 'smoke-usage@testosaurus.local', name: 'Smoke Usage', plan: 'free', balanceMicros: 5000000 },
  { id: 'smoke-usage-hard', email: 'smoke-usage-hard@testosaurus.local', name: 'Smoke Usage Hard', plan: 'free', balanceMicros: 0 },
  { id: 'smoke-team-owner', email: 'smoke-team-owner@testosaurus.local', name: 'Smoke Team Owner' },
  { id: 'smoke-operator', email: 'smoke-operator@testosaurus.local', name: 'Smoke Operator' }
];

const exec = (statements) => {
  const sqlFile = new URL(`./.seed-${crypto.randomUUID()}.sql`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  writeFileSync(sqlFile, statements.join(';\n'), 'utf8');
  try {
    execSync(`npx wrangler d1 execute DB --config "${config}" --env smoke --local --file "${sqlFile}"`, { stdio: 'inherit' });
  } finally {
    rmSync(sqlFile, { force: true });
  }
};

const passwordHash = await hashPassword('smoke-pass-1234');
const selectedUsers = new Set(process.argv.slice(2));

for (const user of users.filter((candidate) => selectedUsers.size === 0 || selectedUsers.has(candidate.id))) {
  const now = new Date().toISOString();
  const hash = passwordHash;
  const plan = user.plan ?? 'pro';
  const statements = [
    `DELETE FROM usage_periods WHERE user_id = '${user.id}'`,
    `DELETE FROM billing_topups WHERE user_id = '${user.id}'`,
    `DELETE FROM billing_audit WHERE user_id = '${user.id}'`,
    `DELETE FROM billing_state WHERE user_id = '${user.id}'`,
    `DELETE FROM app_tokens WHERE project_id IN (SELECT id FROM projects WHERE owner_id = '${user.id}')`,
    `DELETE FROM projects WHERE owner_id = '${user.id}'`,
    `DELETE FROM session WHERE userId = '${user.id}'`,
    `DELETE FROM account WHERE userId = '${user.id}'`,
    `DELETE FROM user WHERE id = '${user.id}'`,
    `INSERT INTO user (id, name, email, emailVerified, plan, createdAt, updatedAt) VALUES ('${user.id}', '${user.name}', '${user.email}', 1, '${plan}', '${now}', '${now}')`,
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt) VALUES ('${user.id}-account', '${user.email}', 'credential', '${user.id}', '${hash}', '${now}', '${now}')`
  ];
  statements.push(
    `INSERT INTO billing_state (user_id, balance_micros, plan, status, updated_at) VALUES ('${user.id}', ${user.balanceMicros ?? 0}, '${plan}', 'active', '${now}')`
  );
  exec(statements);
}
console.log('seeded smoke users');
