import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PlanId, RESOURCES, RESOURCES_BY_ID, UNLIMITED, formatEuroCents, formatRate } from './monetization';
import { aiDailyCapMicros, aiUnbilledDailyCapMicros } from './config';
import type { Env } from './types';

const SELF_SERVE_PLANS: PlanId[] = ['free', 'pro'];
const METERED = RESOURCES.filter((def) => def.kind === 'metered');
const UNBUILT_FEATURES = /pagerduty|jira|opsgenie|single sign-on|\bsso\b|audit log|data residency|eu residency|custom retention/i;

const html = readFileSync(fileURLToPath(new URL('../docs-src/article/pricing.html', import.meta.url)), 'utf8');
const rawText = html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const text = rawText.toLowerCase();
const flat = rawText.replace(/ ([.,:;])/g, '$1');

const changelog = readFileSync(fileURLToPath(new URL('../public/docs/changelog.html', import.meta.url)), 'utf8');

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pageToken(def: (typeof RESOURCES)[number], included: number): string {
  if (def.id === 'storage') return 'GB';
  const label = def.label.toLowerCase();
  if (included === 1 && label.endsWith('s')) return label.slice(0, -1);
  return label;
}

function expectedIncluded(def: (typeof RESOURCES)[number], plan: PlanId): RegExp {
  const included = def.included[plan];
  return new RegExp(`${escapeRegExp(included.toLocaleString('en-US'))}\\s*\\+?\\s${pageToken(def, included)}`, 'i');
}

describe('pricing docs consistency', () => {
  it('lists every metered overage rate verbatim as formatRate renders it', () => {
    for (const def of METERED) {
      if (def.id === 'ai') continue;
      const rate = formatRate(def, {});
      expect(rate, `missing rate for ${def.id}`).not.toBe('');
      expect(rawText, `page must state the ${def.id} rate`).toContain(rate);
    }
  });

  it('describes ai billing as gateway cost plus the platform fee', () => {
    const ai = RESOURCES_BY_ID.ai;
    expect(ai.overageRateMicros).toBe(1);
    expect(rawText).toContain('catalog base-token rates + 5%');
    expect(text).toMatch(/at the current catalog base-token rates \+ 5%/);
    expect(text).toMatch(/when the balance runs out, distillation pauses/);
  });

  it("shows every self-serve plan's included allowance for each metered resource", () => {
    for (const def of METERED) {
      for (const plan of SELF_SERVE_PLANS) {
        if (def.id === 'ai') {
          if (def.included[plan] === UNLIMITED) {
            expect(text, `page must call ai unlimited on ${plan}`).toMatch(/unlimited[^.]*ai credit/i);
          } else {
            const euros = `€${(def.included[plan] / 1_000_000).toFixed(2)}`;
            expect(rawText, `page must state the ${plan} ai credit`).toMatch(new RegExp(`${escapeRegExp(euros)}\\s+AI credit`, 'i'));
          }
          continue;
        }
        if (def.included[plan] === UNLIMITED) {
          expect(text, `page must call ${def.id} unlimited on ${plan}`).toMatch(
            new RegExp(`unlimited[^.]*${def.label.toLowerCase()}`)
          );
        } else {
          expect(text, `page must state ${def.id} included on ${plan}`).toMatch(
            expectedIncluded(def, plan)
          );
        }
      }
    }
  });

  it('leaves enterprise allowances to the agreement', () => {
    expect(text).toMatch(/agreed enterprise allowances are specified with your plan/);
    expect(text).toMatch(/contact us about enterprise/);
  });

  it('says free stops at the limit for resources without free overage', () => {
    for (const def of METERED) {
      expect(def.overagePlans, `${def.id} must not allow free overage`).not.toContain('free');
    }
    expect(text).toMatch(/stops at the limit/);
    expect(text).toMatch(/stop at limit/);
  });

  it('states the retention window for every plan', () => {
    const retention = RESOURCES_BY_ID.retention;
    expect(text).toContain(`${retention.included.free.toLocaleString('en-US')} days`);
    expect(text).toContain(`${retention.included.pro.toLocaleString('en-US')} days`);
    expect(text).toContain(`${retention.included.enterprise.toLocaleString('en-US')} days`);
    expect(text).not.toMatch(/retention follows your agreement/);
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

  it('states the daily AI cap amount and scope', () => {
    const cap = formatEuroCents(aiDailyCapMicros({} as Env));
    expect(cap).toBe('€2.00');
    expect(rawText).toContain(`daily AI spend cap of ${cap} per workspace per UTC day`);
    expect(text).toContain('reports that arrive after that are skipped, even when credit remains');
    expect(text).not.toContain('are not analyzed');
    expect(text).not.toContain('waits until 00:00 utc');
    expect(text).toMatch(/the daily cap is one value that applies to every plan, enterprise included/);
    expect(text).not.toMatch(/enterprise caps are set by agreement/);
  });

  it('states what is metered and what a call needs before it starts', () => {
    const failedCallLimit = formatEuroCents(aiUnbilledDailyCapMicros({} as Env));
    expect(failedCallLimit).toBe('€0.50');
    expect(rawText).toContain('Every answer a model returns is metered, including an answer that cannot be used and the one automatic retry after it; a call that fails without an answer, such as a timeout or a provider error, is not charged.');
    expect(rawText).toContain("A call starts only when your credit and what is left of the daily cap cover its largest possible cost, the prompt plus the model's longest answer; you pay for the tokens it actually used.");
    expect(rawText).toContain(`Calls that fail without an answer have their own daily limit of ${failedCallLimit} per workspace per UTC day; once a workspace reaches it, analysis pauses until 00:00 UTC, as with the daily cap below.`);
  });

  it('says what a top-up and the daily job do with skipped reports, as reports.html does', () => {
    expect(text).toContain('topping up restores credit and queues the reports skipped for lack of credit again right away');
    expect(text).toContain('a daily job queues the reports skipped by the daily cap again once the cap resets, and the reports skipped for lack of credit again on the next daily run once the workspace has credit');
    expect(text).toContain('otherwise open a report and choose re-analyze');
    expect(text).not.toMatch(/skipped reports are not automatically reprocessed\./);
  });
});

const MANAGED_PAYMENTS_ENTRY =
  "Purchases now go through Stripe Checkout, with Link (Stripe's checkout service) as merchant of record in the countries where Stripe Managed Payments covers the tax; elsewhere Stripe invoices in our name. Pro costs €29 a month with VAT included. You add credit yourself from €10 to €10,000, VAT is added at checkout where it applies, and you get the full amount as credit. Receipts and tax invoices come by email, from Link where it is the merchant of record and otherwise from Stripe in our name, and the card, invoices and cancellation are in the Stripe customer portal. Automatic top-ups and monthly credit are gone, and so are the billing details form and the invoice list in the console. Testosaurus no longer issues its own TESTO-series invoices. A refunded or disputed payment takes back the credit it bought. The terms and the privacy policy are updated for this, effective 2026-12-01.";

const BETA_FIXES_ENTRY =
  "A teammate who confirms their email from a team invitation now lands on the join screen. At the Free app limit, setup offers to connect your agent to the app you already have. The integrations page says when a GitHub organization owner may need to approve Testosaurus, shows when GitHub refuses merge checks for an app's repository, and offers reconnect Linear when Linear's authorization has expired, keeping the default team and each app's team.";

describe('Managed Payments on the pricing page', () => {
  it('prices Pro with VAT included and credit with VAT on top', () => {
    expect(flat).toContain('/mo incl. VAT');
    expect(flat).toContain('Pro is a fixed monthly price with VAT included; credit has VAT added at checkout where it applies, so the credit equals the amount you pick.');
    expect(flat).toContain('Add credit any time with add credit under settings → billing & usage, from €10 to €10,000. VAT is added at checkout where it applies, and the credit is the amount you chose. Credit rolls over and does not expire. Turn on Email me when credit runs low on the same page to get an email before it runs out.');
    expect(flat).toContain('Free and Pro workspaces can add credit.');
  });

  it('scopes the merchant of record to the countries Stripe Managed Payments covers', () => {
    expect(flat).toContain("Payments are processed by Link, Stripe's checkout service. Where Stripe Managed Payments covers the tax, Link is the merchant of record and emails your receipts and tax invoices; elsewhere Stripe invoices in Goose Data's name.");
    expect(flat).not.toMatch(/seller of record/i);
    expect(flat).toContain('manage card and invoices in Stripe');
    expect(flat).toContain('invoices and history');
    expect(flat).toContain('Payment and accounting records are kept as the law requires.');
  });

  it('no longer describes automatic top-ups, monthly credit, TESTO invoices or refunds of used credit', () => {
    expect(text).not.toMatch(/automatic (top-ups?|refills?)/);
    expect(text).not.toContain('refill');
    expect(text).not.toContain('monthly credit');
    expect(text).not.toContain('testo series');
    expect(text).not.toContain('invoice history');
    expect(text).not.toContain('billing details');
    expect(text).not.toContain('exclude vat');
    expect(text).not.toContain('billing and invoicing records');
    expect(text).not.toContain('top up in');
    expect(flat).toContain('Upgrade to Pro or add credit in the dashboard under billing & usage');
  });

  it('announces the founder beta first, with its end date and no card', () => {
    expect(html).toMatch(/<\/h1>\s*<div class="doc-note"><strong>Founder beta:<\/strong> invited founders use Testosaurus at Pro level for free until 2027-03-31\. No card is needed and nothing is charged\. See <a href="#beta-invitation">Got a beta invitation\?<\/a><\/div>/);
    expect(flat).toContain('We extend founder beta accounts to 2027-03-31.');
  });

  it('promises the 30% first-year discount only to founders invited with a discount invitation', () => {
    expect(flat).toContain('Founders invited with a discount invitation get 30% off their first year of Pro after the beta: €20.30 a month including VAT, for 12 months, if they start Pro within 90 days after their beta access ends or live billing is available, whichever comes later.');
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
});

describe('changelog corrections', () => {
  const recoveryNotes = changelog.slice(changelog.indexOf('<h1>Changelog</h1>'), changelog.search(/<h2[^>]*>[^<]*v0\.6\.0/));

  it('corrects the integrations that never shipped and the export contents', () => {
    expect(recoveryNotes).toMatch(/<li>Correction: the PagerDuty, Jira and Opsgenie integrations announced in v0\.4\.0 never shipped/);
    expect(recoveryNotes).toMatch(/<li>Correction: the project export[^<]*manifest of its screenshots and replays[^<]*not the media files/);
  });
});
