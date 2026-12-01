// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleAuthHost, ConsoleSignedInHost, FrontDoorLife } from './console-front';
import { bootConsole, createFixture, requestsTo, settle, shutdown } from './console-test-kit';
import type { Fixture, Harness } from './console-test-kit';

type Door = 'auth' | 'connect' | 'claim';
type Failure = 'throws' | 'returns false' | 'rejects' | 'calls fail after it mounted';

const DOORS: ReadonlyArray<Door> = ['auth', 'connect', 'claim'];
const FAILURES: ReadonlyArray<Failure> = ['throws', 'returns false', 'rejects', 'calls fail after it mounted'];
const BETA_TOKEN = 'a'.repeat(64);
const WIDGET_KEY = 'pk_test-dashboard-widget';
const MARKER_KEY = 'testosaurus.chunkReload';
const HINT_KEY = 'testosaurus.signedIn';
const STALE_MESSAGE = 'Failed to fetch dynamically imported module: https://testosaurus.dev/dashboard/chunks/missing-AB12CD34.js';
const KIT_PRELOADS_PER_SEAM = 1;

afterEach(async () => {
  vi.doUnmock('./lazy-seams');
  vi.doUnmock('./console-auth');
  vi.doUnmock('./console-connect');
  vi.doUnmock('./console-claim');
  vi.doUnmock('./console-canvas');
  vi.doUnmock('./console-shell');
  await shutdown();
  vi.restoreAllMocks();
});

function searchFor(door: Door): string {
  if (door === 'connect') return '?connect=BCDFGHJK&agent=claude-code';
  if (door === 'claim') return `?betaInvite=${BETA_TOKEN}`;
  return '';
}

function fixtureFor(door: Door, overrides: Partial<Fixture> = {}): Fixture {
  return createFixture({ signedIn: door !== 'auth', ...overrides });
}

function firstMount(failure: Failure): (life: FrontDoorLife) => boolean {
  if (failure === 'throws') {
    return () => {
      throw new Error('front door failed');
    };
  }
  if (failure === 'returns false') return () => false;
  return (life) => {
    queueMicrotask(() => life.fail());
    return true;
  };
}

function failDoorOnce(door: Door, first: (life: FrontDoorLife) => boolean, hosts: FrontDoorLife[]): void {
  if (door === 'auth') {
    vi.doMock('./console-auth', async (importOriginal) => {
      const actual = await importOriginal<typeof import('./console-auth')>();
      return {
        ...actual,
        mountConsoleAuth: (host: ConsoleAuthHost) => {
          hosts.push(host);
          return hosts.length === 1 ? first(host) : actual.mountConsoleAuth(host);
        }
      };
    });
    return;
  }
  if (door === 'connect') {
    vi.doMock('./console-connect', async (importOriginal) => {
      const actual = await importOriginal<typeof import('./console-connect')>();
      return {
        ...actual,
        mountConsoleConnect: (host: ConsoleSignedInHost) => {
          hosts.push(host);
          return hosts.length === 1 ? first(host) : actual.mountConsoleConnect(host);
        }
      };
    });
    return;
  }
  vi.doMock('./console-claim', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./console-claim')>();
    return {
      ...actual,
      mountConsoleClaim: (host: ConsoleSignedInHost) => {
        hosts.push(host);
        return hosts.length === 1 ? first(host) : actual.mountConsoleClaim(host);
      }
    };
  });
}

function rejectFrontDoorOnce(opened: AbortSignal[]): void {
  vi.doMock('./console-canvas', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./console-canvas')>();
    return {
      ...actual,
      openFrontDoor: (signal: AbortSignal) => {
        opened.push(signal);
        return opened.length === 1 ? Promise.reject(new Error('front door failed')) : actual.openFrontDoor(signal);
      }
    };
  });
}

function failurePage(harness: Harness): HTMLElement | null {
  return harness.root.querySelector<HTMLElement>('[data-front-failure]');
}

function expectFailurePage(harness: Harness): void {
  const page = failurePage(harness);
  expect(page).not.toBeNull();
  expect(page!.querySelectorAll('h1')).toHaveLength(1);
  expect(page!.querySelector('[role="alert"]')?.textContent).toContain('support@localhost');
  expect(harness.root.getElementById('front-retry')).not.toBeNull();
  expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
  expect(harness.root.querySelector('.cx-shell')).toBeNull();
}

async function retry(harness: Harness): Promise<void> {
  harness.root.getElementById('front-retry')!.click();
  await settle();
  await settle();
}

function persistedPageshow(persisted: boolean): void {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: persisted });
  window.dispatchEvent(event);
}

function frontSheetAdopted(harness: Harness): boolean {
  return harness.root.adoptedStyleSheets.some((sheet) => Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('cxc-door')));
}

describe('front door: the console is the only dashboard', () => {
  it('mounts the sign-in canvas for a signed-out visitor without any flag', async () => {
    const harness = await bootConsole('', createFixture({ signedIn: false }));
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(harness.host.getAttribute('data-ui')).toBe('console');
    expect(frontSheetAdopted(harness)).toBe(true);
    expect(harness.root.getElementById('auth-screen')).toBeNull();
    expect(harness.root.querySelector('.shell')).toBeNull();
    expect(failurePage(harness)).toBeNull();
  });

  it.each([
    ['?ui=legacy', {}, 'legacy', null],
    ['?ui=console', {}, 'console', null],
    ['', { 'testosaurus.ui': 'console' }, null, 'console'],
    ['', { 'testosaurus.ui': 'legacy' }, null, 'legacy']
  ] as const)('ignores %s with stored %o and leaves both where they were', async (search, storage, param, stored) => {
    const signedIn = await bootConsole(search, createFixture(), { storage });
    expect(signedIn.root.querySelector('.cx-shell')).not.toBeNull();
    expect(signedIn.root.querySelector('.shell')).toBeNull();
    expect(new URL(window.location.href).searchParams.get('ui')).toBe(param);
    expect(localStorage.getItem('testosaurus.ui')).toBe(stored);
    const signedOut = await bootConsole(search, createFixture({ signedIn: false }), { storage });
    expect(signedOut.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(signedOut.root.getElementById('auth-screen')).toBeNull();
    expect(new URL(window.location.href).searchParams.get('ui')).toBe(param);
    expect(localStorage.getItem('testosaurus.ui')).toBe(stored);
  });
});

describe('front door: a failure shows the failure page and Retry boots again', () => {
  for (const door of DOORS) {
    for (const failure of FAILURES) {
      it(`${door} ${failure}`, async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const hosts: FrontDoorLife[] = [];
        const opened: AbortSignal[] = [];
        const harness = await bootConsole(searchFor(door), fixtureFor(door), {
          prepare: () => {
            if (failure === 'rejects') rejectFrontDoorOnce(opened);
            else failDoorOnce(door, firstMount(failure), hosts);
          }
        });
        await settle();
        expectFailurePage(harness);
        if (failure === 'rejects') expect(opened).toHaveLength(1);
        else expect(hosts).toHaveLength(1);
        if (failure === 'calls fail after it mounted') {
          expect(hosts[0].signal.aborted).toBe(true);
          expect(hosts[0].isLive()).toBe(false);
        }
        const sessionReads = requestsTo(harness, '/api/auth/get-session').length;
        await retry(harness);
        expect(requestsTo(harness, '/api/auth/get-session').length).toBeGreaterThan(sessionReads);
        if (failure === 'rejects') expect(opened).toHaveLength(2);
        else expect(hosts).toHaveLength(2);
        expect(failurePage(harness)).toBeNull();
        expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
        expect(frontSheetAdopted(harness)).toBe(true);
      });
    }
  }

  it('shows the failure page when the front sheet fails to build once, and Retry opens a styled canvas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const thrown: string[] = [];
    const harness = await bootConsole('', createFixture({ signedIn: false }), {
      prepare: () => {
        const original = CSSStyleSheet.prototype.replaceSync;
        vi.spyOn(CSSStyleSheet.prototype, 'replaceSync').mockImplementation(function (this: CSSStyleSheet, text: string) {
          if (thrown.length === 0 && text.includes('.cxc-door')) {
            thrown.push(text);
            throw new Error('sheet failed');
          }
          original.call(this, text);
        });
      }
    });
    expect(thrown).toHaveLength(1);
    expectFailurePage(harness);
    await retry(harness);
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(frontSheetAdopted(harness)).toBe(true);
  });

  it('mounts the canvas, which reports the outage, when the session read itself fails', async () => {
    const fixture = createFixture({
      signedIn: false,
      route: ({ url }) => {
        if (url.pathname === '/api/auth/get-session') throw new TypeError('Failed to fetch');
        return undefined;
      }
    });
    const harness = await bootConsole('', fixture);
    await settle();
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.getElementById('auth-unreachable-body')).not.toBeNull();
  });

  it('shows the failure page when the console mount rejects after the session read, and Retry mounts the console', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let mounts = 0;
    const harness = await bootConsole('', createFixture(), {
      prepare: () => {
        vi.doMock('./console-shell', async (importOriginal) => {
          const actual = await importOriginal<typeof import('./console-shell')>();
          return {
            ...actual,
            mountConsoleApp: (host: Parameters<typeof actual.mountConsoleApp>[0]) => {
              mounts += 1;
              return mounts === 1 ? Promise.reject(new Error('shell failed')) : actual.mountConsoleApp(host);
            }
          };
        });
      }
    });
    expect(mounts).toBe(1);
    expectFailurePage(harness);
    await retry(harness);
    expect(mounts).toBe(2);
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
  });

  it('opens the canvas with only its front sheet when the base stylesheet fails, and shows no failure page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fixture = createFixture({
      signedIn: false,
      route: ({ url }) => (url.pathname === '/dashboard/base.css' ? { status: 500, data: {} } : undefined)
    });
    const harness = await bootConsole('', fixture);
    expect(requestsTo(harness, '/dashboard/base.css').length).toBeGreaterThan(0);
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(harness.root.adoptedStyleSheets).toHaveLength(1);
    expect(frontSheetAdopted(harness)).toBe(true);
  });
});

describe('front door: lifetime', () => {
  it('ends the front door when the next boot mounts another screen and ignores its late fail', async () => {
    const hosts: ConsoleAuthHost[] = [];
    const fixture = createFixture({ signedIn: false });
    const harness = await bootConsole('', fixture, {
      prepare: () => {
        vi.doMock('./console-auth', () => ({
          mountConsoleAuth: (host: ConsoleAuthHost) => {
            hosts.push(host);
            return true;
          }
        }));
      }
    });
    expect(hosts).toHaveLength(1);
    expect(hosts[0].isLive()).toBe(true);
    fixture.signedIn = true;
    hosts[0].restart();
    await settle();
    expect(hosts[0].signal.aborted).toBe(true);
    expect(hosts[0].isLive()).toBe(false);
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
    hosts[0].fail();
    await settle();
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
  });

  it('ends the front door when a later boot is signed out again', async () => {
    const hosts: ConsoleAuthHost[] = [];
    await bootConsole('', createFixture({ signedIn: false }), {
      prepare: () => {
        vi.doMock('./console-auth', () => ({
          mountConsoleAuth: (host: ConsoleAuthHost) => {
            hosts.push(host);
            return true;
          }
        }));
      }
    });
    hosts[0].restart();
    await settle();
    expect(hosts).toHaveLength(2);
    expect(hosts[0].signal.aborted).toBe(true);
    expect(hosts[1].isLive()).toBe(true);
  });
});

describe('front door: the dogfood entry stays in the console shell', () => {
  it.each(['connect', 'claim'] as const)('loads no report widget on the %s front door when the access carries one', async (door) => {
    const fixture = createFixture();
    fixture.access = { ...fixture.access, feedbackWidget: { apiKey: WIDGET_KEY } };
    const harness = await bootConsole(searchFor(door), fixture);
    await settle();
    expect(requestsTo(harness, '/api/account/access').length).toBeGreaterThan(0);
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(document.getElementById('testosaurus-sdk')).toBeNull();
    expect(document.querySelector('script[src*="testosaurus"]')).toBeNull();
    expect(document.getElementById('testosaurus-root')).toBeNull();
    expect((window as unknown as { Testosaurus?: unknown }).Testosaurus).toBeUndefined();
  });
});

describe('front door: a page restored from the back-forward cache', () => {
  it('reboots once, even when an earlier boot left its listener behind', async () => {
    const prepare = (): void => {
      vi.doMock('./console-auth', () => ({ mountConsoleAuth: () => true }));
    };
    await bootConsole('', createFixture({ signedIn: false }), { prepare });
    const harness = await bootConsole('', createFixture({ signedIn: false }), { prepare });
    const before = requestsTo(harness, '/api/auth/get-session').length;
    persistedPageshow(true);
    await settle();
    expect(requestsTo(harness, '/api/auth/get-session')).toHaveLength(before + 1);
  });

  it('does nothing for a page that was not restored', async () => {
    const harness = await bootConsole('', createFixture({ signedIn: false }));
    const before = requestsTo(harness, '/api/auth/get-session').length;
    persistedPageshow(false);
    await settle();
    expect(requestsTo(harness, '/api/auth/get-session')).toHaveLength(before);
  });
});

type Seams = typeof import('./lazy-seams')['seams'];
type SeamName = keyof Seams;

function rejectSeam(name: SeamName, message: string = STALE_MESSAGE): () => Promise<void> {
  return async () => {
    const lazy = await import('./lazy-seams');
    (lazy.seams as Record<SeamName, () => Promise<unknown>>)[name] = () => Promise.reject(new TypeError(message));
  };
}

async function countSeam(name: SeamName, loads: string[]): Promise<void> {
  const lazy = await import('./lazy-seams');
  const original = lazy.seams[name] as () => Promise<unknown>;
  (lazy.seams as Record<SeamName, () => Promise<unknown>>)[name] = () => {
    loads.push(name);
    return original();
  };
}

function reloadSpy(): ReturnType<typeof vi.fn> {
  const reload = vi.fn();
  vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
  return reload;
}

function focusIn(harness: Harness, id: string): void {
  harness.root.getElementById(id)!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
}

describe('front door: a chunk that no longer exists', () => {
  it.each(['connect', 'claim'] as const)('reloads once and shows no failure page when the %s chunk is gone', async (door) => {
    const reload = reloadSpy();
    const harness = await bootConsole(searchFor(door), fixtureFor(door), { prepare: rejectSeam(door) });
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(Number(sessionStorage.getItem(MARKER_KEY))).toBeGreaterThan(0);
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
  });

  it.each(['connect', 'claim'] as const)('shows the failure page with Retry and does not reload when the %s chunk is gone and a reload just happened', async (door) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = reloadSpy();
    const harness = await bootConsole(searchFor(door), fixtureFor(door), { prepare: rejectSeam(door), session: { [MARKER_KEY]: String(Date.now() - 5_000) } });
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expectFailurePage(harness);
  });

  it('shows the failure page with Retry for a connect chunk that fails for any other reason, without a reload', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = reloadSpy();
    const harness = await bootConsole(searchFor('connect'), fixtureFor('connect'), { prepare: rejectSeam('connect', 'out of memory') });
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expectFailurePage(harness);
  });

  it('reloads once and shows no failure page when the shell chunk is gone', async () => {
    const reload = reloadSpy();
    const harness = await bootConsole('', createFixture(), { prepare: rejectSeam('shell') });
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
  });

  it('shows the failure page when the shell chunk is gone and a reload just happened, and Retry boots again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = reloadSpy();
    const harness = await bootConsole('', createFixture(), { prepare: rejectSeam('shell'), session: { [MARKER_KEY]: String(Date.now() - 1_000) } });
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expectFailurePage(harness);
    const reads = requestsTo(harness, '/api/auth/get-session').length;
    await retry(harness);
    expect(requestsTo(harness, '/api/auth/get-session').length).toBeGreaterThan(reads);
  });

  it('reloads again once the marker is older than a minute', async () => {
    const reload = reloadSpy();
    const harness = await bootConsole('', createFixture(), { prepare: rejectSeam('shell'), session: { [MARKER_KEY]: String(Date.now() - 90_000) } });
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(failurePage(harness)).toBeNull();
  });

  it('stops quietly when the person signs out while the connect chunk is still loading', async () => {
    const reload = reloadSpy();
    let release: () => void = () => undefined;
    const hosts: FrontDoorLife[] = [];
    const harness = await bootConsole(searchFor('connect'), fixtureFor('connect'), {
      prepare: async () => {
        const lazy = await import('./lazy-seams');
        const original = lazy.seams.connect;
        let calls = 0;
        lazy.seams.connect = () => {
          calls += 1;
          return calls === KIT_PRELOADS_PER_SEAM ? original() : new Promise((resolve) => { release = () => resolve(original()); });
        };
        vi.doMock('./console-connect', async (importOriginal) => {
          const actual = await importOriginal<typeof import('./console-connect')>();
          return { ...actual, mountConsoleConnect: (host: ConsoleSignedInHost) => { hosts.push(host); return true; } };
        });
      }
    });
    await settle();
    harness.fixture.signedIn = false;
    persistedPageshow(true);
    await settle();
    release();
    await settle();
    expect(hosts).toHaveLength(0);
    expect(reload).not.toHaveBeenCalled();
    expect(failurePage(harness)).toBeNull();
  });
});

describe('front door: warming the shell chunk', () => {
  it('loads the shell once on the first focus of a sign-in field and not again for the next', async () => {
    const loads: string[] = [];
    const harness = await bootConsole('', createFixture({ signedIn: false }), { prepare: () => countSeam('shell', loads) });
    const before = loads.length;
    expect(before).toBe(KIT_PRELOADS_PER_SEAM);
    focusIn(harness, 'auth-email');
    await settle(1);
    expect(loads).toHaveLength(before + 1);
    focusIn(harness, 'auth-password');
    focusIn(harness, 'auth-email');
    await settle(1);
    expect(loads).toHaveLength(before + 1);
  });

  it('ignores a focus anywhere else on the canvas', async () => {
    const loads: string[] = [];
    const harness = await bootConsole('', createFixture({ signedIn: false }), { prepare: () => countSeam('shell', loads) });
    const before = loads.length;
    harness.root.querySelector('h1')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    await settle(1);
    expect(loads).toHaveLength(before);
  });

  it('never reloads or fails the page when the warm-up itself fails', async () => {
    const reload = reloadSpy();
    const harness = await bootConsole('', createFixture({ signedIn: false }), { prepare: rejectSeam('shell') });
    focusIn(harness, 'auth-email');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(failurePage(harness)).toBeNull();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
  });

  it('starts the shell load before the session answers when a returning visitor left the hint', async () => {
    const loads: string[] = [];
    const fixture = createFixture({ hold: ['/api/auth/get-session'] });
    const harness = await bootConsole('', fixture, { storage: { [HINT_KEY]: '1' }, prepare: () => countSeam('shell', loads) });
    expect(fixture.held.filter((held) => held.match === '/api/auth/get-session')).toHaveLength(1);
    expect(loads).toHaveLength(KIT_PRELOADS_PER_SEAM + 1);
    fixture.held[0].release();
    await settle();
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
  });

  it('does not start a shell load of its own without the hint', async () => {
    const loads: string[] = [];
    const fixture = createFixture({ hold: ['/api/auth/get-session'] });
    await bootConsole('', fixture, { prepare: () => countSeam('shell', loads) });
    expect(fixture.held.filter((held) => held.match === '/api/auth/get-session')).toHaveLength(1);
    expect(loads).toHaveLength(KIT_PRELOADS_PER_SEAM);
    fixture.held[0].release();
    await settle();
  });
});

describe('front door: the signed-in hint', () => {
  it('writes the hint once the console is mounted', async () => {
    const harness = await bootConsole('', createFixture());
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBe('1');
  });

  it('does not write the hint for a signed-out visitor', async () => {
    await bootConsole('', createFixture({ signedIn: false }));
    expect(localStorage.getItem(HINT_KEY)).toBeNull();
  });

  it('removes the hint when the session read says signed out', async () => {
    const harness = await bootConsole('', createFixture({ signedIn: false }), { storage: { [HINT_KEY]: '1' } });
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBeNull();
  });

  it('keeps the hint when the session read itself fails', async () => {
    const fixture = createFixture({
      route: ({ url }) => {
        if (url.pathname === '/api/auth/get-session') throw new TypeError('Failed to fetch');
        return undefined;
      }
    });
    await bootConsole('', fixture, { storage: { [HINT_KEY]: '1' } });
    expect(localStorage.getItem(HINT_KEY)).toBe('1');
  });

  it('removes the hint on log out, which restarts into the signed-out branch', async () => {
    const harness = await bootConsole('', createFixture());
    expect(localStorage.getItem(HINT_KEY)).toBe('1');
    harness.fixture.signedIn = false;
    harness.root.getElementById('account-trigger')!.click();
    harness.root.getElementById('account-logout')!.click();
    await settle();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBeNull();
  });

  it('works without any storage: a blocked localStorage changes nothing for the visitor', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const harness = await bootConsole('', createFixture({ signedIn: false }));
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(failurePage(harness)).toBeNull();
  });
});
