// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootAuth, eyebrow, fill, formAlert, heading, input, mockInbox, reply, signedOutFixture, submit, switchLink, unmockAuth } from './console-auth-test-kit';
import type { Answer, InboxCalls } from './console-auth-test-kit';
import { requestsTo, settle, shutdown, text } from './console-test-kit';
import type { BootOptions } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  vi.doUnmock('./access-api');
  unmockAuth();
  vi.restoreAllMocks();
  await shutdown();
});

const TOKEN = 'a'.repeat(64);
const INVITATION = `GET /api/beta/invitations/${TOKEN}`;
const BETA_SESSION = { 'testosaurus.betaInvite': TOKEN };
const LINES = {
  promise: 'Beta: Pro until Dec 31, 2026. No card, no automatic charge.',
  checks: ['10 apps and 5 seats', '10,000 reports a month', '€3 of AI analysis a month, plus a €10 AI grant']
};

function preview(overrides: Record<string, unknown> = {}): ReturnType<typeof reply> {
  return reply(200, { available: true, expiresAt: '2026-11-30T00:00:00Z', maskedEmail: 't…@example.test', hasAccount: false, accessEndsAt: '2026-12-31T00:00:00Z', grantMicros: 10_000_000, matchesAccount: null, ...overrides });
}

function withLines(): BootOptions['prepare'] {
  return () => {
    vi.doMock('./console-beta-lines', () => ({ betaOfferLines: () => LINES }));
  };
}

async function landing(answer: Answer, prepare?: BootOptions['prepare'], extra: Record<string, Answer> = {}): ReturnType<typeof bootAuth> {
  return bootAuth('?ui=console', signedOutFixture({ [INVITATION]: answer, ...extra }), { session: BETA_SESSION, prepare });
}

describe('beta invitation landing', () => {
  it('shows the promise, the three check lines and the masked address', async () => {
    const harness = await landing(preview(), withLines());
    expect(eyebrow(harness)).toBe('■ beta invitation');
    expect(heading(harness)).toBe("›you're invited to the beta");
    expect(text(harness.root.querySelector('.cxl-promise'))).toBe(LINES.promise);
    const checks = Array.from(harness.root.querySelectorAll('.cxl-checks li'));
    expect(checks.map((item) => text(item))).toEqual(LINES.checks.map((line) => `✓${line}`));
    expect(checks.every((item) => item.querySelector('[aria-hidden="true"]')?.textContent === '✓')).toBe(true);
    expect(text(harness.root.querySelector('.cxl-for'))).toBe('This invitation is for t…@example.test.');
    expect(input(harness, 'auth-email').value).toBe('');
    expect(text(harness.root.getElementById('auth-submit'))).toBe('Join the beta⏎');
    expect(text(switchLink(harness))).toBe('already have an account? sign in to claim →');
    expect(document.title).toBe("You're invited to the beta · Testosaurus");
    expect(harness.root.querySelector('.cxc-foot')?.childElementCount).toBe(0);
    expect(requestsTo(harness, `/api/beta/invitations/${TOKEN}`)).toHaveLength(1);
  });

  it.each([{ accessEndsAt: null }, { grantMicros: null }])('shows neither the promise nor the lines when the preview lacks the end date or the grant (%j)', async (missing) => {
    const harness = await landing(preview(missing));
    expect(heading(harness)).toBe("›you're invited to the beta");
    expect(harness.root.querySelector('.cxl-promise')).toBeNull();
    expect(harness.root.querySelector('.cxl-checks')).toBeNull();
    expect(text(harness.root.querySelector('.cxl-for'))).toBe('This invitation is for t…@example.test.');
  });

  it('computes the promise and the three lines from the real module and the preview', async () => {
    const harness = await landing(preview());
    expect(text(harness.root.querySelector('.cxl-promise'))).toBe('Beta: Pro until Dec 31, 2026. No card, no automatic charge.');
    const checks = Array.from(harness.root.querySelectorAll('.cxl-checks li')).map((item) => text(item));
    expect(checks).toHaveLength(3);
    expect(checks[0]).toMatch(/^✓\d+ apps and \d+ seats$/);
    expect(checks[1]).toMatch(/^✓[\d,]+ reports a month$/);
    expect(checks[2]).toBe('✓€3 of included AI analysis a month, plus a €10 AI grant');
  });

  it('leaves out the address line when the preview has no masked address', async () => {
    const harness = await landing(preview({ maskedEmail: null }), withLines());
    expect(harness.root.querySelector('.cxl-for')).toBeNull();
  });

  it('signs up with the invitation still stored, as the beta joiner', async () => {
    const inbox: InboxCalls = { states: [], signals: [] };
    const harness = await landing(preview(), () => {
      withLines()!();
      mockInbox(inbox);
    }, { 'POST /api/auth/sign-up/email': reply(200, {}) });
    fill(harness, 'auth-name', 'Maya Okafor');
    fill(harness, 'auth-email', 'maya@example.com');
    fill(harness, 'auth-password', 'correct horse');
    await submit(harness);
    const body = requestsTo(harness, '/api/auth/sign-up/email', 'POST')[0].body as { callbackURL: string };
    expect(body.callbackURL).toContain(`betaInvite=${TOKEN}`);
    expect(inbox.states).toEqual([{ kind: 'check-inbox', email: 'maya@example.com', send: false }]);
  });

  it('starts on sign in for an invited address that already has an account, with the switch inverted', async () => {
    const harness = await landing(preview({ hasAccount: true }), withLines());
    expect(eyebrow(harness)).toBe('■ beta invitation');
    expect(harness.root.getElementById('auth-name')).toBeNull();
    expect(text(harness.root.getElementById('auth-submit'))).toBe('Sign in⏎');
    expect(text(switchLink(harness))).toBe('new here? join the beta →');
    expect(text(harness.root.querySelector('.cxl-for'))).toBe('This invitation is for t…@example.test.');
    expect(harness.root.getElementById('auth-email')?.closest('.ui-field')?.nextElementSibling?.classList.contains('cxl-for')).toBe(true);
    switchLink(harness).click();
    await settle();
    expect(text(harness.root.getElementById('auth-submit'))).toBe('Join the beta⏎');
    expect(text(switchLink(harness))).toBe('already have an account? sign in to claim →');
  });

  it('says an expired invitation expired, with its date, and offers plain sign up', async () => {
    const harness = await landing(preview({ available: false, unavailableReason: 'expired', expiresAt: '2026-10-30T12:00:00Z' }), withLines());
    expect(text(harness.root.querySelector('.cxl-aside'))).toBe('This invitation has expired. It was valid until Oct 30, 2026. Ask the person who invited you for a new link.');
    expect(heading(harness)).toBe('›start free');
    expect(harness.root.querySelector('.cxl-checks')).toBeNull();
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBeNull();
  });

  it.each(['used', 'revoked'])('says a %s invitation was used or withdrawn', async (reason) => {
    const harness = await landing(preview({ available: false, unavailableReason: reason }));
    expect(text(harness.root.querySelector('.cxl-aside'))).toBe('This invitation was already used or withdrawn. Ask the person who invited you for a new link.');
    expect(heading(harness)).toBe('›start free');
    expect(text(harness.root.getElementById('auth-submit'))).toBe('Start free⏎');
  });

  it('shows plain sign up, and keeps the invitation, when the preview cannot be loaded', async () => {
    const harness = await landing(reply(500, { error: 'down' }));
    expect(heading(harness)).toBe('›start free');
    expect(harness.root.querySelector('.cxl-aside')).toBeNull();
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBe(TOKEN);
  });

  it('shows plain sign up when the preview never answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const harness = await bootAuth('?ui=console', signedOutFixture(), {
      session: BETA_SESSION,
      fake: true,
      prepare: async () => {
        const actual = await vi.importActual<typeof import('./access-api')>('./access-api');
        vi.doMock('./access-api', () => ({ ...actual, inspectBetaInvitation: () => new Promise(() => undefined) }));
      }
    });
    expect(harness.root.querySelector('.cxc-paper .skel')).not.toBeNull();
    expect(heading(harness)).toBe('');
    await vi.advanceTimersByTimeAsync(6_500);
    expect(heading(harness)).toBe('›start free');
    expect(harness.root.querySelector('.cxl-aside')).toBeNull();
    vi.doUnmock('./access-api');
  });
});

describe('workspace invitation', () => {
  const WORKSPACE = 'cd'.repeat(16);

  it('names the workspace, prefills the invited address and starts on sign up', async () => {
    const fixture = signedOutFixture({ 'GET /api/members/invite': reply(200, { ownerEmail: 'owner@example.com', email: 'invited@example.com' }) });
    const harness = await bootAuth('?ui=console', fixture, { session: { testosaurus_invite_token: WORKSPACE } });
    expect(text(harness.root.querySelector('.cxl-aside'))).toBe("You're joining the workspace of owner@example.com.");
    expect(text(harness.root.querySelector('.cxl-aside .cxl-owner'))).toBe('owner@example.com');
    expect(heading(harness)).toBe('›join the workspace');
    expect(text(harness.root.querySelector('.cxc-eyebrow'))).toBe('■ workspace invitation');
    expect(harness.root.querySelector('.cxl-promise')).toBeNull();
    expect(harness.root.querySelectorAll('.cxc-foot .cxc-fact')).toHaveLength(0);
    expect(text(harness.root.getElementById('auth-submit'))).toContain('Join the workspace');
    expect(input(harness, 'auth-email').value).toBe('invited@example.com');
    expect(requestsTo(harness, '/api/members/invite')[0].url).toContain(`token=${WORKSPACE}`);
    switchLink(harness).click();
    await settle();
    expect(heading(harness)).toBe('›sign in');
    expect(input(harness, 'auth-email').value).toBe('invited@example.com');
    expect(text(harness.root.querySelector('.cxl-aside'))).toBe("You're joining the workspace of owner@example.com.");
  });

  it('says so when the invitation cannot be found', async () => {
    const fixture = signedOutFixture({ 'GET /api/members/invite': reply(404, { error: 'not found' }) });
    const harness = await bootAuth('?ui=console', fixture, { session: { testosaurus_invite_token: WORKSPACE } });
    expect(text(harness.root.querySelector('.cxl-aside'))).toBe('This workspace invitation could not be found. Ask the person who invited you for a new one.');
  });

  it('adds nothing when the preview fails for another reason', async () => {
    const fixture = signedOutFixture({ 'GET /api/members/invite': reply(500, { error: 'down' }) });
    const harness = await bootAuth('?ui=console', fixture, { session: { testosaurus_invite_token: WORKSPACE } });
    expect(harness.root.querySelector('.cxl-aside')).toBeNull();
    expect(heading(harness)).toBe('›start free');
  });
});

describe('referral and discount offers', () => {
  const REFERRAL = 'ef'.repeat(32);
  const PROGRAM = {
    termsVersion: 'terms-1',
    referralProgram: 'paid',
    admissionCap: 100,
    admitted: 10,
    placesRemaining: 90,
    rewardMicros: 5_000_000,
    friendRewardMicros: 5_000_000,
    rewardsPerMonth: 10,
    promoExpiryDays: 90,
    discountPercent: 30,
    discountMonths: 12,
    paidProgramEnabled: true,
    referralsEnabled: true,
    month: '2026-10'
  };
  const OFFER: Record<string, Answer> = { 'POST /api/referrals/inspect': reply(200, { available: true, displayName: 'Maya', program: PROGRAM }), 'POST /api/auth/sign-up/email': reply(200, {}) };

  async function referral(extra: Record<string, Answer> = {}, prepare?: BootOptions['prepare']): ReturnType<typeof bootAuth> {
    return bootAuth('?ui=console', signedOutFixture({ ...OFFER, ...extra }), { session: { 'testosaurus.referralCode': REFERRAL }, prepare });
  }

  it('shows the offer above the form on sign up with the accept box', async () => {
    const harness = await referral();
    expect(heading(harness)).toBe('›start free');
    expect(text(harness.root.querySelector('.cxc-eyebrow'))).toBe('■ referral');
    expect(text(harness.root.querySelector('.cxl-promise'))).toBe('Create your account and accept the referral terms below.');
    expect(harness.root.querySelectorAll('.cxc-foot .cxc-fact')).toHaveLength(0);
    const block = harness.root.querySelector('.cxl-offer')!;
    expect(text(block.querySelector('.cxl-offer-title'))).toBe('Invited by Maya');
    expect(block.querySelector('.offer-terms')).not.toBeNull();
    expect(text(block.querySelector('.cxl-accept'))).toBe('I accept these referral terms for my new account.');
    expect(block.compareDocumentPosition(harness.root.querySelector('form')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.querySelector('.cxl-offer-head .ui-btn-link')).not.toBeNull();
    expect(text(block.querySelector('.cxl-offer-head'))).toContain('continue without referral');
  });

  it('refuses to sign up until the terms are accepted, then sends the referral', async () => {
    const harness = await referral();
    fill(harness, 'auth-name', 'Jo');
    fill(harness, 'auth-email', 'jo@example.com');
    fill(harness, 'auth-password', 'correct horse');
    await submit(harness);
    expect(formAlert(harness)).toBe('Please accept the displayed referral terms, or continue without referral.');
    expect(requestsTo(harness, '/api/auth/sign-up/email', 'POST')).toHaveLength(0);
    (harness.root.getElementById('referral-accepted') as HTMLInputElement).checked = true;
    await submit(harness);
    const body = requestsTo(harness, '/api/auth/sign-up/email', 'POST')[0].body;
    expect(body).toMatchObject({ referralCode: REFERRAL, referralTermsVersion: 'terms-1', referralAccepted: true });
    expect(sessionStorage.getItem('testosaurus.referralCode')).toBeNull();
  });

  it('drops the offer and the stored code with "continue without referral"', async () => {
    const harness = await referral();
    const skip = Array.from(harness.root.querySelectorAll('.cxl-offer button')).find((node) => text(node) === 'continue without referral') as HTMLButtonElement;
    skip.click();
    expect(harness.root.querySelector('.cxl-offer')).toBeNull();
    expect(text(harness.root.querySelector('.cxc-eyebrow'))).toBe('■ free plan');
    expect(harness.root.activeElement).toBe(harness.root.getElementById('auth-name'));
    expect(text(harness.root.querySelector('.cxl-promise'))).toContain('reports a month');
    expect(harness.root.querySelectorAll('.cxc-foot .cxc-fact')).toHaveLength(3);
    expect(sessionStorage.getItem('testosaurus.referralCode')).toBeNull();
    fill(harness, 'auth-name', 'Jo');
    fill(harness, 'auth-email', 'jo@example.com');
    fill(harness, 'auth-password', 'correct horse');
    await submit(harness);
    expect(requestsTo(harness, '/api/auth/sign-up/email', 'POST')[0].body).not.toHaveProperty('referralCode');
  });

  it('says the offer is unavailable and keeps sign up possible without it', async () => {
    const harness = await referral({ 'POST /api/referrals/inspect': reply(200, { available: false, displayName: null, program: PROGRAM }) });
    expect(text(harness.root.querySelector('.cxl-offer'))).toContain('This referral offer is currently unavailable. You can still create a Free account without it.');
    expect(harness.root.getElementById('referral-accepted')).toBeNull();
  });

  it('says the offer could not be loaded', async () => {
    const harness = await referral({ 'POST /api/referrals/inspect': reply(500, { error: 'down' }) });
    expect(text(harness.root.querySelector('.cxl-offer'))).toContain('The referral offer could not be loaded. Refresh to retry, or continue without the referral.');
  });

  it('explains on the sign-in side that a referral needs a new account', async () => {
    const harness = await referral();
    switchLink(harness).click();
    await settle();
    expect(heading(harness)).toBe('›sign in');
    expect(text(harness.root.querySelector('.cxl-offer'))).toContain('Choose start free to accept this offer with a new account.');
    expect(harness.root.getElementById('referral-accepted')).toBeNull();
  });

  it('shows the discount terms as a note above the sign-up form', async () => {
    const harness = await bootAuth('?ui=console', signedOutFixture(), { session: { 'testosaurus.discountInvite': TOKEN } });
    expect(heading(harness)).toBe('›start free');
    expect(text(harness.root.querySelector('.cxl-offer'))).toContain('30% off the first year of your first Pro subscription.');
    expect(Array.from(harness.root.querySelectorAll('.cxc-foot .cxc-fact')).length).toBe(3);
  });
});
