// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Canvas, FrontDoor, TerminalLine } from './console-canvas';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const nodeUrl = await vi.importActual<NodeUrl>('node:url');
const resolve = (relative: string): string => nodeUrl.fileURLToPath(new URL(relative, import.meta.url).href);

const base = vi.hoisted(() => ({ run: vi.fn<(root: ShadowRoot) => Promise<void>>() }));
vi.mock('./styles', () => ({ adoptBaseStyles: (root: ShadowRoot) => base.run(root) }));

let canvasModule: typeof import('./console-canvas');
let frontModule: typeof import('./console-front');
let modelModule: typeof import('./console-issue-model');
let consoleCss: string;
let shadowRoot: ShadowRoot;

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  canvasModule = await import('./console-canvas');
  frontModule = await import('./console-front');
  modelModule = await import('./console-issue-model');
  consoleCss = (await import('./console-front-css')).consoleFrontCss;
  shadowRoot = (await import('./state')).shadow;
});

const mounted: Canvas[] = [];

function mount(options: Parameters<typeof canvasModule.buildCanvas>[0]): Canvas {
  const canvas = canvasModule.buildCanvas(options);
  shadowRoot.append(canvas.element);
  mounted.push(canvas);
  return canvas;
}

beforeEach(() => {
  base.run.mockReset();
  base.run.mockResolvedValue(undefined);
  shadowRoot.host.removeAttribute('data-motion');
  shadowRoot.host.removeAttribute('data-ui');
  shadowRoot.replaceChildren();
  shadowRoot.adoptedStyleSheets = [];
  sessionStorage.clear();
});

afterEach(() => {
  for (const canvas of mounted.splice(0)) canvas.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function lines(canvas: Canvas): HTMLElement[] {
  return Array.from(canvas.terminal!.element.querySelectorAll<HTMLElement>('.cxc-line'));
}

describe('auth canvas structure', () => {
  it('draws the ink panel: wordmark, back link, two headline spans, lede and the terminal twin', () => {
    const canvas = mount({ ink: 'auth' });
    const ink = canvas.element.querySelector('.cxc-ink')!;
    expect(ink.querySelector('.wordmark')!.textContent).toBe('testosaurus.');
    const back = ink.querySelector<HTMLAnchorElement>('.cxc-ink-back')!;
    expect(back.textContent).toBe('← localhost:3000');
    expect(back.getAttribute('href')).toBe('/');
    expect(Array.from(ink.querySelectorAll('.cxc-headline > span')).map((node) => node.textContent)).toEqual(['Testers report.', 'Your agent fixes.']);
    expect(ink.querySelector('.cxc-lede')!.textContent).toBe(
      'Testers report problems in your alpha or beta app. Testosaurus groups their reports into ranked issues, and your coding agent picks the top one over MCP.'
    );
    expect(ink.querySelector('figure')).toBe(canvas.terminal!.element);
    expect(canvas.element.classList.contains('cxc-canvas')).toBe(true);
    expect(canvas.element.getAttribute('data-ink')).toBe('auth');
  });

  it('titles the terminal with the auth defaults and an sr-only caption, and hides every line from assistive tech', () => {
    const canvas = mount({ ink: 'auth' });
    const figure = canvas.terminal!.element;
    expect(figure.querySelector('.cxc-term-title')!.textContent).toBe('~/pocket-recipes — claude');
    expect(figure.querySelector('.cxc-term-eyebrow')!.textContent).toBe('what connecting looks like');
    expect(figure.querySelectorAll('.cxc-term-dots i')).toHaveLength(3);
    const caption = figure.querySelector('figcaption')!;
    expect(caption.className).toBe('sr-only');
    expect(caption.textContent).toBe('Example: Claude Code asks for approval, collects its key, and picks up the first report.');
    vi.useFakeTimers();
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    vi.advanceTimersByTime(280 * 7);
    expect(lines(canvas)).toHaveLength(8);
    for (const line of lines(canvas)) expect(line.getAttribute('aria-hidden')).toBe('true');
  });

  it('accepts a terminal title option', () => {
    const canvas = mount({ ink: 'auth', terminalTitle: '~/other — claude' });
    expect(canvas.terminal!.element.querySelector('.cxc-term-title')!.textContent).toBe('~/other — claude');
  });

  it('draws the paper side: note slot, form column, switch slot and foot, with the switch link after the form column', () => {
    const canvas = mount({ ink: 'auth' });
    const side = canvas.element.querySelector('.cxc-side')!;
    expect(canvas.paper.classList.contains('cxc-paper')).toBe(true);
    expect(canvas.foot.classList.contains('cxc-foot')).toBe(true);
    expect(side.contains(canvas.paper)).toBe(true);
    expect(side.contains(canvas.foot)).toBe(true);
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = 'new here? start free →';
    canvas.setSwitchLink(link);
    const slot = canvas.element.querySelector('.cxc-switch')!;
    expect(slot.firstElementChild).toBe(link);
    expect(canvas.paper.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const order = Array.from(canvas.element.querySelectorAll('.cxc-side, .cxc-ink')).map((node) => node.className);
    expect(order[0]).toBe('cxc-side');
    canvas.setSwitchLink(null);
    expect(slot.childElementCount).toBe(0);
  });
});

describe('AUTH_TERMINAL_SCRIPT', () => {
  it('is the eight lines of spec 4.1, in order', () => {
    expect(canvasModule.AUTH_TERMINAL_SCRIPT.map((line) => `${line.glyph} ${line.text}`)).toEqual([
      '> add testosaurus to this app',
      '● opening localhost:3000/connect in your browser',
      '… waiting for approval: TVMT-XRQH',
      '✓ approved for Pocket Recipes',
      '✓ key collected by Claude Code',
      '… waiting for the first report',
      '✓ report 041c2075 · critical · saving a recipe fails',
      '> /mcp__testosaurus__fix_top_issue'
    ]);
    expect(canvasModule.AUTH_TERMINAL_SCRIPT[2].live).toBe(true);
  });

  it('only illustrates events the connect docs and the MCP server really have', () => {
    const docs = fs.readFileSync(resolve('../../public/docs/connect.md'), 'utf8');
    expect(docs).toContain('testosaurus.dev/connect');
    expect(docs).toMatch(/click Allow/);
    expect(docs).toContain('user_code');
    expect(docs).toMatch(/access key/);
    expect(docs).toContain('key.txt');
    expect(docs).toMatch(/send one realistic report/);
    expect(docs).toContain('/mcp__testosaurus__fix_top_issue');
    const prompts = fs.readFileSync(resolve('../mcp-prompts.ts'), 'utf8');
    expect(prompts).toContain("registerPrompt('fix_top_issue'");
  });
});

describe('terminal play', () => {
  it('types the lines in one at a time at the type duration and ends with a blinking caret', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'auth' });
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    expect(lines(canvas)).toHaveLength(1);
    vi.advanceTimersByTime(280);
    expect(lines(canvas)).toHaveLength(2);
    vi.advanceTimersByTime(280 * 6);
    expect(lines(canvas)).toHaveLength(8);
    const caret = canvas.terminal!.element.querySelector('.cxc-caret')!;
    expect(lines(canvas)[7].contains(caret)).toBe(true);
    expect(caret.hasAttribute('data-blink')).toBe(true);
    expect(canvas.terminal!.element.querySelectorAll('.agent-testo')).toHaveLength(1);
    expect(lines(canvas)[2].querySelector('.agent-testo')).not.toBeNull();
  });

  it('stops the caret blinking after five seconds and leaves it solid', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'auth' });
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    vi.advanceTimersByTime(280 * 7);
    const caret = canvas.terminal!.element.querySelector('.cxc-caret')!;
    vi.advanceTimersByTime(4900);
    expect(caret.hasAttribute('data-blink')).toBe(true);
    vi.advanceTimersByTime(200);
    expect(caret.hasAttribute('data-blink')).toBe(false);
    expect(caret.isConnected).toBe(true);
  });

  it('shows every line at once, with no caret animation, and no caret under reduced motion set on the host', () => {
    vi.useFakeTimers();
    shadowRoot.host.setAttribute('data-motion', 'reduced');
    const canvas = mount({ ink: 'auth' });
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    expect(lines(canvas)).toHaveLength(8);
    expect(canvas.terminal!.element.querySelector('.cxc-caret')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('greys the eyebrow of an ended terminal and makes it live again on the next title', () => {
    const canvas = mount({ ink: 'live' });
    const eyebrow = (): HTMLElement => canvas.terminal!.element.querySelector<HTMLElement>('.cxc-term-eyebrow')!;
    canvas.terminal!.setTitle('t', 'live · this request');
    expect(eyebrow().classList.contains('live')).toBe(true);
    canvas.terminal!.setTitle('t', 'ended · this request', 'ended');
    expect(eyebrow().classList.contains('live')).toBe(false);
    expect(eyebrow().classList.contains('ended')).toBe(true);
    canvas.terminal!.setTitle('t', 'live · this request');
    expect(eyebrow().classList.contains('live')).toBe(true);
    expect(eyebrow().classList.contains('ended')).toBe(false);
  });

  it('clears every timer on destroy', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'auth' });
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    vi.advanceTimersByTime(280 * 3);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    canvas.destroy();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(lines(canvas)).toHaveLength(4);
  });

  it('replaces an earlier play instead of mixing the two', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'auth' });
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    vi.advanceTimersByTime(280 * 2);
    canvas.terminal!.play([{ glyph: '$', text: 'echo hi' }]);
    vi.advanceTimersByTime(5000);
    expect(lines(canvas).map((line) => line.textContent)).toEqual(['$echo hi']);
  });
});

describe('detached canvases stop their timers on the next tick', () => {
  it('stops typing and the caret', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'auth' });
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    vi.advanceTimersByTime(280);
    expect(lines(canvas)).toHaveLength(2);
    canvas.element.remove();
    vi.advanceTimersByTime(280);
    expect(lines(canvas)).toHaveLength(2);
    vi.advanceTimersByTime(10_000);
    expect(lines(canvas)).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops the live elapsed text', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'live' });
    canvas.terminal!.append({ glyph: '…', text: 'waiting', live: true, since: new Date().toISOString() });
    vi.advanceTimersByTime(2000);
    const elapsed = canvas.terminal!.element.querySelector('.cxc-elapsed')!;
    expect(elapsed.textContent).toBe('0:02');
    canvas.element.remove();
    vi.advanceTimersByTime(1000);
    vi.advanceTimersByTime(5000);
    expect(elapsed.textContent).toBe('0:02');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('live canvas', () => {
  it('keeps the headline and lede, titles the terminal and draws the live eyebrow with its dot', () => {
    const canvas = mount({ ink: 'live' });
    expect(canvas.element.querySelectorAll('.cxc-headline > span')).toHaveLength(2);
    expect(canvas.element.querySelector('.cxc-lede')).not.toBeNull();
    const figure = canvas.terminal!.element;
    expect(figure.querySelector('.cxc-term-title')!.textContent).toBe('~/your-app — claude');
    expect(figure.querySelector('figcaption')).toBeNull();
    const eyebrow = figure.querySelector<HTMLElement>('.cxc-term-eyebrow')!;
    expect(eyebrow.hidden).toBe(true);
    canvas.terminal!.setTitle('setup · pocket recipes', 'live · this setup');
    expect(figure.querySelector('.cxc-term-title')!.textContent).toBe('setup · pocket recipes');
    expect(eyebrow.textContent).toBe('live · this setup');
    expect(eyebrow.hidden).toBe(false);
    expect(eyebrow.classList.contains('live')).toBe(true);
    canvas.terminal!.setTitle('setup · pocket recipes', null);
    expect(eyebrow.hidden).toBe(true);
    expect(eyebrow.classList.contains('live')).toBe(false);
  });

  it('appends, updates, removes and clears lines by id, with no scripted lines to begin with', () => {
    const canvas = mount({ ink: 'live', terminalTitle: '~/app — claude' });
    expect(lines(canvas)).toHaveLength(0);
    const first = canvas.terminal!.append({ glyph: '✓', text: 'account confirmed' });
    const second = canvas.terminal!.append({ glyph: '…', text: 'waiting' });
    expect(first).not.toBe(second);
    expect(lines(canvas).map((line) => line.textContent)).toEqual(['✓account confirmed', '…waiting']);
    canvas.terminal!.update(second, { glyph: '✓', text: 'approved' });
    expect(lines(canvas).map((line) => line.textContent)).toEqual(['✓account confirmed', '✓approved']);
    canvas.terminal!.update('missing', { glyph: '✗', text: 'nothing' });
    expect(lines(canvas)).toHaveLength(2);
    canvas.terminal!.remove(first);
    expect(lines(canvas).map((line) => line.textContent)).toEqual(['✓approved']);
    canvas.terminal!.clear();
    expect(lines(canvas)).toHaveLength(0);
  });

  it('colours glyphs by class and keeps lines out of the accessibility tree', () => {
    const canvas = mount({ ink: 'live' });
    const glyphs: TerminalLine['glyph'][] = ['>', '●', '…', '✓', '✗', '$'];
    for (const glyph of glyphs) canvas.terminal!.append({ glyph, text: 'x' });
    expect(Array.from(canvas.terminal!.element.querySelectorAll('.cxc-glyph')).map((node) => node.className)).toEqual([
      'cxc-glyph cxc-g-prompt',
      'cxc-glyph cxc-g-dot',
      'cxc-glyph cxc-g-wait',
      'cxc-glyph cxc-g-ok',
      'cxc-glyph cxc-g-bad',
      'cxc-glyph cxc-g-prompt'
    ]);
    for (const line of lines(canvas)) expect(line.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders a time with clockSeconds before the text', () => {
    const canvas = mount({ ink: 'live' });
    const iso = '2026-10-20T14:02:08.000Z';
    canvas.terminal!.append({ glyph: '●', text: 'request TVMT-XRQH from claude-code', time: iso });
    const line = lines(canvas)[0];
    const time = line.querySelector('.cxc-time')!;
    expect(time.textContent).toBe(modelModule.clockSeconds(iso));
    expect(time.nextElementSibling!.className).toBe('cxc-text');
    expect(line.querySelector('.cxc-code')).toBeNull();
  });

  it('marks the code in a waiting line and the severity of a report line', () => {
    const canvas = mount({ ink: 'live' });
    canvas.terminal!.append({ glyph: '…', text: 'waiting for approval: TVMT-XRQH' });
    canvas.terminal!.append({ glyph: '✓', text: 'report 041c2075 · critical · saving a recipe fails' });
    const [waiting, report] = lines(canvas);
    expect(waiting.querySelector('.cxc-code')!.textContent).toBe('TVMT-XRQH');
    expect(report.querySelector('.cxc-sev-critical')!.textContent).toBe('critical');
    expect(report.querySelector('.cxc-text')!.textContent).toBe('report 041c2075 · critical · saving a recipe fails');
  });

  it('shows a 16 px thinking Testo and an elapsed text that advances every second for a live line', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'live' });
    const id = canvas.terminal!.append({ glyph: '…', text: 'waiting for approval', live: true, since: new Date(Date.now() - 42_000).toISOString() });
    const line = lines(canvas)[0];
    const testo = line.querySelector('.agent-testo')!;
    expect(testo.getAttribute('width')).toBe('16');
    expect(testo.getAttribute('data-frame')).toBe('thinking');
    const elapsed = line.querySelector('.cxc-elapsed')!;
    expect(elapsed.textContent).toBe('0:42');
    vi.advanceTimersByTime(1000);
    expect(elapsed.textContent).toBe('0:43');
    vi.advanceTimersByTime(3000);
    expect(elapsed.textContent).toBe('0:46');
    canvas.terminal!.update(id, { glyph: '…', text: 'waiting for approval', live: true, since: new Date(Date.now() - 100_000).toISOString() });
    expect(canvas.terminal!.element.querySelector('.cxc-elapsed')!.textContent).toBe('1:40');
    expect(canvas.terminal!.element.querySelector('.agent-testo')).toBe(testo);
  });

  it('formats long elapsed times with hours', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'live' });
    canvas.terminal!.append({ glyph: '…', text: 'waiting', since: new Date(Date.now() - 3_725_000).toISOString() });
    expect(canvas.terminal!.element.querySelector('.cxc-elapsed')!.textContent).toBe('1:02:05');
  });

  it('stops the Testo animation after five seconds while the elapsed text keeps counting', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'live' });
    canvas.terminal!.append({ glyph: '…', text: 'waiting', live: true, since: new Date().toISOString() });
    const testo = canvas.terminal!.element.querySelector('.agent-testo')!;
    vi.advanceTimersByTime(4900);
    expect(testo.hasAttribute('data-still')).toBe(false);
    vi.advanceTimersByTime(200);
    expect(testo.hasAttribute('data-still')).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(canvas.terminal!.element.querySelector('.cxc-elapsed')!.textContent).toBe('0:10');
  });

  it('draws a static Testo with reduced motion', () => {
    vi.useFakeTimers();
    shadowRoot.host.setAttribute('data-motion', 'reduced');
    const canvas = mount({ ink: 'live' });
    canvas.terminal!.append({ glyph: '…', text: 'waiting', live: true });
    const testo = canvas.terminal!.element.querySelector('.agent-testo')!;
    expect(testo.getAttribute('data-frame')).toBe('thinking');
    expect(testo.hasAttribute('data-still')).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(testo.getAttribute('data-frame')).toBe('thinking');
  });

  it('ignores appends and updates after the canvas is destroyed', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'live' });
    const id = canvas.terminal!.append({ glyph: '…', text: 'waiting' });
    canvas.destroy();
    expect(canvas.terminal!.append({ glyph: '…', text: 'late', live: true, since: new Date().toISOString() })).toBe('');
    canvas.terminal!.update(id, { glyph: '✓', text: 'done' });
    expect(vi.getTimerCount()).toBe(0);
    expect(canvas.terminal!.element.querySelectorAll('.cxc-line')).toHaveLength(1);
  });

  it('skips a malformed line time instead of throwing', () => {
    const canvas = mount({ ink: 'live' });
    expect(() => canvas.terminal!.append({ glyph: '✓', text: 'done', time: 'not a time' })).not.toThrow();
    expect(canvas.terminal!.element.querySelector('.cxc-time')).toBeNull();
  });

  it('removes the Testo and its timers when the line is removed or stops being live', () => {
    vi.useFakeTimers();
    const canvas = mount({ ink: 'live' });
    const id = canvas.terminal!.append({ glyph: '…', text: 'waiting', live: true, since: new Date().toISOString() });
    canvas.terminal!.update(id, { glyph: '✓', text: 'done' });
    expect(canvas.terminal!.element.querySelector('.agent-testo')).toBeNull();
    expect(canvas.terminal!.element.querySelector('.cxc-elapsed')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const other = canvas.terminal!.append({ glyph: '…', text: 'again', live: true, since: new Date().toISOString() });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    canvas.terminal!.remove(other);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('moment canvas', () => {
  it('is one ink column with no terminal, the art large and a content slot', () => {
    const canvas = mount({ ink: 'moment', art: 'celebrate' });
    expect(canvas.terminal).toBeNull();
    expect(canvas.element.getAttribute('data-ink')).toBe('moment');
    expect(canvas.element.querySelector('.cxc-ink')).toBeNull();
    expect(canvas.element.querySelector('figure')).toBeNull();
    const art = canvas.element.querySelector('img')!;
    expect(art.getAttribute('src')).toBe('/assets/testo/testo-celebrate.png');
    expect(art.getAttribute('alt')).toBe('');
    expect(canvas.element.contains(canvas.paper)).toBe(true);
    expect(canvas.element.contains(canvas.foot)).toBe(true);
    canvas.paper.append(canvasModule.authHeading('connected', 'agent'));
    expect(canvas.paper.querySelector('h1')!.textContent).toBe('›connected');
  });
});

describe('notes and art', () => {
  it('renders a status or alert note above the form and clears it with null', () => {
    const canvas = mount({ ink: 'auth' });
    const slot = canvas.element.querySelector('.cxc-note-slot')!;
    const status = slot.querySelector('[role="status"]')!;
    const alert = slot.querySelector('[role="alert"]')!;
    expect(slot.textContent).toBe('');
    expect(slot.compareDocumentPosition(canvas.paper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    canvas.setNote('Email confirmed.');
    expect(status.textContent).toBe('Email confirmed.');
    expect(alert.textContent).toBe('');
    canvas.setNote('Something went wrong.', 'alert');
    expect(alert.textContent).toBe('Something went wrong.');
    expect(status.textContent).toBe('');
    canvas.setNote(null);
    expect(slot.textContent).toBe('');
  });

  it('keeps the same live regions in the page across notes so screen readers announce the change', () => {
    const canvas = mount({ ink: 'auth' });
    const slot = canvas.element.querySelector('.cxc-note-slot')!;
    const regions = Array.from(slot.children);
    expect(regions.map((region) => region.getAttribute('role'))).toEqual(['status', 'alert']);
    canvas.setNote('One.');
    canvas.setNote('Two.', 'alert');
    canvas.setNote(null);
    expect(Array.from(slot.children)).toEqual(regions);
  });

  it('draws the typing Testo on a plain auth canvas and none when art is null', () => {
    expect(mount({ ink: 'auth' }).element.querySelector('img')!.getAttribute('src')).toBe('/assets/marketing/testo-typing.webp');
    expect(mount({ ink: 'auth', art: null }).element.querySelector('img')).toBeNull();
  });

  it('draws the art from the landing file for typing and swaps or removes it with setArt', () => {
    const canvas = mount({ ink: 'auth', art: 'typing' });
    const sources = (): string[] => Array.from(canvas.element.querySelectorAll('img')).map((image) => image.getAttribute('src')!);
    expect(sources()).toEqual(['/assets/marketing/testo-typing.webp']);
    expect(canvas.element.querySelector('img')!.getAttribute('alt')).toBe('');
    expect(canvas.element.querySelector('img')!.getAttribute('width')).toBe('800');
    const expected: Array<['keymaster' | 'celebrate' | 'big-find' | 'error', string]> = [
      ['keymaster', '/assets/testo/testo-keymaster.png'],
      ['celebrate', '/assets/testo/testo-celebrate.png'],
      ['big-find', '/assets/testo/testo-big-find.png'],
      ['error', '/assets/testo/testo-error.png']
    ];
    for (const [art, src] of expected) {
      canvas.setArt(art);
      expect(sources()).toEqual([src]);
      expect(canvas.element.querySelector('img')!.getAttribute('alt')).toBe('');
    }
    canvas.setArt(null);
    expect(sources()).toEqual([]);
  });

  it('draws no art by default', () => {
    expect(mount({ ink: 'live' }).element.querySelector('img')).toBeNull();
  });
});

describe('helpers', () => {
  it('authHeading gives an optional eyebrow and a focusable h1 whose text is the prompt glyph and the title', () => {
    const heading = canvasModule.authHeading('sign in', 'welcome back');
    expect(heading.querySelector('.cxc-eyebrow')!.textContent).toBe('■ welcome back');
    const h1 = heading.querySelector('h1')!;
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(h1.textContent).toBe('›sign in');
    expect(h1.querySelector('span')!.getAttribute('aria-hidden')).toBe('true');
    expect(canvasModule.authHeading('sign in').querySelector('.cxc-eyebrow')).toBeNull();
    expect(canvasModule.authHeading('sign in', null).querySelector('.cxc-eyebrow')).toBeNull();
  });

  it('factStrip is a description list that pairs each numeral with its label', () => {
    const strip = canvasModule.factStrip([
      { numeral: '1', label: 'app' },
      { numeral: '100', label: 'reports a month' },
      { numeral: '€0', label: 'no card' }
    ]);
    expect(strip.tagName).toBe('DL');
    const cells = Array.from(strip.querySelectorAll('.cxc-fact'));
    expect(cells).toHaveLength(3);
    expect(cells.map((cell) => `${cell.querySelector('dd')!.textContent}|${cell.querySelector('dt')!.textContent}`)).toEqual(['1|app', '100|reports a month', '€0|no card']);
    for (const cell of cells) expect(cell.parentElement).toBe(strip);
  });

  it('stepStrip marks done steps with a check and the current one with an arrow and aria-current', () => {
    const strip = canvasModule.stepStrip([
      { label: 'account', state: 'done' },
      { label: 'confirm email', state: 'current' },
      { label: 'add your app', state: 'todo' }
    ]);
    expect(strip.tagName).toBe('OL');
    const items = Array.from(strip.querySelectorAll('li'));
    expect(items.map((item) => item.textContent)).toEqual(['✓ account', '› confirm email', 'add your app']);
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(Array.from(strip.querySelectorAll('.cxc-step-glyph')).map((glyph) => glyph.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
  });
});

describe('style sheet', () => {
  it('writes no colour literal, blur or removed outline, and uses green only through the ink tokens', async () => {
    const { consoleCanvasStyles } = await import('./console-canvas-styles');
    expect(consoleCanvasStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(consoleCanvasStyles).not.toMatch(/backdrop-filter/);
    expect(consoleCanvasStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
    expect(consoleCanvasStyles).not.toMatch(/--signal-/);
    expect(consoleCanvasStyles).toMatch(/data-ink="moment"\] \.cxc-note\[role="alert"\]/);
    expect(consoleCanvasStyles).not.toMatch(/^\s*import\s/m);
    expect(consoleCss).toContain(consoleCanvasStyles);
  });
});

describe('openFrontDoor', () => {
  let controller: AbortController;
  let doors: FrontDoor[];

  beforeEach(() => {
    controller = new AbortController();
    doors = [];
  });

  afterEach(() => {
    for (const door of doors) door.close();
    controller.abort();
  });

  async function open(): Promise<FrontDoor> {
    const door = await canvasModule.openFrontDoor(controller.signal);
    doors.push(door);
    return door;
  }

  function deferred(): { promise: Promise<void>; resolve(): void; reject(error: unknown): void } {
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    return { promise, resolve, reject };
  }

  it('appends its root only after the base sheet resolved, with the front sheet adopted last and data-ui set', async () => {
    const pending = deferred();
    base.run.mockReturnValue(pending.promise);
    shadowRoot.append(document.createElement('p'));
    const opening = canvasModule.openFrontDoor(controller.signal);
    await Promise.resolve();
    expect(shadowRoot.querySelector('.cxc-door')).toBeNull();
    expect(shadowRoot.host.getAttribute('data-ui')).toBe('console');
    expect(shadowRoot.querySelector('p')).toBeNull();
    pending.resolve();
    const door = await opening;
    doors.push(door);
    expect(shadowRoot.querySelector('.cxc-door')).toBe(door.root);
    expect(shadowRoot.adoptedStyleSheets).toHaveLength(1);
    expect(base.run).toHaveBeenCalledTimes(1);
  });

  it('adopts the front sheet again after the base sheet so it wins over base rules', async () => {
    const baseSheet = new CSSStyleSheet();
    base.run.mockImplementation(async (root) => {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, baseSheet];
    });
    await open();
    const sheets = shadowRoot.adoptedStyleSheets;
    expect(sheets).toHaveLength(2);
    expect(sheets[0]).toBe(baseSheet);
    expect(sheets[1]).not.toBe(baseSheet);
  });

  it('applies the stored motion preference to the host', async () => {
    localStorage.setItem('testosaurus.motion', 'reduced');
    try {
      await open();
      expect(shadowRoot.host.getAttribute('data-motion')).toBe('reduced');
    } finally {
      localStorage.removeItem('testosaurus.motion');
    }
  });

  it('show replaces the content and destroys the canvas it replaces', async () => {
    const door = await open();
    const first = canvasModule.buildCanvas({ ink: 'auth' });
    const second = canvasModule.buildCanvas({ ink: 'live' });
    const destroyFirst = vi.spyOn(first, 'destroy');
    door.show(first);
    expect(door.root.firstElementChild).toBe(first.element);
    door.show(second);
    expect(destroyFirst).toHaveBeenCalledTimes(1);
    expect(door.root.children).toHaveLength(1);
    expect(door.root.firstElementChild).toBe(second.element);
  });

  it('turns a queued toast into the note of the first canvas, once', async () => {
    frontModule.queueConsoleToast('Email confirmed.', 'done');
    const door = await open();
    const first = canvasModule.buildCanvas({ ink: 'auth' });
    door.show(first);
    expect(first.element.querySelector('.cxc-note[role="status"]')!.textContent).toBe('Email confirmed.');
    expect(sessionStorage.getItem(frontModule.QUEUED_TOAST_KEY)).toBeNull();
    const second = canvasModule.buildCanvas({ ink: 'auth' });
    door.show(second);
    expect(second.element.querySelector('.cxc-note-slot')!.textContent).toBe('');
  });

  it('close releases the sheet, removes the root, data-ui and data-motion and destroys the shown canvas', async () => {
    vi.useFakeTimers();
    localStorage.setItem('testosaurus.motion', 'reduced');
    const door = await open();
    localStorage.removeItem('testosaurus.motion');
    expect(shadowRoot.host.getAttribute('data-motion')).toBe('reduced');
    const canvas = canvasModule.buildCanvas({ ink: 'live' });
    door.show(canvas);
    canvas.terminal!.append({ glyph: '…', text: 'waiting', live: true, since: new Date().toISOString() });
    const destroy = vi.spyOn(canvas, 'destroy');
    door.close();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(shadowRoot.querySelector('.cxc-door')).toBeNull();
    expect(shadowRoot.host.hasAttribute('data-ui')).toBe(false);
    expect(shadowRoot.host.hasAttribute('data-motion')).toBe(false);
    expect(shadowRoot.adoptedStyleSheets).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    door.close();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('does the same teardown when the signal aborts, and a later close does nothing more', async () => {
    vi.useFakeTimers();
    const door = await open();
    const canvas = canvasModule.buildCanvas({ ink: 'auth' });
    door.show(canvas);
    canvas.terminal!.play(canvasModule.AUTH_TERMINAL_SCRIPT);
    vi.advanceTimersByTime(300);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    controller.abort();
    expect(shadowRoot.querySelector('.cxc-door')).toBeNull();
    expect(shadowRoot.host.hasAttribute('data-ui')).toBe(false);
    expect(shadowRoot.adoptedStyleSheets).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    door.close();
  });

  it('destroys a canvas shown after the door closed', async () => {
    const door = await open();
    door.close();
    const canvas = canvasModule.buildCanvas({ ink: 'auth' });
    const destroy = vi.spyOn(canvas, 'destroy');
    door.show(canvas);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(shadowRoot.querySelector('.cxc-door')).toBeNull();
  });

  it('rejects with an AbortError and touches nothing when the signal is already aborted', async () => {
    const marker = document.createElement('p');
    shadowRoot.append(marker);
    controller.abort();
    await expect(canvasModule.openFrontDoor(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(shadowRoot.contains(marker)).toBe(true);
    expect(shadowRoot.host.hasAttribute('data-ui')).toBe(false);
    expect(shadowRoot.adoptedStyleSheets).toHaveLength(0);
    expect(base.run).not.toHaveBeenCalled();
  });

  it('rejects and leaves the host as it was when the signal aborts while the base sheet is pending', async () => {
    const pending = deferred();
    base.run.mockReturnValue(pending.promise);
    const marker = document.createElement('p');
    shadowRoot.append(marker);
    const opening = canvasModule.openFrontDoor(controller.signal);
    await Promise.resolve();
    expect(shadowRoot.host.getAttribute('data-ui')).toBe('console');
    controller.abort();
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
    expect(shadowRoot.contains(marker)).toBe(true);
    expect(shadowRoot.host.hasAttribute('data-ui')).toBe(false);
    expect(shadowRoot.host.hasAttribute('data-motion')).toBe(false);
    expect(shadowRoot.adoptedStyleSheets).toHaveLength(0);
    pending.resolve();
    await Promise.resolve();
    expect(shadowRoot.querySelector('.cxc-door')).toBeNull();
  });

  it('rejects with the error and leaves the host as it was when the base sheet fails', async () => {
    const failure = new Error('base sheet failed');
    base.run.mockRejectedValue(failure);
    const marker = document.createElement('p');
    shadowRoot.append(marker);
    await expect(canvasModule.openFrontDoor(controller.signal)).rejects.toBe(failure);
    expect(shadowRoot.contains(marker)).toBe(true);
    expect(shadowRoot.host.hasAttribute('data-ui')).toBe(false);
    expect(shadowRoot.host.hasAttribute('data-motion')).toBe(false);
    expect(shadowRoot.adoptedStyleSheets).toHaveLength(0);
    expect(shadowRoot.querySelector('.cxc-door')).toBeNull();
    controller.abort();
  });
});

describe('module', () => {
  it('has the contract exports', () => {
    expect(Object.keys(canvasModule).sort()).toEqual(['AUTH_TERMINAL_SCRIPT', 'authHeading', 'buildCanvas', 'factStrip', 'openFrontDoor', 'stepStrip']);
  });
});
