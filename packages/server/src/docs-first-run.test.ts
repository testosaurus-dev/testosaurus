import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { DOMAIN_LIMIT, InvalidDomainError, normalizeDomainEntry, originMatchesDomains } from './config';
import { AccountAccessError, claimBetaInvitation, createBetaInvitation } from './db/account-access';
import { applyPlanSync } from './db/billing';
import { resolveAccountAccess } from './account-access';
import { PLANS } from './plans';
import { RESOURCES_BY_ID } from './monetization';
import { purgeExpiredData } from './retention';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

const docsRoot = join(fileURLToPath(new URL('..', import.meta.url)), 'docs-src', 'article');

function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&rarr;/g, '→')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,:;])/g, '$1')
    .trim();
}

const read = (name: string): string => readFileSync(join(docsRoot, `${name}.html`), 'utf8');
const section = (html: string, id: string): string => new RegExp(`<h2 id="${id}">[\\s\\S]*?(?=<h2|$)`).exec(html)?.[0] ?? '';

const quickstart = read('quickstart');
const pricing = read('pricing');
const agents = read('agents');
const liveDemo = read('live-demo');
const changelog = readFileSync(join(docsRoot, '..', '..', 'public', 'docs', 'changelog.html'), 'utf8');

const DAY_MS = 86_400_000;

describe('allowed addresses: every statement matches the code', () => {
  const step = plain(/<h2 id="3-add-your-site-to-allowed-domains">3\. Add your site to the allowed addresses<\/h2>[\s\S]*?(?=<h2)/.exec(quickstart)?.[0] ?? '');

  it('matches exact hostnames only', () => {
    expect(originMatchesDomains('https://app.example.com', ['app.example.com'])).toBe(true);
    expect(originMatchesDomains('https://other.example.com', ['app.example.com'])).toBe(false);
    expect(step).toMatch(/app\.example\.com covers that host and nothing else/);
  });

  it('does not cover subdomains from the bare domain', () => {
    expect(originMatchesDomains('https://www.example.com', ['example.com'])).toBe(false);
    expect(step).toMatch(/example\.com does not cover www\.example\.com/);
  });

  it('rejects wildcard patterns', () => {
    expect(() => normalizeDomainEntry('*.example.com')).toThrow(InvalidDomainError);
    expect(step).toMatch(/Wildcards are not supported: \*\.example\.com is rejected/);
  });

  it('lets localhost cover every port and treats 127.0.0.1 as another host', () => {
    expect(originMatchesDomains('http://localhost:3000', ['localhost'])).toBe(true);
    expect(originMatchesDomains('http://localhost:5173', ['localhost'])).toBe(true);
    expect(originMatchesDomains('http://127.0.0.1:3000', ['localhost'])).toBe(false);
    expect(normalizeDomainEntry('127.0.0.1')).toBe('127.0.0.1');
    expect(step).toMatch(/localhost covers every port/);
    expect(step).toMatch(/127\.0\.0\.1 is a different host from localhost/);
  });

  it('adds preview-deploy hosts one by one', () => {
    expect(step).toMatch(/Preview-deploy URLs are separate hosts: add each one you use/);
  });

  it('states the entry limit from the code', () => {
    expect(step).toContain(`A project lists up to ${DOMAIN_LIMIT} domains`);
  });

  it('says localhost reports are metered like any other', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'localhost-meter@x.test', 'password123', 'Meter');
    const projectId = crypto.randomUUID();
    const token = `pk_${crypto.randomUUID()}`;
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains, turnstile_secret, turnstile_sitekey) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(projectId, ownerId, 'Local', new Date().toISOString(), 'localhost', '1x0000000000000000000000000000000AA', '1x00000000000000000000AA')
      .run();
    await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), projectId, token, 'local', 'passive', new Date().toISOString())
      .run();
    const { createApp } = await import('./index');
    const { SANDBOX_BILLING_ENV } = await import('./test-env');
    const { currentPeriod, getPeriodUsage } = await import('./db/usage');
    const env = {
      DB: db,
      SCREENSHOTS: { put: vi.fn().mockResolvedValue(undefined) },
      RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
      SUBMIT_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
      UPLOAD_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
      DISTILL_QUEUE: { send: vi.fn().mockResolvedValue(undefined) },
      ...SANDBOX_BILLING_ENV
    } as unknown as Env;
    const response = await createApp().request('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': token, origin: 'http://localhost:5173' },
      body: JSON.stringify({ raw: 'I click Pay and nothing happens', turnstileToken: 'test-token', context: { url: 'http://localhost:5173/checkout', title: 'Checkout', userAgent: 'Mozilla/5.0', viewport: { width: 1440, height: 900 }, language: 'en-US', console: [] } })
    }, env);
    expect(response.status).toBe(201);
    expect(await getPeriodUsage(db, ownerId, currentPeriod())).toMatchObject({ submissions: 1 });
    expect(step).toMatch(/Reports sent from localhost count toward the monthly report allowance \(100 reports on Free\) like any other/);
    expect(RESOURCES_BY_ID.submissions.included.free).toBe(100);
  });
});

describe('quickstart step 4', () => {
  const step = /<h2 id="connect-agent">[\s\S]*?(?=<h2)/.exec(quickstart)?.[0] ?? '';
  const items = [...(/<ol>([\s\S]*?)<\/ol>/.exec(step)?.[1] ?? '').matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => plain(match[1]));

  it('is a checklist that starts with one realistic bug report', () => {
    expect(items.length).toBe(4);
    expect(items[0]).toContain('Send one realistic bug report from your running app');
    expect(items[0]).toContain('“I click Pay and nothing happens”');
    expect(items[0]).toContain('inbox');
  });

  it('creates a Triage key under Access keys', () => {
    expect(items[1]).toContain('settings → agent access → Access keys');
    expect(items[1]).toContain('triage key');
  });

  it('names both commands that run the fix loop', () => {
    expect(items[2]).toContain('/testosaurus:fix');
    expect(items[2]).toContain('Claude Code plugin');
    expect(items[2]).toContain('/mcp__testosaurus__fix_top_issue');
  });

  it('lists what the agent needs', () => {
    expect(items[3]).toContain('git repository');
    expect(items[3]).toContain('test command it can run');
    expect(items[3]).toMatch(/analyzed bug or confusing issue/);
    expect(step).toContain('href="/docs/agents"');
  });

  it('adds no timing claim', () => {
    expect(plain(step)).not.toMatch(/\b(about|within|in) (a|an|one|\d+) (minute|minutes|second|seconds)\b/);
    expect(step).not.toMatch(/throwaway/i);
  });
});

describe('quickstart close and plugin notes', () => {
  it('says testers need no account', () => {
    const done = plain(/<h2>Done<\/h2>[\s\S]*?(?=<h2)/.exec(quickstart)?.[0] ?? '');
    expect(done).toContain('Testers do not need an account. Share your app’s URL; they use the button in the corner.');
  });

  it('tells plugin users how to check the connection', () => {
    const plugin = plain(/<h3 id="plugin">[\s\S]*?(?=<h3|<h2)/.exec(agents)?.[0] ?? '');
    expect(plugin).toContain('run /mcp: plugin:testosaurus:testosaurus should be listed as connected');
    expect(plugin).toContain('/reload-plugins --force');
    expect(plugin).toContain('The first call can take a few seconds');
  });
});

describe('live demo page', () => {
  const text = plain(liveDemo);

  it('no longer promises a key for the demo project', () => {
    expect(text).not.toContain('read-only management key');
    expect(text).not.toContain('Run Testosaurus from your agent');
    expect(text).toContain('The demo project’s inbox is private.');
    expect(text).toContain('start free and follow the quickstart');
    expect(text).toContain('your reports appear in your dashboard and your agent reads them over MCP');
    expect(liveDemo).toContain('href="/docs/quickstart"');
  });
});

describe('beta invitation section', () => {
  const sections = [['quickstart', section(quickstart, 'beta-invitation')], ['pricing', section(pricing, 'beta-invitation')]] as const;

  it.each(sections)('%s has the section', (_name, html) => {
    expect(html).toMatch(/^<h2 id="beta-invitation">Got a beta invitation\?<\/h2>/);
  });

  it.each(sections)('%s puts Free first and never calls it a trial that ends', (_name, html) => {
    const text = plain(html);
    expect(text).toContain('Start on Free.');
    expect(text).toContain('Free is not a trial and has no end date.');
    expect(text).not.toMatch(/required/i);
  });

  it('keeps the quickstart to the upgrade path and sends the full rules to pricing', () => {
    const html = section(quickstart, 'beta-invitation');
    const text = plain(html);
    expect(text).toContain('Open the invitation link while you are signed in with the address that was invited');
    expect(text).toContain(`upgrades the same account to Pro-level access (${PLANS.pro.projectLimit} projects, ${RESOURCES_BY_ID.submissions.included.pro.toLocaleString('en-US')} reports and €${RESOURCES_BY_ID.ai.included.pro / 1_000_000} of included AI analysis a month)`);
    expect(text).toContain('with no card and nothing charged automatically');
    expect(text).toContain('Your project, tokens and reports stay as they are.');
    expect(html).toContain('href="/docs/pricing#beta-invitation"');
  });

  it('states the facts the code proves on the pricing page', () => {
    const text = plain(section(pricing, 'beta-invitation'));
    const allowance = 'of AI credit a month';
    expect(text).toContain('Open the invitation link while you are signed in with the address that was invited.');
    expect(text).toContain('Your project, tokens and reports stay as they are.');
    expect(text).toContain(`${PLANS.pro.projectLimit} projects, ${RESOURCES_BY_ID.seats.included.pro} seats, ${RESOURCES_BY_ID.submissions.included.pro.toLocaleString('en-US')} reports a month, €${RESOURCES_BY_ID.ai.included.pro / 1_000_000} ${allowance}, ${RESOURCES_BY_ID.retention.included.pro}-day retention and no Testosaurus badge`);
    expect(text).toContain('a one-time €10 AI grant');
    expect(text).toContain('No card is needed and nothing is charged automatically.');
    expect(text).toContain('until the end of the UTC month that contains the day 60 days after you claim');
    expect(text).toContain(`${PLANS.free.projectLimit} project, ${RESOURCES_BY_ID.submissions.included.free} reports a month, €${RESOURCES_BY_ID.ai.included.free / 1_000_000} ${allowance} and ${RESOURCES_BY_ID.retention.included.free}-day retention`);
    expect(text).toContain(`Reports older than ${RESOURCES_BY_ID.retention.included.free} days are removed by the next daily purge`);
    expect(text).toContain('tied to one email address');
    expect(text).toContain('expires after 7 days unless the founder picks a different time, up to 30 days');
    expect(text).toContain('cannot be claimed by an account with paid billing');
    expect(text).toContain('We extend founder beta accounts to 2027-03-31.');
    expect(text).not.toMatch(/Dec(ember)? 31|2026-12-31/);
  });

  it('is linked from the pricing page and the quickstart', () => {
    expect(quickstart).toContain('href="#beta-invitation"');
    expect(pricing).toContain('href="#beta-invitation"');
  });
});

describe('beta invitation behaviour behind the docs', () => {
  const email = 'first.tester@example.com';

  async function freeUserWithProject(db: D1Database): Promise<string> {
    const ownerId = await seedUser(db, email, 'password123', 'First Tester');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('proj-first', ownerId, 'First app', '2026-10-20T00:00:00.000Z').run();
    return ownerId;
  }

  it('upgrades the same account, keeps its project and ends on the last day of the UTC month', async () => {
    const db = await createTestD1();
    const ownerId = await freeUserWithProject(db);
    const claimedAt = new Date('2026-11-01T12:00:00.000Z');
    const { token } = await createBetaInvitation(db, 'operator-1', email, undefined, claimedAt);
    const { access } = await claimBetaInvitation(db, ownerId, token, claimedAt);
    expect(access.effectivePlan).toBe('pro');
    expect(access.expiresAt).toBe('2026-12-31T23:59:59.999Z');
    expect(access.sponsoredGrantedMicros).toBe(10_000_000);
    expect(access.purchasesAllowed).toBe(false);
    expect(await db.prepare('SELECT owner_id FROM projects WHERE id = ?').bind('proj-first').first('owner_id')).toBe(ownerId);
    expect(PLANS.pro.projectLimit).toBe(10);
  });

  it('puts the account back on Free when the beta ends', async () => {
    const db = await createTestD1();
    const ownerId = await freeUserWithProject(db);
    const claimedAt = new Date('2026-11-01T12:00:00.000Z');
    const { token } = await createBetaInvitation(db, 'operator-1', email, undefined, claimedAt);
    await claimBetaInvitation(db, ownerId, token, claimedAt);
    const after = await resolveAccountAccess(db, ownerId, new Date('2027-01-01T00:00:00.000Z'));
    expect(after.effectivePlan).toBe('free');
    expect(after.purchasesAllowed).toBe(true);
    expect(PLANS.free.projectLimit).toBe(1);
  });

  it('expires an invitation after 7 days by default and accepts at most 30', async () => {
    const db = await createTestD1();
    const now = new Date('2026-11-01T12:00:00.000Z');
    const { invite } = await createBetaInvitation(db, 'operator-1', email, undefined, now);
    expect(Date.parse(invite.expiresAt) - now.getTime()).toBe(7 * DAY_MS);
    await expect(createBetaInvitation(db, 'operator-1', email, 30, now)).resolves.toBeDefined();
    await expect(createBetaInvitation(db, 'operator-1', email, 31, now)).rejects.toBeInstanceOf(AccountAccessError);
  });

  it('ties the invitation to one email address', async () => {
    const db = await createTestD1();
    const other = await seedUser(db, 'someone.else@example.com', 'password123', 'Other');
    const now = new Date('2026-11-01T12:00:00.000Z');
    const { token } = await createBetaInvitation(db, 'operator-1', email, undefined, now);
    await expect(claimBetaInvitation(db, other, token, now)).rejects.toMatchObject({ status: 403 });
  });

  it('refuses an account with paid billing', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, email, 'password123', 'Payer');
    await applyPlanSync(db, ownerId, 'pro', 'sub_docs_alpha');
    const now = new Date('2026-11-01T12:00:00.000Z');
    const { token } = await createBetaInvitation(db, 'operator-1', email, undefined, now);
    await expect(claimBetaInvitation(db, ownerId, token, now)).rejects.toMatchObject({ status: 409 });
  });

  it('keeps reports for 365 days during the beta and removes those older than 90 days once it has ended', async () => {
    const db = await createTestD1();
    const ownerId = await freeUserWithProject(db);
    const claimedAt = new Date('2026-11-01T12:00:00.000Z');
    const { token } = await createBetaInvitation(db, 'operator-1', email, undefined, claimedAt);
    await claimBetaInvitation(db, ownerId, token, claimedAt);
    const reportDay = new Date('2026-11-02T00:00:00.000Z').toISOString();
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES ('old-report', 'proj-first', 'tok', 'raw', '{}', 'none', ?)").bind(reportDay).run();
    const bucket = { delete: vi.fn().mockResolvedValue(undefined) } as unknown as R2Bucket;
    const env = {} as unknown as Env;
    const count = async (): Promise<number> => Number(await db.prepare("SELECT COUNT(*) AS total FROM submissions WHERE id = 'old-report'").first('total'));

    await purgeExpiredData(db, bucket, env, new Date('2026-12-20T03:00:00.000Z'));
    expect(await count()).toBe(1);

    await purgeExpiredData(db, bucket, env, new Date('2027-02-20T03:00:00.000Z'));
    expect(await count()).toBe(0);
  });
});

describe('changelog', () => {
  const headings = [...changelog.matchAll(/<h2 id="([^"]+)">/g)].map((match) => match[1]);
  const entry = (id: string): string => new RegExp(`<h2 id="${id}">[\\s\\S]*?(?=<h2|$)`).exec(changelog)?.[0] ?? '';

  it('dates the deployed work and keeps Unreleased on top', () => {
    expect(headings[0]).toBe('unreleased');
    const days = headings.slice(1).map((id) => id.slice(0, 10));
    expect(days).toEqual([...days].sort().reverse());
    expect(headings).toEqual(expect.arrayContaining(['2026-10-12', '2026-10-11', '2026-10-10', '2026-09-12-v0-6-0']));
  });

  it('does not bump a version', () => {
    expect(headings.filter((id) => /v0-7|v1-/.test(id))).toEqual([]);
  });

  it('files each item under the day it went live', () => {
    expect(plain(entry('2026-10-12'))).toContain('Connect your coding agent');
    expect(plain(entry('2026-10-12'))).toContain('record_fix writes the result of a fix back to an issue');
    expect(plain(entry('2026-10-12'))).toContain('One search in the dashboard');
    expect(plain(entry('2026-10-11'))).toContain('Reports skipped for lack of credit are analyzed again');
    expect(plain(entry('2026-10-10'))).toContain('Coding runs');
    expect(plain(entry('2026-10-10'))).toContain('Beta access now runs to the end of the UTC month');
    expect(plain(changelog)).not.toContain('Alpha access');
  });

  it('keeps only SDK changes under Unreleased', () => {
    const unreleased = plain(entry('unreleased'));
    expect(unreleased).toContain('Lighter widget');
    expect(unreleased).not.toContain('Connect your coding agent');
    expect(unreleased).not.toContain('Coding runs');
  });
});
