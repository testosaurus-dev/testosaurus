import type { CanvasTerminal, TerminalGlyph, TerminalLine, TerminalTone } from './console-canvas';
import { clockSeconds } from './console-issue-model';
import { createPixelTesto, PIXEL_TESTO_TIMING } from './pixel-testo';
import type { PixelTesto } from './pixel-testo';

export interface TerminalOptions {
  title: string;
  defaultEyebrow: string | null;
  live: boolean;
  caption: string | null;
  alive: () => boolean;
  reduced: () => boolean;
}

export interface TerminalHandle {
  terminal: CanvasTerminal;
  destroy(): void;
}

interface Entry {
  id: string;
  node: HTMLElement;
  testo: PixelTesto | null;
  stillTimer: ReturnType<typeof setTimeout> | null;
  since: number | null;
  elapsed: HTMLElement | null;
}

const DEFAULT_TYPE_MS = 280;
const CAP_MS = PIXEL_TESTO_TIMING.heartbeatCapMs;
const TICK_MS = 1000;
const GLYPH_CLASS: Readonly<Record<TerminalGlyph, string>> = {
  '>': 'cxc-g-prompt',
  '$': 'cxc-g-prompt',
  '…': 'cxc-g-wait',
  '●': 'cxc-g-dot',
  '✓': 'cxc-g-ok',
  '✗': 'cxc-g-bad'
};
const CODE_TAIL = /^(.*: )([A-Z]{4}-[A-Z]{4})$/;
const SEVERITY = /^(.* · )(critical|high|medium)( · .*)$/;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function elapsedText(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const seconds = String(total % 60).padStart(2, '0');
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
}

function fillText(node: HTMLElement, text: string): void {
  const code = CODE_TAIL.exec(text);
  if (code) {
    node.append(code[1], make('span', 'cxc-code', code[2]));
    return;
  }
  const severity = SEVERITY.exec(text);
  if (severity) {
    node.append(severity[1], make('span', `cxc-sev cxc-sev-${severity[2]}`, severity[2]), severity[3]);
    return;
  }
  node.textContent = text;
}

function typeMs(figure: HTMLElement): number {
  const raw = getComputedStyle(figure).getPropertyValue('--dur-type').trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return DEFAULT_TYPE_MS;
  return raw.endsWith('ms') || !raw.endsWith('s') ? value : value * 1000;
}

export function createTerminal(options: TerminalOptions): TerminalHandle {
  const figure = make('figure', 'cxc-term');
  const bar = make('div', 'cxc-term-bar');
  const dots = make('span', 'cxc-term-dots');
  dots.setAttribute('aria-hidden', 'true');
  dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  const titleNode = make('span', 'cxc-term-title');
  const eyebrowNode = make('span', 'cxc-term-eyebrow');
  bar.append(dots, titleNode, eyebrowNode);
  const body = make('div', 'cxc-term-body');
  figure.append(bar, body);
  if (options.caption) figure.append(make('figcaption', 'sr-only', options.caption));

  const entries = new Map<string, Entry>();
  let counter = 0;
  let destroyed = false;
  let typingTimer: ReturnType<typeof setTimeout> | null = null;
  let caretTimer: ReturnType<typeof setTimeout> | null = null;
  let caret: HTMLElement | null = null;
  let ticker: ReturnType<typeof setInterval> | null = null;

  const setTitle = (title: string, eyebrow?: string | null, tone: TerminalTone = 'live'): void => {
    titleNode.textContent = title;
    const shown = eyebrow === undefined ? options.defaultEyebrow : eyebrow;
    eyebrowNode.textContent = shown ?? '';
    eyebrowNode.hidden = !shown;
    eyebrowNode.classList.toggle('live', options.live && Boolean(shown) && tone === 'live');
    eyebrowNode.classList.toggle('ended', tone === 'ended' && Boolean(shown));
  };
  setTitle(options.title);

  const stopTicker = (): void => {
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
  };

  const releaseEntry = (entry: Entry, keepTesto: boolean): void => {
    if (!keepTesto) {
      if (entry.stillTimer !== null) clearTimeout(entry.stillTimer);
      entry.stillTimer = null;
      entry.testo?.destroy();
      entry.testo = null;
    }
  };

  const stopCaret = (): void => {
    if (caretTimer !== null) clearTimeout(caretTimer);
    caretTimer = null;
    caret?.removeAttribute('data-blink');
  };

  const stopAll = (): void => {
    if (typingTimer !== null) clearTimeout(typingTimer);
    typingTimer = null;
    stopCaret();
    stopTicker();
    for (const entry of entries.values()) releaseEntry(entry, false);
  };

  const refreshElapsed = (): void => {
    const now = Date.now();
    for (const entry of entries.values()) {
      if (entry.since !== null && entry.elapsed) entry.elapsed.textContent = elapsedText(now - entry.since);
    }
  };

  const syncTicker = (): void => {
    const needed = Array.from(entries.values()).some((entry) => entry.since !== null);
    if (!needed) {
      stopTicker();
      return;
    }
    if (ticker !== null) return;
    ticker = setInterval(() => {
      if (!options.alive()) {
        stopAll();
        return;
      }
      refreshElapsed();
    }, TICK_MS);
  };

  const ensureTesto = (entry: Entry): PixelTesto => {
    if (entry.testo) return entry.testo;
    const testo = createPixelTesto({ size: 16, reducedMotion: options.reduced });
    testo.think(true);
    entry.testo = testo;
    if (options.reduced()) {
      testo.element.setAttribute('data-still', 'true');
      return testo;
    }
    entry.stillTimer = setTimeout(() => {
      entry.stillTimer = null;
      testo.element.setAttribute('data-still', 'true');
    }, CAP_MS);
    return testo;
  };

  const buildNode = (entry: Entry, line: TerminalLine): HTMLElement => {
    const node = make('div', 'cxc-line');
    node.setAttribute('aria-hidden', 'true');
    node.dataset.id = entry.id;
    node.append(make('span', `cxc-glyph ${GLYPH_CLASS[line.glyph]}`, line.glyph));
    if (line.time && Number.isFinite(Date.parse(line.time))) node.append(make('span', 'cxc-time', clockSeconds(line.time)));
    const text = make('span', 'cxc-text');
    fillText(text, line.text);
    node.append(text);
    if (line.live) {
      const wrapper = make('span', 'cxc-testo');
      wrapper.append(ensureTesto(entry).element);
      node.append(wrapper);
    } else {
      releaseEntry(entry, false);
    }
    const since = line.since ? Date.parse(line.since) : Number.NaN;
    if (Number.isFinite(since)) {
      entry.since = since;
      entry.elapsed = make('span', 'cxc-elapsed', elapsedText(Date.now() - since));
      node.append(entry.elapsed);
    } else {
      entry.since = null;
      entry.elapsed = null;
    }
    return node;
  };

  const nextId = (): string => {
    counter += 1;
    return `l${counter}`;
  };

  const addEntry = (line: TerminalLine): Entry => {
    const entry: Entry = { id: nextId(), node: document.createElement('div'), testo: null, stillTimer: null, since: null, elapsed: null };
    entry.node = buildNode(entry, line);
    entries.set(entry.id, entry);
    body.append(entry.node);
    options.alive();
    syncTicker();
    return entry;
  };

  const clear = (): void => {
    stopAll();
    caret?.remove();
    caret = null;
    for (const entry of entries.values()) entry.node.remove();
    entries.clear();
    body.replaceChildren();
  };

  const showCaret = (): void => {
    const last = Array.from(entries.values()).pop();
    if (!last || options.reduced()) return;
    caret = make('span', 'cxc-caret');
    caret.setAttribute('aria-hidden', 'true');
    last.node.append(caret);
    caret.setAttribute('data-blink', 'true');
    caretTimer = setTimeout(() => {
      caretTimer = null;
      caret?.removeAttribute('data-blink');
    }, CAP_MS);
  };

  const terminal: CanvasTerminal = {
    element: figure,
    setTitle,
    play(lines) {
      if (destroyed) return;
      clear();
      options.alive();
      if (lines.length === 0) return;
      if (options.reduced() || typeMs(figure) <= 0) {
        for (const line of lines) addEntry(line);
        showCaret();
        return;
      }
      const step = typeMs(figure);
      let index = 0;
      const next = (): void => {
        typingTimer = null;
        if (destroyed || !options.alive()) {
          stopAll();
          return;
        }
        addEntry(lines[index]);
        index += 1;
        if (index >= lines.length) {
          showCaret();
          return;
        }
        typingTimer = setTimeout(next, step);
      };
      next();
    },
    append(line) {
      if (destroyed) return '';
      return addEntry(line).id;
    },
    update(id, line) {
      if (destroyed) return;
      const entry = entries.get(id);
      if (!entry) return;
      const previous = entry.node;
      const node = buildNode(entry, line);
      entry.node = node;
      previous.replaceWith(node);
      syncTicker();
    },
    remove(id) {
      const entry = entries.get(id);
      if (!entry) return;
      releaseEntry(entry, false);
      entry.node.remove();
      entries.delete(id);
      syncTicker();
    },
    clear
  };

  return {
    terminal,
    destroy() {
      destroyed = true;
      stopAll();
    }
  };
}
