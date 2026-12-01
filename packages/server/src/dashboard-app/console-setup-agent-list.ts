import { el } from './dom';
import { createPixelTesto, PIXEL_TESTO_TIMING, prefersReducedMotion } from './pixel-testo';
import type { PixelTesto } from './pixel-testo';

export type LineState = 'todo' | 'now' | 'done' | 'bad';

export interface ChecklistLine {
  readonly element: HTMLLIElement;
  set(state: LineState, label: string): void;
  destroy(): void;
}

export interface Checklist {
  readonly element: HTMLElement;
  readonly approve: ChecklistLine;
  readonly collect: ChecklistLine;
  readonly report: ChecklistLine;
  readonly widget: ChecklistLine;
  readonly refusal: ChecklistLine;
  readonly next: HTMLLIElement;
  setWidget(label: string | null): void;
  setRefusal(label: string | null): void;
  setNext(content: ReadonlyArray<Node> | null): void;
  finish(): void;
  destroy(): void;
}

const GLYPHS: Readonly<Record<LineState, string>> = { todo: '○', now: '…', done: '✓', bad: '✗' };
const GLYPH_CLASS: Readonly<Record<LineState, string>> = { todo: 'cxp-glyph', now: 'cxp-glyph', done: 'cxp-glyph connect-done', bad: 'cxp-glyph cxp-bad' };

function createLine(key: string): ChecklistLine {
  const glyph = el('span', { class: GLYPH_CLASS.todo, text: GLYPHS.todo });
  const text = el('span', { class: 'cxp-text' });
  const element = el('li', { class: 'cxp-item', 'data-line': key, 'data-state': 'todo' });
  glyph.setAttribute('aria-hidden', 'true');
  element.append(glyph, ' ', text);
  let sprite: { testo: PixelTesto; timer: number | undefined; holder: HTMLElement } | null = null;

  const dropSprite = (): void => {
    if (!sprite) return;
    window.clearTimeout(sprite.timer);
    sprite.testo.destroy();
    sprite.holder.remove();
    sprite = null;
  };

  const showSprite = (): void => {
    if (sprite) return;
    const reduced = (): boolean => prefersReducedMotion(element);
    const testo = createPixelTesto({ size: 16, reducedMotion: reduced });
    testo.think(true);
    const holder = el('span', { class: 'cxp-sprite' });
    holder.append(testo.element);
    element.append(holder);
    sprite = { testo, timer: undefined, holder };
    if (reduced()) {
      testo.element.setAttribute('data-still', 'true');
      return;
    }
    sprite.timer = window.setTimeout(() => testo.element.setAttribute('data-still', 'true'), PIXEL_TESTO_TIMING.heartbeatCapMs);
  };

  return {
    element,
    set(state, label) {
      if (element.dataset.state === state && text.textContent === label) return;
      element.dataset.state = state;
      glyph.className = GLYPH_CLASS[state];
      glyph.textContent = GLYPHS[state];
      text.textContent = label;
      if (state === 'now') showSprite();
      else dropSprite();
    },
    destroy: dropSprite
  };
}

export function createChecklist(): Checklist {
  const approve = createLine('approve');
  const collect = createLine('collect');
  const widget = createLine('widget');
  const report = createLine('report');
  const refusal = createLine('refusal');
  const next = el('li', { class: 'cxp-item cxp-next', 'data-line': 'next' });

  const list = el('ol', { class: 'cxp-steps' }, [approve.element, collect.element, report.element]);
  list.setAttribute('role', 'status');
  list.setAttribute('aria-live', 'polite');
  list.setAttribute('aria-atomic', 'false');
  list.setAttribute('aria-relevant', 'additions text');
  const cadence = el('span', { text: 'checks every 3 s' });
  const head = el('p', { class: 'cxp-checklist-head' }, [el('span', { text: 'live checklist' }), cadence]);
  const element = el('section', { class: 'cxp-checklist' }, [head, list]);
  element.setAttribute('aria-label', 'live checklist');

  return {
    element,
    approve,
    collect,
    report,
    widget,
    refusal,
    next,
    setWidget(label) {
      if (label === null) {
        widget.element.remove();
        return;
      }
      widget.set('done', label);
      if (!widget.element.isConnected) list.insertBefore(widget.element, report.element);
    },
    setRefusal(label) {
      if (label === null) {
        refusal.element.remove();
        return;
      }
      refusal.set('bad', label);
      if (!refusal.element.isConnected) list.insertBefore(refusal.element, approve.element);
    },
    setNext(content) {
      if (content === null) {
        next.remove();
        return;
      }
      if (next.isConnected) return;
      next.replaceChildren(...content);
      list.append(next);
    },
    finish() {
      cadence.remove();
    },
    destroy() {
      for (const line of [approve, collect, widget, report, refusal]) line.destroy();
    }
  };
}
