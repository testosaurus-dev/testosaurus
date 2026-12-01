// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import type { SetupHost } from './console-setup-flow';
import { SETUP_LATER_KEY } from './console-setup-flow';
import { createFixture, settle, shutdown } from './console-test-kit';
import type { Fixture } from './console-test-kit';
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

const SEARCH = '?ui=console&view=setup';
const AGENT_BODY = "Paste one line into Claude Code in your app's folder. It opens an approval page here; approve it, and it adds the widget and connects itself with a triage key. Works with Codex and other agents that can run curl too.";
const MANUAL_BODY = 'Name your app, add its address and paste one script tag. You can connect your agent later.';
const BODY = 'Your coding agent can do the whole setup with one approval from you: create the app here, add the widget and connect itself.';
const BODY_AT_LIMIT = 'Your coding agent can finish the setup with one approval from you: it uses the app you already have, adds the widget and connects itself.';
const AGENT_AT_LIMIT_BODY = "Paste one line into Claude Code in your app's folder. It opens an approval page here; approve it, and it connects to the app you already have, adds the widget and gets a triage key.";
const BODY_AT_LIMIT_MANY = 'Your coding agent can finish the setup with one approval from you: it uses one of the apps you already have, adds the widget and connects itself.';
const AGENT_AT_LIMIT_BODY_MANY = "Paste one line into Claude Code in your app's folder. It opens an approval page here; approve it, and it connects to one of the apps you already have, adds the widget and gets a triage key.";

let current: ScreenTest | null = null;

beforeEach(() => {
  manualCalls.length = 0;
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

async function mount(options: Parameters<typeof mountScreenForTest>[1] & { fixture?: Fixture } = {}): Promise<ScreenTest> {
  const fixture = options.fixture ?? createFixture({ projects: [] });
  current = await mountScreenForTest(async () => (await import('./console-setup')).setupScreen, { search: SEARCH, projectId: null, ...options, snapshot: { apps: { count: 0, limit: 1 }, ...options.snapshot }, fixture });
  await settle();
  return current;
}

function paper(test: ScreenTest): HTMLElement {
  return test.ctx.screen.querySelector<HTMLElement>('.cxc-paper')!;
}

function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function option(test: ScreenTest, which: 'agent' | 'manual'): HTMLButtonElement {
  return test.ctx.screen.querySelector<HTMLButtonElement>(`#cxp-option-${which}`)!;
}

function terminalLines(test: ScreenTest): string[] {
  return Array.from(test.ctx.screen.querySelectorAll('.cxc-term-body .cxc-line')).map((line) => textOf(line));
}

async function pickManual(test: ScreenTest): Promise<ManualCall> {
  option(test, 'manual').click();
  await settle();
  return manualCalls[manualCalls.length - 1];
}

function project(id: string, name: string): Project {
  return { id, name, created_at: '2026-10-20T10:00:00Z', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true };
}

describe('setup screen: step 0', () => {
  it('draws the live canvas with the setup eyebrow, heading, body and the two options', async () => {
    const test = await mount();
    const screen = test.ctx.screen;
    expect(screen.querySelector('.cxc-canvas')?.getAttribute('data-ink')).toBe('live');
    expect(textOf(screen.querySelector('.cxc-eyebrow'))).toBe('■ setup');
    const heading = screen.querySelector<HTMLElement>('h1.cxc-title')!;
    expect(textOf(heading)).toContain('add testosaurus to your app');
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(textOf(screen.querySelector('.cxp-body'))).toBe(BODY);
    expect(screen.querySelector('.cxc-headline')?.textContent).toBe('Testers report.Your agent fixes.');
    expect(screen.querySelector('.cxc-lede')).not.toBeNull();
  });

  it('offers the agent path first as the primary and the manual path second', async () => {
    const test = await mount();
    const agent = option(test, 'agent');
    const manual = option(test, 'manual');
    expect(agent.compareDocumentPosition(manual) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(agent.getAttribute('data-primary')).toBe('true');
    expect(agent.classList.contains('cxp-option-primary')).toBe(true);
    expect(manual.getAttribute('data-primary')).toBeNull();
    expect(textOf(agent.querySelector('.cxp-option-title'))).toBe('Let Claude Code do it[recommended]');
    expect(textOf(agent.querySelector('.cxp-option-body'))).toBe(AGENT_BODY);
    expect(textOf(manual.querySelector('.cxp-option-title'))).toBe('Set it up myself');
    expect(textOf(manual.querySelector('.cxp-option-body'))).toBe(MANUAL_BODY);
    expect(test.ctx.screen.querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    expect(agent.getAttribute('aria-labelledby')).toBe(agent.querySelector('.cxp-option-title')!.id);
  });

  it('shows the live terminal titled setup with the live eyebrow and one recorded line, "setup started"', async () => {
    const before = Date.now();
    const test = await mount();
    const term = test.ctx.screen.querySelector('.cxc-term')!;
    expect(textOf(term.querySelector('.cxc-term-title'))).toBe('setup');
    const eyebrow = term.querySelector('.cxc-term-eyebrow')!;
    expect(textOf(eyebrow)).toBe('live · this setup');
    expect(eyebrow.classList.contains('live')).toBe(true);
    const lines = terminalLines(test);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^●\s*\d\d:\d\d:\d\d\s*setup started$/);
    const shown = lines[0].match(/(\d\d:\d\d:\d\d)/)![1];
    const { clockSeconds } = await import('./console-issue-model');
    const candidates = [before, Date.now()].map((time) => clockSeconds(new Date(time).toISOString()));
    expect(candidates).toContain(shown);
  });

  it('puts the come-back note and "finish later →" in the switch slot and no other primary action', async () => {
    const test = await mount();
    const slot = test.ctx.screen.querySelector('.cxc-switch')!;
    expect(textOf(slot)).toBe('you can come back to this · finish later →');
    expect(slot.querySelector('a')?.getAttribute('href')).toContain('view=inbox');
  });

  it('keeps the first mount free of a focus grab and names the document leaf "Set up"', async () => {
    const test = await mount();
    expect(test.root.activeElement).not.toBe(test.ctx.screen.querySelector('h1'));
    expect(test.handle && test.handle.titleLeaf?.()).toBe('Set up');
    expect(test.handle && test.handle.onEscape?.()).toBe(false);
  });
});

describe('setup screen: members and the plan limit', () => {
  it('sends a member to the inbox and renders nothing', async () => {
    const test = await mount({ member: true });
    expect(test.calls.go).toEqual([{ target: { page: 'inbox' }, replace: true }]);
    expect(test.ctx.screen.querySelector('.cxc-canvas')).toBeNull();
    expect(test.handle).toBeUndefined();
  });

  it('keeps the agent path open as Connect your agent at the plan limit and dims only the manual path', async () => {
    const test = await mount({ snapshot: { apps: { count: 1, limit: 1 } } });
    const agent = option(test, 'agent');
    expect(agent.disabled).toBe(false);
    expect(agent.classList.contains('cxp-option-off')).toBe(false);
    expect(textOf(agent.querySelector('.cxp-option-title'))).toBe('Connect your agent[recommended]');
    expect(textOf(agent.querySelector('.cxp-option-body'))).toBe(AGENT_AT_LIMIT_BODY);
    const manual = option(test, 'manual');
    expect(manual.disabled).toBe(true);
    expect(manual.classList.contains('cxp-option-off')).toBe(true);
    manual.click();
    await settle();
    expect(manualCalls).toHaveLength(0);
    expect(textOf(test.ctx.screen.querySelector('h1'))).toContain('add testosaurus to your app');
    agent.click();
    await settle();
    expect(textOf(test.ctx.screen.querySelector('h1'))).toContain('paste this into claude code');
  });

  it('says the plan limit with a plain see plans link to billing', async () => {
    const test = await mount({ snapshot: { apps: { count: 1, limit: 1 } } });
    const line = test.ctx.screen.querySelector('.cxp-limit')!;
    expect(textOf(line)).toBe("You've reached your plan's limit of 1 app, so your agent connects to the app you already have. see plans ↗");
    const link = line.querySelector('a')!;
    expect(link.getAttribute('href')).toContain('view=settings');
    expect(link.getAttribute('href')).toContain('section=billing');
    expect(link.className).toContain('ui-btn-link');
    expect(link.className).not.toContain('ui-btn-primary');
  });

  it('the intro says the agent uses the app you already have at the limit', async () => {
    const test = await mount({ snapshot: { apps: { count: 1, limit: 1 } } });
    expect(textOf(test.ctx.screen.querySelector('.cxp-body'))).toBe(BODY_AT_LIMIT);
  });

  it('brings back both paths, the original titles and the intro when the limit lifts', async () => {
    const test = await mount({ snapshot: { apps: { count: 1, limit: 1 } } });
    test.setSnapshot({ apps: { count: 0, limit: 1 } });
    for (const which of ['agent', 'manual'] as const) {
      expect(option(test, which).disabled).toBe(false);
      expect(option(test, which).classList.contains('cxp-option-off')).toBe(false);
    }
    expect(textOf(option(test, 'agent').querySelector('.cxp-option-title'))).toBe('Let Claude Code do it[recommended]');
    expect(textOf(option(test, 'agent').querySelector('.cxp-option-body'))).toBe(AGENT_BODY);
    expect(textOf(option(test, 'manual').querySelector('.cxp-option-title'))).toBe('Set it up myself');
    expect(textOf(test.ctx.screen.querySelector('.cxp-body'))).toBe(BODY);
    expect(textOf(test.ctx.screen.querySelector('.cxp-limit'))).toBe('');
  });

  it('leaves both paths active below the limit', async () => {
    const test = await mount({ snapshot: { apps: { count: 0, limit: 3 } } });
    expect(option(test, 'agent').disabled).toBe(false);
    expect(option(test, 'manual').disabled).toBe(false);
  });

  it('says "apps" for a limit above one and follows the status while step 0 shows', async () => {
    const test = await mount({ snapshot: { apps: { count: 0, limit: 3 } } });
    const line = test.ctx.screen.querySelector('.cxp-limit')!;
    expect(textOf(line)).toBe('');
    test.setSnapshot({ apps: { count: 3, limit: 3 } });
    expect(textOf(line)).toBe("You've reached your plan's limit of 3 apps, so your agent connects to one of the apps you already have. see plans ↗");
    expect(textOf(test.ctx.screen.querySelector('.cxp-body'))).toBe(BODY_AT_LIMIT_MANY);
    expect(textOf(option(test, 'agent').querySelector('.cxp-option-body'))).toBe(AGENT_AT_LIMIT_BODY_MANY);
    test.setSnapshot({ apps: { count: 3, limit: null } });
    expect(textOf(line)).toBe('');
  });

  it('dims both paths and points to unarchiving when the only app is archived at the limit', async () => {
    const fixture = createFixture({ projects: [{ ...project('p1', 'Pocket Recipes'), archived: true }] });
    const test = await mount({ fixture, snapshot: { apps: { count: 1, limit: 1 } } });
    for (const which of ['agent', 'manual'] as const) {
      expect(option(test, which).disabled).toBe(true);
      expect(option(test, which).classList.contains('cxp-option-off')).toBe(true);
    }
    expect(textOf(option(test, 'agent').querySelector('.cxp-option-title'))).toBe('Let Claude Code do it[recommended]');
    expect(textOf(option(test, 'agent').querySelector('.cxp-option-body'))).toBe(AGENT_BODY);
    expect(textOf(test.ctx.screen.querySelector('.cxp-body'))).toBe(BODY);
    expect(textOf(test.ctx.screen.querySelector('.cxp-limit'))).toBe("You've reached your plan's limit of 1 app, and every app is archived. Unarchive one to continue. see plans ↗");
  });

  it('keeps the agent path open at the limit when an app is not archived', async () => {
    const fixture = createFixture({ projects: [{ ...project('p1', 'Old'), archived: true }, { ...project('p2', 'Pocket Recipes') }] });
    const test = await mount({ fixture, snapshot: { apps: { count: 2, limit: 2 } } });
    expect(option(test, 'agent').disabled).toBe(false);
    expect(textOf(test.ctx.screen.querySelector('.cxp-body'))).toBe(BODY_AT_LIMIT_MANY);
  });
});

describe('setup screen: finish later', () => {
  it('writes the session mark and goes to the inbox without an app', async () => {
    const test = await mount();
    test.ctx.screen.querySelector<HTMLAnchorElement>('.cxc-switch a')!.click();
    expect(sessionStorage.getItem(SETUP_LATER_KEY)).toBe('1');
    expect(test.calls.go).toEqual([{ target: { page: 'inbox' }, replace: false }]);
  });

  it('keeps the app made here in the target', async () => {
    const test = await mount();
    const manual = await pickManual(test);
    manual.host.appCreated(project('p9', 'Pocket Recipes'));
    manual.host.finishLater();
    expect(sessionStorage.getItem(SETUP_LATER_KEY)).toBe('1');
    expect(test.calls.go).toEqual([{ target: { page: 'inbox', project: 'p9' }, replace: false }]);
  });

  it('leaves modified clicks to the browser', async () => {
    const test = await mount();
    const link = test.ctx.screen.querySelector<HTMLAnchorElement>('.cxc-switch a')!;
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(test.calls.go).toEqual([]);
    expect(sessionStorage.getItem(SETUP_LATER_KEY)).toBeNull();
  });
});

describe('setup screen: the manual path hand-off', () => {
  it('mounts the manual path with the host, a root inside the paper side and a live signal', async () => {
    const test = await mount();
    const call = await pickManual(test);
    expect(manualCalls).toHaveLength(1);
    expect(call.root.parentElement).toBe(paper(test));
    expect(paper(test).children).toHaveLength(1);
    expect(call.signal.aborted).toBe(false);
    expect(call.host.ctx).toBe(test.ctx);
    expect(call.host.canvas.paper).toBe(paper(test));
    expect(typeof call.host.startedAt).toBe('number');
    expect(option(test, 'agent')).toBeNull();
  });

  it('aborts the signal and shows step 0 again when the manual path goes back', async () => {
    const test = await mount();
    const call = await pickManual(test);
    call.host.choosePath(null);
    expect(call.signal.aborted).toBe(true);
    expect(option(test, 'agent')).not.toBeNull();
    expect(test.handle && test.handle.titleLeaf?.()).toBe('Set up');
  });

  it('aborts the signal when the manual path switches to the agent path and when the screen is destroyed', async () => {
    const test = await mount();
    const first = await pickManual(test);
    first.host.choosePath('agent');
    expect(first.signal.aborted).toBe(true);
    expect(textOf(test.ctx.screen.querySelector('h1'))).toContain('paste this into claude code');
    test.handle?.destroy?.();
    expect(manualCalls).toHaveLength(1);

    const again = await mount();
    const second = await pickManual(again);
    await again.destroy();
    expect(second.signal.aborted).toBe(true);
  });

  it('clears the paper side and the foot slot when the path changes', async () => {
    const test = await mount();
    const call = await pickManual(test);
    call.host.canvas.foot.append('strip');
    call.host.choosePath(null);
    expect(call.host.canvas.foot.childNodes).toHaveLength(0);
    expect(paper(test).querySelector('.cxp-manual')).toBeNull();
  });

  it('names the document leaf after the heading the manual path draws', async () => {
    const test = await mount();
    const call = await pickManual(test);
    call.root.innerHTML = '<h1 class="cxc-title"><span class="cxc-prompt" aria-hidden="true">›</span>name your app</h1>';
    expect(test.handle && test.handle.titleLeaf?.()).toBe('Name your app');
  });
});

describe('setup screen: the first report from the manual path', () => {
  const facts = { submissionId: 's1', issueId: 'i1', title: 'Checkout button does nothing', severity: 'high', category: 'bug' };

  it('keeps the skipped-analysis notice under the moment card', async () => {
    const test = await mount();
    const call = await pickManual(test);
    const slot = document.createElement('div');
    slot.className = 'cxq-analysis';
    slot.innerHTML = '<div class="ui-notice"><span class="ui-notice-text">Analysis skipped. AI analysis was skipped for the first report.</span></div>';
    call.root.append(slot);
    call.host.firstReport(facts);
    expect(paper(test).querySelector('.moment-headline')?.textContent).toBe('First report in.');
    expect(textOf(paper(test).querySelector('.cxq-analysis'))).toContain('Analysis skipped.');
  });

  it('shows the moment card alone when the manual path had no notice', async () => {
    const test = await mount();
    const call = await pickManual(test);
    const slot = document.createElement('div');
    slot.className = 'cxq-analysis';
    call.root.append(slot);
    call.host.firstReport(facts);
    expect(paper(test).querySelector('.moment-headline')?.textContent).toBe('First report in.');
    expect(paper(test).querySelector('.cxq-analysis')).toBeNull();
  });
});

describe('setup screen: apps made here', () => {
  it('adds the app to the shell, makes it active and puts its name, as typed, in the terminal title, without remounting', async () => {
    const test = await mount();
    const call = await pickManual(test);
    call.host.appCreated(project('p7', 'Pocket Recipes'));
    const state = await import('./state');
    expect(state.getProjectsCache().map((item) => item.id)).toEqual(['p7']);
    expect(state.getActiveProjectId()).toBe('p7');
    const term = test.ctx.screen.querySelector('.cxc-term')!;
    expect(textOf(term.querySelector('.cxc-term-title'))).toBe('setup · Pocket Recipes');
    expect(textOf(term.querySelector('.cxc-term-eyebrow'))).toBe('live · this setup');
    call.host.appCreated(project('p7', 'Pocket Recipes'));
    expect(state.getProjectsCache()).toHaveLength(1);
    expect(test.calls.appsChanged).toBe(0);
  });

  it('never asks the shell to remount through the whole flow', async () => {
    const test = await mount();
    const call = await pickManual(test);
    call.host.appCreated(project('p7', 'Pocket Recipes'));
    call.host.firstReport({ submissionId: 'abcdef123456', issueId: 'i-1', title: null, severity: null, category: null });
    call.host.finishLater();
    expect(test.calls.appsChanged).toBe(0);
  });
});

describe('setup screen: leaving', () => {
  it('clears the stored connect request on destroy', async () => {
    const test = await mount();
    sessionStorage.setItem('testosaurus.connect', JSON.stringify({ code: 'BCDFGHJK', agent: 'claude-code' }));
    test.handle?.destroy?.();
    expect(sessionStorage.getItem('testosaurus.connect')).toBeNull();
  });

  it('stops every timer on destroy', async () => {
    const test = await mount();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    option(test, 'agent').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    test.handle?.destroy?.();
    expect(vi.getTimerCount()).toBe(0);
  });
});
