// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearConnectRequest, readConnectRequest } from './connect-state';
import { APPROVED, SHOP, bootConnect, fail, has, ok, pending, press, q, qa, typeInto } from './console-connect-approval-test-kit';
import type { ConnectKit } from './console-connect-approval-test-kit';
import { QUEUED_TOAST_KEY } from './console-front';
import { expectFailurePage } from './console-auth-test-kit';
import { createFixture, settle, shutdown, text } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  vi.doUnmock('./console-connect-result');
  vi.doUnmock('./console-canvas');
  vi.doUnmock('./console-connect-approval');
  vi.doUnmock('./console-connect-code-states');
  await shutdown();
  vi.restoreAllMocks();
  clearConnectRequest();
});

function heading(kit: ConnectKit): string {
  return text(q(kit, 'h1')).replace(/^›\s*/, '');
}

function lastResult(kit: ConnectKit) {
  return kit.results.at(-1);
}

describe('mount', () => {
  it('shows the console connect screen on the live canvas and not the failure page', async () => {
    const kit = await bootConnect();
    expect(kit.harness.host.getAttribute('data-ui')).toBe('console');
    expect(has(kit, '.cxc-canvas[data-ink="live"]')).toBe(true);
    expect(has(kit, '#claim-logout')).toBe(false);
    expect(has(kit, '[data-front-failure]')).toBe(false);
    expect(heading(kit)).toBe('allow claude code to connect?');
  });

  it('titles the terminal and the page and keeps the headline and lede of the live canvas', async () => {
    const kit = await bootConnect();
    expect(text(q(kit, '.cxc-term-title'))).toBe('~/your-app — claude');
    expect(text(q(kit, '.cxc-term-eyebrow'))).toBe('live · this request');
    expect(text(q(kit, '.cxc-headline'))).toBe('Testers report.Your agent fixes.');
    expect(has(kit, '.cxc-lede')).toBe(true);
    expect(q<HTMLImageElement>(kit, '.cxc-art').getAttribute('data-art')).toBe('keymaster');
    expect(document.title).toBe('Allow Claude Code to connect? · Testosaurus');
  });

  it('gives the page title back when the front door ends', async () => {
    document.title = 'Original title';
    const kit = await bootConnect();
    expect(document.title).toBe('Allow Claude Code to connect? · Testosaurus');
    q(kit, '#cxn-switch').click();
    await settle();
    expect(document.title).not.toContain('Allow Claude Code');
  });

  it('gives the terminal one honest line on code entry instead of an empty frame', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code' });
    expect(qa(kit, '.cxc-line').map((line) => text(line))).toEqual(['…waiting for a code']);
  });

  it('shows code entry when no code is stored', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code' });
    expect(heading(kit)).toBe('enter the code');
    expect(kit.bodies('/api/connect/lookup')).toEqual([]);
    expect(document.title).toBe('Enter the code · Testosaurus');
  });
});

describe('routing a stored code', () => {
  it('looks the formatted code up and shows the approval card for a pending request', async () => {
    const kit = await bootConnect();
    expect(kit.bodies('/api/connect/lookup')).toEqual([{ code: 'BCDF-GHJK' }]);
    expect(has(kit, '#cxn-card')).toBe(true);
    expect(kit.results).toEqual([]);
  });

  it('hands an approved request to the result states with the fields of the lookup', async () => {
    const kit = await bootConnect({
      lookup: ok({ status: 'approved', requestId: 'r9', project: { id: 'p1', name: 'my-app' }, client: 'codex', createdAt: '2026-10-20T11:58:00.000Z', approvedAt: '2026-10-20T11:59:00.000Z', expiresAt: '2026-10-20T12:13:00.000Z', domains: ['localhost'] })
    });
    expect(lastResult(kit)?.state).toEqual({
      kind: 'approved',
      requestId: 'r9',
      code: 'BCDF-GHJK',
      client: 'codex',
      project: { id: 'p1', name: 'my-app' },
      approvedAt: '2026-10-20T11:59:00.000Z',
      expiresAt: '2026-10-20T12:13:00.000Z',
      domains: ['localhost'],
      approvedHere: false
    });
  });

  it('falls back to the stored agent and empty fields for an approved lookup that carries none', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'approved', requestId: 'r9', project: null }) });
    expect(lastResult(kit)?.state).toEqual({ kind: 'approved', requestId: 'r9', code: 'BCDF-GHJK', client: 'claude-code', project: null, approvedAt: null, expiresAt: null, domains: [], approvedHere: false });
  });

  it('shows already connected for a consumed request', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'consumed', requestId: 'r9', project: { id: 'p1', name: 'my-app' }, client: 'cursor' }) });
    expect(lastResult(kit)?.state).toEqual({ kind: 'already-connected', client: 'cursor', project: { id: 'p1', name: 'my-app' } });
  });

  it('shows denied for a denied request', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'denied' }) });
    expect(lastResult(kit)?.state).toEqual({ kind: 'denied', client: 'claude-code' });
  });

  it('shows the member state when the server says only the owner may connect', async () => {
    const kit = await bootConnect({ lookup: fail(403, { error: 'owner_required', ownerEmail: 'owner@example.com' }) });
    expect(lastResult(kit)?.state).toEqual({ kind: 'member' });
  });

  it.each([
    ['expired', ok({ status: 'expired' }), 'That code expired. Ask your agent to start again.'],
    ['used by another account', ok({ status: 'unavailable' }), 'That code was already used. Ask your agent to start again.'],
    ['unknown (404)', fail(404, { error: 'not_found' }), 'No request has that code. Check your terminal; if your agent showed a new code, enter that one.'],
    ['malformed (invalid_code)', fail(400, { error: 'invalid_code' }), 'No request has that code. Check your terminal; if your agent showed a new code, enter that one.']
  ])('shows code entry with a field error for a %s code', async (_name, reply, message) => {
    const kit = await bootConnect({ lookup: reply });
    expect(heading(kit)).toBe('enter the code');
    expect(text(q(kit, '#cxn-code-input-error'))).toBe(message);
    expect(q<HTMLInputElement>(kit, '#cxn-code-input').value).toBe('BCDF-GHJK');
    expect(kit.results).toEqual([]);
  });

  it('shows the rate limit in the form alert of code entry', async () => {
    const kit = await bootConnect({ lookup: fail(429, { error: 'rate_limited' }) });
    expect(heading(kit)).toBe('enter the code');
    expect(text(q(kit, '.form-alert'))).toBe('Too many attempts. Try again in a minute.');
  });

  it('shows a load error with a retry for any other failure and retries the lookup', async () => {
    const kit = await bootConnect({ lookup: fail(500, { error: 'server_error' }) });
    expect(heading(kit)).toBe("couldn't load this request");
    expect(q(kit, '#cxn-load-error').getAttribute('role')).toBe('alert');
    kit.routes.lookup = ok(pending());
    q(kit, '#cxn-retry').click();
    await settle();
    expect(has(kit, '#cxn-card')).toBe(true);
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(2);
  });

  it('shows a load error when the network fails', async () => {
    const kit = await bootConnect({ lookup: () => { throw new TypeError('network'); } });
    expect(heading(kit)).toBe("couldn't load this request");
  });

  it('restarts the boot on a 401 and shows the sign-in when the session is gone', async () => {
    const fixture = createFixture();
    const kit = await bootConnect({
      existing: fixture,
      lookup: () => {
        fixture.signedIn = false;
        return fail(401, { error: 'unauthorized' });
      }
    });
    await settle();
    expect(has(kit, '#cxn-card')).toBe(false);
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(1);
    expect(kit.harness.root.querySelector('.cx-shell')).toBeNull();
  });

  it('shows a load error for an answer it does not know', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'weird' }) });
    expect(heading(kit)).toBe("couldn't load this request");
  });
});

describe('entering a code by hand', () => {
  async function entry(lookup = ok(pending())): Promise<ConnectKit> {
    return bootConnect({ search: '?ui=console&connect=&agent=claude-code', lookup });
  }

  it('looks up a lower-case code typed with a space and stores it', async () => {
    const kit = await entry();
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'bcdf ghjk');
    expect(q<HTMLInputElement>(kit, '#cxn-code-input').value).toBe('BCDF-GHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(kit.bodies('/api/connect/lookup')).toEqual([{ code: 'BCDF-GHJK' }]);
    expect(readConnectRequest()?.code).toBe('BCDFGHJK');
    expect(has(kit, '#cxn-card')).toBe(true);
  });

  it('shows the unknown, expired and used answers inline and keeps the form', async () => {
    const kit = await entry(fail(404, { error: 'not_found' }));
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(heading(kit)).toBe('enter the code');
    expect(text(q(kit, '#cxn-code-input-error'))).toContain('No request has that code.');
    expect(kit.harness.root.activeElement).toBe(q(kit, '#cxn-code-input'));
    kit.routes.lookup = ok({ status: 'expired' });
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(text(q(kit, '#cxn-code-input-error'))).toBe('That code expired. Ask your agent to start again.');
    kit.routes.lookup = ok({ status: 'unavailable' });
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(text(q(kit, '#cxn-code-input-error'))).toBe('That code was already used. Ask your agent to start again.');
    expect(kit.results).toEqual([]);
  });

  it('shows the rate limit in the form alert', async () => {
    const kit = await entry(fail(429, { error: 'rate_limited' }));
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(text(q(kit, '.form-alert'))).toBe('Too many attempts. Try again in a minute.');
  });

  it('shows a load error page for another failure', async () => {
    const kit = await entry(fail(500, { error: 'server_error' }));
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(heading(kit)).toBe("couldn't load this request");
  });

  it('passes a settled request to the result states', async () => {
    const kit = await entry(ok({ status: 'consumed', requestId: 'r1', project: null }));
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(lastResult(kit)?.state.kind).toBe('already-connected');
  });

  it('shows the member state from a typed code', async () => {
    const kit = await entry(fail(403, { error: 'owner_required' }));
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(lastResult(kit)?.state).toEqual({ kind: 'member' });
  });

  it('presses Enter in the field to submit', async () => {
    const kit = await entry();
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    const event = press(q(kit, '#cxn-code-input'), 'Enter');
    await settle();
    expect(event.defaultPrevented).toBe(true);
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(1);
  });

  it('does not call the server for a code that does not look like one', async () => {
    const kit = await entry();
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'bcdf-gh');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(text(q(kit, '#cxn-code-input-error'))).toBe("That doesn't look like a code. It has 8 letters, like BCDF-GHJK.");
    expect(kit.bodies('/api/connect/lookup')).toEqual([]);
    expect(kit.harness.root.activeElement).toBe(q(kit, '#cxn-code-input'));
    expect(text(q(kit, '.form-alert'))).toBe('');
    expect(q(kit, '#cxn-code-input-error').getAttribute('role')).toBe('alert');
  });
});

describe('code entry', () => {
  it('asks for the code with the one-time-code hint and an uppercase field', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code' });
    expect(text(q(kit, '.cxn-lede'))).toBe('Type the code your terminal shows.');
    const input = q<HTMLInputElement>(kit, '#cxn-code-input');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('inputmode')).toBe('text');
    expect(text(q(kit, 'label[for="cxn-code-input"]'))).toBe('code');
    expect(text(q(kit, '#cxn-code-submit'))).toBe('Continue⏎');
    expect(q(kit, 'h1').tabIndex).toBe(-1);
    expect(kit.harness.root.activeElement).toBe(q(kit, 'h1'));
  });

  it('puts the hyphen after four letters and keeps only letters', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code' });
    const input = q<HTMLInputElement>(kit, '#cxn-code-input');
    typeInto(input, 'bcd');
    expect(input.value).toBe('BCD');
    typeInto(input, 'bcdf');
    expect(input.value).toBe('BCDF-');
    typeInto(input, 'BCDF-', 'deleteContentBackward');
    typeInto(input, 'BCDF', 'deleteContentBackward');
    expect(input.value).toBe('BCDF');
    typeInto(input, 'bcdfg7h-jk.mnp');
    expect(input.value).toBe('BCDF-GHJK');
  });

  it('offers a way to the dashboard that leaves the connect screen', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code' });
    expect(readConnectRequest()).not.toBeNull();
    q(kit, '#cxn-open-dashboard').click();
    await settle();
    expect(readConnectRequest()).toBeNull();
    expect(has(kit, '.cx-shell')).toBe(true);
  });
});

describe('the approval card reload', () => {
  it('looks the code up again and shows the notice when the plan limit was reached meanwhile', async () => {
    let lookups = 0;
    const kit = await bootConnect({
      lookup: () => ok(lookups++ === 0 ? pending() : pending({ plan: { label: 'Free', projectLimit: 1, projectCount: 1 }, projects: [SHOP], canCreate: false, suggested: { projectId: 'p-shop' } })),
      approve: fail(403, { error: 'project_limit' })
    });
    q(kit, '#cxn-allow').click();
    await settle();
    expect(text(q(kit, '.cxc-note[role="status"]'))).toBe("Your plan's app limit was reached. Choose an existing app.");
    expect(text(q(kit, '.cxn-plan'))).toContain('Your Free plan includes one app');
    expect(kit.bodies('/api/connect/lookup')).toEqual([{ code: 'BCDF-GHJK' }, { code: 'BCDF-GHJK' }]);
  });

  it('renders the stored state when the request is no longer pending', async () => {
    let lookups = 0;
    const kit = await bootConnect({
      lookup: () => ok(lookups++ === 0 ? pending() : { status: 'approved', requestId: 'r9', project: { id: 'p1', name: 'my-app' } }),
      approve: fail(409, { error: 'not_pending', status: 'approved' })
    });
    q(kit, '#cxn-allow').click();
    await settle();
    expect(lastResult(kit)?.state.kind).toBe('approved');
    expect(has(kit, '#cxn-card')).toBe(false);
  });
});

describe('a card that was open when the request closed', () => {
  async function openThenClose(closed: unknown, answer = fail(409, { error: 'not_pending' })): Promise<ConnectKit> {
    let lookups = 0;
    const kit = await bootConnect({ lookup: () => ok(lookups++ === 0 ? pending() : closed), approve: answer });
    q(kit, '#cxn-allow').click();
    await settle();
    return kit;
  }

  it('hands an expired request to the expired state, not to a field error', async () => {
    const kit = await openThenClose({ status: 'expired' });
    expect(lastResult(kit)?.state).toEqual({ kind: 'expired', client: 'claude-code' });
    expect(has(kit, '#cxn-code-input')).toBe(false);
  });

  it('hands a request used by another account to the unavailable state', async () => {
    const kit = await openThenClose({ status: 'unavailable' });
    expect(lastResult(kit)?.state).toEqual({ kind: 'unavailable' });
    expect(has(kit, '#cxn-code-input')).toBe(false);
  });

  it('keeps the field errors for a first lookup and for a code typed after the card was left', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'expired' }) });
    expect(text(q(kit, '#cxn-code-input-error'))).toBe('That code expired. Ask your agent to start again.');
    expect(kit.results).toEqual([]);
  });

  function expiryTimer(spy: { mock: { calls: unknown[][]; results: Array<{ value: unknown }> } }): { fire(): void; handle: unknown } {
    const index = spy.mock.calls.findIndex((call) => typeof call[1] === 'number' && call[1] > 700_000 && call[1] < 800_000);
    expect(index).toBeGreaterThanOrEqual(0);
    return { fire: () => (spy.mock.calls[index][0] as () => void)(), handle: spy.mock.results[index].value };
  }

  it('looks the code up again when the request runs out while the card is open', async () => {
    const timeouts = vi.spyOn(window, 'setTimeout');
    let lookups = 0;
    const kit = await bootConnect({ lookup: () => ok(lookups++ === 0 ? pending() : { status: 'expired' }) });
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(1);
    expiryTimer(timeouts).fire();
    await settle();
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(2);
    expect(lastResult(kit)?.state.kind).toBe('expired');
  });

  it('does not look again while an approval is on its way', async () => {
    const timeouts = vi.spyOn(window, 'setTimeout');
    const kit = await bootConnect();
    kit.fixture.hold = ['/api/connect/approve'];
    q(kit, '#cxn-allow').click();
    await settle();
    expiryTimer(timeouts).fire();
    await settle();
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(1);
  });

  it('clears the timer when the card is replaced', async () => {
    const timeouts = vi.spyOn(window, 'setTimeout');
    const clears = vi.spyOn(window, 'clearTimeout');
    const kit = await bootConnect();
    const { handle } = expiryTimer(timeouts);
    q(kit, '#cxn-deny').click();
    await settle();
    expect(clears.mock.calls.some((call) => call[0] === handle)).toBe(true);
  });

  it('shows no live eyebrow on code entry until a request is known', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code', lookup: ok(pending()) });
    expect(q(kit, '.cxc-term-eyebrow').hidden).toBe(true);
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(text(q(kit, '.cxc-term-eyebrow'))).toBe('live · this request');
  });
});

describe('the flow handed to the result states', () => {
  it('aborts the previous state signal, sets the page title and clears the sticky bar', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'approved', requestId: 'r1', project: null }) });
    const first = lastResult(kit)!;
    expect(first.signal.aborted).toBe(false);
    expect(first.flow.isLive()).toBe(true);
    first.flow.setTitle('Approved');
    expect(document.title).toBe('Approved · Testosaurus');
    first.flow.showResult({ kind: 'denied', client: null });
    expect(first.signal.aborted).toBe(true);
    expect(kit.results).toHaveLength(2);
    expect(kit.results[1].signal.aborted).toBe(false);
    expect(has(kit, '.cxn-bar')).toBe(false);
    expect(q(kit, '.cxc-foot').hasAttribute('data-sticky')).toBe(false);
  });

  it('aborts the state signal when the front door ends', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'approved', requestId: 'r1', project: null }) });
    const first = lastResult(kit)!;
    kit.fixture.signedIn = false;
    first.flow.host.restart();
    await settle();
    expect(first.signal.aborted).toBe(true);
    expect(first.flow.isLive()).toBe(false);
  });

  it('shows code entry for enterCode, clears the stored code and the terminal lines', async () => {
    const kit = await bootConnect();
    expect(qa(kit, '.cxc-line').length).toBeGreaterThan(0);
    const flow = (await import('./console-connect-approval-test-kit')).ok;
    expect(flow).toBeDefined();
    kit.results.length = 0;
    q(kit, '#cxn-deny').click();
    await settle();
    const denied = lastResult(kit)!;
    denied.flow.enterCode();
    expect(heading(kit)).toBe('enter the code');
    expect(readConnectRequest()?.code).toBeNull();
    expect(qa(kit, '.cxc-line').map((line) => text(line))).toEqual(['…waiting for a code']);
  });

  it('logs and ends on the failure page when fail is called', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kit = await bootConnect({ lookup: ok({ status: 'approved', requestId: 'r1', project: null }) });
    lastResult(kit)!.flow.fail(new Error('boom'));
    await settle();
    expect(errors).toHaveBeenCalled();
    expectFailurePage(kit.harness);
  });
});

describe('failures end on the failure page', () => {
  it('when the front door cannot open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kit = await bootConnect({
      prepare: () => {
        vi.doMock('./console-canvas', async (importOriginal) => ({ ...(await importOriginal<typeof import('./console-canvas')>()), openFrontDoor: () => Promise.reject(new Error('no door')) }));
      }
    });
    await settle();
    expectFailurePage(kit.harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('when the approval card throws while rendering', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kit = await bootConnect({
      prepare: () => {
        vi.doMock('./console-connect-approval', () => ({
          renderApproval: () => {
            throw new Error('card broke');
          }
        }));
      }
    });
    await settle();
    expectFailurePage(kit.harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('when the loading state throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kit = await bootConnect({
      prepare: () => {
        vi.doMock('./console-connect-code-states', async (importOriginal) => ({
          ...(await importOriginal<typeof import('./console-connect-code-states')>()),
          renderLoading: () => {
            throw new Error('skeleton broke');
          }
        }));
      }
    });
    await settle();
    expectFailurePage(kit.harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('when a result render throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kit = await bootConnect({
      lookup: ok({ status: 'approved', requestId: 'r1', project: null }),
      prepare: () => {
        vi.doMock('./console-connect-result', () => ({
          renderConnectResult: () => {
            throw new Error('result broke');
          }
        }));
      }
    });
    await settle();
    expectFailurePage(kit.harness);
    expect(console.error).toHaveBeenCalled();
  });

  it('keeps the approve answer as a state, not a failure', async () => {
    const kit = await bootConnect({ approve: ok(APPROVED) });
    q(kit, '#cxn-allow').click();
    await settle();
    expect(lastResult(kit)?.state.kind).toBe('approved');
    expect(has(kit, '#claim-logout')).toBe(false);
    expect(has(kit, '[data-front-failure]')).toBe(false);
  });
});

describe('the queued confirmation note', () => {
  const NOTE = "email confirmed · you're still signed in as you@example.com";

  function queue(): () => void {
    return () => sessionStorage.setItem(QUEUED_TOAST_KEY, JSON.stringify({ message: NOTE, tone: 'done' }));
  }

  function status(kit: ConnectKit): string {
    return text(q(kit, '.cxc-note[role="status"]'));
  }

  it('stays on the approval card and is taken from the queue', async () => {
    const kit = await bootConnect({ prepare: queue() });
    expect(has(kit, '#cxn-card')).toBe(true);
    expect(status(kit)).toBe(NOTE);
    expect(sessionStorage.getItem(QUEUED_TOAST_KEY)).toBeNull();
  });

  it('shows on code entry when no code is stored and goes away on the next screen', async () => {
    const kit = await bootConnect({ search: '?ui=console&connect=&agent=claude-code', prepare: queue() });
    expect(heading(kit)).toBe('enter the code');
    expect(status(kit)).toBe(NOTE);
    typeInto(q<HTMLInputElement>(kit, '#cxn-code-input'), 'BCDFGHJK');
    q(kit, '#cxn-code-submit').click();
    await settle();
    expect(has(kit, '#cxn-card')).toBe(true);
    expect(status(kit)).toBe('');
  });

  it('shows nothing when nothing was queued', async () => {
    const kit = await bootConnect();
    expect(status(kit)).toBe('');
  });
});
