import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import {
  appBaseUrlViolations,
  cronViolations,
  deployViolations,
  gitStateViolations,
  lockAppliedMigrations,
  migratePreflightViolations,
  migrationHash,
  migrationLockViolations,
  operatorSecretViolations,
  pendingRemoteMigrations,
  remoteMigrationViolations,
  requiredSecretViolations,
  smokeEnvViolations,
  type GuardViolation,
  type MigrationFile,
  type MigrationLock
} from '../scripts/deploy-guard-lib.mjs';

const APPLIED_IN_PRODUCTION = [
  '0000_baseline.sql',
  '0050_credit_funding.sql',
  '0051_coding_runs.sql',
  '0052_coding_revisions.sql',
  '0053_issue_groups.sql',
  '0054_account_access.sql',
  '0055_coding_funding.sql',
  '0056_promotional_funding.sql',
  '0057_offers_referrals.sql',
  '0058_paid_offers.sql',
  '0059_issue_developer_guidance.sql',
  '0060_accounting.sql',
  '0061_manual_refund_approvals.sql',
  '0062_cron_job_runs.sql',
  '0063_email_sends.sql'
];

const PRODUCTION_DB_ID = '2ff8d367-fbfd-461e-82bd-fffcdb009572';
const HEAD = '5505f21aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const sources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const sqlByName = new Map(Object.entries(sources).map(([path, sql]) => [path.slice(path.lastIndexOf('/') + 1), sql]));
const currentFiles: MigrationFile[] = [...sqlByName].map(([name, sql]) => ({ name, sha256: migrationHash(sql) }));
const lock = JSON.parse(readFileSync(fileURLToPath(new URL('../migrations.lock.json', import.meta.url)), 'utf8')) as MigrationLock;
const appliedFiles = currentFiles.filter((file) => file.name in lock);
const NEXT = String(Math.max(...Object.keys(lock).map((name) => Number(name.slice(0, 4)))) + 1).padStart(4, '0');
const AFTER_NEXT = String(Number(NEXT) + 1).padStart(4, '0');
const wranglerToml = readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url)), 'utf8');

const TODAYS_WRANGLER_TOML = `name = "testosaurus"
main = "src/index.ts"

[[routes]]
pattern = "testosaurus.dev"
custom_domain = true

[triggers]
crons = ["0 3 * * *", "*/5 * * * *"]

[[d1_databases]]
binding = "DB"
database_name = "testosaurus"
database_id = "${PRODUCTION_DB_ID}"
migrations_dir = "migrations"

[[r2_buckets]]
binding = "SCREENSHOTS"
bucket_name = "testosaurus-screenshots"

[[queues.producers]]
binding = "DISTILL_QUEUE"
queue = "testosaurus-distill"

[[queues.consumers]]
queue = "testosaurus-distill"
max_batch_size = 10
dead_letter_queue = "testosaurus-distill-dlq"

[vars]
APP_BASE_URL = "https://testosaurus.dev"

# Local smoke-test environment only (wrangler dev --env smoke, used by playwright.config.ts).
[env.smoke]
routes = []

[env.smoke.vars]
APP_BASE_URL = "https://testosaurus.dev"

[[env.smoke.d1_databases]]
binding = "DB"
database_name = "testosaurus"
database_id = "${PRODUCTION_DB_ID}"
migrations_dir = "migrations"

[[env.smoke.r2_buckets]]
binding = "SCREENSHOTS"
bucket_name = "testosaurus-screenshots"

[[env.smoke.ratelimits]]
name = "RATE_LIMITER"
namespace_id = "1001"

  [env.smoke.ratelimits.simple]
  limit = 60
  period = 60

[[env.smoke.queues.producers]]
binding = "DISTILL_QUEUE"
queue = "testosaurus-distill"

[[env.smoke.queues.consumers]]
queue = "testosaurus-distill"
max_batch_size = 10
dead_letter_queue = "testosaurus-distill-dlq"
`;

const NO_PENDING_OUTPUT = ` ⛅️ wrangler 4.118.0
───────────────────
Resource location: remote
✅ No migrations to apply!
`;

const PENDING_OUTPUT = ` ⛅️ wrangler 4.118.0
───────────────────
Resource location: remote
Migrations to be applied:
┌─────────────────────┐
│ Name                │
├─────────────────────┤
│ 0062_cron_job_runs.sql │
└─────────────────────┘
`;

function problems(violations: GuardViolation[]): string {
  return violations.map((violation) => violation.problem).join('\n');
}

function editOneByte(sql: string): string {
  const index = Math.floor(sql.length / 2);
  return sql.slice(0, index) + (sql[index] === 'x' ? 'y' : 'x') + sql.slice(index + 1);
}

describe('migrations.lock.json', () => {
  it('locks every migration applied in production with the hash of the committed file', () => {
    for (const name of APPLIED_IN_PRODUCTION) {
      expect(lock[name], name).toBe(migrationHash(sqlByName.get(name) ?? ''));
    }
  });
});

describe('migrationLockViolations', () => {
  it('passes the unchanged locked migrations in the loose and the deploy check', () => {
    expect(migrationLockViolations(currentFiles, lock)).toEqual([]);
    expect(migrationLockViolations(appliedFiles, lock, { requireAllLocked: true })).toEqual([]);
  });

  it('fails naming 0053_issue_groups.sql when one byte changes', () => {
    const files = appliedFiles.map((file) => file.name === '0053_issue_groups.sql' ? { ...file, sha256: migrationHash(editOneByte(sqlByName.get(file.name) ?? '')) } : file);
    const violations = migrationLockViolations(files, lock);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('0053_issue_groups.sql');
    expect(violations[0].remedy).not.toBe('');
  });

  it('fails when a locked migration is deleted', () => {
    const violations = migrationLockViolations(appliedFiles.filter((file) => file.name !== '0057_offers_referrals.sql'), lock);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('0057_offers_referrals.sql');
  });

  it('ignores line-ending differences', () => {
    const sql = sqlByName.get('0053_issue_groups.sql') ?? '';
    expect(migrationHash(sql.replace(/\n/g, '\r\n'))).toBe(migrationHash(sql));
  });

  it('lets a new migration numbered after the lock pass the loose check and fails the deploy check until it is locked', () => {
    const files = [...appliedFiles, { name: `${NEXT}_x.sql`, sha256: migrationHash('CREATE TABLE x (id TEXT);') }];
    expect(migrationLockViolations(files, lock)).toEqual([]);
    const strict = migrationLockViolations(files, lock, { requireAllLocked: true });
    expect(strict).toHaveLength(1);
    expect(strict[0].problem).toContain(`${NEXT}_x.sql`);
    expect(strict[0].remedy).toContain('db:migrate:remote');
    expect(migrationLockViolations(files, lockAppliedMigrations(files, lock, []), { requireAllLocked: true })).toEqual([]);
  });

  it('refuses a new migration numbered at or below the highest locked one', () => {
    const files = [...appliedFiles, { name: '0061_extra.sql', sha256: migrationHash('SELECT 1;') }, { name: '0040_late.sql', sha256: migrationHash('SELECT 2;') }];
    const text = problems(migrationLockViolations(files, lock));
    expect(text).toContain('0061_extra.sql');
    expect(text).toContain('0040_late.sql');
  });

  it('refuses a migration without a four-digit number', () => {
    const files = [...appliedFiles, { name: 'extra.sql', sha256: migrationHash('SELECT 1;') }];
    expect(problems(migrationLockViolations(files, lock))).toContain('extra.sql');
  });
});

describe('lockAppliedMigrations', () => {
  it('adds applied files, leaves pending files out and keeps existing entries', () => {
    const files = [...appliedFiles, { name: `${NEXT}_a.sql`, sha256: 'a'.repeat(64) }, { name: `${AFTER_NEXT}_b.sql`, sha256: 'b'.repeat(64) }];
    const next = lockAppliedMigrations(files, lock, [`${AFTER_NEXT}_b.sql`]);
    expect(next[`${NEXT}_a.sql`]).toBe('a'.repeat(64));
    expect(next[`${AFTER_NEXT}_b.sql`]).toBeUndefined();
    for (const name of APPLIED_IN_PRODUCTION) expect(next[name]).toBe(lock[name]);
    expect(Object.keys(next)).toEqual([...Object.keys(next)].sort());
  });
});

const SECRET_LIST = JSON.stringify(['AUTH_SECRET', 'OPERATOR_TOTP_SECRET', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'TURNSTILE_PLATFORM_WIDGETS'].map((name) => ({ name, type: 'secret_text' })));

describe('required production secrets', () => {
  it('passes when every secret the Worker needs to fail closed is set', () => {
    expect(requiredSecretViolations(SECRET_LIST, wranglerToml)).toEqual([]);
  });

  it('blocks a deploy without the platform Turnstile widgets or the auth secret, naming each', () => {
    const violations = requiredSecretViolations(JSON.stringify([{ name: 'STRIPE_SECRET_KEY', type: 'secret_text' }, { name: 'STRIPE_WEBHOOK_SECRET', type: 'secret_text' }]), wranglerToml);
    expect(violations).toHaveLength(2);
    expect(problems(violations)).toContain('TURNSTILE_PLATFORM_WIDGETS');
    expect(problems(violations)).toContain('AUTH_SECRET');
    expect(violations.map((violation) => violation.remedy).join('\n')).toContain('wrangler secret put TURNSTILE_PLATFORM_WIDGETS');
  });

  const baseSecrets = ['AUTH_SECRET', 'TURNSTILE_PLATFORM_WIDGETS'];
  const listOf = (names: string[]) => JSON.stringify(names.map((name) => ({ name, type: 'secret_text' })));
  const withBillingMode = (mode: string) => wranglerToml.replace(/^BILLING_MODE = "[^"]*"$/m, `BILLING_MODE = "${mode}"`);

  it.each(['live', 'sandbox'])('requires both Stripe secrets when BILLING_MODE is %s, naming each and the fix', (mode) => {
    const toml = withBillingMode(mode);
    expect(toml).toContain(`BILLING_MODE = "${mode}"`);
    const violations = requiredSecretViolations(listOf(baseSecrets), toml);
    expect(violations).toHaveLength(2);
    expect(problems(violations)).toContain('STRIPE_SECRET_KEY');
    expect(problems(violations)).toContain('STRIPE_WEBHOOK_SECRET');
    const remedies = violations.map((violation) => violation.remedy).join('\n');
    expect(remedies).toContain('wrangler secret put STRIPE_SECRET_KEY');
    expect(remedies).toContain('wrangler secret put STRIPE_WEBHOOK_SECRET');
    expect(requiredSecretViolations(listOf([...baseSecrets, 'STRIPE_SECRET_KEY']), toml)).toHaveLength(1);
    expect(requiredSecretViolations(listOf([...baseSecrets, 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']), toml)).toEqual([]);
  });

  it('does not require the Stripe secrets while BILLING_MODE is beta', () => {
    const toml = withBillingMode('beta');
    expect(toml).toContain('BILLING_MODE = "beta"');
    expect(requiredSecretViolations(listOf(baseSecrets), toml)).toEqual([]);
  });

  it('blocks when the secret list fails or cannot be read', () => {
    expect(requiredSecretViolations(null, wranglerToml)).toHaveLength(1);
    expect(requiredSecretViolations('Authentication error', wranglerToml)).toHaveLength(1);
    expect(requiredSecretViolations('{"name":"AUTH_SECRET"}', wranglerToml)).toHaveLength(1);
  });
});

describe('operatorSecretViolations', () => {
  const withoutOperatorSecret = JSON.stringify(['AUTH_SECRET', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'TURNSTILE_PLATFORM_WIDGETS'].map((name) => ({ name, type: 'secret_text' })));
  const operatorIds = /^OPERATOR_USER_IDS = "[^"]*"$/m;

  it('passes the real wrangler.toml when operators are listed and the secret is set', () => {
    expect(wranglerToml).toMatch(operatorIds);
    expect(operatorSecretViolations(SECRET_LIST, wranglerToml)).toEqual([]);
  });

  it('blocks a deploy without the secret while operators are listed, naming it', () => {
    const violations = operatorSecretViolations(withoutOperatorSecret, wranglerToml);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('OPERATOR_TOTP_SECRET');
    expect(violations[0].problem).toContain('operator_step_up_unavailable');
    expect(violations[0].remedy).toContain('npx wrangler secret put OPERATOR_TOTP_SECRET');
  });

  it('passes without the secret when no operator is listed', () => {
    const empty = wranglerToml.replace(operatorIds, 'OPERATOR_USER_IDS = ""');
    expect(empty).not.toBe(wranglerToml);
    expect(operatorSecretViolations(withoutOperatorSecret, empty)).toEqual([]);
    const absent = wranglerToml.replace(operatorIds, '');
    expect(absent).not.toBe(wranglerToml);
    expect(operatorSecretViolations(withoutOperatorSecret, absent)).toEqual([]);
  });

  it('blocks a secret written into [vars]', () => {
    const published = wranglerToml.replace(/^\[vars\]$/m, '[vars]\nOPERATOR_TOTP_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"');
    expect(published).not.toBe(wranglerToml);
    const violations = operatorSecretViolations(SECRET_LIST, published);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('[vars] sets OPERATOR_TOTP_SECRET');
    expect(violations[0].remedy).toContain('Delete it from [vars]');
  });

  it('leaves an unreadable secret list and invalid TOML to the other checks', () => {
    expect(operatorSecretViolations(null, wranglerToml)).toEqual([]);
    expect(operatorSecretViolations('Authentication error', wranglerToml)).toEqual([]);
    expect(operatorSecretViolations(withoutOperatorSecret, 'crons = [')).toEqual([]);
  });
});

describe('remote migration status', () => {
  it('reads an empty pending list', () => {
    expect(pendingRemoteMigrations(NO_PENDING_OUTPUT)).toEqual([]);
    expect(remoteMigrationViolations(NO_PENDING_OUTPUT)).toEqual([]);
  });

  it('blocks while a migration is pending in production', () => {
    expect(pendingRemoteMigrations(PENDING_OUTPUT)).toEqual(['0062_cron_job_runs.sql']);
    const violations = remoteMigrationViolations(PENDING_OUTPUT);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('0062_cron_job_runs.sql');
    expect(violations[0].remedy).toContain('db:migrate:remote');
  });

  it('blocks when the remote list fails or cannot be read', () => {
    expect(pendingRemoteMigrations('Authentication error')).toBeNull();
    expect(remoteMigrationViolations('Authentication error')).toHaveLength(1);
    expect(remoteMigrationViolations(null)).toHaveLength(1);
  });
});

describe('smokeEnvViolations', () => {
  it("reports today's smoke env reaching the production D1, bucket and queues and inheriting the crons", () => {
    const text = problems(smokeEnvViolations(TODAYS_WRANGLER_TOML));
    expect(text).toContain(PRODUCTION_DB_ID);
    expect(text).toContain('testosaurus-screenshots');
    expect(text).toContain('testosaurus-distill');
    expect(text).toContain('testosaurus-distill-dlq');
    expect(text).toContain('crons');
  });

  it('passes the committed wrangler.toml', () => {
    expect(smokeEnvViolations(wranglerToml)).toEqual([]);
  });

  it('blocks a smoke env that schedules crons', () => {
    const text = wranglerToml.replace(/\[env\.smoke\.triggers\]\s*\ncrons = \[\]/, '[env.smoke.triggers]\ncrons = ["*/5 * * * *"]');
    expect(text).not.toBe(wranglerToml);
    expect(problems(smokeEnvViolations(text))).toContain('crons');
  });

  it('blocks a smoke env that binds the production D1 through an inline table', () => {
    const text = wranglerToml
      .replace(/\[\[env\.smoke\.d1_databases\]\]\n(?:[^\n[]+\n)+/, '')
      .replace(/\[env\.smoke\]\nroutes = \[\]\n/, `[env.smoke]\nroutes = []\nd1_databases = [{ binding = "DB", database_name = "testosaurus", database_id = "${PRODUCTION_DB_ID}" }]\n`);
    expect(text).not.toContain('[[env.smoke.d1_databases]]');
    expect(text).toContain('d1_databases = [{');
    expect(problems(smokeEnvViolations(text))).toContain(PRODUCTION_DB_ID);
  });

  it('blocks a smoke env whose only crons are commented out of a non-empty list', () => {
    const text = wranglerToml.replace(/\[env\.smoke\.triggers\]\s*\ncrons = \[\]/, '[env.smoke.triggers]\ncrons = [\n  "*/5 * * * *", # was "0 3 * * *"\n]');
    expect(text).not.toBe(wranglerToml);
    expect(problems(smokeEnvViolations(text))).toContain('*/5 * * * *');
  });

  it('blocks a smoke env that inherits the production routes', () => {
    const text = wranglerToml.replace(/\[env\.smoke\]\nroutes = \[\]\n/, '[env.smoke]\n');
    expect(text).not.toBe(wranglerToml);
    expect(problems(smokeEnvViolations(text))).toContain('routes');
  });
});

describe('wrangler.toml [build]', () => {
  it('builds before deploy and dev, and reruns during dev only for docs and marketing sources, never for Worker src saves', () => {
    const build = parse(wranglerToml).build as { command?: string; watch_dir?: string | string[] };
    expect(build.command).toBe('npm run build');
    expect(build.watch_dir).toEqual(['docs-src', '../marketing/src']);
  });
});

describe('cronViolations', () => {
  it('passes the committed wrangler.toml', () => {
    expect(cronViolations(wranglerToml)).toEqual([]);
  });

  it('blocks a missing */5 cron', () => {
    const text = wranglerToml.replace('crons = ["0 3 * * *", "*/5 * * * *"]', 'crons = ["0 3 * * *"]');
    expect(text).not.toBe(wranglerToml);
    expect(problems(cronViolations(text))).toContain('*/5 * * * *');
  });

  it('blocks a */5 cron that is commented out inside a multi-line list', () => {
    const text = wranglerToml.replace('crons = ["0 3 * * *", "*/5 * * * *"]', 'crons = [\n  "0 3 * * *",\n  # "*/5 * * * *",\n]');
    expect(text).not.toBe(wranglerToml);
    const violations = cronViolations(text);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('*/5 * * * *');
  });

  it('blocks crons that only appear in a trailing comment', () => {
    const text = wranglerToml.replace('crons = ["0 3 * * *", "*/5 * * * *"]', 'crons = [] # was "0 3 * * *", "*/5 * * * *"');
    expect(text).not.toBe(wranglerToml);
    const text2 = problems(cronViolations(text));
    expect(text2).toContain('0 3 * * *');
    expect(text2).toContain('*/5 * * * *');
  });
});

describe('appBaseUrlViolations', () => {
  it('passes the committed wrangler.toml', () => {
    expect(appBaseUrlViolations(wranglerToml)).toEqual([]);
  });

  it('blocks a localhost APP_BASE_URL', () => {
    const text = wranglerToml.replace(/\[vars\]([\s\S]*?)APP_BASE_URL = "[^"]*"/, '[vars]$1APP_BASE_URL = "http://localhost:8787"');
    expect(text).not.toBe(wranglerToml);
    expect(problems(appBaseUrlViolations(text))).toContain('http://localhost:8787');
  });

  it('blocks a missing APP_BASE_URL', () => {
    expect(appBaseUrlViolations('[vars]\nOTHER = "x"\n')).toHaveLength(1);
  });

  it('reads the value, not a URL in a trailing comment', () => {
    const text = wranglerToml.replace(/\[vars\]([\s\S]*?)APP_BASE_URL = "[^"]*"/, '[vars]$1APP_BASE_URL = "http://localhost:8787" # "https://testosaurus.dev"');
    expect(text).not.toBe(wranglerToml);
    expect(problems(appBaseUrlViolations(text))).toContain('http://localhost:8787');
  });
});

describe('gitStateViolations', () => {
  it('passes a clean tree at origin/master', () => {
    expect(gitStateViolations('', HEAD, HEAD)).toEqual([]);
  });

  it('blocks a dirty tree', () => {
    expect(problems(gitStateViolations(' M packages/server/src/index.ts\n', HEAD, HEAD))).toContain('packages/server/src/index.ts');
  });

  it('blocks ignored files under packages/server/public, which wrangler deploy would upload', () => {
    const violations = gitStateViolations('!! packages/server/public/data-store.json\n!! packages/server/public/settings.json\n', HEAD, HEAD);
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('packages/server/public/data-store.json');
    expect(violations[0].problem).toContain('packages/server/public/settings.json');
    expect(violations[0].remedy).toContain('packages/server/public');
  });

  it('reports changed and ignored public files separately', () => {
    const text = problems(gitStateViolations(' M README.md\n!! packages/server/public/data-store.json\n', HEAD, HEAD));
    expect(text).toContain('README.md');
    expect(text).toContain('data-store.json');
    expect(gitStateViolations(' M README.md\n!! packages/server/public/data-store.json\n', HEAD, HEAD)).toHaveLength(2);
  });

  it('blocks HEAD that differs from origin/master', () => {
    expect(gitStateViolations('', HEAD, 'f4c9173bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')).toHaveLength(1);
  });

  it('blocks when origin/master could not be fetched', () => {
    expect(gitStateViolations('', HEAD, null)).toHaveLength(1);
  });
});

describe('migratePreflightViolations', () => {
  const clean = { status: '', head: HEAD, originHead: HEAD, files: appliedFiles, lock };

  it('passes a clean, pushed master with a new unlocked migration waiting to be applied', () => {
    expect(migratePreflightViolations({ ...clean, files: [...appliedFiles, { name: `${NEXT}_x.sql`, sha256: migrationHash('CREATE TABLE x (id TEXT);') }] })).toEqual([]);
  });

  it('blocks an edited applied migration and a misnumbered new one before anything reaches production', () => {
    const files = [
      ...appliedFiles.map((file) => file.name === '0053_issue_groups.sql' ? { ...file, sha256: migrationHash(editOneByte(sqlByName.get(file.name) ?? '')) } : file),
      { name: '0055_late_fix.sql', sha256: migrationHash('ALTER TABLE x ADD COLUMN y TEXT;') }
    ];
    const text = problems(migratePreflightViolations({ ...clean, files }));
    expect(text).toContain('0053_issue_groups.sql');
    expect(text).toContain('0055_late_fix.sql');
  });

  it('blocks a dirty tree and HEAD that is not origin/master', () => {
    const text = problems(migratePreflightViolations({ ...clean, status: ' M packages/server/migrations/0053_issue_groups.sql\n', originHead: 'f4c9173bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }));
    expect(text).toContain('0053_issue_groups.sql');
    expect(text).toContain('origin/master');
  });

  it('blocks when origin/master could not be fetched', () => {
    expect(migratePreflightViolations({ ...clean, originHead: null })).toHaveLength(1);
  });
});

describe('deployViolations', () => {
  const clean = { status: '', head: HEAD, originHead: HEAD, files: appliedFiles, lock, remoteList: NO_PENDING_OUTPUT, secretList: SECRET_LIST, wranglerToml };

  it('passes a clean, pushed master with every migration applied and locked', () => {
    expect(deployViolations(clean)).toEqual([]);
  });

  it('blocks a deploy without the operator secret', () => {
    const violations = deployViolations({ ...clean, secretList: JSON.stringify(['AUTH_SECRET', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'TURNSTILE_PLATFORM_WIDGETS'].map((name) => ({ name, type: 'secret_text' }))) });
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('OPERATOR_TOTP_SECRET');
  });

  it('blocks a wrangler.toml that is not valid TOML once, naming the file', () => {
    const violations = deployViolations({ ...clean, wranglerToml: `${wranglerToml}\ncrons = [\n` });
    expect(violations).toHaveLength(1);
    expect(violations[0].problem).toContain('wrangler.toml');
    expect(cronViolations('crons = [')).toHaveLength(1);
    expect(smokeEnvViolations('crons = [')).toHaveLength(1);
    expect(appBaseUrlViolations('crons = [')).toHaveLength(1);
  });

  it('reports every violation at once', () => {
    const violations = deployViolations({
      ...clean,
      status: '?? stray.txt\n',
      files: [...appliedFiles, { name: `${NEXT}_x.sql`, sha256: migrationHash('SELECT 1;') }],
      remoteList: PENDING_OUTPUT,
      secretList: JSON.stringify([{ name: 'AUTH_SECRET', type: 'secret_text' }]),
      wranglerToml: TODAYS_WRANGLER_TOML.replace('crons = ["0 3 * * *", "*/5 * * * *"]', 'crons = ["0 3 * * *"]')
    });
    const text = problems(violations);
    expect(text).toContain('TURNSTILE_PLATFORM_WIDGETS');
    expect(text).toContain('stray.txt');
    expect(text).toContain(`${NEXT}_x.sql`);
    expect(text).toContain('0062_cron_job_runs.sql');
    expect(text).toContain(PRODUCTION_DB_ID);
    expect(text).toContain('*/5 * * * *');
  });
});
