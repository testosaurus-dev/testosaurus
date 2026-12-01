// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OfferProgram, OwnerOffers } from './offers';
import { expectFailurePage } from './console-auth-test-kit';
import { PROJECT, bootConsole, createFixture, requestsTo, settle, shutdown, text } from './console-test-kit';
import type { Fixture, FixtureReply, FixtureRequest, Harness } from './console-test-kit';

const TOKEN = 'b'.repeat(64);
const BETA_TOKEN = 'a'.repeat(64);
const STORED_KEY = 'testosaurus.discountInvite';
const BETA_KEY = 'testosaurus.betaInvite';
const EXPIRES = '2026-10-30T12:00:00Z';
const BETA_ENDS = '2026-12-31T23:59:59Z';
const DAY = 24 * 60 * 60 * 1000;

afterEach(async () => {
  vi.doUnmock('./console-canvas');
  vi.doUnmock('./offers');
  vi.restoreAllMocks();
  await shutdown();
});

const PROGRAM: OfferProgram = {
  termsVersion: 'v1',
  referralProgram: 'beta',
  admissionCap: 20,
  admitted: 3,
  placesRemaining: 17,
  rewardMicros: 0,
  friendRewardMicros: 0,
  rewardsPerMonth: 0,
  promoExpiryDays: 0,
  discountPercent: 30,
  discountMonths: 12,
  paidProgramEnabled: false,
  referralsEnabled: false,
  month: '2026-10'
};

function access(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { kind: 'standard', storedKind: null, active: false, internal: false, commercialPlan: 'free', effectivePlan: 'free', aiFundingSource: 'commercial', purchasesAllowed: true, expiresAt: null, sponsoredBalanceMicros: 0, sponsoredGrantedMicros: 0, ...overrides };
}

function betaAccess(): Record<string, unknown> {
  return access({ kind: 'beta', storedKind: 'beta', active: true, effectivePlan: 'pro', aiFundingSource: 'sponsored', purchasesAllowed: false, expiresAt: BETA_ENDS });
}

const COMMUNITY = { termsVersion: 'v1', percentOff: 30, durationMonths: 12, claimedAt: '2026-10-01T00:00:00Z', betaEndsAt: null };

function offers(overrides: Partial<Record<keyof OwnerOffers, unknown>> = {}): Record<string, unknown> {
  const credit = { availableMicros: 0, reservedMicros: 0, grantedMicros: 0, spentMicros: 0, nextExpiresAt: null, grants: [] };
  return {
    ownerId: 'u1',
    personalAccess: access(),
    program: PROGRAM,
    community: null,
    promotionalCredit: credit,
    referral: null,
    sharing: { eligible: false, code: null, displayName: null, rewardedThisMonth: 0, referrals: [] },
    workspace: { ownerId: 'u1', promotionalCredit: credit },
    ...overrides
  };
}

type Answer = FixtureReply | ((request: FixtureRequest, fixture: Fixture) => FixtureReply);

interface Options {
  inspect?: Answer;
  offers?: Answer;
  claim?: Answer;
  fixture?: Partial<Fixture>;
  search?: string;
  session?: Record<string, string>;
  prepare?: () => void;
}

function preview(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { available: true, expiresAt: EXPIRES, program: PROGRAM, ...overrides };
}

function answer(value: Answer | undefined, fallback: FixtureReply, request: FixtureRequest, fixture: Fixture): FixtureReply {
  if (value === undefined) return fallback;
  return typeof value === 'function' ? value(request, fixture) : value;
}

function fixtureWith(options: Options = {}): Fixture {
  const fixture = createFixture({ projects: [], ...options.fixture });
  fixture.route = (request) => {
    const { pathname } = request.url;
    if (pathname === '/api/offers/discount/inspect' && request.method === 'POST') return answer(options.inspect, { status: 200, data: preview() }, request, fixture);
    if (pathname === '/api/offers' && request.method === 'GET') return answer(options.offers, { status: 200, data: offers() }, request, fixture);
    if (pathname === '/api/offers/discount/claim' && request.method === 'POST') return answer(options.claim, { status: 200, data: { access: access(), community: COMMUNITY } }, request, fixture);
    return undefined;
  };
  return fixture;
}

async function open(options: Options = {}): Promise<Harness> {
  return bootConsole(options.search ?? `?discountInvite=${TOKEN}`, fixtureWith(options), { prepare: options.prepare, session: options.session });
}

function paper(harness: Harness): HTMLElement {
  return harness.root.querySelector<HTMLElement>('.cxc-paper')!;
}

function heading(harness: Harness): HTMLElement {
  return harness.root.querySelector<HTMLElement>('.cxc-paper h1')!;
}

function button(harness: Harness, name: string): HTMLButtonElement {
  const found = Array.from(harness.root.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node.querySelector('.ui-btn-label') ?? node) === name);
  if (!found) throw new Error(`no button ${name}: ${Array.from(harness.root.querySelectorAll('button')).map(text).join(' | ')}`);
  return found;
}

function hasButton(harness: Harness, name: string): boolean {
  return Array.from(harness.root.querySelectorAll<HTMLButtonElement>('button')).some((node) => text(node.querySelector('.ui-btn-label') ?? node) === name);
}

function beyondTerms(harness: Harness): string {
  const copy = paper(harness).cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.cxb-terms').forEach((node) => node.remove());
  return text(copy);
}

function posts(harness: Harness, path: string): unknown[] {
  return requestsTo(harness, path, 'POST').map((request) => request.body);
}

function enter(target: Element): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
}

function hours(from: number): string {
  return new Date(Date.now() + from).toISOString();
}

describe('discount claim: the claim screen', () => {
  it('opens on the auth canvas with the terms, the expiry line and no classic screen', async () => {
    const harness = await open();
    expect(harness.host.getAttribute('data-ui')).toBe('console');
    expect(harness.root.querySelector('.cxc-canvas[data-ink="auth"]')).not.toBeNull();
    expect(text(heading(harness))).toBe('›claim your discount');
    expect(harness.root.activeElement).toBe(heading(harness));
    const terms = paper(harness).querySelector('section.cxb-offer.cxb-terms .offer-terms');
    expect(terms).not.toBeNull();
    expect(text(terms)).toContain('30% off the first year of your first Pro subscription.');
    const expiry = Array.from(paper(harness).querySelectorAll('p.cxb-text')).map(text);
    const expires = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(EXPIRES));
    expect(expiry).toEqual([`This invitation expires on ${expires}. It works only for the address it was sent to.`]);
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
    expect(harness.root.getElementById('claim-logout')).toBeNull();
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(window.location.search).not.toContain('discountInvite');
    expect(window.location.hash).not.toContain('discountInvite');
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
  });

  it('reads the token from the hash of a real invitation link', async () => {
    const harness = await open({ search: `#discountInvite=${TOKEN}` });
    expect(text(heading(harness))).toBe('›claim your discount');
    expect(posts(harness, '/api/offers/discount/inspect')).toEqual([{ token: TOKEN }]);
    expect(window.location.hash).not.toContain('discountInvite');
  });

  it('draws one primary, sentence case with the key hint, and the not now link', async () => {
    const harness = await open();
    const primary = button(harness, 'Claim discount');
    expect(primary.classList.contains('cxb-primary')).toBe(true);
    expect(text(primary.querySelector('.hint'))).toBe('⏎');
    expect(paper(harness).querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    expect(hasButton(harness, 'not now')).toBe(true);
    expect(text(harness.root.querySelector('.cxc-switch'))).toBe('not dev@example.com? switch account');
  });

  it('says nothing about the beta, a grant or places before the claim', async () => {
    const harness = await open();
    expect(beyondTerms(harness)).not.toMatch(/beta|grant|places|60 days|€10/i);
  });

  it('claims once, clears the token and shows the saved state', async () => {
    const harness = await open();
    button(harness, 'Claim discount').click();
    await settle();
    expect(posts(harness, '/api/offers/discount/claim')).toEqual([{ token: TOKEN }]);
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(text(heading(harness))).toBe('›discount saved');
    expect(harness.root.activeElement).toBe(heading(harness));
    expect(paper(harness).querySelector('.cxb-terms .offer-terms')).not.toBeNull();
    expect(harness.root.querySelector('.cxc-canvas[data-ink="auth"]')).not.toBeNull();
  });

  it('claims from the Enter key, but not from a link or a button', async () => {
    const harness = await open();
    enter(button(harness, 'not now'));
    enter(harness.root.querySelector('.cxc-switch a')!);
    await settle();
    expect(posts(harness, '/api/offers/discount/claim')).toHaveLength(0);
    enter(heading(harness));
    await settle();
    expect(posts(harness, '/api/offers/discount/claim')).toEqual([{ token: TOKEN }]);
  });

  it('shows a 403 sentence in the form alert and keeps the token', async () => {
    const harness = await open({ claim: { status: 403, data: { error: 'This discount invitation is unavailable for your account' } } });
    button(harness, 'Claim discount').click();
    await settle();
    expect(text(harness.root.querySelector('.cxc-paper .form-alert'))).toBe('This discount invitation is unavailable for your account.');
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
    expect(text(heading(harness))).toBe('›claim your discount');
  });

  it('shows the server text for a 500 and keeps the token', async () => {
    const harness = await open({ claim: { status: 500, data: { error: 'database exploded' } } });
    button(harness, 'Claim discount').click();
    await settle();
    expect(text(harness.root.querySelector('.cxc-paper .form-alert'))).toBe('Something went wrong on our side. Try again in a minute.');
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
  });

  it('restarts to the sign-in canvas when the claim answers 401', async () => {
    const harness = await open({
      claim: (_request, fixture) => {
        fixture.signedIn = false;
        return { status: 401, data: { error: 'unauthorized' } };
      }
    });
    button(harness, 'Claim discount').click();
    await settle();
    await settle();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(text(heading(harness))).not.toBe('›claim your discount');
  });
});

describe('discount claim: the saved state', () => {
  async function claimed(fixture: Partial<Fixture> = {}, claim?: Answer): Promise<Harness> {
    const harness = await open({ fixture, claim });
    button(harness, 'Claim discount').click();
    await settle();
    return harness;
  }

  it('shows the beta line with the end date when the returned access is an active beta', async () => {
    const harness = await claimed({}, { status: 200, data: { access: betaAccess(), community: COMMUNITY } });
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe('Beta: Pro until Dec 31, 2026.');
  });

  it.each([
    ['a standard account', access()],
    ['an ended beta', { ...betaAccess(), active: false }],
    ['a beta without an end date', { ...betaAccess(), expiresAt: null }]
  ])('says nothing about the beta for %s', async (_name, returned) => {
    const harness = await claimed({}, { status: 200, data: { access: returned, community: COMMUNITY } });
    expect(paper(harness).querySelector('.cxb-text')).toBeNull();
    expect(beyondTerms(harness)).not.toMatch(/beta/i);
  });

  it('sets up the first app when there is none and writes the address', async () => {
    const harness = await claimed({ projects: [] });
    expect(paper(harness).querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    const primary = button(harness, 'Set up your first app');
    expect(text(primary.querySelector('.hint'))).toBe('⏎');
    primary.click();
    expect(window.location.search).toBe('?view=setup');
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    await settle();
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
  });

  it('connects Claude Code when there is an app and no connected agent', async () => {
    const harness = await claimed({ projects: [{ ...PROJECT }], keys: [] });
    button(harness, 'Connect Claude Code').click();
    expect(window.location.search).toBe('?view=settings&section=agent');
  });

  it('opens the inbox when an agent is connected', async () => {
    const key = { id: 'k1', name: 'Claude Code', prefix: 'tk_1', createdAt: '2026-10-01T00:00:00Z', lastUsedAt: '2026-10-02T00:00:00Z', revokedAt: null };
    const harness = await claimed({ projects: [{ ...PROJECT }], keys: [key] });
    button(harness, 'Open your inbox').click();
    expect(window.location.search).toBe('?view=inbox');
  });

  it('skips the claim when the discount is already saved and clears the token', async () => {
    const harness = await open({ offers: { status: 200, data: offers({ community: COMMUNITY, personalAccess: betaAccess() }) } });
    expect(posts(harness, '/api/offers/discount/claim')).toHaveLength(0);
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(text(heading(harness))).toBe('›discount saved');
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe('Beta: Pro until Dec 31, 2026.');
  });
});

describe('discount claim: the other states', () => {
  it('says an invitation past its end date expired, with the date, and opens the dashboard', async () => {
    const past = hours(-3 * DAY);
    const harness = await open({ inspect: { status: 200, data: preview({ available: false, expiresAt: past }) }, fixture: { projects: [{ ...PROJECT }] } });
    expect(text(heading(harness))).toBe('›invitation unavailable');
    const shown = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(past));
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe(`This invitation expired on ${shown}. Ask the person who invited you for a new link.`);
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(posts(harness, '/api/offers/discount/claim')).toHaveLength(0);
    button(harness, 'Open the dashboard').click();
    await settle();
    expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
  });

  it.each([null, 'future'])('says an unavailable invitation with end date %s was used or withdrawn', async (expiresAt) => {
    const harness = await open({ inspect: { status: 200, data: preview({ available: false, expiresAt: expiresAt === null ? null : hours(3 * DAY) }) } });
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe('This invitation was already used or withdrawn. Ask the person who invited you for a new link.');
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
  });

  it('keeps an internal account away from the claim', async () => {
    const harness = await open({ offers: { status: 200, data: offers({ personalAccess: access({ kind: 'internal', storedKind: 'internal', internal: true, aiFundingSource: 'internal' }) }) }, fixture: { projects: [{ ...PROJECT }] } });
    expect(text(heading(harness))).toBe('›claim your discount');
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe("Internal accounts already have company-funded access and can't claim this offer.");
    expect(hasButton(harness, 'Claim discount')).toBe(false);
    expect(paper(harness).querySelector('form')).toBeNull();
    button(harness, 'Open the dashboard').click();
    await settle();
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
  });

  it.each([
    ['a 500', { status: 500, data: { error: 'down' } }],
    ['a network error', null]
  ])('offers a retry after %s on the lookup and shows the claim on retry', async (_name, failure) => {
    let calls = 0;
    const harness = await open({
      inspect: () => {
        calls += 1;
        if (calls > 1) return { status: 200, data: preview() };
        if (failure) return failure;
        throw new TypeError('Failed to fetch');
      }
    });
    expect(text(heading(harness))).toBe('›your invitation');
    const note = paper(harness).querySelector('.cxb-text')!;
    expect(note.getAttribute('role')).toBe('alert');
    expect(text(note)).toBe("Couldn't load the invitation. Your invitation is saved; retry to continue.");
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
    expect(document.title).toBe('Your invitation · Testosaurus');
    button(harness, 'Retry').click();
    await settle();
    expect(text(heading(harness))).toBe('›claim your discount');
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
  });

  it('restarts to the sign-in canvas when the lookup answers 401', async () => {
    const harness = await open({
      inspect: (_request, fixture) => {
        fixture.signedIn = false;
        return { status: 401, data: { error: 'unauthorized' } };
      }
    });
    await settle();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
  });

  it('clears the token and opens the console shell on not now', async () => {
    const harness = await open({ fixture: { projects: [{ ...PROJECT }] } });
    button(harness, 'not now').click();
    await settle();
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(posts(harness, '/api/offers/discount/claim')).toHaveLength(0);
    expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
  });

  it('signs out and keeps the token on switch account, and the sign-in canvas shows the terms', async () => {
    const harness = await open();
    const link = harness.root.querySelector<HTMLAnchorElement>('.cxc-switch a')!;
    link.click();
    await settle();
    expect(posts(harness, '/api/auth/sign-out')).toHaveLength(1);
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
    expect(harness.root.getElementById('account-trigger')).toBeNull();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(harness.root.querySelector('.cxc-canvas .offer-terms')).not.toBeNull();
  });

  it('shows the discount claim first when both tokens are stored, then the beta claim after not now', async () => {
    const harness = await open({
      search: '',
      session: { [STORED_KEY]: TOKEN, [BETA_KEY]: BETA_TOKEN },
      fixture: { projects: [{ ...PROJECT }] }
    });
    expect(text(heading(harness))).toBe('›claim your discount');
    harness.fixture.route = ((previous) => (request: FixtureRequest): FixtureReply | undefined => {
      if (request.url.pathname === `/api/beta/invitations/${BETA_TOKEN}`) {
        return { status: 200, data: { available: true, expiresAt: EXPIRES, maskedEmail: 't…@example.test', hasAccount: true, accessEndsAt: BETA_ENDS, grantMicros: 10_000_000, matchesAccount: true } };
      }
      return previous?.(request);
    })(harness.fixture.route);
    button(harness, 'not now').click();
    await settle();
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(sessionStorage.getItem(BETA_KEY)).toBe(BETA_TOKEN);
    expect(text(heading(harness))).toBe('›claim beta access');
  });
});

describe('discount claim: failures', () => {
  it('ends on the failure page when the front door cannot open, and Retry boots again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    document.title = 'Original title';
    let rejected = false;
    const harness = await open({
      prepare: () => {
        vi.doMock('./console-canvas', async (importOriginal) => {
          const actual = await importOriginal<typeof import('./console-canvas')>();
          return {
            ...actual,
            openFrontDoor: (signal: AbortSignal) => {
              if (rejected) return actual.openFrontDoor(signal);
              rejected = true;
              return Promise.reject(new Error('no door'));
            }
          };
        });
      }
    });
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
    expect(document.title).toBe('Original title');
    harness.root.getElementById('front-retry')!.click();
    await settle();
    await settle();
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
    expect(text(heading(harness))).toBe('›claim your discount');
  });

  it('ends on the failure page when a render throws, and Retry boots again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let thrown = false;
    const harness = await open({
      prepare: () => {
        vi.doMock('./offers', async (importOriginal) => {
          const actual = await importOriginal<typeof import('./offers')>();
          return {
            ...actual,
            discountTerms: () => {
              if (!thrown) {
                thrown = true;
                throw new Error('render failed');
              }
              return actual.discountTerms();
            }
          };
        });
      }
    });
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
    harness.root.getElementById('front-retry')!.click();
    await settle();
    await settle();
    expect(text(heading(harness))).toBe('›claim your discount');
  });
});

describe('discount claim: copy, titles and the dogfood entry', () => {
  it('shows no project, 60 days, €10 or grant on any discount screen', async () => {
    const seen: string[] = [];
    seen.push(text(paper(await open())));
    seen.push(text(paper(await open({ inspect: { status: 200, data: preview({ available: false, expiresAt: null }) } }))));
    seen.push(text(paper(await open({ offers: { status: 200, data: offers({ personalAccess: access({ internal: true }) }) } }))));
    seen.push(text(paper(await open({ inspect: { status: 500, data: { error: 'down' } } }))));
    const saved = await open();
    button(saved, 'Claim discount').click();
    await settle();
    seen.push(text(paper(saved)));
    for (const shown of seen) {
      expect(shown.length).toBeGreaterThan(0);
      expect(shown).not.toMatch(/project|60 days|€10|grant/i);
    }
  });

  it('loads no report widget when the access carries one', async () => {
    const harness = await open({ fixture: { access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'owner', ownerEmail: null, feedbackWidget: { apiKey: 'pk_test-dashboard-widget' } } } });
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(document.getElementById('testosaurus-sdk')).toBeNull();
    expect(document.querySelector('script[src*="testosaurus"]')).toBeNull();
    expect(document.getElementById('testosaurus-root')).toBeNull();
    expect((window as unknown as { Testosaurus?: unknown }).Testosaurus).toBeUndefined();
  });

  it('titles every state and gives the original title back when the front door ends', async () => {
    document.title = 'Original title';
    const harness = await open();
    expect(document.title).toBe('Claim your discount · Testosaurus');
    button(harness, 'Claim discount').click();
    await settle();
    expect(document.title).toBe('Discount saved · Testosaurus');
    button(harness, 'Set up your first app').click();
    await settle();
    expect(document.title).not.toContain('Discount saved');

    await open({ inspect: { status: 200, data: preview({ available: false }) } });
    expect(document.title).toBe('Invitation unavailable · Testosaurus');
    await open({ inspect: { status: 500, data: { error: 'down' } } });
    expect(document.title).toBe('Your invitation · Testosaurus');
    await open({ offers: { status: 200, data: offers({ personalAccess: access({ internal: true }) }) } });
    expect(document.title).toBe('Claim your discount · Testosaurus');
  });
});

describe('discount claim: the terminal twin', () => {
  it('stops typing when the page is gone before the next line', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const harness = await bootConsole(`?discountInvite=${TOKEN}`, fixtureWith(), { fake: true });
      const body = harness.root.querySelector('.cxc-term-body')!;
      const typed = body.children.length;
      expect(typed).toBeGreaterThan(0);
      harness.host.remove();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(body.children.length).toBe(typed);
    } finally {
      vi.useRealTimers();
    }
  });
});
