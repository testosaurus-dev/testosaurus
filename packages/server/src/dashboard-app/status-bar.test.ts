// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusBar, StatusBarData } from './status-bar';

let module: typeof import('./status-bar');
let mounted: StatusBar[] = [];

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  module = await import('./status-bar');
});

afterEach(() => {
  for (const bar of mounted) {
    bar.destroy();
    bar.element.remove();
  }
  mounted = [];
  vi.useRealTimers();
});

const NOW = new Date(2026, 9, 18, 14, 6, 0).getTime();
const LAST_CHECK = new Date(2026, 9, 18, 14, 2, 11);

function agentChip(text = '● claude-code · active 2 min ago'): HTMLElement {
  const chip = document.createElement('span');
  chip.className = 'agent-chip';
  chip.textContent = text;
  return chip;
}

function data(over: Partial<StatusBarData> = {}): StatusBarData {
  return {
    heartbeat: { state: 'live', lastCheckAt: LAST_CHECK },
    agent: { content: agentChip(), href: '#/settings/agent-access' },
    plan: { plan: 'free', used: 15, limit: 100, resetsOn: '2026-11-01', href: '#/settings/billing' },
    apps: { count: 1 },
    keys: [{ keys: 'j k', label: 'move' }, { keys: '⏎', label: 'open' }, { keys: 'c', label: 'copy' }, { keys: '/', label: 'filter' }, { keys: '?', label: 'all keys' }],
    now: NOW,
    ...over
  };
}

function mount(over: Partial<StatusBarData> = {}, handlers: Partial<Parameters<typeof module.statusBar>[1]> = {}): StatusBar {
  const bar = module.statusBar(data(over), { onOpenApps: vi.fn(), onOpenKeys: vi.fn(), ...handlers });
  document.body.append(bar.element);
  mounted.push(bar);
  return bar;
}

const q = <T extends Element = HTMLElement>(bar: StatusBar, selector: string): T => bar.element.querySelector<T>(selector)!;
const text = (node: Element): string => node.textContent!.replace(/\s+/g, ' ').trim();

describe('status bar landmark', () => {
  it('is a footer named Status that is not a live region', () => {
    const bar = mount();
    expect(bar.element.tagName).toBe('FOOTER');
    expect(bar.element.getAttribute('aria-label')).toBe('Status');
    expect(bar.element.matches('[aria-live], [role="status"], [role="alert"], [role="log"]')).toBe(false);
    expect(bar.element.querySelectorAll('[aria-live], [role="status"], [role="alert"], [role="log"]')).toHaveLength(0);
  });

  it('holds the five segments in order, each a link or a button', () => {
    const bar = mount();
    const segments = [...bar.element.querySelectorAll('.status-segment')];
    expect(segments.map((segment) => segment.className.split(' ')[1])).toEqual(['status-heartbeat', 'status-agent', 'status-plan', 'status-apps', 'status-keys']);
    expect(segments.map((segment) => segment.tagName)).toEqual(['BUTTON', 'A', 'A', 'BUTTON', 'BUTTON']);
    for (const segment of segments) {
      if (segment.tagName === 'A') expect(segment.getAttribute('href')).toBeTruthy();
      else expect(segment.getAttribute('type')).toBe('button');
      expect(segment.hasAttribute('tabindex')).toBe(false);
    }
  });

  it('keeps the keys segment last so margin-left: auto can push it right', () => {
    const bar = mount();
    expect(bar.element.lastElementChild).toBe(q(bar, '.status-keys'));
  });
});

describe('heartbeat segment', () => {
  it('reads "live" in the live class, with the 32 px pixel Testo hidden from assistive tech', () => {
    const bar = mount();
    const button = q(bar, '.status-heartbeat');
    expect(text(button)).toBe('live');
    expect(button.querySelector('.live')!.textContent).toBe('live');
    expect(button.getAttribute('data-state')).toBe('live');
    const sprite = button.querySelector('svg')!;
    expect(sprite.getAttribute('aria-hidden')).toBe('true');
    expect(sprite.getAttribute('width')).toBe('32');
    expect(sprite).toBe(bar.testo.element);
  });

  it('reads "paused" and keeps the sprite idle when the tab is hidden', () => {
    vi.useFakeTimers();
    const bar = mount();
    bar.pollStarted();
    bar.update(data({ heartbeat: { state: 'paused' } }));
    expect(text(q(bar, '.status-heartbeat'))).toBe('paused');
    expect(q(bar, '.status-heartbeat').querySelector('.live')).toBeNull();
    expect(bar.testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reads "updated {age} ago" when polling is off', () => {
    const bar = mount({ heartbeat: { state: 'stale', updatedAt: NOW - 4 * 60_000 } });
    expect(text(q(bar, '.status-heartbeat'))).toBe('updated 4 min ago');
    bar.update(data({ heartbeat: { state: 'stale', updatedAt: NOW - 30_000 } }));
    expect(text(q(bar, '.status-heartbeat'))).toBe('updated <1 min ago');
    bar.update(data({ heartbeat: { state: 'stale', updatedAt: NOW - 3 * 3_600_000 } }));
    expect(text(q(bar, '.status-heartbeat'))).toBe('updated 3 h ago');
    bar.update(data({ heartbeat: { state: 'stale', updatedAt: NOW - 2 * 86_400_000 } }));
    expect(text(q(bar, '.status-heartbeat'))).toBe('updated 2 d ago');
  });

  it('reads "offline · retrying in {n} s" in the danger class', () => {
    const bar = mount({ heartbeat: { state: 'offline', retryInSeconds: 20 } });
    const label = q(bar, '.status-heartbeat .status-text');
    expect(label.textContent).toBe('offline · retrying in 20 s');
    expect(label.classList.contains('status-danger')).toBe(true);
    expect(q(bar, '.status-heartbeat').getAttribute('data-state')).toBe('offline');
  });

  it('opens a popover with the spec text and last check time, wired with aria-expanded and aria-controls', () => {
    const bar = mount();
    const button = q(bar, '.status-heartbeat');
    const popover = q(bar, '.status-popover');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(popover.hidden).toBe(true);
    expect(button.getAttribute('aria-controls')).toBe(popover.id);
    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(popover.hidden).toBe(false);
    expect(popover.textContent).toBe('Checks for new reports every 30 seconds while this tab is open. Last check 14:02:11.');
    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(popover.hidden).toBe(true);
  });

  it('leaves out the last check sentence when there has been none, and lets the caller override the text', () => {
    const bar = mount({ heartbeat: { state: 'live' } });
    expect(q(bar, '.status-popover').textContent).toBe('Checks for new reports every 30 seconds while this tab is open.');
    bar.update(data({ heartbeat: { state: 'paused', popover: 'Paused while this tab is hidden.' } }));
    expect(q(bar, '.status-popover').textContent).toBe('Paused while this tab is hidden.');
  });

  it('closes the popover with Escape and returns focus to the button', () => {
    const bar = mount();
    const button = q<HTMLButtonElement>(bar, '.status-heartbeat');
    button.click();
    button.focus();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    button.dispatchEvent(escape);
    expect(q(bar, '.status-popover').hidden).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('does not swallow Escape when the popover is closed', () => {
    const bar = mount();
    const seen = vi.fn();
    document.body.addEventListener('keydown', seen);
    q(bar, '.status-heartbeat').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.removeEventListener('keydown', seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('closes the popover on a press outside and when focus leaves', () => {
    const bar = mount();
    const button = q<HTMLButtonElement>(bar, '.status-heartbeat');
    button.click();
    q(bar, '.status-plan').dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    expect(q(bar, '.status-popover').hidden).toBe(true);
    button.click();
    q(bar, '.status-popover').dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    expect(q(bar, '.status-popover').hidden).toBe(false);
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: q(bar, '.status-plan') }));
    expect(q(bar, '.status-popover').hidden).toBe(true);
  });

  it('keeps the popover open across an update', () => {
    const bar = mount();
    q(bar, '.status-heartbeat').click();
    bar.update(data({ heartbeat: { state: 'live', lastCheckAt: new Date(2026, 9, 18, 14, 2, 41) } }));
    expect(q(bar, '.status-popover').hidden).toBe(false);
    expect(q(bar, '.status-popover').textContent).toContain('14:02:41');
  });

  it('gives each bar its own popover id', () => {
    const first = mount();
    const second = mount();
    expect(q(first, '.status-popover').id).not.toBe(q(second, '.status-popover').id);
  });

  it('beats only while live: a poll starts the loop, a good poll plays one blink, a failed poll rests', () => {
    vi.useFakeTimers();
    const bar = mount();
    bar.pollStarted();
    vi.advanceTimersByTime(2600);
    expect(bar.testo.frame()).toBe('blink-1');
    vi.advanceTimersByTime(5000);
    expect(bar.testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
    bar.pollFinished(true);
    expect(bar.testo.frame()).toBe('blink-1');
    vi.advanceTimersByTime(250);
    expect(bar.testo.frame()).toBe('idle');
    bar.pollStarted();
    bar.pollFinished(false);
    expect(bar.testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores a started poll when the heartbeat is not live', () => {
    vi.useFakeTimers();
    const bar = mount({ heartbeat: { state: 'offline', retryInSeconds: 20 } });
    bar.pollStarted();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('agent segment', () => {
  it('slots the caller node in a link to Agent access, named by the chip text', () => {
    const chip = agentChip('○ no agent · connect');
    const bar = mount({ agent: { content: chip, href: '#/settings/agent-access' } });
    const link = q<HTMLAnchorElement>(bar, '.status-agent');
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('#/settings/agent-access');
    expect(link.firstChild).toBe(chip);
    expect(text(link)).toBe('○ no agent · connect');
  });

  it('replaces the chip on update and keeps the same link element', () => {
    const bar = mount();
    const link = q(bar, '.status-agent');
    const next = agentChip('○ agent key ready · not used yet');
    bar.update(data({ agent: { content: next, href: '#/elsewhere' } }));
    expect(q(bar, '.status-agent')).toBe(link);
    expect(link.children).toHaveLength(1);
    expect(link.firstChild).toBe(next);
    expect(link.getAttribute('href')).toBe('#/elsewhere');
  });
});

describe('plan segment', () => {
  it('shows free usage with a 64 px meter', () => {
    const bar = mount();
    const link = q<HTMLAnchorElement>(bar, '.status-plan');
    expect(text(link)).toBe('free · 15/100 reports this month');
    expect(link.getAttribute('href')).toBe('#/settings/billing');
    expect(link.getAttribute('data-state')).toBe('free');
    const meter = link.querySelector('.status-meter')!;
    expect(meter.getAttribute('aria-hidden')).toBe('true');
    expect(meter.querySelector<HTMLElement>('.status-meter-fill')!.getAttribute('style')).toBe('width:15%');
  });

  it('shows pro usage with thousands separators and no meter', () => {
    const bar = mount({ plan: { plan: 'pro', used: 1203, limit: 10000, resetsOn: '2026-11-01', href: '#/b' } });
    const link = q(bar, '.status-plan');
    expect(text(link)).toBe('pro · 1,203/10,000 reports');
    expect(link.getAttribute('data-state')).toBe('pro');
    expect(link.querySelector('.status-meter')).toBeNull();
  });

  it('shows beta with the date it ends', () => {
    const bar = mount({ plan: { plan: 'beta', used: 15, limit: 10000, resetsOn: '2026-11-01', proUntil: '2026-12-31', href: '#/b' } });
    expect(text(q(bar, '.status-plan'))).toBe('beta · pro until Dec 31');
    expect(q(bar, '.status-plan').getAttribute('data-state')).toBe('beta');
  });

  it('shows the limit-reached state with the reset date, for free with a full meter', () => {
    const bar = mount({ plan: { plan: 'free', used: 100, limit: 100, resetsOn: '2026-11-01', href: '#/b' } });
    const link = q(bar, '.status-plan');
    expect(text(link)).toBe('limit reached · resets Nov 1');
    expect(link.getAttribute('data-state')).toBe('limit');
    expect(link.querySelector<HTMLElement>('.status-meter-fill')!.getAttribute('style')).toBe('width:100%');
  });

  it('shows the limit-reached state for pro and for beta too', () => {
    const pro = mount({ plan: { plan: 'pro', used: 10000, limit: 10000, resetsOn: '2026-12-01', href: '#/b' } });
    expect(text(q(pro, '.status-plan'))).toBe('limit reached · resets Dec 1');
    const beta = mount({ plan: { plan: 'beta', used: 12000, limit: 10000, resetsOn: '2026-11-01', proUntil: '2026-12-31', href: '#/b' } });
    expect(text(q(beta, '.status-plan'))).toBe('limit reached · resets Nov 1');
  });

  it('formats reset and pro-until dates in UTC from timestamps and Date objects', () => {
    const beta = mount({ plan: { plan: 'beta', used: 15, limit: 10000, resetsOn: '2026-11-01', proUntil: Date.UTC(2026, 11, 31, 23, 59), href: '#/b' } });
    expect(text(q(beta, '.status-plan'))).toBe('beta · pro until Dec 31');
    const free = mount({ plan: { plan: 'free', used: 100, limit: 100, resetsOn: new Date(Date.UTC(2026, 10, 1)), href: '#/b' } });
    expect(text(q(free, '.status-plan'))).toBe('limit reached · resets Nov 1');
  });

  it('clamps the meter and tolerates a zero limit', () => {
    const bar = mount({ plan: { plan: 'free', used: 5, limit: 0, resetsOn: '2026-11-01', href: '#/b' } });
    expect(q(bar, '.status-meter-fill').getAttribute('style')).toBe('width:0%');
  });
});

describe('apps segment', () => {
  it.each([
    [{ count: 1 }, '1 app'],
    [{ count: 1, limit: 1 }, '1 app'],
    [{ count: 0 }, '0 apps'],
    [{ count: 3, limit: 10 }, '3 of 10 apps'],
    [{ count: 3, limit: null }, '3 apps']
  ])('reads %j as "%s"', (apps, expected) => {
    const bar = mount({ apps });
    expect(text(q(bar, '.status-apps'))).toBe(expected);
  });

  it('is a button that tells the app switcher which element opened it', () => {
    const onOpenApps = vi.fn();
    const bar = mount({}, { onOpenApps });
    const button = q<HTMLButtonElement>(bar, '.status-apps');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    button.click();
    expect(onOpenApps).toHaveBeenCalledWith(button);
  });
});

describe('keys segment', () => {
  it('prints the hints with the keys in their own bold element', () => {
    const bar = mount();
    const button = q(bar, '.status-keys');
    expect(text(button)).toBe('j k move · ⏎ open · c copy · / filter · ? all keys');
    expect([...button.querySelectorAll('.status-key')].map((key) => key.textContent)).toEqual(['j k', '⏎', 'c', '/', '?']);
    expect(button.getAttribute('aria-keyshortcuts')).toBe('?');
  });

  it('opens the shortcut sheet', () => {
    const onOpenKeys = vi.fn();
    const bar = mount({}, { onOpenKeys });
    const button = q<HTMLButtonElement>(bar, '.status-keys');
    button.click();
    expect(onOpenKeys).toHaveBeenCalledWith(button);
  });

  it('is hidden when a view has no hints', () => {
    const bar = mount({ keys: [] });
    expect(q<HTMLButtonElement>(bar, '.status-keys').hidden).toBe(true);
  });
});

describe('update', () => {
  it('keeps every segment element, so a focused segment keeps focus', () => {
    const bar = mount();
    const before = [...bar.element.querySelectorAll('.status-segment')];
    const apps = q<HTMLButtonElement>(bar, '.status-apps');
    apps.focus();
    bar.update(data({ apps: { count: 3, limit: 10 } }));
    expect([...bar.element.querySelectorAll('.status-segment')]).toEqual(before);
    expect(document.activeElement).toBe(apps);
    expect(text(apps)).toBe('3 of 10 apps');
  });

  it('defaults the clock to the current time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const bar = mount({ heartbeat: { state: 'stale', updatedAt: NOW - 120_000 }, now: undefined });
    expect(text(q(bar, '.status-heartbeat'))).toBe('updated 2 min ago');
  });
});

describe('formatting helpers', () => {
  it('formats counts and clock times as plain text', () => {
    expect(module.formatCount(1203)).toBe('1,203');
    expect(module.formatClockSeconds(new Date(2026, 9, 18, 9, 5, 7))).toBe('09:05:07');
  });
});
