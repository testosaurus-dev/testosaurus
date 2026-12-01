import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = join(serverRoot, '..', '..');
const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

async function internalDocs(): Promise<string[]> {
  const docs = (await readdir(join(repoRoot, 'docs'))).filter((name) => name.endsWith('.md')).map((name) => `docs/${name}`);
  const prompts = (await readdir(join(repoRoot, 'docs', 'prompts'))).filter((name) => name.endsWith('.md')).map((name) => `docs/prompts/${name}`);
  return ['README.md', ...docs, ...prompts].sort();
}

function envInterfaceKeys(): string[] {
  const body = /export interface Env \{([\s\S]*?)\n\}/.exec(read('packages/server/src/types.ts'))?.[1] ?? '';
  return [...body.matchAll(/^\s+([A-Z][A-Z0-9_]*)\??:/gm)].map((match) => match[1]);
}

function registeredTools(): string[] {
  return ['mcp-server.ts', 'mcp-issue-operations.ts', 'mcp-agent-operations.ts'].flatMap((file) =>
    [...read(`packages/server/src/${file}`).matchAll(/registerTool\(\s*'([a-z_]+)'/g)].map((match) => match[1])
  );
}

const STALE: Array<[string, RegExp]> = [
  ['LLM_PROVIDERS', /LLM_PROVIDERS/],
  ['LLM_PROVIDER', /\bLLM_PROVIDER\b/],
  ['LLM_KEY_DEEPSEEK', /LLM_KEY_DEEPSEEK/],
  ['Projects view', /Projects view/],
  ['Projects** view', /Projects\*\* view/],
  ['three packages', /three packages/],
  ['four npm workspaces', /four npm workspaces/],
  ['workers.dev/health', /workers\.dev\/health/],
  ['workers.dev', /workers\.dev/],
  ['shown once', /\(raw shown once\)|shown once at issue time/],
  ['only a SHA-256 hash for pk_ tokens', /only the SHA-256 hex hash is stored \(`token_hash`\)/],
  ['exactly one allowance', /exactly \*\*one\*\*|exactly one[^.]*allowance/i],
  ['Settings → Access', /Settings\s*(→|>)\s*Access/],
  ['Five tools', /Five tools/i],
  ['spam detected burst', /Rejects with 400 `spam detected`/],
  ['24 h duplicate filter', /24h exact-duplicate|24 h duplicate/],
  ['DISTILL_DAILY_CAP', /DISTILL_DAILY_CAP/],
  ['implementation-agent', /implementation-agent/],
  ['App settings', /App settings/],
  ['Workspace settings', /Workspace settings/],
  ['Usage & billing', /Usage & billing/],
  ['Feedback inbox', /Feedback inbox/],
  ['Allowed domains', /Allowed domains/],
  ['management keys', /management keys?\b/i],
  ['AI & routing', /AI & routing/],
  ['Installation screen', /Installation screen/],
  ['Connections', /\*\*Connections\*\*/]
];

describe('internal guides', () => {
  it('finds the guides it checks', async () => {
    const files = await internalDocs();
    for (const name of ['README.md', 'docs/architecture.md', 'docs/deployment.md', 'docs/data-flow.md', 'docs/mcp.md', 'docs/sdk-guide.md', 'docs/prompts/integration-agent.md', 'docs/prompts/update-agent.md']) {
      expect(files, name).toContain(name);
    }
  });

  it('mention no removed provider registry, nonexistent view, dead host or false token claim', async () => {
    for (const file of await internalDocs()) {
      const text = read(file);
      for (const [label, pattern] of STALE) expect(pattern.test(text), `${file}: ${label}`).toBe(false);
    }
  });

  it('keeps the README links pointing at files that exist', async () => {
    const readme = read('README.md');
    const links = [...readme.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((match) => match[1]).filter((target) => !/^(https?:|mailto:)/.test(target));
    expect(links.length).toBeGreaterThan(0);
    for (const target of links) {
      const files = await readdir(join(repoRoot, dirname(target)));
      expect(files, `README links ${target}`).toContain(target.slice(target.lastIndexOf('/') + 1));
    }
    const guides = [...readme.matchAll(/`(docs\/[A-Za-z0-9_./-]+\.md)`/g)].map((match) => match[1]);
    for (const target of guides) expect(await readdir(join(repoRoot, dirname(target))), target).toContain(target.slice(target.lastIndexOf('/') + 1));
  });

  it('describes the five packages', () => {
    const readme = read('README.md');
    expect(readme).toContain('five packages');
    for (const name of ['packages/sdk', 'packages/server', 'packages/shared', 'packages/marketing', 'packages/watchdog']) expect(readme, name).toContain(name);
    expect(read('docs/architecture.md')).toContain('five npm workspaces');
  });
});

describe('deployment guide', () => {
  const deployment = read('docs/deployment.md');

  it('shows fixMerges in the configuration document example and explains it', () => {
    const example = /### Document semantics \(v1\)\s+```jsonc([\s\S]*?)```/.exec(deployment)?.[1] ?? '';
    expect(example).toContain('"fixMerges": { "detect": true, "markShipped": false }');
    expect(deployment).toMatch(/`fixMerges` is optional[^\n]*`markShipped: true` needs `detect: true`[^\n]*leave `markShipped` on with `detect` off[^\n]*422/);
  });

  it('documents the platform operator step-up, its secret and the lockout recovery', () => {
    for (const text of [
      '/api/operator/step-up',
      'operator_step_up_required',
      'operator_step_up_unavailable',
      '12 hours',
      '20 per 24 hours',
      'npx wrangler secret put OPERATOR_TOTP_SECRET',
      'DELETE FROM operator_step_up_attempts'
    ]) expect(deployment, text).toContain(text);
    expect(deployment).toMatch(/OPERATOR_TOTP_SECRET[^\n]*OPERATOR_USER_IDS/);
  });

  it('documents every key of the Env interface in its variables table', () => {
    const keys = envInterfaceKeys();
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) expect(deployment, key).toMatch(new RegExp(`^\\| \`${key}\` \\|`, 'm'));
  });

  it('documents the keys read outside the Env type', () => {
    for (const key of ['TURNSTILE_PLATFORM_WIDGETS', 'PLAN_PROJECT_LIMIT_', 'RESOURCE_INCLUDED_', 'RESOURCE_HARDCAP_', 'RESOURCE_RATE_MICROS_']) expect(deployment, key).toContain(key);
  });

  it('is built around the AI gateway, not a provider registry', () => {
    for (const key of ['LLM_GATEWAY_KEY', 'LLM_KEY_VERCEL', 'LLM_GATEWAY_BASE_URL', 'LLM_DEFAULT_MODEL', 'AI_PRICE_MULTIPLIER', 'AI_DAILY_CAP_MICROS', 'AI_UNBILLED_DAILY_CAP_MICROS']) expect(deployment, key).toContain(key);
    expect(deployment).toContain('response_format');
    expect(deployment).toContain('json_object');
    expect(deployment).toMatch(/retried once/);
    expect(deployment).not.toMatch(/sends a plain request/);
  });

  it('says what gates live billing and accounting', () => {
    expect(deployment).toMatch(/BILLING_MODE[^\n]*live/);
    expect(deployment).toContain('OPERATOR_USER_IDS');
    expect(deployment).toContain('Managed Payments');
    expect(deployment).toContain('2026-07-29.dahlia');
    expect(deployment).toContain('txcd_10103001');
    expect(deployment).toContain('price_1Ug4aHAohu96XBgtNwsBXZ31');
    expect(deployment).toContain('rk_live_');
    expect(deployment).toContain('Email me for approval');
    expect(deployment).toContain('source_key');
    expect(deployment).toContain('balance_micros');
    expect(deployment).toContain('wrangler rollback');
    for (const event of ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'charge.refunded', 'charge.dispute.created', 'charge.dispute.closed', 'customer.deleted']) expect(deployment, event).toContain(event);
    for (const gone of ['STARTCO_ENABLED', 'STARTCO_API_KEY', 'STARTCO_INVOICE_SERIES', 'STARTCO_POLICY_JSON', 'ACCOUNTING_ENABLED', 'ACCOUNTING_START_AT', 'STRIPE_ACCOUNT_ID']) expect(deployment, gone).not.toContain(gone);
  });

  it('states the migration rule, the structured logs and the verification address', () => {
    expect(deployment).toContain('0062');
    expect(deployment).toContain('append-only');
    expect(deployment).toContain('logFailure');
    expect(deployment).toContain('https://testosaurus.dev/health');
    expect(deployment).not.toContain('<your-worker>');
  });

  it('records how the model catalog is refreshed and how email delivery is checked', () => {
    expect(deployment).toContain('generate-model-catalog.mjs');
    expect(deployment).toContain('--in-use');
    expect(deployment).toMatch(/Email delivery check/i);
  });

  it('describes the www host honestly and origins per project', () => {
    expect(deployment).toMatch(/www\.testosaurus\.dev[^\n]*(not configured|NXDOMAIN|redirect)/i);
    expect(deployment).not.toMatch(/automatically adds the `testosaurus\.dev` and `www\.testosaurus\.dev`/);
    expect(deployment).not.toMatch(/account-shared|shared across accounts/);
    expect(deployment).toContain('allowed addresses');
    expect(deployment).not.toContain('Allowed domains');
  });

  it('describes the submit limits as the code applies them', () => {
    expect(deployment).toContain('429');
    expect(deployment).toContain('clientSubmissionId');
    expect(deployment).toContain('SUBMIT_LIMITER');
    expect(deployment).toContain('UPLOAD_LIMITER');
  });
});

describe('Pro and the Stripe subscription', () => {
  const deployment = read('docs/deployment.md');
  const architecture = read('docs/architecture.md');

  it('says which statuses keep Pro and what to set for failed payments', () => {
    expect(deployment).toMatch(/`active`, `trialing` and `past_due` keep Pro/);
    expect(deployment).toMatch(/If all retries for a payment fail[^\n]*cancel the subscription/);
  });

  it('documents the daily reconcile and that Enterprise is never changed', () => {
    expect(deployment).toContain('reconcileSubscriptions');
    expect(deployment).toMatch(/never change an Enterprise account's plan/);
    expect(deployment).not.toContain('flow in through the subscription webhooks');
  });

  it('names subscription-sync.ts in the architecture guide', () => {
    expect(architecture).toContain('subscription-sync.ts');
  });
});

describe('submit protections', () => {
  const submitRoute = read('packages/server/src/routes-submit.ts');
  const constant = (name: string): number => {
    const expression = new RegExp(`const ${name} = ([^;]+);`).exec(submitRoute)?.[1];
    if (expression === undefined) throw new Error(`${name} is not defined in routes-submit.ts`);
    return expression.split('*').reduce((product, factor) => {
      const term = factor.trim();
      return product * (/^\d+$/.test(term) ? Number(term) : constant(term));
    }, 1);
  };
  const mib = (name: string): number => constant(name) / constant('MIB_BYTES');
  const windowHours = constant('ORPHAN_WINDOW_MS') / (60 * 60 * 1000);
  const windowText = windowHours === 1 ? 'the last hour' : `the last ${windowHours} hours`;
  const visitorBudget = `${constant('ORPHAN_VISITOR_OBJECT_BUDGET')} objects or ${mib('ORPHAN_VISITOR_BYTE_BUDGET')} MiB per visitor`;
  const projectBudget = `${constant('ORPHAN_PROJECT_OBJECT_BUDGET')} objects or ${mib('ORPHAN_PROJECT_BYTE_BUDGET')} MiB per project`;

  it('reads the budgets, the MiB unit and the window from the route', () => {
    expect(constant('MIB_BYTES')).toBe(1024 * 1024);
    expect(constant('ORPHAN_WINDOW_MS')).toBe(60 * 60 * 1000);
    expect(visitorBudget).toBe('30 objects or 30 MiB per visitor');
    expect(projectBudget).toBe('300 objects or 300 MiB per project');
    expect(windowText).toBe('the last hour');
  });

  it.each(['docs/deployment.md', 'docs/architecture.md', 'docs/free-tier-abuse.md'])('%s states the unattached-upload budgets the route enforces', (file) => {
    const text = read(file);
    expect(text).toContain(visitorBudget);
    expect(text).toContain(projectBudget);
    expect(text).toContain(`over ${windowText}`);
    expect(text).toContain('Turnstile test keys');
  });

  it.each(['docs/deployment.md', 'docs/architecture.md'])('%s documents the report grant route', (file) => {
    expect(read(file)).toContain('/api/report-grant');
  });

  it.each(['docs/deployment.md', 'docs/architecture.md', 'docs/free-tier-abuse.md', 'docs/data-flow.md'])('%s keeps no burst-spam or duplicate-filter claim', (file) => {
    const text = read(file);
    expect(text).not.toMatch(/per-IP upload|upload keys? (are|is) per[- ]IP/i);
    expect(text).not.toMatch(/400 `?spam detected`?[^\n]*(burst|duplicate)/i);
  });

  it('says a 400 on the analysis request is retried once plain in the variables table', () => {
    expect(read('docs/deployment.md')).toMatch(/^\| `DISTILL_JSON_SCHEMA` \|[^\n]*retried once/m);
  });
});

describe('architecture and data flow', () => {
  const architecture = read('docs/architecture.md');
  const dataFlow = read('docs/data-flow.md');

  it('say app tokens are stored in plaintext as publishable keys and stay visible', () => {
    for (const text of [architecture, dataFlow, read('docs/sdk-guide.md')]) expect(text).toMatch(/plaintext/);
  });

  it('describe the gateway instead of the provider registry', () => {
    expect(architecture).toContain('LLM_GATEWAY_KEY');
    expect(dataFlow).toContain('gatewayApiKey');
    expect(dataFlow).toContain('response_format');
    expect(dataFlow).toMatch(/json_object/);
  });

  it('describe the submit path with its real order and rejections', () => {
    expect(dataFlow).toContain('domain_mismatch');
    expect(dataFlow).toContain('clientSubmissionId');
    expect(dataFlow).toContain('rate_limited');
    expect(dataFlow).not.toMatch(/400 `spam detected`[^\n]*burst/);
  });

  it('name the issue layer, coding runs, the MCP server and the billing modules', () => {
    for (const word of ['issue_groups', 'coding-runner', 'mcp-server.ts', 'wallet-reversals.ts', 'accounting_credit_journal']) expect(architecture, word).toContain(word);
    for (const gone of ['accounting-processor.ts', 'startco.ts', 'accounting-routes.ts', 'automatic refills', 'monthly credit']) expect(architecture, gone).not.toContain(gone);
  });
});

describe('MCP guide', () => {
  const mcp = read('docs/mcp.md');

  it('lists every registered tool', () => {
    const tools = registeredTools();
    expect(tools.length).toBeGreaterThanOrEqual(30);
    for (const tool of tools) expect(mcp, tool).toMatch(new RegExp(`^\\| \`${tool}\` \\|`, 'm'));
  });

  it('registers at user scope with the key kept out of config files', () => {
    for (const line of mcp.match(/claude mcp add[^\n]*/g) ?? []) expect(line).toContain('--scope user');
    expect(mcp).toContain("--header 'Authorization: Bearer ${TESTOSAURUS_SK}'");
    expect(mcp).toContain('bearer_token_env_var = "TESTOSAURUS_SK"');
    expect(mcp).not.toContain('env_http_headers');
    expect(mcp).not.toMatch(/Five tools/i);
  });

  it('marks visitor text untrusted', () => {
    expect(mcp).toContain('untrusted_visitor_content');
  });

  it('documents the merge checks of fix pull requests', () => {
    const outcomes = [...(/FIX_MERGE_OUTCOMES = \[([^\]]+)\]/.exec(read('packages/server/src/fix-merge-types.ts'))?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(outcomes).toHaveLength(8);
    for (const outcome of outcomes) expect(mcp, outcome).toContain(`\`${outcome}\``);
    for (const name of ['fixMerges', 'fix_merge', 'source', 'github_not_connected_for_merges', 'repository_not_chosen']) expect(mcp, name).toContain(name);
    expect(mcp).toMatch(/`merged` means merged into `base` and seen on GitHub, not deployed/);
    expect(mcp).toMatch(/not a deploy/i);
    expect(mcp).toMatch(/Records your agents write have no `source`/);
    expect(mcp).toMatch(/`source` is `coding_run` or `merge`/);
    expect(mcp).toMatch(/`source: "coding_run"`/);
    expect(mcp).toMatch(/`source: "merge"`/);
    expect(mcp).toMatch(/name Testosaurus in `keyName`/);
    expect(mcp).toMatch(/closed without merging no longer counts/);
    expect(mcp).toMatch(/latest recorded fix, including Testosaurus's own/);
    expect(mcp).toMatch(/\{issue, links, fixes, fix_merge, nextCursor/);
    expect(mcp).toMatch(/every 5 minutes at first[^.]*up to 30 days/);
    expect(mcp).toMatch(/refuses any change that would leave `markShipped` on with `detect` off/);
    expect(mcp).toMatch(/ETag changed once when `fixMerges` was added/);
    expect(mcp).toMatch(/do not change `ready` or `codingReady`/);
  });
});

describe('spelling of the product words', () => {
  it('uses analyze, analyzed and analyzing in every guide', async () => {
    const files = ['README.md', 'docs/architecture.md', 'docs/data-flow.md', 'docs/deployment.md', 'docs/mcp.md', 'docs/sdk-guide.md', 'docs/free-tier-abuse.md', ...(await internalDocs()).filter((name) => name.startsWith('docs/prompts/'))];
    for (const file of files) expect(/\banalys(e|ed|ing)\b/.test(read(file)), file).toBe(false);
  });
});

describe('integration guides', () => {
  const guides: Array<[string, string]> = [
    ['docs/sdk-guide.md', read('docs/sdk-guide.md')],
    ['docs/prompts/integration-agent.md', read('docs/prompts/integration-agent.md')],
    ['docs/prompts/update-agent.md', read('docs/prompts/update-agent.md')]
  ];

  it.each(guides)('%s names settings → install & domains', (_name, text) => {
    expect(text).toMatch(/settings → install & domains/);
    expect(text).not.toMatch(/App settings/);
  });

  it.each(guides.slice(0, 2))('%s lists the full Content Security Policy', (_name, text) => {
    for (const directive of ['script-src', 'connect-src', 'frame-src', 'style-src', 'img-src']) expect(text, directive).toContain(directive);
    expect(text).toContain("'unsafe-inline'");
    expect(text).toContain('data:');
    expect(text).toContain('https://testosaurus.dev');
  });

  it('keeps the SDK guide in step with the widget', () => {
    const guide = read('docs/sdk-guide.md');
    expect(guide).toContain('init requires an apiKey; widget not mounted');
    expect(guide).toContain('trusted-types testosaurus');
    expect(guide).toContain('defer');
    expect(guide).toContain('clientSubmissionId');
    expect(guide).toContain('/api/report-grant');
    expect(guide).toContain('testosaurus:welcome-seen');
    expect(guide).toContain('list_issues');
    expect(guide).toContain('untrusted_visitor_content');
    expect(guide).not.toContain('endpoint` | string | — | required');
    expect(guide).toMatch(/under the MIT licen[cs]e from version 0\.7\.0/);
    expect(guide).not.toContain('(MIT licence)');
  });

  it('keeps the sdk demo page and the tech stack current', () => {
    expect(readFileSync(join(repoRoot, 'packages', 'sdk', 'demo.html'), 'utf8')).toContain('settings → install & domains');
    const stack = read('docs/tech-stack.md');
    expect(stack).toContain('LLM_GATEWAY_KEY');
    expect(stack).not.toContain('LLM_PROVIDERS');
  });
});

describe('package metadata', () => {
  const sdkPackage = JSON.parse(read('packages/sdk/package.json')) as { license: string; files: string[] };
  const serverPackage = JSON.parse(read('packages/server/package.json')) as { scripts: Record<string, string> };

  it('licenses the SDK package under MIT and publishes its README', () => {
    expect(sdkPackage.license).toBe('MIT');
    expect(sdkPackage.files).toEqual(expect.arrayContaining(['dist', 'index.d.ts', 'README.md']));
  });

  it('ships the MIT licence text under the name of the operator the legal pages give', () => {
    const licence = read('packages/sdk/LICENSE');
    expect(licence).toMatch(/^MIT License\n\nCopyright \(c\) 2026 Goose Data S\.R\.L\.\n/);
    expect(licence).toContain('Permission is hereby granted, free of charge, to any person obtaining a copy');
    expect(read('packages/server/docs-src/article/terms.html')).toContain('operated by Goose Data S.R.L.');
  });

  it('keeps the package README in step with init, where only the apiKey is required', () => {
    const readme = read('packages/sdk/README.md');
    expect(readme).not.toContain('nothing mounts when `endpoint`');
    expect(readme).toContain('nothing mounts when `apiKey` is missing');
    expect(readme).toMatch(/\| `endpoint` \| `string` \| `'https:\/\/testosaurus\.dev'` \| Optional\./);
    expect(readme).toMatch(/\| `apiKey` \| `string` \| — \| Required\./);
  });

  it('checks documentation links at the end of the build', () => {
    expect(serverPackage.scripts.build).toMatch(/check-public-integrity\.mjs --links$/);
  });
});
