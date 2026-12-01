// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import type { FirstReportFacts, SetupHost } from './console-setup-flow';
import { createFixture, settle, shutdown } from './console-test-kit';
import type { Project } from './projects-api';

interface ManualCall {
  host: SetupHost;
  root: HTMLElement;
  signal: AbortSignal;
}

const manualCalls = vi.hoisted(() => [] as ManualCall[]);

vi.mock('./console-setup-manual', () => ({
  mountManualPath: (host: SetupHost, root: HTMLElement, signal: AbortSignal): void => {
    manualCalls.push({ host, root, signal });
  }
}));

const SORTED: FirstReportFacts = { submissionId: 'a1b2c3d4-0000-4000-8000-000000000001', issueId: 'iss-1', title: 'Saving a recipe fails with a server error', severity: 'critical', category: 'bug' };
const UNSORTED: FirstReportFacts = { submissionId: 'a1b2c3d4-0000-4000-8000-000000000001', issueId: 'iss-1', title: null, severity: null, category: null };
const FIX_LINE = 'Fix Testosaurus issue iss-1 and record the fix with record_fix.';

let current: ScreenTest | null = null;
let written: string[] = [];

beforeEach(() => {
  manualCalls.length = 0;
  written = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { written.push(value); } }, configurable: true });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

function project(id: string, name: string): Project {
  return { id, name, created_at: '2026-10-20T10:00:00Z', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true };
}

async function arrive(facts: FirstReportFacts, options: Parameters<typeof mountScreenForTest>[1] = {}, prepare?: (test: ScreenTest) => void): Promise<{ test: ScreenTest; call: ManualCall }> {
  const test = await mountScreenForTest(async () => (await import('./console-setup')).setupScreen, { search: '?ui=console&view=setup', projectId: null, ...options, snapshot: { apps: { count: 0, limit: 1 }, ...options.snapshot }, fixture: createFixture({ projects: [] }) });
  current = test;
  await settle();
  prepare?.(test);
  test.ctx.screen.querySelector<HTMLButtonElement>('#cxp-option-manual')!.click();
  const call = manualCalls[manualCalls.length - 1];
  call.host.appCreated(project('p1', 'Pocket Recipes'));
  call.host.firstReport(facts);
  await settle();
  return { test, call };
}

function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function card(test: ScreenTest): HTMLElement {
  return test.ctx.screen.querySelector<HTMLElement>('.moment-card')!;
}

function cardButtons(test: ScreenTest): HTMLButtonElement[] {
  return Array.from(card(test).querySelectorAll<HTMLButtonElement>('.moment-actions button'));
}

function buttonLabel(node: HTMLElement): string {
  return textOf(node.querySelector('.ui-btn-label'));
}

describe('setup moment card', () => {
  it('replaces the step with the first report card: pose, live eyebrow, headline and the sorted body', async () => {
    const { test } = await arrive(SORTED);
    const found = card(test);
    expect(found.parentElement?.classList.contains('cxp-moment')).toBe(true);
    expect(found.querySelector('.moment-pose')?.getAttribute('data-pose')).toBe('big-find');
    expect(textOf(found.querySelector('.moment-eyebrow'))).toBe('first report');
    expect(found.classList.contains('agent-moment')).toBe(true);
    expect(textOf(found.querySelector('.moment-headline'))).toBe('First report in.');
    expect(textOf(found.querySelector('.moment-body'))).toBe('Testo sorted it: critical bug, “Saving a recipe fails with a server error”.');
    expect(test.ctx.screen.querySelector('.cxp-option')).toBeNull();
    expect(test.ctx.screen.querySelector('.cxp-manual')).toBeNull();
  });

  it('says only what is true when the report is not sorted yet', async () => {
    const { test } = await arrive(UNSORTED);
    expect(textOf(card(test).querySelector('.moment-body'))).toBe('Your first report from Pocket Recipes is in.');
  });

  it('also falls back when a part of the sorting is missing and when the app is unknown', async () => {
    const { test } = await arrive({ ...SORTED, category: null });
    expect(textOf(card(test).querySelector('.moment-body'))).toBe('Your first report from Pocket Recipes is in.');
  });

  it('does not claim the report is being sorted when nothing says so', async () => {
    const { test } = await arrive(UNSORTED);
    expect(textOf(card(test).querySelector('.moment-body'))).not.toContain('sorting');
  });

  it('shows the enter hint on the open button only while single-key shortcuts are on', async () => {
    const on = await arrive(SORTED);
    expect(textOf(cardButtons(on.test)[0].querySelector('.hint'))).toBe('⏎');
    await current?.destroy();
    current = null;
    const off = await arrive(SORTED, {}, (test) => {
      vi.spyOn(test.ctx.keys, 'singleKeysEnabled').mockReturnValue(false);
    });
    expect(cardButtons(off.test)[0].querySelector('.hint')).toBeNull();
  });

  it('shortens a long title in the body', async () => {
    const title = 'Saving a recipe fails with a server error after tapping the save button twice in a row quickly';
    const { test } = await arrive({ ...SORTED, title });
    expect(textOf(card(test).querySelector('.moment-body'))).toBe(`Testo sorted it: critical bug, “${title.slice(0, 79).trimEnd()}…”.`);
  });

  it('moves focus to the headline, announces the card and names the document leaf', async () => {
    const { test } = await arrive(SORTED);
    const headline = card(test).querySelector<HTMLElement>('.moment-headline')!;
    expect(headline.getAttribute('tabindex')).toBe('-1');
    expect(test.root.activeElement).toBe(headline);
    const status = test.ctx.screen.querySelector('.sr-only[role="status"]')!;
    expect(textOf(status)).toBe('First report in. Testo sorted it: critical bug, “Saving a recipe fails with a server error”.');
    expect(test.handle && test.handle.titleLeaf?.()).toBe('First report');
  });

  it('stops the manual path and clears the foot slot when the card replaces it', async () => {
    const { call } = await arrive(SORTED);
    expect(call.signal.aborted).toBe(true);
    expect(call.host.canvas.foot.childNodes).toHaveLength(0);
  });

  it('writes the first report marker for the app so the inbox does not show its own card', async () => {
    await arrive(SORTED);
    expect(localStorage.getItem('testosaurus.firstReportSeen.p1')).toBe('seen');
    expect(localStorage.getItem('testosaurus.firstReportSeen.p2')).toBeNull();
  });

  it('survives a storage that refuses writes', async () => {
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.startsWith('testosaurus.firstReportSeen')) throw new Error('blocked');
      original.call(this, key, value);
    });
    const { test } = await arrive(SORTED);
    expect(card(test)).not.toBeNull();
  });
});

describe('setup moment card: the actions', () => {
  it('offers "Open it ⏎" first, with the key hint, and opens the report in the inbox of that app', async () => {
    const { test } = await arrive(SORTED);
    const [open] = cardButtons(test);
    expect(buttonLabel(open)).toBe('Open it');
    expect(textOf(open.querySelector('.hint'))).toBe('⏎');
    expect(open.classList.contains('ui-btn-ink-primary')).toBe(true);
    open.click();
    expect(test.calls.go.at(-1)).toEqual({ target: { page: 'inbox', project: 'p1', id: SORTED.submissionId }, replace: false });
  });

  it('opens the report with Enter while focus is on the heading, and leaves Enter to a focused button', async () => {
    const { test } = await arrive(SORTED);
    test.press('Enter');
    expect(test.calls.go.at(-1)?.target).toEqual({ page: 'inbox', project: 'p1', id: SORTED.submissionId });
    const before = test.calls.go.length;
    const secondary = cardButtons(test)[1];
    secondary.focus();
    test.press('Enter');
    expect(test.calls.go).toHaveLength(before);
  });

  it('starts the agent path from "Let Claude Code fix it" when no agent is connected', async () => {
    const { test } = await arrive(SORTED, { snapshot: { agent: { kind: 'none' } } });
    const secondary = cardButtons(test)[1];
    expect(buttonLabel(secondary)).toBe('Let Claude Code fix it');
    expect(secondary.classList.contains('ui-btn-ink-secondary')).toBe(true);
    secondary.click();
    expect(textOf(test.ctx.screen.querySelector('h1'))).toContain('paste this into claude code');
    expect(test.ctx.screen.querySelector('.moment-card')).toBeNull();
    expect(written).toEqual([]);
  });

  it('starts the agent path when the status is not known yet', async () => {
    const { test } = await arrive(SORTED, { snapshot: { agent: null } });
    cardButtons(test)[1].click();
    expect(textOf(test.ctx.screen.querySelector('h1'))).toContain('paste this into claude code');
  });

  it('copies the fix line and toasts when an agent is connected', async () => {
    const { test } = await arrive(SORTED, { snapshot: { agent: { kind: 'active', agent: 'claude-code', ago: '2 min' } } });
    cardButtons(test)[1].click();
    await settle();
    expect(written).toEqual([FIX_LINE]);
    expect(test.calls.toasts.at(-1)).toMatchObject({ message: 'copied the line for claude code', tone: 'done' });
    expect(test.ctx.screen.querySelector('.moment-card')).not.toBeNull();
  });

  it('treats a key that is ready but unused as a connected agent', async () => {
    const { test } = await arrive(SORTED, { snapshot: { agent: { kind: 'ready' } } });
    cardButtons(test)[1].click();
    await settle();
    expect(written).toEqual([FIX_LINE]);
  });

  it('toasts an error when the line cannot be copied', async () => {
    const { test } = await arrive(SORTED, { snapshot: { agent: { kind: 'idle', agent: 'claude-code', ago: '1 h' } } });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } }, configurable: true });
    cardButtons(test)[1].click();
    await settle();
    expect(test.calls.toasts.at(-1)).toMatchObject({ message: "Couldn't copy the line.", tone: 'error' });
  });

  it('leaves the secondary out when the report is not grouped into an issue yet, with either agent state', async () => {
    const connected = await arrive({ ...SORTED, issueId: null }, { snapshot: { agent: { kind: 'active', agent: 'claude-code', ago: '2 min' } } });
    const whenConnected = cardButtons(connected.test).map(buttonLabel);
    const none = await arrive({ ...SORTED, issueId: null }, { snapshot: { agent: { kind: 'none' } } });
    expect(whenConnected).toEqual(['Open it']);
    expect(cardButtons(none.test).map(buttonLabel)).toEqual(['Open it']);
  });

  it('leaves setup for the inbox when the card is dismissed', async () => {
    const { test } = await arrive(SORTED);
    card(test).querySelector<HTMLButtonElement>('.moment-dismiss')!.click();
    expect(sessionStorage.getItem('testosaurus.setupLater')).toBe('1');
    expect(test.calls.go.at(-1)?.target).toEqual({ page: 'inbox', project: 'p1' });
  });

  it('frees the Enter key when the card goes away', async () => {
    const { test } = await arrive(SORTED, { snapshot: { agent: { kind: 'none' } } });
    expect(test.keys().map((binding) => binding.id)).toContain('open-first-report');
    cardButtons(test)[1].click();
    expect(test.keys().map((binding) => binding.id)).not.toContain('open-first-report');
  });
});

describe('setup moment card: the terminal', () => {
  it('appends the report line with the report id, severity and title, once', async () => {
    const { test, call } = await arrive(SORTED);
    const lines = Array.from(test.ctx.screen.querySelectorAll('.cxc-term-body .cxc-line')).map((line) => Array.from(line.children).map(textOf).join(' '));
    const last = lines[lines.length - 1];
    expect(last).toMatch(/^✓ \d\d:\d\d:\d\d report a1b2c3d4 · critical · Saving a recipe fails with a server error$/);
    call.host.firstReport(SORTED);
    expect(test.ctx.screen.querySelectorAll('.cxc-term-body .cxc-line')).toHaveLength(lines.length);
  });

  it('shows the report id alone when nothing is sorted', async () => {
    const { test } = await arrive(UNSORTED);
    const last = Array.from(test.ctx.screen.querySelectorAll('.cxc-term-body .cxc-line')).at(-1)!;
    expect(Array.from(last.children).map(textOf).join(' ')).toMatch(/^✓ \d\d:\d\d:\d\d report a1b2c3d4$/);
  });
});
