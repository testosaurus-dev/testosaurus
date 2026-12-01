import { createHash } from 'node:crypto';
import { parse } from 'smol-toml';

const REQUIRED_CRONS = ['0 3 * * *', '*/5 * * * *'];

const MIGRATION_NAME = /^(\d{4})_[^/\\]+\.sql$/;

function violation(problem, remedy) {
  return { problem, remedy };
}

function byName(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function migrationHash(sql) {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
}

function migrationNumber(name) {
  const match = MIGRATION_NAME.exec(name);
  return match ? Number(match[1]) : null;
}

function padNumber(number) {
  return String(number).padStart(4, '0');
}

export function migrationLockViolations(files, lock, options = {}) {
  const requireAllLocked = options.requireAllLocked === true;
  const present = new Map(files.map((file) => [file.name, file.sha256]));
  const lockedNames = Object.keys(lock).sort(byName);
  const highest = Math.max(-1, ...lockedNames.map(migrationNumber).filter((number) => number !== null));
  const next = padNumber(highest + 1);
  const violations = [];
  for (const name of lockedNames) {
    const sha256 = present.get(name);
    if (sha256 === undefined) {
      violations.push(violation(
        `Applied migration ${name} is missing from packages/server/migrations.`,
        `Restore it with \`git checkout origin/master -- packages/server/migrations/${name}\`. Applied migrations are frozen; schema changes go in a new migration numbered ${next} or above.`
      ));
    } else if (sha256 !== lock[name]) {
      violations.push(violation(
        `Applied migration ${name} was edited: its sha256 ${sha256} differs from ${lock[name]} in migrations.lock.json.`,
        `Restore it with \`git checkout origin/master -- packages/server/migrations/${name}\` and put the change in a new migration numbered ${next} or above. Production skips edited migrations silently.`
      ));
    }
  }
  for (const name of [...present.keys()].sort(byName)) {
    if (Object.hasOwn(lock, name)) continue;
    const number = migrationNumber(name);
    if (number === null) {
      violations.push(violation(
        `Migration ${name} does not start with a four-digit number.`,
        `Rename it to ${next}_<description>.sql.`
      ));
    } else if (number <= highest) {
      violations.push(violation(
        `New migration ${name} is numbered at or below ${padNumber(highest)}, the highest migration applied in production.`,
        `Renumber it to ${next} or above; wrangler applies migrations in filename order.`
      ));
    } else if (requireAllLocked) {
      violations.push(violation(
        `Migration ${name} is not in migrations.lock.json, so it has not been applied to production through db:migrate:remote.`,
        'Run `npm run db:migrate:remote` in packages/server (backup, apply, lock), commit and push migrations.lock.json, then deploy.'
      ));
    }
  }
  return violations;
}

export function lockAppliedMigrations(files, lock, pending) {
  const next = { ...lock };
  for (const file of files) {
    if (!Object.hasOwn(lock, file.name) && !pending.includes(file.name)) next[file.name] = file.sha256;
  }
  return Object.fromEntries(Object.entries(next).sort(([a], [b]) => byName(a, b)));
}

export function pendingRemoteMigrations(output) {
  if (output.includes('No migrations to apply')) return [];
  const marker = output.indexOf('Migrations to be applied');
  if (marker === -1) return null;
  return [...output.slice(marker).matchAll(/[\w.-]+\.sql\b/g)].map((match) => match[0]);
}

const REQUIRED_SECRETS = [
  { name: 'AUTH_SECRET', reason: 'sessions, asset links and stored integration tokens would use an empty key' },
  { name: 'TURNSTILE_PLATFORM_WIDGETS', reason: 'auto projects would refuse every report, or accept any token once TURNSTILE_API_TOKEN is gone too' }
];

function secretNames(output) {
  try {
    const parsed = JSON.parse(output);
    return Array.isArray(parsed) ? parsed.map((entry) => entry?.name).filter((name) => typeof name === 'string') : null;
  } catch {
    return null;
  }
}

const BILLING_SECRETS = [
  { name: 'STRIPE_SECRET_KEY', reason: 'every checkout, portal and subscription read would fail' },
  { name: 'STRIPE_WEBHOOK_SECRET', reason: 'every Stripe webhook would be rejected, so no payment would ever be credited' }
];

function billingSecrets(tomlText) {
  const { config } = parseWrangler(tomlText);
  if (config === null) return [];
  const mode = tableAt(config, 'vars').BILLING_MODE;
  return mode === 'live' || mode === 'sandbox' ? BILLING_SECRETS : [];
}

export function requiredSecretViolations(output, tomlText) {
  const names = output === null ? null : secretNames(output);
  if (names === null) {
    return [violation(
      '`wrangler secret list --format json` failed or printed output the guard cannot read, so the production secrets are unknown.',
      'Check the network and `npx wrangler whoami`, then rerun. The guard has no override.'
    )];
  }
  return [...REQUIRED_SECRETS, ...billingSecrets(tomlText)].filter((secret) => !names.includes(secret.name)).map((secret) => violation(
    `Production has no ${secret.name} secret; ${secret.reason}.`,
    `Run \`npx wrangler secret put ${secret.name}\` in packages/server (docs/deployment.md has the format), then deploy.`
  ));
}

export function operatorSecretViolations(secretOutput, tomlText) {
  const { config } = parseWrangler(tomlText);
  if (config === null) return [];
  const vars = tableAt(config, 'vars');
  const violations = [];
  if (Object.hasOwn(vars, 'OPERATOR_TOTP_SECRET')) {
    violations.push(violation(
      'wrangler.toml [vars] sets OPERATOR_TOTP_SECRET, which publishes the operator second factor with the code.',
      'Delete it from [vars] and run `npx wrangler secret put OPERATOR_TOTP_SECRET` in packages/server.'
    ));
  }
  const operatorIds = typeof vars.OPERATOR_USER_IDS === 'string' ? vars.OPERATOR_USER_IDS.split(',').map((id) => id.trim()).filter(Boolean) : [];
  const names = secretOutput === null ? null : secretNames(secretOutput);
  if (operatorIds.length > 0 && names !== null && !names.includes('OPERATOR_TOTP_SECRET')) {
    violations.push(violation(
      'Production has no OPERATOR_TOTP_SECRET secret while OPERATOR_USER_IDS lists operators; every operator tool would answer 403 operator_step_up_unavailable.',
      'Run `npx wrangler secret put OPERATOR_TOTP_SECRET` in packages/server (docs/deployment.md has the format), add the same secret to your authenticator, then deploy.'
    ));
  }
  return violations;
}

export function remoteMigrationViolations(output) {
  const listRemedy = 'Check the network and `npx wrangler whoami`, then rerun. The guard has no override.';
  if (output === null) {
    return [violation('`wrangler d1 migrations list DB --remote` failed, so the production migration state is unknown.', listRemedy)];
  }
  const pending = pendingRemoteMigrations(output);
  if (pending === null) {
    return [violation('`wrangler d1 migrations list DB --remote` printed output the guard cannot read, so the production migration state is unknown.', listRemedy)];
  }
  if (pending.length === 0) return [];
  return [violation(
    `Production has not applied ${pending.join(', ')}; this code may need it.`,
    'Run `npm run db:migrate:remote` in packages/server (backup, apply, lock), commit and push migrations.lock.json, then deploy.'
  )];
}

function parseWrangler(tomlText) {
  try {
    return { config: parse(tomlText), violation: null };
  } catch (err) {
    return {
      config: null,
      violation: violation(
        `packages/server/wrangler.toml is not valid TOML (${err instanceof Error ? err.message.split('\n')[0] : String(err)}), so the guard cannot read it.`,
        'Fix the syntax and rerun; wrangler cannot read it either.'
      )
    };
  }
}

function isTable(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function tableAt(value, key) {
  const child = isTable(value) ? value[key] : undefined;
  return isTable(child) ? child : {};
}

function entries(value) {
  return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

function stringsAt(value, key) {
  return entries(value).flatMap((entry) => {
    const field = isTable(entry) ? entry[key] : undefined;
    return typeof field === 'string' ? [field] : [];
  });
}

function routePatterns(scope) {
  return [...entries(scope.routes), ...entries(scope.route)].flatMap((route) => {
    if (typeof route === 'string') return [route];
    return isTable(route) && typeof route.pattern === 'string' ? [route.pattern] : [];
  });
}

function bindings(scope) {
  const queues = tableAt(scope, 'queues');
  return {
    databaseIds: [...stringsAt(scope.d1_databases, 'database_id'), ...stringsAt(scope.d1_databases, 'preview_database_id')],
    databaseNames: stringsAt(scope.d1_databases, 'database_name'),
    buckets: [...stringsAt(scope.r2_buckets, 'bucket_name'), ...stringsAt(scope.r2_buckets, 'preview_bucket_name')],
    queues: [
      ...stringsAt(queues.producers, 'queue'),
      ...stringsAt(queues.consumers, 'queue'),
      ...stringsAt(queues.consumers, 'dead_letter_queue')
    ],
    routes: routePatterns(scope)
  };
}

function unique(values) {
  return [...new Set(values)];
}

function smokeViolations(config) {
  const environments = tableAt(config, 'env');
  if (!Object.hasOwn(environments, 'smoke')) return [];
  const smokeEnv = tableAt(environments, 'smoke');
  const production = bindings(config);
  const smoke = bindings(smokeEnv);
  const violations = [];
  for (const id of unique(smoke.databaseIds.filter((id) => production.databaseIds.includes(id)))) {
    violations.push(violation(
      `[env.smoke] binds the production D1 database_id ${id}.`,
      'Give [[env.smoke.d1_databases]] its own database_id and database_name ("smoke-local" / "testosaurus-smoke").'
    ));
  }
  for (const name of unique(smoke.databaseNames.filter((name) => production.databaseNames.includes(name)))) {
    violations.push(violation(
      `[env.smoke] binds the production D1 database_name ${name}.`,
      'Give [[env.smoke.d1_databases]] its own database_name ("testosaurus-smoke").'
    ));
  }
  for (const bucket of unique(smoke.buckets.filter((bucket) => production.buckets.includes(bucket)))) {
    violations.push(violation(
      `[env.smoke] binds the production R2 bucket ${bucket}.`,
      'Give [[env.smoke.r2_buckets]] a smoke-only bucket_name ("testosaurus-smoke-local").'
    ));
  }
  for (const queue of unique(smoke.queues.filter((queue) => production.queues.includes(queue)))) {
    violations.push(violation(
      `[env.smoke] uses the production queue ${queue}.`,
      'Give the smoke producer, consumer and dead_letter_queue their own names ("testosaurus-distill-smoke", "testosaurus-distill-smoke-dlq").'
    ));
  }
  const crons = tableAt(smokeEnv, 'triggers').crons;
  if (!Array.isArray(crons)) {
    violations.push(violation(
      '[env.smoke] has no `crons = []`, so it inherits the production crons (coding-run expiry, object deletes, referral reconciliation, purges).',
      'Add `[env.smoke.triggers]` with `crons = []` to packages/server/wrangler.toml.'
    ));
  } else if (crons.length > 0) {
    violations.push(violation(
      `[env.smoke.triggers] schedules crons ${crons.join(', ')}.`,
      'Set `crons = []` under [env.smoke.triggers]; the smoke env never runs scheduled jobs.'
    ));
  }
  const declaresRoutes = Object.hasOwn(smokeEnv, 'routes') || Object.hasOwn(smokeEnv, 'route');
  if (!declaresRoutes && production.routes.length > 0) {
    violations.push(violation(
      `[env.smoke] declares no routes, so it inherits the production routes ${production.routes.join(', ')}.`,
      'Add `routes = []` under [env.smoke].'
    ));
  }
  for (const route of unique(smoke.routes.filter((route) => production.routes.includes(route)))) {
    violations.push(violation(
      `[env.smoke] routes the production pattern ${route}.`,
      'Set `routes = []` under [env.smoke].'
    ));
  }
  return violations;
}

function cronListViolations(config) {
  const crons = tableAt(config, 'triggers').crons;
  const scheduled = Array.isArray(crons) ? crons : [];
  return REQUIRED_CRONS.filter((cron) => !scheduled.includes(cron)).map((cron) => violation(
    `wrangler.toml [triggers] crons lack "${cron}".`,
    'Restore `crons = ["0 3 * * *", "*/5 * * * *"]` under [triggers]: "*/5 * * * *" expires coding runs, retries object deletes, reconciles referrals and checks fix merges; "0 3 * * *" closes usage periods and purges expired data.'
  ));
}

function baseUrlViolations(config) {
  const value = tableAt(config, 'vars').APP_BASE_URL;
  const url = typeof value === 'string' ? value : '';
  if (url && !/localhost|127\.0\.0\.1/.test(url)) return [];
  return [violation(
    `APP_BASE_URL in wrangler.toml [vars] is ${url || 'missing'}. Better Auth uses it for cookies and trusted origins, and a shell variable never reaches the deployed Worker.`,
    'Set the real public URL in packages/server/wrangler.toml [vars] (APP_BASE_URL = "https://testosaurus.dev") and commit it.'
  )];
}

function withWrangler(tomlText, check) {
  const { config, violation: unreadable } = parseWrangler(tomlText);
  return config === null ? [unreadable] : check(config);
}

export function smokeEnvViolations(tomlText) {
  return withWrangler(tomlText, smokeViolations);
}

export function cronViolations(tomlText) {
  return withWrangler(tomlText, cronListViolations);
}

export function appBaseUrlViolations(tomlText) {
  return withWrangler(tomlText, baseUrlViolations);
}

export function wranglerConfigViolations(tomlText) {
  return withWrangler(tomlText, (config) => [...smokeViolations(config), ...cronListViolations(config), ...baseUrlViolations(config)]);
}

export function gitStateViolations(status, head, originHead) {
  const violations = [];
  const lines = (status ?? '').split(/\r?\n/).filter((line) => line.trim() !== '');
  const ignored = lines.filter((line) => line.startsWith('!! '));
  const changed = lines.filter((line) => !line.startsWith('!! '));
  if (status === null) {
    violations.push(violation('`git status --porcelain` failed, so the working tree state is unknown.', 'Run it from a git checkout of the repository.'));
  } else if (changed.length > 0) {
    const listed = changed.slice(0, 10).map((line) => `  ${line}`).join('\n');
    violations.push(violation(
      `The working tree is not clean (${changed.length} changed or untracked path${changed.length === 1 ? '' : 's'}):\n${listed}`,
      'Commit and push, or stash, so the tree is exactly origin/master.'
    ));
  }
  if (ignored.length > 0) {
    const listed = ignored.slice(0, 10).map((line) => `  ${line.slice(3)}`).join('\n');
    violations.push(violation(
      `Git-ignored files sit in the deployed assets folder, and wrangler deploy uploads every file there except those in .assetsignore:\n${listed}`,
      'Delete them or move them out of packages/server/public, then rerun.'
    ));
  }
  if (originHead === null) {
    violations.push(violation(
      '`git fetch origin master` failed, so the guard cannot confirm this is the pushed master.',
      'Check the network and the origin remote, then rerun. The guard has no override.'
    ));
  } else if (head !== originHead) {
    violations.push(violation(
      `HEAD ${head ?? '(unknown)'} is not origin/master ${originHead}.`,
      'Deploys and remote migrations run only on pushed master: push your commits to master, or `git switch master && git pull --ff-only`, then rerun.'
    ));
  }
  return violations;
}

export function migratePreflightViolations(input) {
  return [
    ...gitStateViolations(input.status, input.head, input.originHead),
    ...migrationLockViolations(input.files, input.lock)
  ];
}

export function deployViolations(input) {
  return [
    ...gitStateViolations(input.status, input.head, input.originHead),
    ...migrationLockViolations(input.files, input.lock, { requireAllLocked: true }),
    ...remoteMigrationViolations(input.remoteList),
    ...requiredSecretViolations(input.secretList, input.wranglerToml),
    ...operatorSecretViolations(input.secretList, input.wranglerToml),
    ...wranglerConfigViolations(input.wranglerToml)
  ];
}

export function formatViolations(violations) {
  return violations.map((item, index) => `${index + 1}. ${item.problem}\n   Fix: ${item.remedy}`).join('\n');
}
