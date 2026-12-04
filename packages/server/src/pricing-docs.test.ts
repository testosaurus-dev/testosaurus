import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RESOURCES, RESOURCES_BY_ID, UNLIMITED, formatEuroCents } from './monetization';
import { PLANS } from './plans';
import { aiDailyCapMicros, aiUnbilledDailyCapMicros } from './config';
import type { Env } from './types';

const UNBUILT_FEATURES = /pagerduty|jira|opsgenie|single sign-on|\bsso\b|audit log|data residency|eu residency|custom retention/i;

const html = readFileSync(fileURLToPath(new URL('../docs-src/article/pricing.html', import.meta.url)), 'utf8');
const rawText = html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const text = rawText.toLowerCase();
const flat = rawText.replace(/ ([.,:;])/g, '$1');

const changelog = readFileSync(fileURLToPath(new URL('../public/docs/changelog.html', import.meta.url)), 'utf8');

describe('pricing docs consistency', () => {
  it('states the Pro price, VAT and the flat promise in the title paragraph', () => {
    expect(rawText).toContain('One plan per account. Pro is EUR 9 a month, VAT included. No overage, no top-ups, no metered AI: AI sorting is included.');
    expect(flat).toContain('/mo incl. VAT');
    expect(rawText).toContain('€9');
  });

  it("shows every self-serve plan's included allowance from the constants", () => {
    const res = RESOURCES_BY_ID;
    expect(rawText).toContain(`${res.submissions.included.free} reports a month, all AI-sorted`);
    expect(res.ai_reports.included.free).toBe(res.submissions.included.free);
    expect(rawText).toContain(`${res.ai_reports.included.pro.toLocaleString('en-US')} AI-sorted reports a month; later reports are stored and sorted from the 1st of next month`);
    expect(rawText).toContain(`Pro stores up to ${res.submissions.included.pro.toLocaleString('en-US')} reports a month`);
    expect(rawText).toContain(`${res.storage.included.free} GB storage`);
    expect(rawText).toContain(`${res.storage.included.pro} GB storage`);
    expect(rawText).toContain(`${PLANS.free.projectLimit} app`);
    expect(rawText).toContain(`${PLANS.pro.projectLimit} apps`);
    expect(res.seats.included.free).toBe(2);
    expect(res.seats.included.pro).toBe(UNLIMITED);
    expect(rawText).toContain('You + 1 teammate');
    expect(rawText).toContain('Unlimited teammates');
  });

  it('lists the plan features the brief requires', () => {
    expect(rawText).toContain('Coding-agent access over MCP and the Claude Code plugin');
    expect(rawText).toContain('Powered by Testosaurus badge');
    expect(rawText).toContain('Remove the badge; your accent color, wording and tags');
  });

  it('states the retention window for every plan', () => {
    const retention = RESOURCES_BY_ID.retention;
    expect(rawText).toContain(`${retention.included.free}-day retention`);
    expect(rawText).toContain(`${retention.included.pro}-day retention`);
    expect(text).toContain(`${retention.included.enterprise.toLocaleString('en-US')} days`);
  });

  it('describes what stops at a limit and that nothing is charged beyond the price', () => {
    expect(text).toContain('what stops at a limit');
    expect(text).toContain("reports past free's 100 a month are refused until the 1st of next month");
    expect(text).toContain('pro stores up to 10,000 reports a month and refuses more until the 1st');
    expect(text).toContain('storage and teammates stop at capacity');
    expect(text).toContain('nothing is ever charged beyond the monthly price');
  });

  it('keeps no overage, top-up, prepaid or metered-AI offer on the page', () => {
    expect(text).not.toMatch(/overage rate|prepaid|add credit|top up|topping up|catalog base-token|run it for me|testers|spending policy/);
    expect(rawText).not.toMatch(/€0\.001|€0\.20 \/ GB|€5 \/ seat|€2\.00|€3\.00|€1\.00 AI credit/);
    expect(text).not.toMatch(/cheapest|compliant|eu-hosted/);
    for (const def of RESOURCES) expect(def.overagePlans, `${def.id} must not allow overage`).toEqual([]);
  });

  it('announces the founder beta without a card', () => {
    expect(html).toContain('<h2 id="beta-invitation">Founder beta</h2>');
    expect(rawText).toContain('If we invited you to the founder beta, you keep the free Pro-level access you were promised until its end date, with no card.');
  });

  it('leaves enterprise allowances to the agreement', () => {
    expect(text).toMatch(/agreed enterprise allowances are specified with your plan/);
    expect(text).toMatch(/contact us about enterprise/);
  });

  it('keeps the export and MCP on every tier promise', () => {
    expect(text).toContain('every tier');
    expect(text).toMatch(/export/);
    expect(text).toContain('mcp');
  });

  it('lists no unbuilt integration or Enterprise feature', () => {
    expect(rawText).not.toMatch(UNBUILT_FEATURES);
    expect(text).not.toContain('premium integrations');
  });

  it('names the daily AI limit only as a safety limit, never as a price', () => {
    expect(formatEuroCents(aiDailyCapMicros({} as Env))).toBe('€0.25');
    expect(formatEuroCents(aiUnbilledDailyCapMicros({} as Env))).toBe('€0.10');
    expect(text).toContain('as a safety limit on cost');
    expect(rawText).not.toContain('€0.25');
  });
});

const MANAGED_PAYMENTS_ENTRY =
  "Purchases now go through Stripe Checkout, with Link (Stripe's checkout service) as merchant of record in the countries where Stripe Managed Payments covers the tax; elsewhere Stripe invoices in our name. Pro costs €29 a month with VAT included. You add credit yourself from €10 to €10,000, VAT is added at checkout where it applies, and you get the full amount as credit. Receipts and tax invoices come by email, from Link where it is the merchant of record and otherwise from Stripe in our name, and the card, invoices and cancellation are in the Stripe customer portal. Automatic top-ups and monthly credit are gone, and so are the billing details form and the invoice list in the console. Testosaurus no longer issues its own TESTO-series invoices. A refunded or disputed payment takes back the credit it bought. The terms and the privacy policy are updated for this, effective 2026-12-01.";

const BETA_FIXES_ENTRY =
  "A teammate who confirms their email from a team invitation now lands on the join screen. At the Free app limit, setup offers to connect your agent to the app you already have. The integrations page says when a GitHub organization owner may need to approve Testosaurus, shows when GitHub refuses merge checks for an app's repository, and offers reconnect Linear when Linear's authorization has expired, keeping the default team and each app's team.";

describe('Managed Payments on the pricing page', () => {
  it('scopes the merchant of record to the countries Stripe Managed Payments covers', () => {
    expect(flat).toContain('Pro is a fixed monthly price with VAT included.');
    expect(flat).toContain("Payments are processed by Link, Stripe's checkout service. Where Stripe Managed Payments covers the tax, Link is the merchant of record and emails your receipts and tax invoices; elsewhere Stripe invoices in Goose Data's name.");
    expect(flat).not.toMatch(/seller of record/i);
    expect(flat).toContain('manage card and invoices in Stripe');
    expect(flat).toContain('invoices and history');
    expect(flat).toContain('Payment and accounting records are kept as the law requires.');
  });

  it('no longer describes credit purchases, top-ups, TESTO invoices or refunds of used credit', () => {
    expect(text).not.toMatch(/automatic (top-ups?|refills?)/);
    expect(text).not.toContain('refill');
    expect(text).not.toContain('monthly credit');
    expect(text).not.toContain('testo series');
    expect(text).not.toContain('invoice history');
    expect(text).not.toContain('billing details');
    expect(text).not.toContain('top up in');
    expect(flat).toContain('Upgrade to Pro in the dashboard under billing & usage');
  });
});

describe('Managed Payments in the changelog', () => {
  const unreleased = /<h2 id="unreleased">[\s\S]*?<\/ul>/.exec(changelog)?.[0] ?? '';
  const entries = [...unreleased.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => match[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());

  it('carries one entry for the Stripe Checkout change, scoped like the terms', () => {
    expect(entries).toContain(MANAGED_PAYMENTS_ENTRY);
    expect(unreleased).not.toMatch(/seller of record/i);
  });

  it('carries one entry for the beta fixes of this release', () => {
    expect(entries).toContain(BETA_FIXES_ENTRY);
  });

  it('leads with the flat price from the constants and says it replaces the earlier billing entries', () => {
    const flatEntry = entries[0] ?? '';
    expect(flatEntry).toContain('Pro is now €9 a month, VAT included.');
    expect(flatEntry).toContain('this replaces the €29 price and the extra-usage rules described below');
    expect(flatEntry).toContain(`Free sorts ${RESOURCES_BY_ID.ai_reports.included.free} reports a month and Pro sorts ${RESOURCES_BY_ID.ai_reports.included.pro.toLocaleString('en-US')}.`);
  });
});

describe('changelog corrections', () => {
  const recoveryNotes = changelog.slice(changelog.indexOf('<h1>Changelog</h1>'), changelog.search(/<h2[^>]*>[^<]*v0\.6\.0/));

  it('corrects the integrations that never shipped and the export contents', () => {
    expect(recoveryNotes).toMatch(/<li>Correction: the PagerDuty, Jira and Opsgenie integrations announced in v0\.4\.0 never shipped/);
    expect(recoveryNotes).toMatch(/<li>Correction: the project export[^<]*manifest of its screenshots and replays[^<]*not the media files/);
  });
});
