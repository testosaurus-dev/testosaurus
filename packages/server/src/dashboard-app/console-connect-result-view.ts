import { clearConnectRequest } from './connect-state';
import { authHeading } from './console-canvas';
import type { ConnectFlow } from './console-connect-flow';
import { elapsedText, isoTime } from './console-connect-result-model';
import { clockSeconds } from './console-issue-model';
import { consoleHref } from './console-routes';
import type { ConsoleTarget } from './console-routes';
import { el } from './dom';
import { createPixelTesto, PIXEL_TESTO_TIMING, prefersReducedMotion } from './pixel-testo';
import { button } from './ui';

export interface Bin {
  add(release: () => void): void;
  flush(): void;
}

export function createBin(signal: AbortSignal): Bin {
  const releases: Array<() => void> = [];
  const flush = (): void => {
    for (const release of releases.splice(0)) release();
  };
  signal.addEventListener('abort', flush, { once: true });
  return { add: (release) => void releases.push(release), flush };
}

export interface StateParts {
  kind: string;
  leaf: string;
  title: string;
  eyebrow?: string;
  body?: string | null;
  middle?: HTMLElement[];
  actions?: HTMLElement[];
  note?: string;
}

export interface StateView {
  section: HTMLElement;
  heading: HTMLElement;
  announce: HTMLElement;
}

export function paintState(flow: ConnectFlow, parts: StateParts): StateView {
  const heading = authHeading(parts.title, parts.eyebrow ?? null);
  if (parts.eyebrow) heading.querySelector('.cxc-eyebrow')?.classList.add('connect-eyebrow');
  const announce = el('div', { class: 'cxt-announce' }, [heading]);
  announce.setAttribute('role', 'status');
  if (parts.body) announce.append(el('p', { class: 'cxt-body', text: parts.body }));
  const section = el('section', { class: 'cxt-state', 'data-state': parts.kind }, [announce, ...(parts.middle ?? [])]);
  if (parts.actions?.length) section.append(el('div', { class: 'cxt-actions' }, parts.actions));
  if (parts.note) section.append(el('p', { class: 'cxt-note', text: parts.note }));
  flow.setTitle(parts.leaf);
  flow.canvas.paper.replaceChildren(section);
  const h1 = heading.querySelector<HTMLElement>('h1')!;
  h1.focus();
  return { section, heading: h1, announce };
}

export function primaryButton(label: string, onClick: () => void): HTMLButtonElement {
  return button({ label, variant: 'primary', size: 'large', hint: '⏎', onClick });
}

export function secondaryButton(label: string, onClick: () => void): HTMLButtonElement {
  return button({ label, variant: 'secondary', onClick });
}

export function bindEnter(flow: ConnectFlow, signal: AbortSignal, primary: () => HTMLButtonElement | null): void {
  flow.canvas.element.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (target instanceof Element && target.closest('button, a, input, select, textarea, [contenteditable]')) return;
      const action = primary();
      if (!action || !action.isConnected) return;
      event.preventDefault();
      action.click();
    },
    { signal }
  );
}

export function openDashboard(flow: ConnectFlow): void {
  if (!flow.isLive()) return;
  clearConnectRequest();
  flow.host.restart();
}

export function openTarget(flow: ConnectFlow, target: ConsoleTarget): void {
  if (!flow.isLive()) return;
  clearConnectRequest();
  window.history.replaceState(window.history.state, '', consoleHref(target, window.location.href));
  flow.host.restart();
}

export function stepLine(glyph: '✓' | '…', text: string, time: string | null, extras: Node[] = []): HTMLElement {
  const done = glyph === '✓';
  const item = el('li', { class: `cxt-step${done ? ' cxt-step-done' : ''}` });
  item.append(
    el('span', { class: done ? 'cxt-glyph connect-ok' : 'cxt-glyph', 'aria-hidden': 'true', text: glyph }),
    el('span', { class: 'cxk-sr', text: done ? 'Done: ' : 'Pending: ' }),
    el('span', { class: 'cxt-step-text', text }),
    ...extras
  );
  const recorded = isoTime(time);
  if (recorded) item.append(el('span', { class: 'cxt-time', text: clockSeconds(recorded) }));
  return item;
}

export function heartbeat(flow: ConnectFlow, bin: Bin, thinking = true): HTMLElement {
  const testo = createPixelTesto({ size: 16, reducedMotion: () => prefersReducedMotion(flow.canvas.element) });
  if (thinking) testo.think(true);
  else testo.start();
  const wrapper = el('span', { class: 'cxt-testo' });
  wrapper.append(testo.element);
  let stillTimer: ReturnType<typeof setTimeout> | null = null;
  if (prefersReducedMotion(flow.canvas.element)) testo.element.setAttribute('data-still', 'true');
  else stillTimer = setTimeout(() => testo.element.setAttribute('data-still', 'true'), PIXEL_TESTO_TIMING.heartbeatCapMs);
  bin.add(() => {
    if (stillTimer !== null) clearTimeout(stillTimer);
    testo.destroy();
  });
  return wrapper;
}

export function liveElapsed(since: string | null, bin: Bin): HTMLElement | null {
  const start = since ? Date.parse(since) : Number.NaN;
  if (!Number.isFinite(start)) return null;
  const node = el('span', { class: 'cxt-time cxt-elapsed', 'aria-hidden': 'true', text: elapsedText(Date.now() - start) });
  const timer = setInterval(() => {
    node.textContent = elapsedText(Date.now() - start);
  }, 1000);
  bin.add(() => clearInterval(timer));
  return node;
}
