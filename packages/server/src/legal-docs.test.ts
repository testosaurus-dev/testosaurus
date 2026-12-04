import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESOURCES_BY_ID } from './monetization';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string): string => readFileSync(join(serverRoot, path), 'utf8');

function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&rarr;/g, '→')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

const privacyHtml = read('docs-src/article/privacy-policy.html');
const termsHtml = read('docs-src/article/terms.html');
const dpaHtml = read('docs-src/article/dpa.html');
const pricingHtml = read('docs-src/article/pricing.html');
const privacy = plain(privacyHtml);
const terms = plain(termsHtml);
const dpa = plain(dpaHtml);
const pricing = plain(pricingHtml);
const deleted = plain(read('public/deleted.html'));
const changelog = read('public/docs/changelog.html');
const recoveryNotes = changelog.slice(changelog.indexOf('<h1>Changelog</h1>'), changelog.search(/<h2[^>]*>[^<]*v0\.6\.0/));

const EFFECTIVE = /Effective (\d{4}-\d{2}-\d{2})/;
const PREVIOUS_EFFECTIVE_DATE = '2026-09-02';

async function sdkStorageKeys(): Promise<string[]> {
  const directory = join(serverRoot, '..', 'sdk', 'src');
  const files = (await readdir(directory)).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
  const keys = new Set<string>();
  for (const file of files) {
    for (const match of readFileSync(join(directory, file), 'utf8').matchAll(/'(testosaurus:[a-z-]+)'/g)) keys.add(match[1]);
  }
  return [...keys].sort();
}

describe('effective dates', () => {
  const privacyDate = EFFECTIVE.exec(privacy)?.[1];
  const termsDate = EFFECTIVE.exec(terms)?.[1];

  it('are current on both documents, and the privacy policy is never older than the terms', () => {
    expect(privacyDate).toBeDefined();
    expect(termsDate).toBeDefined();
    expect(privacyDate).not.toBe(PREVIOUS_EFFECTIVE_DATE);
    expect(privacyDate).toBe('2026-12-04');
    expect(termsDate).toBe('2026-12-04');
    expect(EFFECTIVE.exec(dpa)?.[1]).toBe('2026-12-04');
    expect((termsDate ?? '') > '2026-10-09').toBe(true);
    expect((privacyDate ?? '') >= (termsDate ?? '')).toBe(true);
  });

  it('are announced in the changelog, as the policy and the terms promise', () => {
    expect(recoveryNotes).toMatch(/Terms of Service/);
    expect(recoveryNotes).toMatch(/Privacy Policy/);
    expect(recoveryNotes).toContain(privacyDate ?? 'missing');
    expect(recoveryNotes).toContain(termsDate ?? 'missing');
  });
});

describe('Privacy Policy', () => {
  it('states the automatic purge periods that retention.ts applies', () => {
    const { free, pro, enterprise } = RESOURCES_BY_ID.retention.included;
    for (const days of [free, pro, enterprise]) expect(privacy).toContain(`${days.toLocaleString('en-US')} days`);
    expect(privacy).not.toMatch(/kept until you delete them/i);
    expect(privacy).not.toMatch(/cleaned up automatically/i);
  });

  it('qualifies the cleanup of unattached uploads, coding transcripts and accounting records', () => {
    expect(privacy).toMatch(/not attached to a report[^.]*48 hours/);
    expect(privacy).toMatch(/transcript[^.]*(blanked|emptied|cleared)/i);
    expect(privacy).toMatch(/accounting records[^.]*10 years/);
    expect(privacy).toContain("we keep accounting records — Stripe's monthly statements and payout reports, the invoices Stripe issues in our name, our purchase ledger and any e-Factura records — for 10 years");
  });

  it('lists every storage key the widget writes', async () => {
    const keys = await sdkStorageKeys();
    expect(keys.length).toBeGreaterThanOrEqual(6);
    for (const key of keys) expect(privacy, key).toContain(key);
    expect(privacy).not.toMatch(/only to queue reports/i);
  });

  it('names every recipient of personal data', () => {
    for (const recipient of ['Cloudflare', 'Stripe', 'Link', 'Vercel AI Gateway', 'StartCo', 'ANAF', 'e-Factura', 'GitHub', 'Linear']) {
      expect(privacy, recipient).toContain(recipient);
    }
    expect(privacy).toMatch(/Art\. 6\(1\)\(c\)/);
  });

  it('says that Link is the merchant of record only where Stripe Managed Payments covers the tax', () => {
    expect(privacy).toContain("Billing: payments are processed by Link (Sold through Link, LLC), Stripe's checkout service. Where Stripe Managed Payments covers the tax, Link is the merchant of record: it receives your payment and billing details, calculates and pays the VAT, and sends your receipts and invoices. In other countries, Stripe issues the invoice in our name, and we receive the billing details on it so that we can keep our accounting records. Stripe tells us which purchase was paid so we can credit your account.");
    expect(privacy).toContain("When you start a purchase, we send Stripe your account email and an internal account ID so that Stripe can link the payment to your account.");
    expect(privacy).toContain('including Link — checkout, payments, VAT, receipts and invoices, and the customer portal. Where it is the merchant of record, Link acts under its own privacy policy.');
    expect(privacy).not.toMatch(/seller of record/i);
    expect(privacy).not.toMatch(/Link is the merchant of record for these purchases/);
  });

  it('keeps the accountant and e-Factura lines until the accountant answers', () => {
    expect(privacy).toContain("StartCo (Romania) — our accountant, for Stripe's statements and payout reports and for the invoices Stripe issues in our name, which include the buyer's name, address and tax identifier.");
    expect(privacy).toContain("ANAF RO e-Factura — the Romanian tax authority's e-invoicing system receives invoices as a recipient under a legal obligation (GDPR Art. 6(1)(c)).");
  });

  it('describes billing data without the removed refill settings and billing profiles', () => {
    const billing = plain(/<li><strong>Billing data:<\/strong>[\s\S]*?<\/li>/.exec(privacyHtml)?.[0] ?? '');
    expect(billing).toContain('Stripe customer and subscription identifiers, the prepaid balance ledger and usage counters (accepted submissions, storage, AI usage). Your card, billing name, address and any tax ID are entered at Stripe Checkout and are not stored in our database.');
    expect(privacy).not.toMatch(/automatic[- ]refill/i);
    expect(privacy).not.toMatch(/billing profile/i);
    expect(privacy).not.toMatch(/Billing profiles collected/);
    expect(privacy).toContain('legal obligation for accounting records');
    expect(privacy).not.toContain('legal obligation for invoices and accounting records');
    expect(privacy).toContain('Receipts and invoices for purchases come from Link by email or, where Stripe invoices in our name, from Stripe.');
    expect(privacy).not.toContain('Invoices are listed under billing & usage.');
  });

  it('describes the coding-run flow and its source code', () => {
    expect(privacy).toMatch(/coding runs?/i);
    expect(privacy).toMatch(/repository (source )?(code|content)/i);
    expect(privacy).toMatch(/GitHub Actions/);
  });

  it('covers billing data, redaction, masking, analytics and operator access', () => {
    expect(privacy).toMatch(/billing (name|profile)/i);
    expect(privacy).toMatch(/redact/i);
    expect(privacy).toMatch(/mask/i);
    expect(privacy).toContain('Web Analytics');
    expect(privacy).toMatch(/cookieless|cookie-free/i);
    expect(privacy).toMatch(/operator/i);
  });

  it('describes deletion and export as the product delivers them', () => {
    expect(privacy).toMatch(/Payment and accounting records are kept/);
    expect(privacy).not.toMatch(/Billing and invoicing records/);
    expect(privacy).toMatch(/export[^.]*(manifest|settings)[^.]*not (the )?(media|screenshot)/i);
    expect(privacy).not.toMatch(/export all of your data/i);
  });

  it('says which approximate location a coding-agent connection keeps, why, and for how long', () => {
    const security = /<li><strong>Security data:<\/strong>[\s\S]*?<\/li>/.exec(privacyHtml)?.[0] ?? '';
    const text = plain(security);
    expect(text).toMatch(/coding agent[^.]*approximate city and country[^.]*IP address[^.]*agent that starts[^.]*browser that approves[^.]*agent that collects/);
    expect(text).toMatch(/phishing/);
    expect(text).toMatch(/for at most 7 days/);
    expect(text).not.toMatch(/8 days/);
    expect(privacy).toMatch(/Connect requests[^.]*deleted at most 7 days after they are created/);
    expect(privacy).not.toMatch(/8 days/);
    expect(privacy).toMatch(/deleted data can remain in encrypted backups for up to 30 days/);
    expect(privacy).not.toMatch(/precise location|GPS/i);
  });

  it('says in the owner words that sign-up sets a one-hour cookie so that the confirmation link signs in only the browser that signed up', () => {
    const cookies = plain(/<h2>8\. Cookies, local storage and capture<\/h2>[\s\S]*?(?=<h2>9\.)/.exec(privacyHtml)?.[0] ?? '');
    expect(cookies).toContain('The dashboard uses a session cookie for sign-in. During sign-up we also set a cookie for one hour, so that the confirmation link signs in only the browser you signed up in. We use no advertising cookies');
    expect(privacy).toMatch(/Effective 2026-12-04/);
    const entry = new RegExp('<h2 id="2026-10-17">[\\s\\S]*?(?=<h2|$)').exec(changelog)?.[0] ?? '';
    expect(plain(entry)).toContain('during sign-up we set a cookie for one hour so that the confirmation link signs in only the browser you signed up in');
    expect(changelog.match(/<h2 id="2026-10-17">/g)).toHaveLength(1);
  });

  it('names the pull request state reads of the connected repository and keeps the effective date', () => {
    expect(privacy).toMatch(/state of pull requests[^.]*connected repository[^.]*up to 30 days/);
    expect(privacy).toMatch(/Effective 2026-12-04/);
  });

  it('keeps the training promise exactly as the owner approved it', () => {
    expect(privacy).toContain('We never use your data to train models; model requests go through Vercel AI Gateway to the provider you select, under that provider\'s API terms.');
    expect(privacy).not.toMatch(/configurable per deployment/i);
  });
});

describe('reporter emails in the Privacy Policy', () => {
  it('names the roles, the data, the use and the retention', () => {
    expect(privacy).toContain('the app owner is the controller of those addresses and Goose Data S.R.L. is the processor');
    expect(privacy).toContain('We are the controller only for the “never email me” list, which stores a keyed hash of the address');
    expect(privacy).toContain('their email address, the time and version of that consent, and the emails sent about the report');
    expect(privacy).toContain('We never use these addresses for marketing');
    expect(privacy).toMatch(/never shown to coding agents, webhooks or AI models/);
    expect(privacy).toContain('a reporter\'s address is erased 30 days after the fixed email, when the person stops emails, after 180 days, or when the report is deleted');
    expect(privacy).toContain('People who reported a problem can use the stop link in every email we send them');
    expect(privacy).toContain('the model provider that runs AI sorting (the platform\'s standard model on Free and Pro; a selected model on other plans and for coding runs)');
    expect(privacyHtml).toContain('href="/docs/dpa"');
    expect(privacy).toContain('an email for every new report in your apps');
  });
});

describe('Data Processing Addendum', () => {
  it('is in the manifest under Legal and linked from the footer, the terms and the privacy policy', () => {
    const manifest = JSON.parse(read('docs-src/manifest.json')) as { groups: Array<{ name: string; pages: string[] }>; pages: Record<string, { title: string }> };
    expect(manifest.groups.find((group) => group.name === 'Legal')?.pages).toContain('dpa');
    expect(manifest.pages.dpa.title).toBe('Data Processing Addendum');
    expect(read('docs-src/skeleton.html')).toContain('href="/docs/dpa"');
    expect(termsHtml).toContain('href="/docs/dpa"');
    expect(privacyHtml).toContain('href="/docs/dpa"');
  });

  it('covers the Article 28(3) subjects', () => {
    for (const phrase of [
      'Goose Data S.R.L.',
      'documented instructions',
      'bound to confidentiality',
      'TLS',
      'Encrypted backups in a private bucket that expire after 30 days',
      'general authorisation',
      'We email the account owner before a new sub-processor starts',
      'close your account',
      'without undue delay',
      'age out within 30 days',
      'audits',
      'standard contractual clauses or an adequacy decision'
    ]) expect(dpa, phrase).toContain(phrase);
  });

  it('pins the reporter email retention numbers that the server enforces', () => {
    expect(dpa).toContain('Reporter email addresses are erased 30 days after the fixed email, when the person stops emails, after 180 days, or together with the report.');
    expect(plain(read('docs-src/article/widget-customization.html'))).toContain('30 days after the fixed email, when the reporter stops emails, after 180 days, or together with the report');
  });

  it('claims no compliance, certification or EU hosting anywhere in the legal pages', () => {
    for (const text of [dpa, privacy, terms]) {
      expect(text).not.toMatch(/compliant|certified|certification of|EU-hosted|hosted in the EU/i);
    }
    expect(dpa).toContain('It does not claim any certification.');
  });
});

describe('Terms of Service', () => {
  it('drops the statements that no longer match the product', () => {
    expect(terms).not.toContain('requires a valid invite code');
    expect(terms).not.toContain('quota-based');
    expect(terms).not.toContain('distillation is disabled');
    expect(terms).not.toContain('metered unit is the accepted submission');
    expect(terms).not.toContain('reports are kept but distillation');
  });

  it('states the open source licences and keeps the brand reserved', () => {
    expect(terms).toContain('The Testosaurus software is open source.');
    expect(terms).toContain('licensed under the GNU Affero General Public License version 3 (AGPL-3.0-only)');
    expect(terms).toContain('and the widget SDK (the testosaurus-sdk package) under the MIT licence; the source code is at github.com/testosaurus-dev/testosaurus');
    expect(terms).toContain('the Testosaurus name, logo and Testo mascot remain the property of Goose Data S.R.L.');
    expect(terms).not.toContain('is and stays our property');
  });

  it('makes invite codes optional', () => {
    expect(terms).toMatch(/invite code[^.]*optional|optional[^.]*invite code/i);
  });

  it('states the flat price and links the pricing page', () => {
    expect(termsHtml).toContain('href="/docs/pricing"');
    expect(terms).toContain('Free costs nothing. Pro costs EUR 9 a month, VAT included, billed monthly. There is no usage billing, no overage and no top-ups; past an allowance, service stops or waits as described on the pricing page.');
    expect(terms).toContain('Prepaid credit bought before this change stays on your balance, does not expire and pays for managed coding runs');
    expect(terms).not.toMatch(/community discount|catalog token rates|plus 5%|opted in to overage|seat-month/i);
  });

  it('says what happens at a plan limit', () => {
    expect(terms).toContain('Reports past an allowance are refused (on Free, and on Pro beyond 10,000 stored reports a month) or wait for sorting (on Pro beyond 1,000 AI-sorted reports a month, sorted from the 1st of next month).');
    expect(terms).toContain('Nothing is charged beyond the plan price.');
  });

  it('puts the reporter email duties on the customer and ties in the DPA', () => {
    expect(terms).toContain('Do not use reporter email addresses or the replies you send to reporters for marketing or unsolicited messages, and do not submit other people\'s addresses');
    expect(terms).toContain('you are the controller of the email addresses reporters give: you must have a lawful basis, you must tell your users how you handle their address (the privacy-policy address you give is shown next to the field in the widget) and you must handle their requests');
    expect(termsHtml).toContain('href="/docs/dpa"');
    expect(terms).toContain('The Data Processing Addendum forms part of these terms for the personal data in your apps\' reports.');
  });

  it('describes the downgrade to Free with its allowance and retention', () => {
    expect(terms).toMatch(/downgraded to the Free plan and its allowances and retention/);
  });

  it('says who sells, who charges and who handles the tax, scoped to the countries Stripe Managed Payments covers', () => {
    expect(terms).toContain("All prices are in EUR. The Pro price includes VAT. Payments are processed by Link (Sold through Link, LLC), Stripe's checkout service. In the countries where Stripe Managed Payments covers the tax, Link is the merchant of record: it charges you, calculates and pays the VAT, and sends your receipts and invoices. In other countries, Goose Data S.R.L. is responsible for the tax, and Stripe sends the invoice in our name. Goose Data S.R.L. remains the seller of the service everywhere. We never see or store card numbers.");
    expect(terms).not.toContain('exclude VAT');
    expect(terms).not.toContain('which are your responsibility');
    expect(terms).not.toMatch(/seller of record/i);
    expect(terms).not.toMatch(/Link is the merchant of record for these purchases/);
    expect(terms).toMatch(/Each payment gets a receipt and, where required, a tax invoice by email/);
    expect(terms).not.toContain('the invoices are listed in the dashboard');
  });

  it('removes automatic refills and monthly credit, and says how refunds and reversals work', () => {
    expect(terms).not.toMatch(/automatic refill/i);
    expect(terms).not.toMatch(/monthly credit/i);
    expect(terms).not.toMatch(/monthly automatic-purchase/i);
    expect(terms).toMatch(/coding runs?/i);
    expect(terms).toContain('To ask for a refund, email support@testosaurus.dev or, where Link is the merchant of record, contact Link.');
    expect(terms).toContain('Where Link is the merchant of record, it handles refund requests within 60 days of a payment and does not refund a change of mind; Link or Stripe may also refund a payment on its own.');
    expect(terms).toContain('Consumers in the EU keep their statutory withdrawal rights.');
    expect(terms).toContain('If a payment is refunded or reversed, by us, by Link or through a dispute, the credit it bought is removed from your balance, including credit already used, so the balance can go below zero, and usage that draws on it stops until it is above zero again.');
    expect(terms).not.toContain('refunds of unused credit are at our discretion');
  });

  it('covers offers, AI uses, deletion, export and masking', () => {
    expect(terms).toMatch(/promotional/i);
    expect(terms).toMatch(/offer terms/i);
    expect(terms).toMatch(/distillation, issue matching, coding runs/);
    expect(terms).toMatch(/forfeit/i);
    expect(terms).toMatch(/Payment and accounting records are kept/);
    expect(terms).not.toMatch(/Billing and invoicing records/);
    expect(terms).not.toMatch(/ends automatic refills/);
    expect(terms).toContain('Beta access is free: it needs no card, and nothing is charged for it.');
    expect(terms).toContain('data-testosaurus-mask');
    expect(terms).toContain('data-testosaurus-block');
  });

  it('shares the training promise with the privacy policy and the pricing page', () => {
    const promise = 'We never use your data to train models';
    expect(terms).toContain(promise);
    expect(pricing).toContain(promise);
    expect(pricing).not.toContain('Your data is never used to train models.');
  });
});

describe('account deleted page', () => {
  it('says what deletion removes and what the law keeps', () => {
    expect(deleted).toContain('Your apps, reports and connected integrations have been deleted. Payment and accounting records are kept as the law requires.');
    expect(deleted).not.toContain('Billing and invoicing records');
    expect(deleted).not.toContain('All of your data has been removed');
  });
});
