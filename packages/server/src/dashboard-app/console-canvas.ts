import { consoleFrontCss } from './console-front-css';
import { takeQueuedConsoleToast } from './console-front';
import { createTerminal } from './console-canvas-terminal';
import { applyMotion, readMotion } from './console-motion';
import { el } from './dom';
import { prefersReducedMotion } from './pixel-testo';
import { adoptBaseStyles } from './styles';
import { shadow } from './state';
import { brandMark } from './ui';

export type CanvasInk = 'auth' | 'live' | 'moment';

export type CanvasArt = 'typing' | 'keymaster' | 'celebrate' | 'big-find' | 'error' | null;

export type TerminalGlyph = '>' | '●' | '…' | '✓' | '✗' | '$';

export type TerminalTone = 'live' | 'ended';

export interface TerminalLine {
  glyph: TerminalGlyph;
  text: string;
  time?: string | null;
  live?: boolean;
  since?: string | null;
}

export interface CanvasTerminal {
  readonly element: HTMLElement;
  setTitle(title: string, eyebrow?: string | null, tone?: TerminalTone): void;
  play(lines: ReadonlyArray<TerminalLine>): void;
  append(line: TerminalLine): string;
  update(id: string, line: TerminalLine): void;
  remove(id: string): void;
  clear(): void;
}

export interface CanvasOptions {
  ink: CanvasInk;
  art?: CanvasArt;
  terminalTitle?: string;
}

export interface Canvas {
  readonly element: HTMLElement;
  readonly paper: HTMLElement;
  readonly foot: HTMLElement;
  readonly terminal: CanvasTerminal | null;
  setSwitchLink(link: HTMLElement | null): void;
  setNote(text: string | null, tone?: 'status' | 'alert'): void;
  setArt(art: CanvasArt): void;
  destroy(): void;
}

export interface FactCell {
  numeral: string;
  label: string;
}

export interface StepCell {
  label: string;
  state: 'done' | 'current' | 'todo';
}

export interface FrontDoor {
  readonly root: HTMLElement;
  show(canvas: Canvas): void;
  close(): void;
}

export const AUTH_TERMINAL_SCRIPT: ReadonlyArray<TerminalLine> = [
  { glyph: '>', text: 'add testosaurus to this app' },
  { glyph: '●', text: `opening ${window.location.host}/connect in your browser` },
  { glyph: '…', text: 'waiting for approval: TVMT-XRQH', live: true },
  { glyph: '✓', text: 'approved for Pocket Recipes' },
  { glyph: '✓', text: 'key collected by Claude Code' },
  { glyph: '…', text: 'waiting for the first report' },
  { glyph: '✓', text: 'report 041c2075 · critical · saving a recipe fails' },
  { glyph: '>', text: '/mcp__testosaurus__fix_top_issue' }
];

const HEADLINE = ['Testers report.', 'Your agent fixes.'];
const LEDE = 'Testers report problems in your alpha or beta app. Testosaurus groups their reports into ranked issues, and your coding agent picks the top one over MCP.';
const AUTH_TITLE = '~/pocket-recipes — claude';
const AUTH_EYEBROW = 'what connecting looks like';
const AUTH_CAPTION = 'Example: Claude Code asks for approval, collects its key, and picks up the first report.';
const LIVE_TITLE = '~/your-app — claude';

const ART_SOURCES: Readonly<Record<Exclude<CanvasArt, null>, { src: string; size: number }>> = {
  typing: { src: '/assets/marketing/testo-typing.webp', size: 800 },
  keymaster: { src: '/assets/testo/testo-keymaster.png', size: 512 },
  celebrate: { src: '/assets/testo/testo-celebrate.png', size: 512 },
  'big-find': { src: '/assets/testo/testo-big-find.png', size: 512 },
  error: { src: '/assets/testo/testo-error.png', size: 512 }
};

function reducedMotion(node: Node): boolean {
  return prefersReducedMotion(node) || shadow.host.getAttribute('data-motion') === 'reduced';
}

export function buildCanvas(options: CanvasOptions): Canvas {
  const ink = options.ink;
  const element = el('div', { class: 'cxc-canvas', 'data-ink': ink });
  const statusNote = el('p', { class: 'cxc-note' });
  statusNote.setAttribute('role', 'status');
  const alertNote = el('p', { class: 'cxc-note' });
  alertNote.setAttribute('role', 'alert');
  const noteSlot = el('div', { class: 'cxc-note-slot' }, [statusNote, alertNote]);
  const paper = el('div', { class: 'cxc-paper' });
  const main = el('div', { class: 'cxc-main' }, [noteSlot, paper]);
  const switchSlot = el('div', { class: 'cxc-switch' });
  const foot = el('div', { class: 'cxc-foot' });
  const side = el('div', { class: 'cxc-side' }, [main, switchSlot, foot]);
  element.append(side);

  let seen = false;
  let destroyed = false;
  const alive = (): boolean => {
    if (destroyed) return false;
    if (element.isConnected) {
      seen = true;
      return true;
    }
    return !seen;
  };

  let artHost: HTMLElement = main;
  let handle: ReturnType<typeof createTerminal> | null = null;

  if (ink !== 'moment') {
    const back = el('a', { class: 'cxc-ink-back', text: `← ${window.location.host}` });
    back.setAttribute('href', '/');
    const top = el('div', { class: 'cxc-ink-top' }, [brandMark(22, true), back]);
    const headline = el('p', { class: 'cxc-headline' }, HEADLINE.map((line) => el('span', { text: line })));
    const lede = el('p', { class: 'cxc-lede', text: LEDE });
    const panel = el('aside', { class: 'cxc-ink' }, [top, headline, lede]);
    handle = createTerminal({
      title: options.terminalTitle ?? (ink === 'auth' ? AUTH_TITLE : LIVE_TITLE),
      defaultEyebrow: ink === 'auth' ? AUTH_EYEBROW : null,
      live: ink === 'live',
      caption: ink === 'auth' ? AUTH_CAPTION : null,
      alive,
      reduced: () => reducedMotion(element)
    });
    panel.append(handle.terminal.element);
    element.append(panel);
    artHost = panel;
  }

  let artNode: HTMLImageElement | null = null;
  const setArt = (art: CanvasArt): void => {
    artNode?.remove();
    artNode = null;
    if (art === null) return;
    const source = ART_SOURCES[art];
    const image = el('img', { class: 'cxc-art', alt: '', 'data-art': art });
    image.setAttribute('src', source.src);
    image.setAttribute('width', String(source.size));
    image.setAttribute('height', String(source.size));
    image.setAttribute('decoding', 'async');
    artNode = image;
    if (ink === 'moment') artHost.prepend(image);
    else artHost.append(image);
  };
  setArt(options.art === undefined ? (ink === 'auth' ? 'typing' : null) : options.art);

  return {
    element,
    paper,
    foot,
    terminal: handle ? handle.terminal : null,
    setSwitchLink(link) {
      switchSlot.replaceChildren(...(link ? [link] : []));
    },
    setNote(text, tone = 'status') {
      const message = text ?? '';
      statusNote.textContent = tone === 'alert' ? '' : message;
      alertNote.textContent = tone === 'alert' ? message : '';
    },
    setArt,
    destroy() {
      destroyed = true;
      handle?.destroy();
      element.remove();
    }
  };
}

export function authHeading(title: string, eyebrow?: string | null): HTMLElement {
  const wrapper = el('div', { class: 'cxc-heading' });
  if (eyebrow) wrapper.append(el('p', { class: 'cxc-eyebrow', text: `■ ${eyebrow}` }));
  const heading = el('h1', { class: 'cxc-title' });
  heading.setAttribute('tabindex', '-1');
  heading.append(el('span', { class: 'cxc-prompt', 'aria-hidden': 'true', text: '›' }), document.createTextNode(title));
  wrapper.append(heading);
  return wrapper;
}

export function factStrip(cells: ReadonlyArray<FactCell>): HTMLElement {
  const list = el('dl', { class: 'cxc-facts' });
  for (const cell of cells) {
    list.append(el('div', { class: 'cxc-fact' }, [el('dt', { class: 'cxc-fact-label', text: cell.label }), el('dd', { class: 'cxc-fact-numeral', text: cell.numeral })]));
  }
  return list;
}

export function stepStrip(cells: ReadonlyArray<StepCell>): HTMLElement {
  const list = el('ol', { class: 'cxc-steps' });
  for (const cell of cells) {
    const item = el('li', { class: `cxc-step cxc-step-${cell.state}` });
    if (cell.state !== 'todo') item.append(el('span', { class: 'cxc-step-glyph', 'aria-hidden': 'true', text: cell.state === 'done' ? '✓' : '›' }), ' ');
    item.append(el('span', { class: 'cxc-step-label', text: cell.label }));
    if (cell.state === 'current') item.setAttribute('aria-current', 'step');
    list.append(item);
  }
  return list;
}

let frontSheet: CSSStyleSheet | null = null;

function frontStylesheet(): CSSStyleSheet {
  if (!frontSheet) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(consoleFrontCss);
    frontSheet = sheet;
  }
  return frontSheet;
}

function abortError(): DOMException {
  return new DOMException('The front door was closed before it opened.', 'AbortError');
}

export async function openFrontDoor(signal: AbortSignal): Promise<FrontDoor> {
  if (signal.aborted) throw abortError();
  const host = shadow.host;
  const before = {
    children: Array.from(shadow.childNodes),
    sheets: shadow.adoptedStyleSheets,
    ui: host.getAttribute('data-ui'),
    motion: host.getAttribute('data-motion')
  };
  const sheet = frontStylesheet();
  const adoptFront = (): void => {
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets.filter((item) => item !== sheet), sheet];
  };

  shadow.replaceChildren();
  host.setAttribute('data-ui', 'console');
  applyMotion(host, readMotion());
  adoptFront();

  let state: 'opening' | 'open' | 'closed' = 'opening';
  let rejectOpening: (error: unknown) => void = () => undefined;
  const interrupted = new Promise<never>((_, reject) => {
    rejectOpening = reject;
  });
  let root: HTMLElement | null = null;
  let shown: Canvas | null = null;
  let toastTaken = false;

  const restore = (): void => {
    shadow.adoptedStyleSheets = before.sheets;
    if (before.ui === null) host.removeAttribute('data-ui');
    else host.setAttribute('data-ui', before.ui);
    if (before.motion === null) host.removeAttribute('data-motion');
    else host.setAttribute('data-motion', before.motion);
    shadow.replaceChildren(...before.children);
  };

  const close = (): void => {
    if (state !== 'open') return;
    state = 'closed';
    signal.removeEventListener('abort', onAbort);
    shown?.destroy();
    shown = null;
    root?.remove();
    shadow.adoptedStyleSheets = shadow.adoptedStyleSheets.filter((item) => item !== sheet);
    host.removeAttribute('data-ui');
    host.removeAttribute('data-motion');
  };

  function onAbort(): void {
    if (state === 'opening') {
      state = 'closed';
      restore();
      rejectOpening(abortError());
      return;
    }
    close();
  }

  signal.addEventListener('abort', onAbort, { once: true });

  try {
    await Promise.race([adoptBaseStyles(shadow), interrupted]);
  } catch (error) {
    if (state === 'opening') {
      state = 'closed';
      signal.removeEventListener('abort', onAbort);
      restore();
    }
    throw error;
  }
  if (state !== 'opening') throw abortError();

  adoptFront();
  root = el('div', { class: 'cxc-door' });
  shadow.append(root);
  state = 'open';
  const door = root;

  return {
    root: door,
    show(canvas) {
      if (state !== 'open') {
        canvas.destroy();
        return;
      }
      if (shown === canvas) return;
      if (!toastTaken) {
        toastTaken = true;
        const toast = takeQueuedConsoleToast();
        if (toast) canvas.setNote(toast.message, 'status');
      }
      shown?.destroy();
      shown = canvas;
      door.replaceChildren(canvas.element);
    },
    close
  };
}
