// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BetaInvitationPreview } from './access-api';
import { expectFailurePage } from './console-auth-test-kit';
import { PROJECT, bootConsole, createFixture, requestsTo, settle, shutdown, text } from './console-test-kit';
import type { Fixture, FixtureReply, FixtureRequest, Harness } from './console-test-kit';

const TOKEN = 'a'.repeat(64);
const STORED_KEY = 'testosaurus.betaInvite';
const ENDS = '2026-12-31T23:59:59Z';
const EXPIRES_AT = '2026-10-30T12:00:00Z';
const MICROS = 1_000_000;

afterEach(async () => {
  vi.doUnmock('./console-canvas');
  vi.doUnmock('./console-beta-lines');
  vi.doUnmock('../plans');
  vi.doUnmock('../monetization');
  vi.restoreAllMocks();
  await shutdown();
});

function preview(overrides: Partial<BetaInvitationPreview> = {}): BetaInvitationPreview {
  return { available: true, expiresAt: EXPIRES_AT, maskedEmail: 't…@example.test', hasAccount: true, accessEndsAt: ENDS, grantMicros: 10 * MICROS, matchesAccount: true, ...overrides };
}

function betaAccess(): Record<string, unknown> {
  return { kind: 'beta', storedKind: 'beta', active: true, internal: false, commercialPlan: 'free', effectivePlan: 'pro', aiFundingSource: 'sponsored', purchasesAllowed: false, expiresAt: ENDS, sponsoredBalanceMicros: 0, sponsoredGrantedMicros: 10 * MICROS };
}

interface Options {
  preview?: BetaInvitationPreview;
  lookup?: (request: FixtureRequest) => FixtureReply;
  claim?: FixtureReply;
  holder?: boolean;
  fixture?: Partial<Fixture>;
}

function fixtureWith(options: Options = {}): Fixture {
  const fixture = createFixture({
    projects: [],
    access: { access: options.holder ? betaAccess() : null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'owner', ownerEmail: null },
    ...options.fixture
  });
  fixture.route = (request) => {
    if (request.url.pathname === `/api/beta/invitations/${TOKEN}`) return options.lookup ? options.lookup(request) : { status: 200, data: options.preview ?? preview() };
    if (request.url.pathname === '/api/beta/claim' && request.method === 'POST') return options.claim ?? { status: 200, data: { access: betaAccess() } };
    return undefined;
  };
  return fixture;
}

async function open(options: Options = {}, prepare?: () => void): Promise<Harness> {
  return bootConsole(`?ui=console&betaInvite=${TOKEN}`, fixtureWith(options), { prepare });
}

function paper(harness: Harness): HTMLElement {
  return harness.root.querySelector<HTMLElement>('.cxc-paper')!;
}

function button(harness: Harness, name: string): HTMLButtonElement {
  const found = Array.from(harness.root.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node.querySelector('.ui-btn-label') ?? node) === name);
  if (!found) throw new Error(`no button ${name}: ${Array.from(harness.root.querySelectorAll('button')).map(text).join(' | ')}`);
  return found;
}

function heading(harness: Harness): HTMLElement {
  return harness.root.querySelector<HTMLElement>('.cxc-paper h1')!;
}

describe('console claim: which screen runs', () => {
  it('shows the console claim on the canvas for a beta invitation', async () => {
    const harness = await open();
    expect(harness.host.getAttribute('data-ui')).toBe('console');
    expect(harness.root.querySelector('.cxc-canvas[data-ink="auth"]')).not.toBeNull();
    expect(harness.root.getElementById('claim-logout')).toBeNull();
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
    expect(text(heading(harness))).toBe('›claim beta access');
    expect(harness.root.activeElement).toBe(heading(harness));
  });
});

describe('console claim: page titles', () => {
  it('gives the page title back when the front door ends', async () => {
    document.title = 'Original title';
    const harness = await open();
    expect(document.title).toBe('Claim beta access · Testosaurus');
    button(harness, 'not now').click();
    await settle();
    expect(document.title).not.toContain('Claim beta access');
  });

  it('titles the claim screen and the ready moment', async () => {
    const harness = await open();
    expect(document.title).toBe('Claim beta access · Testosaurus');
    button(harness, 'Claim beta access').click();
    await settle();
    expect(document.title).toBe("You're in · Testosaurus");
  });

  it.each([
    [{ matchesAccount: false }, 'Wrong account · Testosaurus'],
    [{ available: false, unavailableReason: 'expired' as const }, 'Invitation expired · Testosaurus'],
    [{ available: false, unavailableReason: 'used' as const }, 'Invitation unavailable · Testosaurus']
  ])('titles the notice for %j', async (overrides, expected) => {
    await open({ preview: preview(overrides) });
    expect(document.title).toBe(expected);
  });

  it('titles the retry screen and then the claim screen after a retry', async () => {
    let calls = 0;
    const harness = await open({
      lookup: () => {
        calls += 1;
        return calls === 1 ? { status: 500, data: { error: 'down' } } : { status: 200, data: preview() };
      }
    });
    expect(document.title).toBe('Your invitation · Testosaurus');
    button(harness, 'Retry').click();
    await settle();
    expect(document.title).toBe('Claim beta access · Testosaurus');
  });
});

describe('console claim: the claim screen', () => {
  it('shows the promise and the three check lines computed from the plan and the preview', async () => {
    const harness = await open();
    const view = paper(harness);
    expect(text(view.querySelector('h2'))).toBe('What you get in the beta');
    expect(text(view.querySelector('.cxb-promise'))).toBe('Beta: Pro until Dec 31, 2026. No card, no automatic charge.');
    const checks = Array.from(view.querySelectorAll('.cxb-check')).map((node) => text(node.lastElementChild));
    expect(Array.from(view.querySelectorAll('.cxb-tick')).map((node) => text(node))).toEqual(['✓', '✓', '✓']);
    expect(checks).toHaveLength(3);
    expect(checks[0]).toMatch(/^\d+ apps and \d+ seats$/);
    expect(checks[1]).toMatch(/^[\d,]+ reports a month$/);
    expect(checks[2]).toBe('€3 of included AI analysis a month, plus a €10 AI grant');
    expect(text(button(harness, 'Claim beta access').querySelector('.hint'))).toBe('⏎');
  });

  it('follows a stubbed plan', async () => {
    const harness = await open({}, () => {
      vi.doMock('../plans', async () => {
        const actual = await vi.importActual<typeof import('../plans')>('../plans');
        return { ...actual, planFor: (id: Parameters<typeof actual.planFor>[0]) => ({ ...actual.planFor(id), projectLimit: id === 'pro' ? 7 : actual.planFor(id).projectLimit }) };
      });
    });
    expect(text(paper(harness).querySelectorAll('.cxb-check')[0].lastElementChild)).toBe('7 apps and 5 seats');
  });

  it('leaves the offer block out when the preview lacks the end date or the grant', async () => {
    const harness = await open({ preview: preview({ accessEndsAt: null }) });
    expect(harness.root.querySelector('.cxb-offer')).toBeNull();
    expect(text(heading(harness))).toBe('›claim beta access');
    expect(() => button(harness, 'Claim beta access')).not.toThrow();
  });

  it('claims the invitation, clears the token and shows the ready moment', async () => {
    const harness = await open();
    button(harness, 'Claim beta access').click();
    await settle();
    expect(requestsTo(harness, '/api/beta/claim', 'POST').map((request) => request.body)).toEqual([{ token: TOKEN }]);
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(harness.root.querySelector('.cxc-canvas[data-ink="moment"]')).not.toBeNull();
    expect(text(heading(harness))).toBe("You're in. Pro until Dec 31, 2026.");
    expect(harness.root.activeElement).toBe(heading(harness));
  });

  it('claims from the Enter key', async () => {
    const harness = await open();
    heading(harness).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await settle();
    expect(requestsTo(harness, '/api/beta/claim', 'POST')).toHaveLength(1);
  });

  it('shows a failed claim in the form alert and keeps the invitation', async () => {
    const harness = await open({ claim: { status: 409, data: { error: '[body.token] this invitation is no longer available' } } });
    button(harness, 'Claim beta access').click();
    await settle();
    expect(text(harness.root.querySelector('.cxc-paper .form-alert'))).toBe('This invitation is no longer available.');
    expect(harness.root.querySelector('.cxc-canvas[data-ink="auth"]')).not.toBeNull();
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
  });

  it('clears the token and opens the console shell on not now', async () => {
    const harness = await open({ fixture: { projects: [{ ...PROJECT }] } });
    button(harness, 'not now').click();
    await settle();
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
  });

  it('signs out and keeps the token on switch account', async () => {
    const harness = await open();
    const link = harness.root.querySelector<HTMLAnchorElement>('.cxc-switch a')!;
    expect(text(link.parentElement)).toBe('not dev@example.com? switch account');
    link.click();
    await settle();
    expect(requestsTo(harness, '/api/auth/sign-out', 'POST')).toHaveLength(1);
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
    expect(harness.root.getElementById('account-trigger')).toBeNull();
    expect(harness.root.getElementById('auth-screen')).toBeNull();
    expect(harness.root.querySelector('.cxc-canvas[data-ink="auth"]')).not.toBeNull();
    expect(text(harness.root.querySelector('.cxc-paper h1'))).toBe('›you\'re invited to the beta');
  });
});

describe('console claim: a failing console screen ends on the failure page', () => {
  it('shows the failure page when the front door cannot open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    document.title = 'Original title';
    const harness = await open({}, () => {
      vi.doMock('./console-canvas', async () => {
        const actual = await vi.importActual<typeof import('./console-canvas')>('./console-canvas');
        return { ...actual, openFrontDoor: () => Promise.reject(new Error('base sheet failed')) };
      });
    });
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
    expect(document.title).toBe('Original title');
  });

  it('shows the failure page when a state throws while it renders', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await open({}, () => {
      vi.doMock('./console-beta-lines', async () => {
        const actual = await vi.importActual<typeof import('./console-beta-lines')>('./console-beta-lines');
        return {
          ...actual,
          betaOfferLines: () => {
            throw new Error('render failed');
          }
        };
      });
    });
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
  });
});

describe('console claim: the other invitation states', () => {
  it('asks for the right account when the invitation is for another address', async () => {
    const harness = await open({ preview: preview({ matchesAccount: false }) });
    expect(text(heading(harness))).toBe('›wrong account');
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe('This invitation is for t…@example.test. Sign in with that address to claim it.');
    expect(() => button(harness, 'Claim beta access')).toThrow();
    button(harness, 'Switch account').click();
    await settle();
    expect(requestsTo(harness, '/api/auth/sign-out', 'POST')).toHaveLength(1);
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
  });

  it('says when the invitation expired, with the date, and opens the dashboard', async () => {
    const harness = await open({ preview: preview({ available: false, unavailableReason: 'expired' }), fixture: { projects: [{ ...PROJECT }] } });
    expect(text(heading(harness))).toBe('›invitation expired');
    const expired = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(EXPIRES_AT));
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe(`This invitation expired on ${expired}. Ask the person who invited you for a new link.`);
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    button(harness, 'Open the dashboard').click();
    await settle();
    expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
  });

  it.each(['used', 'revoked'] as const)('says an invitation that was %s is no longer available', async (reason) => {
    const harness = await open({ preview: preview({ available: false, unavailableReason: reason }) });
    expect(text(paper(harness).querySelector('.cxb-text'))).toBe('This invitation was already used or withdrawn. Ask the person who invited you for a new link.');
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
  });

  it('offers a retry when the lookup fails and recovers on retry', async () => {
    let calls = 0;
    const harness = await open({
      lookup: () => {
        calls += 1;
        return calls === 1 ? { status: 500, data: { error: 'down' } } : { status: 200, data: preview() };
      }
    });
    expect(text(heading(harness))).toBe('›your invitation');
    const note = paper(harness).querySelector('.cxb-text')!;
    expect(note.getAttribute('role')).toBe('alert');
    expect(text(note)).toBe("Couldn't load the invitation. Your invitation is saved; retry to continue.");
    expect(sessionStorage.getItem(STORED_KEY)).toBe(TOKEN);
    button(harness, 'Retry').click();
    await settle();
    expect(text(heading(harness))).toBe('›claim beta access');
  });
});

describe('console claim: the ready moment', () => {
  const connectedKey = { id: 'k1', name: 'Claude Code', prefix: 'tk_1', createdAt: '2026-10-01T00:00:00Z', lastUsedAt: '2026-10-02T00:00:00Z', revokedAt: null };

  async function claimed(fixture: Partial<Fixture>): Promise<Harness> {
    const harness = await open({ fixture: { projects: [{ ...PROJECT }], ...fixture } });
    button(harness, 'Claim beta access').click();
    await settle();
    return harness;
  }

  it('shows the neutral eyebrow, the headline, the body and the pricing link', async () => {
    const harness = await claimed({});
    const view = paper(harness);
    expect(text(view.querySelector('.cxb-eyebrow'))).toBe('beta');
    expect(text(view.querySelector('.cxb-headline'))).toBe("You're in. Pro until Dec 31, 2026.");
    expect(text(view.querySelector('.cxb-body'))).toBe('No card, no automatic charge. Thanks for building with us.');
    const more = view.querySelector<HTMLAnchorElement>('a.cxb-more')!;
    expect(more.getAttribute('href')).toBe('/docs/pricing#beta-invitation');
    expect(text(more)).toBe('What happens after Dec 31 ↗');
    expect(harness.root.querySelector('.cxc-art[data-art="celebrate"]')).not.toBeNull();
  });

  it('sets up the first app when there is none', async () => {
    const harness = await claimed({ projects: [] });
    const primary = button(harness, 'Set up your first app');
    expect(text(primary.querySelector('.hint'))).toBe('⏎');
    expect(harness.root.querySelectorAll('.cxc-paper .ui-btn-ink-primary')).toHaveLength(1);
    primary.click();
    expect(window.location.search).toBe('?view=setup');
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
  });

  it('connects Claude Code when there is an app and no connected agent', async () => {
    const harness = await claimed({ keys: [{ ...connectedKey, lastUsedAt: null }, { ...connectedKey, id: 'k2', revokedAt: '2026-10-03T00:00:00Z' }] });
    button(harness, 'Connect Claude Code').click();
    expect(window.location.search).toBe('?view=settings&section=agent');
  });

  it('opens the inbox when an agent is connected', async () => {
    const harness = await claimed({ keys: [connectedKey] });
    button(harness, 'Open your inbox').click();
    expect(window.location.search).toBe('?view=inbox');
  });

  it('opens the inbox when the state cannot be read', async () => {
    const harness = await claimed({ failPaths: ['/api/management/keys'] });
    expect(() => button(harness, 'Open your inbox')).not.toThrow();
  });

  it('opens the inbox for a workspace member without reading apps', async () => {
    const harness = await claimed({ projects: [], access: { access: betaAccess(), operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'o@example.test' } as never });
    expect(() => button(harness, 'Open your inbox')).not.toThrow();
    expect(() => button(harness, 'Set up your first app')).toThrow();
  });

  it('does not show the ready moment again for a beta that has ended', async () => {
    const ended = { ...betaAccess(), active: false };
    const harness = await open({ preview: preview({ available: false, unavailableReason: 'used' }), fixture: { access: { access: ended, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'owner', ownerEmail: null } as never } });
    expect(text(heading(harness))).toBe('›invitation unavailable');
  });

  it('shows the ready moment again when an invitation is opened again after a claim', async () => {
    const harness = await open({ holder: true, preview: preview({ available: false, unavailableReason: 'used' }), fixture: { projects: [] } });
    expect(requestsTo(harness, '/api/beta/claim', 'POST')).toHaveLength(0);
    expect(sessionStorage.getItem(STORED_KEY)).toBeNull();
    expect(text(heading(harness))).toBe("You're in. Pro until Dec 31, 2026.");
    expect(() => button(harness, 'Set up your first app')).not.toThrow();
  });
});
