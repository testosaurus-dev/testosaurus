// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { StatusBar, StatusBarData, StatusPlan } from './status-bar';

let module: typeof import('./status-bar');
let consoleStatus: typeof import('./console-status');
let mounted: StatusBar[] = [];

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  module = await import('./status-bar');
  consoleStatus = await import('./console-status');
});

afterEach(() => {
  for (const bar of mounted) {
    bar.destroy();
    bar.element.remove();
  }
  mounted = [];
});

function chip(text: string): HTMLElement {
  const node = document.createElement('span');
  node.textContent = text;
  return node;
}

function data(over: Partial<StatusBarData> = {}): StatusBarData {
  return {
    heartbeat: { state: 'live' },
    agent: { content: chip('● claude-code · active 2 min ago'), href: '#/agent' },
    plan: { plan: 'free', used: 15, limit: 100, resetsOn: '2026-11-01', href: '#/billing' },
    apps: { count: 1 },
    keys: [],
    now: Date.now(),
    ...over
  };
}

function mount(over: Partial<StatusBarData> = {}): StatusBar {
  const bar = module.statusBar(data(over), { onOpenApps: () => undefined, onOpenKeys: () => undefined });
  document.body.append(bar.element);
  mounted.push(bar);
  return bar;
}

const q = (bar: StatusBar, selector: string): HTMLElement => bar.element.querySelector<HTMLElement>(selector)!;
const text = (node: Element): string => node.textContent!.replace(/\s+/g, ' ').trim();

describe('status bar with optional segments', () => {
  it('hides the agent segment when null and shows it again later', () => {
    const bar = mount({ agent: null });
    expect(q(bar, '.status-agent').hidden).toBe(true);
    bar.update(data());
    expect(q(bar, '.status-agent').hidden).toBe(false);
    expect(text(q(bar, '.status-agent'))).toContain('claude-code');
  });

  it('hides the plan segment when null and shows it again later', () => {
    const bar = mount({ plan: null });
    expect(q(bar, '.status-plan').hidden).toBe(true);
    bar.update(data());
    expect(q(bar, '.status-plan').hidden).toBe(false);
  });

  it('sets the agent title to the full text after each update', () => {
    const bar = mount();
    expect(q(bar, '.status-agent').title).toBe('● claude-code · active 2 min ago');
    bar.update(data({ agent: { content: chip('○ claude-code · last active 3 d ago'), href: '#/agent' } }));
    expect(q(bar, '.status-agent').title).toBe('○ claude-code · last active 3 d ago');
  });

  it('clears the agent title when the segment goes away', () => {
    const bar = mount();
    bar.update(data({ agent: null }));
    expect(q(bar, '.status-agent').hidden).toBe(true);
    expect(q(bar, '.status-agent').hasAttribute('title')).toBe(false);
  });

  it('marks agent and plan links for in-app navigation', () => {
    const bar = mount();
    expect(q(bar, '.status-agent').hasAttribute('data-cx-nav')).toBe(true);
    expect(q(bar, '.status-plan').hasAttribute('data-cx-nav')).toBe(true);
  });
});

describe('unlimited allowance', () => {
  const cases: Array<[StatusPlan, string]> = [
    [{ plan: 'pro', used: 5, limit: -1, resetsOn: '2026-11-01', href: '#/billing' }, 'pro · 5 reports'],
    [{ plan: 'free', used: 2, limit: -1, resetsOn: '2026-11-01', href: '#/billing' }, 'free · 2 reports this month']
  ];
  for (const [plan, expected] of cases) {
    it(`renders ${expected} without a meter`, () => {
      const bar = mount({ plan });
      const rendered = text(q(bar, '.status-plan'));
      expect(rendered).toBe(expected);
      expect(bar.element.querySelector('.status-meter')).toBeNull();
      expect(rendered).not.toContain('limit reached');
      const sheet = consoleStatus.statusSheetBody({ ready: true, heartbeat: { state: 'live' }, lastCheckAt: null, agent: null, plan, apps: { count: 1, limit: null }, openIssues: null }, { agent: '#/agent', billing: '#/billing' }, { onOpenApps: () => undefined }, Date.now());
      expect(text(sheet.querySelector('.status-plan')!)).toBe(rendered);
    });
  }
});

describe('heartbeat popover escape', () => {
  it('prevents the default and stops the event, then returns focus to the segment', () => {
    const bar = mount();
    const button = q(bar, '.status-heartbeat');
    button.click();
    expect(q(bar, '.status-popover').hidden).toBe(false);
    const reached: string[] = [];
    document.addEventListener('keydown', () => reached.push('document'), { once: true });
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(reached).toEqual([]);
    expect(q(bar, '.status-popover').hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  it('leaves Escape alone while the popover is closed', () => {
    const bar = mount();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    q(bar, '.status-heartbeat').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
