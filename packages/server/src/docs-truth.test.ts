import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './index';
import { PLANS, planFor } from './plans';
import { createTestD1, SANDBOX_BILLING_ENV, seedUser } from './test-env';
import type { Env } from './types';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = join(serverRoot, '..', '..');
const read = (path: string): string => readFileSync(join(serverRoot, path), 'utf8');
const readRepo = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

const changelog = read('public/docs/changelog.html');
const UNRELEASED_HEADING = /<h2(?: id="unreleased")?>Unreleased(?:<a class="heading-link"[^>]*>[\s\S]*?<\/a>)?<\/h2>\s*/;
const UNRELEASED_LIST = new RegExp(`${UNRELEASED_HEADING.source}<ul>([\\s\\S]*?)<\\/ul>`);

function cutRelease(html: string): string {
  const section = UNRELEASED_LIST.exec(html);
  if (!section) return html;
  const notes = section[0].replace(UNRELEASED_HEADING, '');
  return html.replace(section[0], '').replace('<h1>Changelog</h1>', `<h1>Changelog</h1>\n<h2>2026-10-11 · v0.7.0</h2>\n${notes}`);
}

function notesNewerThanV060(html: string): string {
  return html.slice(html.indexOf('<h1>Changelog</h1>'), html.search(/<h2[^>]*>[^<]*v0\.6\.0/));
}

const pricing = plain(read('docs-src/article/pricing.html'));

describe.each([
  ['with the Unreleased list', changelog],
  ['after release.mjs cuts the next version', cutRelease(changelog)]
])('changelog %s', (_name, html) => {
  const notes = notesNewerThanV060(html);
  const notesText = plain(notes);
  const unreleased = UNRELEASED_LIST.exec(html)?.[1] ?? '';

  it.skipIf(!UNRELEASED_HEADING.test(html))('keeps one Unreleased list that the release script can read', () => {
    expect(unreleased).not.toBe('');
    expect(unreleased).not.toContain('<ul');
  });

  it('keeps the recovered release notes in at least ten entries', () => {
    expect((notes.match(/<li>/g) ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('mentions the recovered features and this round of fixes', () => {
    for (const phrase of [
      /\bissues\b/i,
      /coding runs?/i,
      /draft pull request/i,
      /Connect[- ]an[- ]agent|management keys/i,
      /verified email|verify your email/i,
      /merchant of record/i,
      /Automatic top-ups and monthly credit are gone/i,
      /Terms of Service/,
      /Privacy Policy/,
      /Content Security Policy/i,
      /redact/i
    ]) {
      expect(notesText, String(phrase)).toMatch(phrase);
    }
  });

  it('says what changed in the coding agent tools', () => {
    expect(notesText).toMatch(/issue-changing tools no longer return the analysis text/);
    expect(notesText).toMatch(/coding-run tools list each test as its command, exit code and output size/);
    expect(notesText).toMatch(/get_coding_run[^.]*(last|tail)[^.]*output/);
    expect(notesText).toContain('untrusted_visitor_content');
    expect(notesText).toMatch(/configuration document carries each project's id/);
  });

  it('keeps the corrections of what v0.4.0 and v0.6.0 announced', () => {
    expect(notes).toMatch(/<li>Correction: the PagerDuty, Jira and Opsgenie integrations/);
    expect(notes).toMatch(/<li>Correction: the project export/);
  });

  it('points the released notes at screens that exist', () => {
    expect(html).not.toMatch(/Settings\s*(→|&rarr;|&gt;)\s*Access/);
    expect(html).not.toContain('Settings → General');
    expect(html).toContain('App settings → Installation → Advanced bot protection');
    expect(html).toContain('management keys (read-only or writable), a one-time Connect-an-agent bootstrap flow, and a config API');
  });

  it('carries no stale version or hostname', () => {
    expect(html).not.toContain('workers.dev');
  });
});

describe('billing guides after Managed Payments', () => {
  const dashboard = plain(read('docs-src/article/dashboard.html')).replace(/ ([.,:;])/g, '$1');
  const reports = plain(read('docs-src/article/reports.html')).replace(/ ([.,:;])/g, '$1');
  const agents = plain(read('docs-src/article/agents.html')).replace(/ ([.,:;])/g, '$1');

  it('describes adding credit by hand, with VAT at checkout and the low-credit email', () => {
    expect(dashboard).toContain('your plan, credit, usage alerts and the Stripe customer portal.');
    expect(dashboard).toContain('Adding credit');
    expect(dashboard).toContain('add credit on settings → billing & usage opens Stripe Checkout for €10 to €10,000; VAT is added there where it applies.');
    expect(dashboard).toContain('Turn on Email me when credit runs low there to hear before it runs out.');
    for (const gone of [/automatic top-ups/i, /monthly credit/i, /refill/i, /billing details/i, /and invoices\./]) expect(dashboard).not.toMatch(gone);
  });

  it('says extra usage pauses when credit cannot cover it, without any amount owed', () => {
    const api = plain(read('docs-src/article/api.html'));
    expect(dashboard).toContain('extra usage is on but paused');
    expect(dashboard).toContain('refused until you add credit');
    expect(pricing).toContain('then it pauses until you add credit');
    expect(api).toContain('overageBlocked');
    for (const text of [dashboard, pricing]) {
      expect(text).not.toMatch(/amount owed|next credit pays first|carried as/i);
    }
  });

  it('tells coding runs to wait for credit that the owner adds', () => {
    expect(reports).toContain('Add credit under settings → billing & usage to keep that balance funded.');
    expect(reports).toContain('If credit cannot cover the role\'s run budget, add credit and use Propose fix to retry. Credit never bypasses the role\'s monthly spending limit.');
    for (const gone of [/automatic top-ups/i, /monthly credit/i, /refill/i, /automatic funding/i]) expect(reports).not.toMatch(gone);
  });

  it('says an organization owner may need to approve the OAuth app before GitHub allows the checks', () => {
    expect(agents).toContain('If the repository belongs to a GitHub organization, an organization owner may need to approve the Testosaurus OAuth app first; until then GitHub refuses the checks, and settings → integrations shows it on the app\'s row.');
  });
});

describe('pricing page', () => {
  it('states the periods in UTC', () => {
    expect(pricing).toContain('calendar month (UTC)');
  });

  it('says everything stops at its limit by default, with opt-in overage under billing & usage', () => {
    expect(pricing).toMatch(/stops at (its|the) (included )?limit by default/);
    expect(pricing).toMatch(/opt in/i);
    expect(pricing).toContain('billing & usage');
    expect(pricing).not.toContain('Usage & billing');
    expect(pricing).not.toContain('Usage tab');
  });

  it('explains that prepaid credit pays for coding runs on every plan', () => {
    expect(pricing).toMatch(/prepaid credit[^.]*coding runs[^.]*(every|any) plan|every plan[^.]*prepaid credit[^.]*coding runs/i);
  });

  it('says where receipts, invoices, the card and cancellation live', () => {
    expect(pricing).toContain('invoices and history');
    expect(pricing).toContain('manage card and invoices in Stripe');
    expect(pricing).toContain('Link, Stripe\'s checkout service');
    expect(pricing).toContain('emails your receipts and tax invoices');
    expect(pricing).toMatch(/customer portal/);
    expect(pricing).not.toContain('Invoice history');
    expect(pricing).not.toContain('TESTO series');
  });

  it('says what Enterprise agrees and what is global', () => {
    expect(pricing).toMatch(/agreed[^.]*(allowances|support)/i);
    expect(pricing).not.toMatch(/enterprise caps are set by agreement/i);
    expect(pricing).toContain('The daily cap is one value that applies to every plan, Enterprise included.');
  });

  it('keeps the training promise exactly as the owner approved it', () => {
    expect(pricing).toContain("We never use your data to train models; model requests go through Vercel AI Gateway to the provider you select, under that provider's API terms.");
  });
});

describe('plan limits', () => {
  it('no longer carry a distillation flag', () => {
    for (const plan of Object.values(PLANS)) expect('distillation' in plan).toBe(false);
    expect('distillation' in planFor('pro')).toBe(false);
    expect(read('src/plans.ts')).not.toContain('distillation');
  });

  it('the dashboard type of GET /api/account/plan has no distillation field either', () => {
    expect(read('src/dashboard-app/billing-api.ts')).not.toContain('distillation');
  });

  it('GET /api/account/plan has no distillation field', async () => {
    const db = await createTestD1();
    await seedUser(db, 'plan-docs@x.test', 'password123', 'Plan Docs');
    const env = { DB: db, AUTH_SECRET: 'docs-truth-secret-0123456789abcdefghijklmnop', APP_BASE_URL: 'http://localhost:8787', ...SANDBOX_BILLING_ENV } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'plan-docs@x.test', password: 'password123' }) }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    const response = await app.request('/api/account/plan', { headers: { cookie } }, env);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.plan).toBe('free');
    expect('distillation' in body).toBe(false);
  });
});
