// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readConnectRequest, storeConnectCode } from './connect-state';
import type { ConnectStatus } from './connect-api';
import { approvedState, connectedState, createRig, NOW, REQUEST_ID, setVisibility } from './console-connect-result-test-kit';
import type { Rig } from './console-connect-result-test-kit';
import { consoleConnectResultStyles } from './console-connect-result-styles';
import { createPoller } from './console-connect-result-poll';
import { clockSeconds, clockTime } from './console-issue-model';

vi.hoisted(() => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
});

let rig: Rig;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
  sessionStorage.clear();
  window.history.replaceState({}, '', '/dashboard/?ui=console');
});

afterEach(() => {
  rig?.stop();
  setVisibility('visible');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function statusRoute(answer: () => { status: number; data: unknown }): Parameters<typeof createRig>[0] {
  return { route: ({ url }) => (url.pathname === `/api/connect/requests/${REQUEST_ID}` ? answer() : undefined) };
}

const approvedStatus = (extra: Partial<ConnectStatus> = {}): ConnectStatus => ({ status: 'approved', project: { id: 'p1', name: 'Pocket Recipes' }, connectedAt: null, ...extra });

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('closed states', () => {
  it('denied: heading, copy, focus, one primary, and the stored request is cleared at once', async () => {
    storeConnectCode('BCDFGHJK');
    rig = await createRig();
    rig.render({ kind: 'denied', client: 'claude-code' });
    expect(rig.heading()!.textContent).toBe('›request denied');
    expect(rig.paper()).toContain('Nothing was shared. Claude Code will see that you said no.');
    expect(rig.root.activeElement).toBe(rig.heading());
    expect(rig.heading()!.getAttribute('tabindex')).toBe('-1');
    expect(rig.canvas.paper.querySelector('[role="status"]')!.textContent).toContain('request denied');
    expect(rig.buttons()).toEqual(['Open the dashboard']);
    expect(rig.button('Open the dashboard').querySelector('.hint')!.textContent).toBe('⏎');
    expect(rig.titles).toEqual(['Request denied']);
    expect(readConnectRequest()).toBeNull();
  });

  it('starts sentences with a capital when the agent is unknown', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render({ kind: 'already-connected', client: null, project: null });
    expect(rig.paper()).toContain('Your coding agent is connected.');
    rig.render({ kind: 'already-connected', client: null, project: { id: 'p1', name: 'Pocket Recipes' } });
    expect(rig.paper()).toContain('Your coding agent is connected to Pocket Recipes.');
    rig.render(approvedState({ client: null }));
    vi.advanceTimersByTime(120_000);
    expect(rig.paper()).toContain("Your coding agent hasn't collected the key yet.");
  });

  it('denied: Open the dashboard clears, restarts and Enter on the heading does the same', async () => {
    rig = await createRig();
    rig.render({ kind: 'denied', client: null });
    expect(rig.paper()).toContain('Nothing was shared. Your coding agent will see that you said no.');
    storeConnectCode('BCDFGHJK');
    rig.button('Open the dashboard').click();
    expect(readConnectRequest()).toBeNull();
    expect(rig.restart).toHaveBeenCalledTimes(1);
    storeConnectCode('BCDFGHJK');
    rig.heading()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(rig.restart).toHaveBeenCalledTimes(2);
    expect(readConnectRequest()).toBeNull();
  });

  it('expired: copy, primary and enter a code, request cleared', async () => {
    storeConnectCode('BCDFGHJK');
    rig = await createRig();
    rig.render({ kind: 'expired', client: 'codex' });
    expect(rig.heading()!.textContent).toBe('›request expired');
    expect(rig.paper()).toContain('This request expired. Ask your agent to start again.');
    expect(rig.buttons()).toEqual(['Open the dashboard', 'enter a code']);
    expect(readConnectRequest()).toBeNull();
    rig.button('enter a code').click();
    expect(rig.enterCode).toHaveBeenCalledTimes(1);
    expect(rig.restart).not.toHaveBeenCalled();
  });

  it('already connected: names the agent and the app and opens agent access', async () => {
    rig = await createRig();
    rig.render({ kind: 'already-connected', client: 'claude-code', project: { id: 'p1', name: 'Pocket Recipes' } });
    expect(rig.heading()!.textContent).toBe('›already connected');
    expect(rig.paper()).toContain('Claude Code is connected to Pocket Recipes. Manage its key under Settings → Agent access.');
    expect(rig.buttons()).toEqual(['Open agent access']);
    storeConnectCode('BCDFGHJK');
    rig.button('Open agent access').click();
    const url = new URL(window.location.href);
    expect(url.searchParams.get('view')).toBe('settings');
    expect(url.searchParams.get('section')).toBe('agent');
    expect(url.searchParams.get('ui')).toBe('console');
    expect(readConnectRequest()).toBeNull();
    expect(rig.restart).toHaveBeenCalledTimes(1);
  });

  it('already connected without an app leaves the app out', async () => {
    rig = await createRig();
    rig.render({ kind: 'already-connected', client: 'cursor', project: null });
    expect(rig.paper()).toContain('Cursor is connected. Manage its key under Settings → Agent access.');
  });

  it('member: owner-only copy and the dashboard primary', async () => {
    rig = await createRig();
    rig.render({ kind: 'member' });
    expect(rig.heading()!.textContent).toBe('›only the owner can connect an agent');
    expect(rig.paper()).toContain("Ask the workspace owner to approve this, or switch to the owner's account.");
    expect(rig.paper()).not.toContain('Only the workspace owner can connect a coding agent.');
    expect(rig.buttons()).toEqual(['Open the dashboard']);
  });

  it('unavailable: code used by another account, only a secondary to enter a code', async () => {
    rig = await createRig();
    rig.render({ kind: 'unavailable' });
    expect(rig.heading()!.textContent).toBe('›code already used');
    expect(rig.paper()).toContain('That code was already used by another account. Ask your agent to start again.');
    expect(rig.buttons()).toEqual(['enter a code']);
    expect(rig.canvas.paper.querySelector('.ui-btn-primary')).toBeNull();
    rig.button('enter a code').click();
    expect(rig.enterCode).toHaveBeenCalled();
  });

  it('keeps the terminal title L7A1 set and ends its eyebrow', async () => {
    rig = await createRig();
    rig.canvas.terminal!.setTitle('~/your-app — claude', 'live · this request');
    rig.render({ kind: 'denied', client: null });
    const bar = rig.canvas.terminal!.element;
    expect(bar.querySelector('.cxc-term-title')!.textContent).toBe('~/your-app — claude');
    expect(bar.querySelector('.cxc-term-eyebrow')!.textContent).toBe('ended · this request');
  });
});

describe('approved: waiting for pickup', () => {
  it('paints the checklist, the keymaster art and only the dashboard secondary', async () => {
    rig = await createRig();
    rig.render(approvedState());
    expect(rig.heading()!.textContent).toBe('›approved');
    expect(rig.root.activeElement).toBe(rig.heading());
    const steps = Array.from(rig.canvas.paper.querySelectorAll('.cxt-step')).map((node) => node.textContent);
    expect(steps[0]).toContain('approved for Pocket Recipes');
    expect(steps[1]).toContain('Claude Code is collecting the key');
    expect(rig.canvas.paper.querySelector('.cxt-next')!.textContent).toBe('next: it adds the widget; then send one report from your app');
    expect(rig.buttons()).toEqual(['open the dashboard']);
    expect(rig.canvas.paper.querySelector('.ui-btn-primary')).toBeNull();
    expect(rig.canvas.element.querySelector('.cxc-art')!.getAttribute('data-art')).toBe('keymaster');
    expect(rig.canvas.paper.querySelector('.cxt-step .agent-testo')).not.toBeNull();
  });

  it('the dashboard secondary clears the request and restarts', async () => {
    rig = await createRig();
    rig.render(approvedState());
    storeConnectCode('BCDFGHJK');
    rig.button('open the dashboard').click();
    expect(readConnectRequest()).toBeNull();
    expect(rig.restart).toHaveBeenCalledTimes(1);
  });

  it('replaces the waiting-for-approval line with the recorded approval and a live collecting line', async () => {
    rig = await createRig();
    rig.canvas.terminal!.append({ glyph: '●', text: 'request TVMT-XRQH from claude-code', time: '2026-10-20T11:59:00.000Z' });
    rig.canvas.terminal!.append({ glyph: '…', text: 'waiting for approval: TVMT-XRQH', live: true, since: '2026-10-20T11:59:00.000Z' });
    rig.render(approvedState({ approvedAt: '2026-10-20T11:59:50.000Z' }));
    const lines = rig.inkLines();
    expect(lines.some((line) => line.includes('waiting for approval'))).toBe(false);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('request TVMT-XRQH from claude-code');
    expect(lines[1]).toContain('approved for Pocket Recipes');
    expect(lines[1]).toContain(clockSeconds('2026-10-20T11:59:50.000Z'));
    expect(lines[2]).toContain('waiting for Claude Code to collect the key');
  });

  it('leaves out the time of an approval it has no record of', async () => {
    rig = await createRig();
    rig.render(approvedState({ approvedAt: null }));
    expect(rig.canvas.paper.querySelector('.cxt-step .cxt-time')).toBeNull();
    expect(rig.canvas.terminal!.element.querySelector('.cxc-time')).toBeNull();
  });

  it('polls the status every 3 seconds and moves to connected when it sees consumed', async () => {
    let answer: ConnectStatus = approvedStatus();
    rig = await createRig(statusRoute(() => ({ status: 200, data: answer })));
    rig.render(approvedState());
    expect(rig.requestsTo('/api/connect/requests/')).toBe(0);
    await advance(3000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(1);
    await advance(3000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(2);
    answer = approvedStatus({ status: 'consumed', consumedAt: '2026-10-20T12:00:07.000Z', connectedAt: '2026-10-20T12:00:07.000Z', domains: ['localhost', 'app.example.com'], client: 'claude-code' });
    await advance(3000);
    expect(rig.shown).toEqual([{ kind: 'connected', requestId: REQUEST_ID, client: 'claude-code', project: { id: 'p1', name: 'Pocket Recipes' }, connectedAt: '2026-10-20T12:00:07.000Z', domains: ['localhost', 'app.example.com'] }]);
    await advance(30_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(3);
  });

  it('moves to the expired state when the status says expired', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus({ status: 'expired', client: 'codex' }) })));
    rig.render(approvedState());
    await advance(3000);
    expect(rig.shown).toEqual([{ kind: 'expired', client: 'codex' }]);
  });

  it('switches to still waiting after 120 seconds with the expiry time from the state', async () => {
    const expiresAt = '2026-10-20T12:14:00.000Z';
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState({ expiresAt }));
    await advance(119_000);
    expect(rig.heading()!.textContent).toBe('›approved');
    await advance(1000);
    expect(rig.heading()!.textContent).toBe('›still waiting');
    expect(rig.root.activeElement).toBe(rig.heading());
    expect(rig.paper()).toContain(`Claude Code hasn't collected the key yet. Is it still running? It checks every few seconds. This request expires at ${clockTime(expiresAt)}.`);
    expect(rig.buttons()).toEqual(['check again', 'open the dashboard']);
    expect(rig.titles.at(-1)).toBe('Still waiting');
  });

  it('leaves the expiry sentence out without an expiry, then takes it from a status answer', async () => {
    let expiresAt: string | undefined;
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus(expiresAt ? { expiresAt } : {}) })));
    rig.render(approvedState({ expiresAt: null }));
    await advance(120_000);
    expect(rig.paper()).toContain('It checks every few seconds.');
    expect(rig.paper()).not.toContain('expires at');
    expiresAt = '2026-10-20T12:14:00.000Z';
    rig.render(approvedState({ expiresAt: null }));
    await advance(120_000);
    expect(rig.paper()).toContain(`This request expires at ${clockTime(expiresAt)}.`);
  });

  it('keeps polling every 10 seconds after the stall, finds a pickup at minute 3 and stops at the expiry', async () => {
    let answer: ConnectStatus = approvedStatus({ expiresAt: '2026-10-20T12:05:00.000Z' });
    rig = await createRig(statusRoute(() => ({ status: 200, data: answer })));
    rig.render(approvedState({ expiresAt: '2026-10-20T12:05:00.000Z' }));
    await advance(120_000);
    const atStall = rig.requestsTo('/api/connect/requests/');
    expect(atStall).toBe(40);
    await advance(60_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(atStall + 6);
    answer = approvedStatus({ status: 'consumed', consumedAt: '2026-10-20T12:03:05.000Z' });
    await advance(10_000);
    expect(rig.shown.map((state) => state.kind)).toEqual(['connected']);
    expect(rig.heading()!.textContent).toBe('›still waiting');
  });

  it('stops polling once the expiry has passed', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState({ expiresAt: '2026-10-20T12:03:00.000Z' }));
    await advance(300_000);
    const count = rig.requestsTo('/api/connect/requests/');
    expect(count).toBeGreaterThan(0);
    await advance(300_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(count);
    expect(rig.shown).toEqual([]);
  });

  it('check again makes one status call now and says what it found', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState());
    await advance(120_000);
    const before = rig.requestsTo('/api/connect/requests/');
    rig.button('check again').click();
    await advance(0);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(before + 1);
    expect(rig.canvas.paper.querySelector('.cxt-check-result')!.textContent).toContain("Claude Code hasn't collected the key yet.");
    expect(rig.canvas.paper.querySelector('.cxt-check-result')!.getAttribute('role')).toBe('status');
  });

  it('check again does not claim a check when the status call failed', async () => {
    let status = 200;
    rig = await createRig(statusRoute(() => ({ status, data: status === 200 ? approvedStatus() : { error: 'busy' } })));
    rig.render(approvedState());
    await advance(120_000);
    status = 429;
    rig.button('check again').click();
    await advance(0);
    const text = rig.canvas.paper.querySelector('.cxt-check-result')!.textContent!;
    expect(text).toBe('Could not check just now. Try again in a moment.');
    expect(text).not.toContain('Checked at');
    status = 200;
    rig.button('check again').click();
    await advance(0);
    expect(rig.canvas.paper.querySelector('.cxt-check-result')!.textContent).toContain("Checked at");
    expect(rig.fail).not.toHaveBeenCalled();
  });

  it('check again during a poll already in flight waits for that answer', async () => {
    const controller = new AbortController();
    let release: (value: boolean) => void = () => undefined;
    const tick = vi.fn(() => new Promise<boolean>((resolve) => void (release = resolve)));
    const poller = createPoller({ signal: controller.signal, isLive: () => true, delay: () => 1000, tick, fail: vi.fn() });
    const first = poller.now();
    let finished = false;
    const second = poller.now().then(() => void (finished = true));
    await advance(0);
    expect(tick).toHaveBeenCalledTimes(1);
    expect(finished).toBe(false);
    release(false);
    await first;
    await second;
    expect(finished).toBe(true);
    controller.abort();
  });

  it('a throw while painting still waiting reaches flow.fail', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState());
    const boom = new Error('stalled paint failed');
    vi.spyOn(rig.canvas.paper, 'replaceChildren').mockImplementation(() => {
      throw boom;
    });
    await advance(120_000);
    expect(rig.fail).toHaveBeenCalledWith(boom);
  });

  it('check again moves to connected when the key was collected', async () => {
    let answer: ConnectStatus = approvedStatus();
    rig = await createRig(statusRoute(() => ({ status: 200, data: answer })));
    rig.render(approvedState());
    await advance(120_000);
    answer = approvedStatus({ status: 'consumed', consumedAt: NOW });
    rig.button('check again').click();
    await advance(0);
    expect(rig.shown.map((state) => state.kind)).toEqual(['connected']);
  });

  it('polls only while the tab is visible and resumes when it shows again', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState());
    setVisibility('hidden');
    await advance(30_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(0);
    setVisibility('visible');
    await advance(0);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(1);
  });

  it('stops polling when the signal aborts', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState());
    await advance(3000);
    rig.stop();
    await advance(60_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(1);
  });

  it('does not show still waiting after the state was left', async () => {
    rig = await createRig(statusRoute(() => ({ status: 200, data: approvedStatus() })));
    rig.render(approvedState());
    rig.render({ kind: 'denied', client: null });
    await advance(130_000);
    expect(rig.heading()!.textContent).toBe('›request denied');
  });

  it('keeps waiting through a server answer that is not a status', async () => {
    let status = 500;
    rig = await createRig(statusRoute(() => ({ status, data: status === 200 ? approvedStatus({ status: 'consumed', consumedAt: NOW }) : { error: 'down' } })));
    rig.render(approvedState());
    await advance(6000);
    expect(rig.fail).not.toHaveBeenCalled();
    status = 200;
    await advance(3000);
    expect(rig.shown.map((state) => state.kind)).toEqual(['connected']);
  });

  it('sends a 401 to the host restart', async () => {
    rig = await createRig(statusRoute(() => ({ status: 401, data: { error: 'unauthorized' } })));
    rig.render(approvedState());
    await advance(3000);
    expect(rig.restart).toHaveBeenCalledTimes(1);
    expect(rig.fail).not.toHaveBeenCalled();
    await advance(30_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(1);
  });
});

describe('failures', () => {
  it('calls flow.fail when a state render throws', async () => {
    rig = await createRig();
    const boom = new Error('paint failed');
    vi.spyOn(rig.canvas.paper, 'replaceChildren').mockImplementation(() => {
      throw boom;
    });
    rig.render({ kind: 'member' });
    expect(rig.fail).toHaveBeenCalledWith(boom);
  });

  it('calls flow.fail for an unexpected rejection in a poll and stops polling', async () => {
    const boom = new TypeError('network down');
    rig = await createRig({
      route: ({ url }) => {
        if (url.pathname.startsWith('/api/connect/requests/')) throw boom;
        return undefined;
      }
    });
    rig.render(approvedState());
    await advance(3000);
    expect(rig.fail).toHaveBeenCalledWith(boom);
    await advance(30_000);
    expect(rig.requestsTo('/api/connect/requests/')).toBe(1);
  });

  it('a connected render failure also ends in flow.fail', async () => {
    rig = await createRig();
    vi.spyOn(rig.canvas, 'setArt').mockImplementation(() => {
      throw new Error('art failed');
    });
    rig.render(connectedState());
    expect(rig.fail).toHaveBeenCalledTimes(1);
  });
});

describe('copy and styles', () => {
  it('never uses the words the owner banned in builder-facing text', async () => {
    rig = await createRig();
    const seen: string[] = [];
    for (const state of [approvedState(), connectedState(), { kind: 'denied', client: null }, { kind: 'expired', client: null }, { kind: 'already-connected', client: 'codex', project: { id: 'p1', name: 'Pocket Recipes' } }, { kind: 'member' }, { kind: 'unavailable' }] as const) {
      rig.render(state);
      seen.push(rig.paper(), ...rig.inkLines());
    }
    const text = seen.join('\n');
    expect(text).not.toMatch(/\b(project|projects|submission|submissions|distillation|bootstrap|management key)\b/i);
  });

  it('uses tokens only, and green only under connect and agent classes', () => {
    expect(consoleConnectResultStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|backdrop-filter/);
    for (const rule of consoleConnectResultStyles.split('}')) {
      const [selector, body] = rule.split('{');
      if (!body || !body.includes('--signal-')) continue;
      for (const part of selector.split(',')) expect(part).toMatch(/\.(connect-[a-z-]+|agent-[a-z-]+)/);
    }
  });
});

describe('the terminal when a request ends', () => {
  function eyebrow(r: Rig): HTMLElement {
    return r.canvas.terminal!.element.querySelector<HTMLElement>('.cxc-term-eyebrow')!;
  }

  it.each([
    [{ kind: 'denied', client: 'claude-code' }, /^✗ denied$/],
    [{ kind: 'expired', client: 'claude-code' }, /^✗ expired$/],
    [{ kind: 'unavailable' }, /^✗ used by another account$/],
    [{ kind: 'already-connected', client: 'claude-code', project: null }, /^✓ already connected$/],
    [{ kind: 'member' }, /^✗ not the workspace owner$/]
  ] as const)('closes the terminal for %j with one line and a grey ended eyebrow', async (state, line) => {
    rig = await createRig();
    rig.canvas.terminal!.setTitle('~/your-app — claude', 'live · this request');
    rig.canvas.terminal!.append({ glyph: '…', text: 'waiting for approval: TVMT-XRQH', live: true, since: NOW });
    rig.render(state);
    const lines = rig.inkLines();
    expect(lines.filter((entry) => line.test(entry))).toHaveLength(1);
    expect(lines.some((entry) => entry.includes('waiting for'))).toBe(false);
    expect(rig.canvas.terminal!.element.querySelector('.agent-testo')).toBeNull();
    expect(eyebrow(rig).textContent).toBe('ended · this request');
    expect(eyebrow(rig).classList.contains('live')).toBe(false);
    expect(eyebrow(rig).classList.contains('ended')).toBe(true);
  });

  it('replaces the waiting for the key line when an approved request expires and stops the timer', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    rig = await createRig();
    rig.render(approvedState());
    expect(rig.inkLines().some((entry) => entry.includes('waiting for Claude Code to collect the key'))).toBe(true);
    rig.render({ kind: 'expired', client: 'claude-code' });
    expect(rig.inkLines().some((entry) => entry.includes('waiting for'))).toBe(false);
    expect(rig.inkLines().at(-1)).toBe('✗ expired');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the live eyebrow while a request is still going', async () => {
    rig = await createRig();
    rig.canvas.terminal!.setTitle('~/your-app — claude', 'live · this request');
    rig.render(approvedState());
    expect(eyebrow(rig).textContent).toBe('live · this request');
    expect(eyebrow(rig).classList.contains('live')).toBe(true);
  });
});
