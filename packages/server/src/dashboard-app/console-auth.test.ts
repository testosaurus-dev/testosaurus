// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alertNote, bootAuth, canvasOf, expectFailurePage, eyebrow, focusedId, heading, mockInbox, mockRecovery, signedOutFixture, statusNote, switchLink, unmockAuth, visibleText } from './console-auth-test-kit';
import { requestsTo, settle, shutdown, text } from './console-test-kit';

afterEach(async () => {
  unmockAuth();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await shutdown();
});

const STORED_FLAG = { 'testosaurus.ui': 'console' };
const BETA_TOKEN = 'a'.repeat(64);

async function markEnded(): Promise<void> {
  const front = await import('./console-front');
  front.markSessionEnded();
}

describe('console front door: where a signed-out visitor lands', () => {
  it('shows the sign-in form on the console canvas for a plain visit', async () => {
    const harness = await bootAuth();
    expect(canvasOf(harness)).not.toBeNull();
    expect(harness.root.getElementById('auth-screen')).toBeNull();
    expect(heading(harness)).toBe('›sign in');
    expect(eyebrow(harness)).toBe('■ welcome back');
    expect(text(harness.root.querySelector('.cxc-paper label[for="auth-email"]'))).toBe('email');
    expect(text(harness.root.querySelector('.cxc-paper label[for="auth-password"]'))).toBe('password');
    expect(text(harness.root.getElementById('auth-submit'))).toBe('Sign in⏎');
    expect(text(switchLink(harness))).toBe('new here? start free →');
    expect(statusNote(harness)).toBe('');
    expect(document.title).toBe('Sign in · Testosaurus');
    expect(harness.host.getAttribute('data-ui')).toBe('console');
  });

  it('plays the terminal script on the ink side', async () => {
    const harness = await bootAuth();
    expect(harness.root.querySelector('.cxc-canvas .cxc-term')).not.toBeNull();
    expect(harness.root.querySelector('.cxc-canvas')!.getAttribute('data-ink')).toBe('auth');
  });

  it('stops typing the terminal script once the canvas leaves the page', async () => {
    const harness = await bootAuth();
    const terminal = harness.root.querySelector('.cxc-canvas .cxc-term')!;
    const before = terminal.querySelectorAll('.cxc-line').length;
    harness.root.querySelector('.cxc-canvas')!.remove();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(terminal.querySelectorAll('.cxc-line').length).toBe(before);
  });

  it('opens sign up for ?auth=signup and drops the parameter from the address', async () => {
    const harness = await bootAuth('?ui=console&auth=signup');
    expect(heading(harness)).toBe('›start free');
    expect(eyebrow(harness)).toBe('■ free plan');
    expect(document.title).toBe('Start free · Testosaurus');
    expect(window.location.search).toBe('?ui=console');
  });

  it('opens sign up with the access code for ?code= and keeps the code in the address', async () => {
    const harness = await bootAuth(`?ui=console&code=${'b'.repeat(32)}`);
    expect(heading(harness)).toBe('›start free');
    expect((harness.root.getElementById('auth-invite') as HTMLInputElement).value).toBe('b'.repeat(32));
    expect(window.location.search).toContain('code=');
  });

  it('says "You\'re signed out." and leaves the address exactly /dashboard/', async () => {
    const harness = await bootAuth('?signed-out=1', signedOutFixture(), { storage: STORED_FLAG });
    expect(statusNote(harness)).toBe("You're signed out.");
    expect(harness.root.querySelector('.cxc-note[role="status"]')).not.toBeNull();
    expect(window.location.pathname).toBe('/dashboard/');
    expect(window.location.search).toBe('');
    expect(heading(harness)).toBe('›sign in');
  });

  it('says the session ended after a mid-use 401', async () => {
    const harness = await bootAuth('?ui=console', signedOutFixture(), { prepare: markEnded });
    expect(statusNote(harness)).toBe('Your session ended. Sign in to pick up where you were.');
  });

  it('prefers the signed-out line over the session-ended line', async () => {
    const harness = await bootAuth('?signed-out=1', signedOutFixture(), { storage: STORED_FLAG, prepare: markEnded });
    expect(statusNote(harness)).toBe("You're signed out.");
  });

  it('names the page a deep link was heading for', async () => {
    const harness = await bootAuth('?ui=console&view=settings&section=billing&project=p1');
    expect(statusNote(harness)).toBe('Sign in to open Billing & usage.');
    expect(window.location.search).toContain('view=settings');
    expect(window.location.search).toContain('section=billing');
  });

  it('names the other pages by their titles', async () => {
    expect(statusNote(await bootAuth('?ui=console&view=insights'))).toBe('Sign in to open Insights.');
    expect(statusNote(await bootAuth('?ui=console&view=settings&section=widget'))).toBe('Sign in to open Widget.');
    expect(statusNote(await bootAuth('?ui=console&view=settings'))).toBe('Sign in to open Settings.');
  });

  it('says "this issue" for a link that carries an issue id', async () => {
    const harness = await bootAuth('?ui=console&view=inbox&id=r1');
    expect(statusNote(harness)).toBe('Sign in to open this issue.');
  });

  it('adds no deep-link note for the inbox itself or for an address with no real page', async () => {
    expect(statusNote(await bootAuth('?ui=console&project=p1'))).toBe('');
    expect(statusNote(await bootAuth('?ui=console&view=reportz'))).toBe('');
  });

  it('says the email was confirmed and drops the parameter', async () => {
    const harness = await bootAuth('?ui=console&emailConfirmed=1');
    expect(statusNote(harness)).toBe('Email confirmed. Sign in to continue.');
    expect(window.location.search).toBe('?ui=console');
  });

  it('keeps every other byte of the address when it strips its own parameters', async () => {
    await bootAuth('?ui=console&signed-out=1&carried=a%2Fb%20c&emailConfirmed=1');
    expect(window.location.search).toBe('?ui=console&carried=a%2Fb%20c');
  });

  it('shows the connect variant of sign in with the agent name and keeps the stored code', async () => {
    const harness = await bootAuth('?ui=console&connect=BCDFGHJK&agent=claude-code');
    expect(heading(harness)).toBe('›sign in to approve');
    expect(eyebrow(harness)).toBe('');
    expect(text(harness.root.querySelector('.cxc-paper .cxl-promise'))).toBe('Claude Code is waiting to connect. Sign in to the account it should use.');
    expect(text(switchLink(harness))).toBe('new here? start free →');
    expect(document.title).toBe('Sign in to approve · Testosaurus');
    expect(JSON.parse(sessionStorage.getItem('testosaurus.connect')!)).toEqual({ code: 'BCDFGHJK', agent: 'claude-code' });
    switchLink(harness).click();
    await settle();
    expect(heading(harness)).toBe('›start free');
    expect(JSON.parse(sessionStorage.getItem('testosaurus.connect')!).code).toBe('BCDFGHJK');
  });

  it('names a generic agent when the request has none', async () => {
    const harness = await bootAuth('?ui=console&connect=BCDFGHJK');
    expect(text(harness.root.querySelector('.cxc-paper .cxl-promise'))).toBe('Your coding agent is waiting to connect. Sign in to the account it should use.');
  });

  it('puts the connect variant before a stored beta token', async () => {
    const fixture = signedOutFixture({ [`GET /api/beta/invitations/${BETA_TOKEN}`]: { status: 200, data: { available: true, expiresAt: null, maskedEmail: 't…@example.test', hasAccount: false, accessEndsAt: null, grantMicros: null, matchesAccount: null } } });
    const harness = await bootAuth('?ui=console&connect=BCDFGHJK&agent=codex', fixture, { session: { 'testosaurus.betaInvite': BETA_TOKEN } });
    expect(heading(harness)).toBe('›sign in to approve');
    expect(text(harness.root.querySelector('.cxc-paper .cxl-promise'))).toContain('Codex is waiting to connect');
  });
});

describe('console front door: recovery and inbox states render through the router', () => {
  it('hands the link marker to the recovery module and renders the state it returns', async () => {
    const recovery = { states: [] as unknown[], signals: [] as AbortSignal[], markers: [] as unknown[], flows: [] as unknown[] };
    const harness = await bootAuth('?ui=console&link=verify&error=TOKEN_EXPIRED', signedOutFixture(), {
      prepare: () => mockRecovery(recovery, { kind: 'verify-expired', email: '' })
    });
    expect(recovery.markers).toEqual(['verify']);
    expect(recovery.states).toEqual([{ kind: 'verify-expired', email: '' }]);
    expect(recovery.signals[0].aborted).toBe(false);
    expect(harness.root.querySelector('.cxc-paper form')).toBeNull();
    expect(window.location.search).not.toContain('link=');
  });

  it('shows no sign-in form and no entry note for a recovery entry', async () => {
    const recovery = { states: [] as unknown[], signals: [] as AbortSignal[], markers: [] as unknown[], flows: [] as unknown[] };
    const harness = await bootAuth('?signed-out=1&view=settings', signedOutFixture(), {
      storage: STORED_FLAG,
      prepare: () => mockRecovery(recovery, { kind: 'link-dead' })
    });
    expect(recovery.states).toEqual([{ kind: 'link-dead' }]);
    expect(statusNote(harness)).toBe('');
    expect(harness.root.getElementById('auth-email')).toBeNull();
  });

  it('aborts the previous state and gives the next one a fresh signal', async () => {
    const recovery = { states: [] as unknown[], signals: [] as AbortSignal[], markers: [] as unknown[], flows: [] as unknown[] };
    const inbox = { states: [] as unknown[], signals: [] as AbortSignal[] };
    const harness = await bootAuth('?ui=console', signedOutFixture(), {
      prepare: () => {
        mockRecovery(recovery, { kind: 'forgot', email: 'you@example.com', notice: null });
        mockInbox(inbox);
      }
    });
    const flow = recovery.flows[0] as { show(state: unknown): void; canvas: { paper: HTMLElement } };
    flow.canvas.paper.append(Object.assign(document.createElement('h1'), { tabIndex: -1, id: 'recovery-title', textContent: 'forgot' }));
    flow.show({ kind: 'check-inbox', email: 'you@example.com', send: true });
    expect(recovery.signals[0].aborted).toBe(true);
    expect(inbox.states).toEqual([{ kind: 'check-inbox', email: 'you@example.com', send: true }]);
    expect(inbox.signals[0].aborted).toBe(false);
    expect(harness.root.getElementById('recovery-title')).toBeNull();
    flow.show({ kind: 'confirmed' });
    expect(inbox.signals[0].aborted).toBe(true);
    expect(inbox.signals[1].aborted).toBe(false);
    flow.show({ kind: 'sign-in', email: 'you@example.com', notice: { text: 'Password updated. Sign in.', tone: 'status' } });
    expect(inbox.signals[1].aborted).toBe(true);
    expect(statusNote(harness)).toBe('Password updated. Sign in.');
    expect((harness.root.getElementById('auth-email') as HTMLInputElement).value).toBe('you@example.com');
  });

  it('moves focus to the new heading on every state', async () => {
    const harness = await bootAuth('?ui=console');
    const active = (): Element | null => harness.root.activeElement;
    expect(active()?.tagName).toBe('H1');
    expect(text(active())).toBe('›sign in');
    switchLink(harness).click();
    await settle();
    expect(active()?.tagName).toBe('H1');
    expect(text(active())).toBe('›start free');
    switchLink(harness).click();
    await settle();
    expect(text(active())).toBe('›sign in');
  });

  it('uses the typed email when switching and leaves the values to the flow', async () => {
    const harness = await bootAuth();
    const email = harness.root.getElementById('auth-email') as HTMLInputElement;
    email.value = ' you@example.com ';
    email.dispatchEvent(new Event('input', { bubbles: true }));
    switchLink(harness).click();
    await settle();
    expect((harness.root.getElementById('auth-email') as HTMLInputElement).value).toBe('you@example.com');
    expect(heading(harness)).toBe('›start free');
  });

  it('puts the switch link after the form in tab order', async () => {
    const harness = await bootAuth();
    const form = harness.root.querySelector('.cxc-paper form')!;
    const link = switchLink(harness);
    expect(form.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const signUp = await bootAuth('?ui=console&auth=signup');
    const signUpForm = signUp.root.querySelector('.cxc-paper form')!;
    expect(signUpForm.compareDocumentPosition(switchLink(signUp)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('console front door: focus on the recovery states', () => {
  it('keeps focus in the password field on the reset page and on the heading elsewhere', async () => {
    const reset = await bootAuth('?ui=console', signedOutFixture(), { session: { 'testosaurus.resetToken': JSON.stringify({ token: 'tok', at: Date.now() }) } });
    expect(heading(reset)).toBe('›choose a new password');
    expect(focusedId(reset)).toBe('cxr-password');
    await shutdown();
    const forgot = await bootAuth('?ui=console');
    expect(focusedId(forgot)).toBe('h1');
  });
});

function rejectDoorOnce(): () => Promise<void> {
  return async () => {
    const actual = await vi.importActual<typeof import('./console-canvas')>('./console-canvas');
    let rejected = false;
    vi.doMock('./console-canvas', () => ({
      ...actual,
      openFrontDoor: (signal: AbortSignal) => {
        if (rejected) return actual.openFrontDoor(signal);
        rejected = true;
        return Promise.reject(new Error('sheet failed'));
      }
    }));
  };
}

function adoptedText(harness: Awaited<ReturnType<typeof bootAuth>>): string {
  return harness.root.adoptedStyleSheets.map((sheet) => Array.from(sheet.cssRules).map((rule) => rule.cssText).join('\n')).join('\n');
}

describe('console front door: the failure page', () => {
  it('names the failure, links the support address and focuses Reload', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootAuth('', signedOutFixture(), { prepare: rejectDoorOnce() });
    await settle();
    expectFailurePage(harness);
    const page = harness.root.querySelector<HTMLElement>('[data-front-failure]')!;
    expect(text(page.querySelector('p:not([role])'))).toBe('error');
    expect(page.querySelector('h1')!.textContent).toBe("› couldn't open this page");
    expect(page.querySelector('h1 [aria-hidden="true"]')!.textContent).toBe('› ');
    const body = page.querySelector<HTMLElement>('[role="alert"]')!;
    expect(body.textContent).toBe('Something went wrong on our side while loading this page. Reload to try again. If it keeps happening, write to support@localhost.');
    expect(body.querySelector<HTMLAnchorElement>('a')!.getAttribute('href')).toBe('mailto:support@localhost');
    const reload = harness.root.getElementById('front-retry') as HTMLButtonElement;
    expect(reload.textContent).toBe('Reload ⏎');
    expect(reload.querySelector('[aria-hidden="true"]')!.textContent).toBe(' ⏎');
    expect(Array.from(reload.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join('')).toBe('Reload');
    expect(harness.root.activeElement).toBe(reload);
  });

  it('adopts its own sheet, which follows the theme and holds no colour literal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const built: string[] = [];
    const harness = await bootAuth('', signedOutFixture(), {
      prepare: async () => {
        await rejectDoorOnce()();
        const original = CSSStyleSheet.prototype.replaceSync;
        vi.spyOn(CSSStyleSheet.prototype, 'replaceSync').mockImplementation(function (this: CSSStyleSheet, css: string) {
          built.push(css);
          original.call(this, css);
        });
      }
    });
    await settle();
    expect(harness.root.adoptedStyleSheets).toHaveLength(1);
    expect(adoptedText(harness)).not.toContain('cxc-door');
    const own = built.filter((css) => css.includes('data-front-failure'));
    expect(own).toHaveLength(1);
    expect(own[0]).not.toContain('cxc-door');
    expect(own[0]).toContain(':host([data-theme="dark"]) [data-front-failure] { color-scheme: dark; }');
    expect(own[0]).toContain(':host([data-theme="light"]) [data-front-failure] { color-scheme: light; }');
    expect(own[0]).toContain('color-scheme: light dark');
    expect(own[0]).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|backdrop-filter|var\(--/);
  });

  it('still renders every hook, unstyled, when no sheet can be built', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootAuth('', signedOutFixture(), {
      prepare: async () => {
        await rejectDoorOnce()();
        vi.spyOn(CSSStyleSheet.prototype, 'replaceSync').mockImplementation(() => {
          throw new Error('no sheets');
        });
      }
    });
    await settle();
    expectFailurePage(harness);
    expect(harness.root.adoptedStyleSheets).toHaveLength(0);
    expect(harness.root.querySelector('[data-front-failure] a')!.getAttribute('href')).toBe('mailto:support@localhost');
    expect(harness.root.activeElement).toBe(harness.root.getElementById('front-retry'));
  });

  it('removes the page and its sheet on Reload and opens the sign-in canvas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootAuth('', signedOutFixture(), { prepare: rejectDoorOnce() });
    await settle();
    harness.root.getElementById('front-retry')!.click();
    await settle();
    await settle();
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
    expect(harness.root.getElementById('front-retry')).toBeNull();
    expect(canvasOf(harness)).not.toBeNull();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(adoptedText(harness)).not.toContain('data-front-failure');
    expect(adoptedText(harness)).toContain('cxc-door');
  });
});

describe('console front door: a failure ends on the failure page', () => {
  it('shows the failure page when the front door cannot open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootAuth('?ui=console', signedOutFixture(), {
      prepare: async () => {
        const actual = await vi.importActual<typeof import('./console-canvas')>('./console-canvas');
        vi.doMock('./console-canvas', () => ({ ...actual, openFrontDoor: () => Promise.reject(new Error('sheet failed')) }));
      }
    });
    await settle();
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('shows the failure page when a state render throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootAuth('?ui=console&link=reset', signedOutFixture(), {
      prepare: () => {
        vi.doMock('./console-auth-recovery', () => ({
          takeRecoveryEntry: () => ({ kind: 'reset' }),
          renderRecovery: () => {
            throw new Error('render failed');
          }
        }));
      }
    });
    await settle();
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('shows the failure page when the recovery lookup throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootAuth('?ui=console', signedOutFixture(), {
      prepare: () => {
        vi.doMock('./console-auth-recovery', () => ({
          takeRecoveryEntry: () => {
            throw new Error('lookup failed');
          },
          renderRecovery: () => undefined
        }));
      }
    });
    await settle();
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('lets a later state call fail() to reach the failure page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const recovery = { states: [] as unknown[], signals: [] as AbortSignal[], markers: [] as unknown[], flows: [] as unknown[] };
    const harness = await bootAuth('?ui=console', signedOutFixture(), { prepare: () => mockRecovery(recovery, { kind: 'link-dead' }) });
    (recovery.flows[0] as { fail(error: unknown): void }).fail(new Error('poll exploded'));
    await settle();
    expectFailurePage(harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('shows no visible "project" anywhere on the front door states', async () => {
    const words: string[] = [];
    for (const search of ['?ui=console', '?ui=console&auth=signup', '?ui=console&connect=BCDFGHJK&agent=cursor', '?ui=console&view=settings&section=general']) {
      words.push(visibleText(await bootAuth(search)));
    }
    expect(words.join(' ')).not.toMatch(/project/i);
  });

  it('asks the server for the session twice (the boot check and the probe) and makes no other request while signed out', async () => {
    const harness = await bootAuth();
    expect(requestsTo(harness, '/api/auth/get-session')).toHaveLength(2);
    expect(harness.fixture.requests.filter((request) => !request.url.includes('/api/auth/get-session') && !request.url.includes('base.css'))).toEqual([]);
    expect(alertNote(harness)).toBe('');
    expect(focusedId(harness)).toBe('h1');
  });
});
