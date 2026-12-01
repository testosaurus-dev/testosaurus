// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./styles', () => ({ adoptBaseStyles: async () => {} }));

type Ui = typeof import('./ui');
let ui: Ui;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  ui = await import('./ui');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('tag()', () => {
  it('wraps the text in aria-hidden brackets and gives screen readers the word "category"', () => {
    const node = ui.tag('bug');
    expect(node.classList.contains('tag')).toBe(true);
    expect(node.querySelector('.sr-only')!.textContent).toBe('category ');
    const hidden = [...node.querySelectorAll('[aria-hidden="true"]')].map((part) => part.textContent);
    expect(hidden).toEqual(['[', ']']);
    expect(node.textContent).toBe('category [bug]');
  });

  it('can drop or replace the screen-reader word', () => {
    expect(ui.tag('beta', '').querySelector('.sr-only')).toBeNull();
    expect(ui.tag('beta', 'status').querySelector('.sr-only')!.textContent).toBe('status ');
  });
});

describe('sevMeter()', () => {
  const geometry = (svg: Element): Array<{ x: string; y: string; width: string; height: string; opacity: string | null }> =>
    [...svg.querySelectorAll('rect')].map((rect) => ({
      x: rect.getAttribute('x')!,
      y: rect.getAttribute('y')!,
      width: rect.getAttribute('width')!,
      height: rect.getAttribute('height')!,
      opacity: rect.getAttribute('opacity')
    }));

  it('draws a 15 by 13 aria-hidden SVG with four 3-wide bars at x 0, 4, 8, 12 and heights 4, 6.4, 8.8, 11.2, bottom aligned', () => {
    const svg = ui.sevBars('critical');
    expect(svg.getAttribute('width')).toBe('15');
    expect(svg.getAttribute('height')).toBe('13');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(geometry(svg).map((bar) => [bar.x, bar.width, bar.height])).toEqual([['0', '3', '4'], ['4', '3', '6.4'], ['8', '3', '8.8'], ['12', '3', '11.2']]);
    for (const bar of geometry(svg)) expect(Number(bar.y) + Number(bar.height)).toBeCloseTo(13, 5);
  });

  it.each([['critical', 4], ['high', 3], ['medium', 2], ['low', 1]] as const)('fills %s with %i bars and fades the rest to .2', (level, filled) => {
    const bars = geometry(ui.sevBars(level));
    expect(bars.filter((bar) => bar.opacity === null)).toHaveLength(filled);
    expect(bars.filter((bar) => bar.opacity === '.2')).toHaveLength(4 - filled);
    expect(bars.slice(0, filled).every((bar) => bar.opacity === null)).toBe(true);
  });

  it('paints bars with currentColor so the severity colour carries through', () => {
    for (const rect of ui.sevBars('high').querySelectorAll('rect')) expect(rect.getAttribute('fill')).toBe('currentColor');
  });

  it('follows the bars with the severity word, so screen readers hear "critical"', () => {
    const node = ui.sevMeter('critical');
    expect(node.classList.contains('ui-sev-critical')).toBe(true);
    expect(node.querySelector('.ui-sev-word')!.textContent).toBe('critical');
    expect(node.textContent).toBe('critical');
    expect(node.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('takes a caller word', () => {
    expect(ui.sevMeter('low', 'niedrig').textContent).toBe('niedrig');
  });

  it('builds the rail class, with no colour for low', () => {
    expect(ui.railClass('critical')).toBe('ui-rail ui-rail-critical');
    expect(ui.railClass('low')).toBe('ui-rail ui-rail-low');
  });
});

describe('rank()', () => {
  it('pads to two digits and goes to three', () => {
    expect(ui.rank(1).textContent).toBe('01');
    expect(ui.rank(42).textContent).toBe('42');
    expect(ui.rank(100).textContent).toBe('100');
  });

  it('shows the selected row as "›01" with the prompt hidden from screen readers', () => {
    const node = ui.rank(1, true);
    expect(node.textContent).toBe('›01');
    expect(node.classList.contains('ui-rank-selected')).toBe(true);
    expect(node.querySelector('[aria-hidden="true"]')!.textContent).toBe('›');
  });
});

describe('reportCount()', () => {
  it('shows the numeral above the word, in the singular and the plural', () => {
    const many = ui.reportCount(12);
    expect(many.querySelector('.ui-count-num')!.textContent).toBe('12');
    expect(many.querySelector('.ui-count-word')!.textContent).toBe('reports');
    expect(ui.reportCount(1).querySelector('.ui-count-word')!.textContent).toBe('report');
  });

  it('adds the "+2 new" line only when the last visit is known and something is new', () => {
    expect(ui.reportCount(12, { newCount: 2 }).querySelector('.ui-count-new')!.textContent).toBe('+2 new');
    expect(ui.reportCount(12, { newCount: 0 }).querySelector('.ui-count-new')).toBeNull();
    expect(ui.reportCount(12, { newCount: null }).querySelector('.ui-count-new')).toBeNull();
    expect(ui.reportCount(12).querySelector('.ui-count-new')).toBeNull();
  });
});

describe('agentChip()', () => {
  const lines = (node: Element): string[] => [...node.querySelectorAll('.agent-line')].map((line) => line.textContent!);
  const visibleText = (node: Element): string => {
    const clone = node.cloneNode(true) as Element;
    for (const hidden of clone.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    return clone.textContent!;
  };

  it('shows a dash for "no agent key", with a screen-reader word', () => {
    const node = ui.agentChip({ kind: 'none' });
    expect(node.classList.contains('agent-chip-none')).toBe(true);
    expect(node.textContent).toContain('—');
    expect(node.querySelector('.sr-only')!.textContent).toBe('no agent');
  });

  it('shows "no fix yet" when a key exists but the issue has no fix', () => {
    const node = ui.agentChip({ kind: 'no-fix' });
    expect(node.textContent).toBe('no fix yet');
    expect(node.classList.contains('agent-chip-no-fix')).toBe(true);
  });

  it('shows "● → fix proposed" over the agent name', () => {
    const node = ui.agentChip({ kind: 'proposed', agent: 'claude-code' });
    expect(lines(node)).toEqual(['●→fix proposed', 'claude-code']);
    expect(node.querySelector('.agent-dot')!.textContent).toBe('●');
    expect(visibleText(node)).toBe('fix proposedclaude-code');
  });

  it('shows "✓ fix shipped" over the agent name', () => {
    const node = ui.agentChip({ kind: 'shipped', agent: 'codex' });
    expect(lines(node)).toEqual(['✓fix shipped', 'codex']);
    expect(node.classList.contains('agent-chip-shipped')).toBe(true);
  });

  it('shows the agent dot and name before "→ fix proposed" over a danger "✗ 1 of 2 checks failed" when tests failed', () => {
    const node = ui.agentChip({ kind: 'proposed', agent: 'claude-code', checks: { failed: 1, total: 2 } });
    expect(lines(node)).toEqual(['●claude-code→fix proposed', '✗1 of 2 checks failed']);
    expect(node.querySelector('.agent-dot')!.getAttribute('aria-hidden')).toBe('true');
    expect(node.querySelector('.agent-name')!.textContent).toBe('claude-code');
    expect(node.querySelector('.agent-failed')!.textContent).toBe('✗1 of 2 checks failed');
    expect(visibleText(node)).toBe('claude-codefix proposed1 of 2 checks failed');
  });

  it('treats zero failed checks as a plain proposal', () => {
    const node = ui.agentChip({ kind: 'proposed', agent: 'claude-code', checks: { failed: 0, total: 2 } });
    expect(node.querySelector('.agent-failed')).toBeNull();
    expect(node.querySelector('.agent-dot')).not.toBeNull();
  });

  it('hides every decorative glyph from screen readers and never relies on colour alone', () => {
    for (const state of [{ kind: 'proposed', agent: 'a' }, { kind: 'shipped', agent: 'a' }, { kind: 'resolved' }, { kind: 'raised', destination: 'GitHub #123' }] as const) {
      const node = ui.agentChip(state);
      for (const glyph of node.querySelectorAll('.agent-glyph, .agent-dot')) expect(glyph.getAttribute('aria-hidden')).toBe('true');
      expect(visibleText(node).trim().length).toBeGreaterThan(0);
    }
  });

  it('shows resolved and dismissed as muted words', () => {
    expect(visibleText(ui.agentChip({ kind: 'resolved' }))).toBe('resolved');
    expect(ui.agentChip({ kind: 'resolved' }).textContent).toBe('✓resolved');
    expect(ui.agentChip({ kind: 'dismissed' }).textContent).toBe('dismissed');
  });

  it('shows "sent to GitHub #123 ↗" as an external link when it has an address, as plain text otherwise', () => {
    const link = ui.agentChip({ kind: 'raised', destination: 'GitHub #123', href: 'https://example.com/issues/123' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('https://example.com/issues/123');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toBe('sent to GitHub #123↗');
    expect(ui.agentChip({ kind: 'raised', destination: 'Linear ABC-12' }).tagName).toBe('SPAN');
  });
});

describe('agent connection', () => {
  const NOW = Date.UTC(2026, 9, 18, 12, 0, 0);
  const minutes = (count: number): number => NOW - count * 60_000;

  it('derives "active" for a key used in the last 15 minutes', () => {
    expect(ui.agentConnectionState({ hasKey: true, agent: 'claude-code', lastUsedMs: minutes(2), nowMs: NOW })).toEqual({ kind: 'active', agent: 'claude-code', ago: '2 min' });
    expect(ui.agentConnectionState({ hasKey: true, agent: 'claude-code', lastUsedMs: minutes(14), nowMs: NOW }).kind).toBe('active');
  });

  it('derives "last active" at 15 minutes and beyond', () => {
    expect(ui.agentConnectionState({ hasKey: true, agent: 'claude-code', lastUsedMs: minutes(15), nowMs: NOW }).kind).toBe('idle');
    expect(ui.agentConnectionState({ hasKey: true, agent: 'claude-code', lastUsedMs: NOW - 3 * 86_400_000, nowMs: NOW })).toEqual({ kind: 'idle', agent: 'claude-code', ago: '3 d' });
  });

  it('derives "key ready" for a key never used and "none" without a key', () => {
    expect(ui.agentConnectionState({ hasKey: true, agent: 'x', lastUsedMs: null, nowMs: NOW })).toEqual({ kind: 'ready' });
    expect(ui.agentConnectionState({ hasKey: false, agent: 'x', lastUsedMs: minutes(1), nowMs: NOW })).toEqual({ kind: 'none' });
  });

  it('formats ages as min, h and d', () => {
    expect(ui.formatAge(10_000)).toBe('<1 min');
    expect(ui.formatAge(59 * 60_000)).toBe('59 min');
    expect(ui.formatAge(3 * 3_600_000)).toBe('3 h');
    expect(ui.formatAge(2 * 86_400_000)).toBe('2 d');
    expect(ui.formatAge(-5)).toBe('<1 min');
  });

  it('writes "● claude-code · active 2 min ago" for an active key', () => {
    const node = ui.agentConnection({ kind: 'active', agent: 'claude-code', ago: '2 min' });
    expect(node.textContent).toBe('●claude-code · active 2 min ago');
    expect(node.classList.contains('agent-connection-active')).toBe(true);
    expect(node.querySelector('.agent-dot')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('writes "○ claude-code · last active 3 d ago" for an older key', () => {
    const node = ui.agentConnection({ kind: 'idle', agent: 'claude-code', ago: '3 d' });
    expect(node.textContent).toBe('○claude-code · last active 3 d ago');
    expect(node.classList.contains('agent-connection-idle')).toBe(true);
  });

  it('writes "○ agent key ready · not used yet" for a key never used', () => {
    expect(ui.agentConnection({ kind: 'ready' }).textContent).toBe('○agent key ready · not used yet');
  });

  it('writes "○ no agent · connect" with connect as the link target when it has an address', () => {
    const link = ui.agentConnection({ kind: 'none' }, '/settings/agent-access');
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/settings/agent-access');
    expect(link.textContent).toBe('○no agent · connect');
    expect(ui.agentConnection({ kind: 'none' }).tagName).toBe('SPAN');
  });
});

describe('kbd()', () => {
  it('prints the key as it is printed on the key cap', () => {
    const node = ui.kbd('ctrl');
    expect(node.tagName).toBe('KBD');
    expect(node.textContent).toBe('ctrl');
    expect(ui.kbd('⏎').textContent).toBe('⏎');
  });
});

describe('codeBlock()', () => {
  it('makes the scroll container focusable and named, so keyboard users can scroll long lines', () => {
    const block = ui.codeBlock({ code: 'curl https://example.com | sh', ariaLabel: 'Setup command', copyLabel: 'copy line' });
    const scroll = block.querySelector('.ui-code-scroll')!;
    expect(scroll.getAttribute('tabindex')).toBe('0');
    expect(scroll.getAttribute('aria-label')).toBe('Setup command');
    expect(scroll.getAttribute('role')).toBe('group');
    expect(scroll.textContent).toBe('curl https://example.com | sh');
  });

  it('pins a copy button named for its object', () => {
    const block = ui.codeBlock({ code: 'x', ariaLabel: 'Snippet', copyLabel: 'copy snippet' });
    const copier = block.querySelector<HTMLButtonElement>('.ui-copy > button')!;
    expect(copier.textContent).toBe('copy snippet');
    expect(copier.classList.contains('ui-btn-dense')).toBe(true);
  });

  it('copies the code and shows the copied state with a polite status', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const block = ui.codeBlock({ code: 'npm test', ariaLabel: 'Test command', copyLabel: 'copy line' });
    block.querySelector<HTMLButtonElement>('button')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith('npm test');
    expect(block.querySelector('[role="status"]')!.textContent).toBe('Copied to clipboard');
    expect(block.querySelector('button .ui-btn-label')!.textContent).toBe('copied ✓');
  });

  it('keeps the code as text, never as markup', () => {
    const block = ui.codeBlock({ code: '<img src=x onerror=alert(1)>', ariaLabel: 'Snippet', copyLabel: 'copy' });
    expect(block.querySelector('img')).toBeNull();
    expect(block.querySelector('code')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('notice()', () => {
  it('shows the message with an alert icon and no hue-only meaning', () => {
    const node = ui.notice({ message: 'This site is blocked.' });
    expect(node.querySelector('.ui-notice-text')!.textContent).toBe('This site is blocked.');
    expect(node.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(node.hasAttribute('role')).toBe(false);
  });

  it('becomes a status region when it appears dynamically', () => {
    expect(ui.notice({ message: 'x', live: true }).getAttribute('role')).toBe('status');
  });

  it('holds an inline action', () => {
    const action = ui.button({ label: 'allow host' });
    const node = ui.notice({ message: 'x', action });
    expect(node.querySelector('.ui-notice-action button')).toBe(action);
  });
});

describe('meter()', () => {
  const track = (node: Element): Element => node.querySelector('[role="meter"]')!;

  it('exposes role="meter" with the value, the range and a name', () => {
    const node = ui.meter({ label: 'reports', value: 15, max: 100, valueText: '15 of 100 this month', footnote: 'resets Nov 1' });
    const bar = track(node);
    expect(bar.getAttribute('aria-valuenow')).toBe('15');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-label')).toBe('reports');
    expect(bar.getAttribute('aria-valuetext')).toBe('15 of 100 this month');
  });

  it('writes the label row, the value text and the reset line', () => {
    const node = ui.meter({ label: 'reports', value: 15, max: 100, valueText: '15 of 100 this month', footnote: 'resets Nov 1' });
    expect(node.querySelector('.ui-meter-label')!.textContent).toBe('reports');
    expect(node.querySelector('.ui-meter-value')!.textContent).toBe('15 of 100 this month');
    expect(node.querySelector('.ui-meter-foot')!.textContent).toBe('resets Nov 1');
  });

  it('sizes the fill from the value through a custom property', () => {
    const fill = ui.meter({ label: 'reports', value: 15, max: 100 }).querySelector<HTMLElement>('.ui-meter-fill')!;
    expect(fill.style.getPropertyValue('--meter-fill')).toBe('15%');
    expect(ui.meter({ label: 'x', value: 500, max: 100 }).querySelector<HTMLElement>('.ui-meter-fill')!.style.getPropertyValue('--meter-fill')).toBe('100%');
    expect(ui.meter({ label: 'x', value: -3, max: 100 }).querySelector<HTMLElement>('.ui-meter-fill')!.style.getPropertyValue('--meter-fill')).toBe('0%');
  });

  it('turns danger at 100% and only then', () => {
    expect(ui.meter({ label: 'x', value: 100, max: 100 }).getAttribute('data-full')).toBe('true');
    expect(ui.meter({ label: 'x', value: 99, max: 100 }).hasAttribute('data-full')).toBe(false);
  });

  it('honours a custom minimum', () => {
    const bar = track(ui.meter({ label: 'x', value: 5, min: 5, max: 10 }));
    expect(bar.getAttribute('aria-valuemin')).toBe('5');
    expect(ui.meter({ label: 'x', value: 5, min: 5, max: 10 }).querySelector<HTMLElement>('.ui-meter-fill')!.style.getPropertyValue('--meter-fill')).toBe('0%');
  });

  it('has a compact form for the status bar that keeps the name and drops the rows', () => {
    const node = ui.meter({ label: 'reports this month', value: 15, max: 100, compact: true, valueText: '15 of 100', footnote: 'resets Nov 1' });
    expect(node.classList.contains('ui-meter-compact')).toBe(true);
    expect(node.querySelector('.ui-meter-head')).toBeNull();
    expect(node.querySelector('.ui-meter-foot')).toBeNull();
    expect(track(node).getAttribute('aria-label')).toBe('reports this month');
  });
});

describe('emptyBlock()', () => {
  const action = (): HTMLElement => ui.button({ label: 'copy setup prompt', variant: 'primary' });

  it('writes eyebrow, an h2 heading, one sentence and one action', () => {
    const node = ui.emptyBlock({ eyebrow: 'inbox', heading: 'No reports yet', body: 'Reports show up here.', action: action() });
    expect(node.querySelector('.ui-eyebrow')!.textContent).toBe('inbox');
    expect(node.querySelector('h2')!.textContent).toBe('No reports yet');
    expect(node.querySelector('.ui-empty-body')!.textContent).toBe('Reports show up here.');
    expect(node.querySelectorAll('.ui-empty-actions button')).toHaveLength(1);
  });

  it('can be an h3 when nested', () => {
    const node = ui.emptyBlock({ heading: 'Nothing here', body: 'x', action: action(), headingLevel: 3 });
    expect(node.querySelector('h2')).toBeNull();
    expect(node.querySelector('h3')!.textContent).toBe('Nothing here');
  });

  it('adds an optional secondary link next to the action', () => {
    const secondary = ui.buttonLink({ label: 'read the docs', href: '/docs' });
    const node = ui.emptyBlock({ heading: 'x', body: 'y', action: action(), secondary });
    expect(node.querySelector('.ui-empty-actions a')).toBe(secondary);
  });

  it('puts the art into a 48 px lane that is hidden from screen readers, and has no lane without art', () => {
    const art = document.createElement('div');
    art.className = 'pixel-testo';
    const node = ui.emptyBlock({ heading: 'x', body: 'y', action: action(), art });
    const lane = node.querySelector('.ui-empty-art')!;
    expect(lane.getAttribute('aria-hidden')).toBe('true');
    expect(lane.firstElementChild).toBe(art);
    expect(ui.emptyBlock({ heading: 'x', body: 'y', action: action() }).querySelector('.ui-empty-art')).toBeNull();
  });

  it('omits the eyebrow when none is given', () => {
    expect(ui.emptyBlock({ heading: 'x', body: 'y', action: action() }).querySelector('.ui-eyebrow')).toBeNull();
  });
});

describe('brandMark()', () => {
  it('sets "testosaurus." with a decorative dot, so the name reads "testosaurus"', () => {
    const node = ui.brandMark();
    expect(node.classList.contains('wordmark')).toBe(true);
    expect(node.textContent).toBe('testosaurus.');
    const dot = node.querySelector('.wordmark-dot')!;
    expect(dot.textContent).toBe('.');
    expect(dot.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([17, 22, 26] as const)('has the %ipx size', (size) => {
    expect(ui.brandMark(size).classList.contains(`wordmark-${size}`)).toBe(true);
  });

  it('defaults to the top-bar size and switches to the ink dot on request', () => {
    expect(ui.brandMark().classList.contains('wordmark-17')).toBe(true);
    expect(ui.brandMark().classList.contains('wordmark-on-ink')).toBe(false);
    expect(ui.brandMark(22, true).classList.contains('wordmark-on-ink')).toBe(true);
  });
});

describe('pageHeader()', () => {
  it('sets the title as the page h1 with a decorative prompt glyph', () => {
    const header = ui.pageHeader({ title: 'general' });
    const h1 = header.querySelector('h1')!;
    expect(h1.textContent).toBe('›general');
    expect(h1.querySelector('.ui-prompt')!.getAttribute('aria-hidden')).toBe('true');
    expect(header.tagName).toBe('HEADER');
  });

  it('puts the scope eyebrow beside the title and the description under it', () => {
    const header = ui.pageHeader({ title: 'general', scope: 'this app · pocket recipes', description: 'Name and lifecycle.' });
    expect(header.querySelector('.ui-page-title-row .ui-page-scope')!.textContent).toBe('this app · pocket recipes');
    expect(header.querySelector('.ui-page-description')!.textContent).toBe('Name and lifecycle.');
  });

  it('places the sub-nav above the title', () => {
    const nav = ui.tabs({ kind: 'links', label: 'Settings', items: [{ id: 'general', label: 'general', href: '/g' }], current: 'general' });
    const header = ui.pageHeader({ title: 'general', nav });
    expect(header.firstElementChild).toBe(nav);
  });

  it('holds optional actions', () => {
    const actions = document.createElement('div');
    expect(ui.pageHeader({ title: 'inbox', actions }).querySelector('.ui-page-actions')!.firstElementChild).toBe(actions);
  });

  it('omits scope, description and actions when not given', () => {
    const header = ui.pageHeader({ title: 'inbox' });
    expect(header.querySelector('.ui-page-scope, .ui-page-description, .ui-page-actions')).toBeNull();
  });
});

describe('pageSection()', () => {
  it('labels the section by its heading and holds the children', () => {
    const child = document.createElement('p');
    const section = ui.pageSection({ heading: 'This month', description: 'Usage so far.', children: [child] });
    const heading = section.querySelector('h2')!;
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent).toBe('This month');
    expect(section.contains(child)).toBe(true);
  });

  it('gives each section its own heading id and supports h3 and an explicit id', () => {
    const first = ui.pageSection({ heading: 'A' });
    const second = ui.pageSection({ heading: 'B', level: 3 });
    expect(first.querySelector('h2')!.id).not.toBe(second.querySelector('h3')!.id);
    expect(ui.pageSection({ heading: 'C', id: 'keys' }).querySelector('h2')!.id).toBe('keys');
  });
});

describe('icon()', () => {
  it('draws decorative 16 viewBox icons in currentColor', () => {
    for (const name of ['alert', 'check'] as const) {
      const svg = ui.icon(name);
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('viewBox')).toBe('0 0 16 16');
      expect(svg.getAttribute('stroke')).toBe('currentColor');
    }
    expect(ui.icon('alert', 16).getAttribute('width')).toBe('16');
  });
});
