import { seams } from './lazy-seams';
import { loadChunk } from './load-chunk';

const ELEMENT_NODE = 2;
const FULL_SNAPSHOT = 2;
const PAUSE_ICON_PREFIX = 'M682.';
const SPEED_LABEL = /^(\d+(?:\.\d+)?)x$/;
const FRAME_TITLE = 'Session replay of the page when the report was sent';

interface TreeNode {
  type?: unknown;
  tagName?: unknown;
  childNodes?: unknown;
}

const watchers = new WeakMap<HTMLElement, MutationObserver>();

function isBase(node: unknown): boolean {
  const entry = node as TreeNode | null;
  return typeof entry === 'object' && entry !== null && entry.type === ELEMENT_NODE && typeof entry.tagName === 'string' && entry.tagName.toLowerCase() === 'base';
}

function withoutBase(node: unknown): unknown {
  if (typeof node !== 'object' || node === null) return node;
  const entry = node as TreeNode;
  if (!Array.isArray(entry.childNodes)) return node;
  const kept = entry.childNodes.filter((child) => !isBase(child)).map(withoutBase);
  const unchanged = kept.length === entry.childNodes.length && kept.every((child, index) => child === (entry.childNodes as unknown[])[index]);
  return unchanged ? node : { ...entry, childNodes: kept };
}

function cleanEvent(event: unknown): unknown {
  if (typeof event !== 'object' || event === null) return event;
  const entry = event as { type?: unknown; data?: unknown };
  if (entry.type !== FULL_SNAPSHOT || typeof entry.data !== 'object' || entry.data === null) return event;
  const data = entry.data as { node?: unknown };
  const node = withoutBase(data.node);
  return node === data.node ? event : { ...entry, data: { ...data, node } };
}

function controlsOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('.rr-controller__btns');
}

function playButtonOf(container: HTMLElement): HTMLButtonElement | null {
  const first = controlsOf(container)?.firstElementChild;
  return first instanceof HTMLButtonElement ? first : null;
}

function isPlaying(play: HTMLElement): boolean {
  return (play.querySelector('path')?.getAttribute('d') ?? '').startsWith(PAUSE_ICON_PREFIX);
}

function nameControls(container: HTMLElement): void {
  const controls = controlsOf(container);
  if (controls) {
    const buttons = Array.from(controls.children).filter((child): child is HTMLButtonElement => child instanceof HTMLButtonElement);
    const play = buttons[0];
    if (play) play.setAttribute('aria-label', isPlaying(play) ? 'Pause' : 'Play');
    for (const speed of buttons) {
      const match = SPEED_LABEL.exec((speed.textContent ?? '').trim());
      if (!match) continue;
      speed.setAttribute('aria-label', `Speed ${match[1]}x`);
      speed.setAttribute('aria-pressed', String(speed.classList.contains('active')));
    }
    const last = buttons[buttons.length - 1];
    if (last && last !== play && !SPEED_LABEL.test((last.textContent ?? '').trim())) last.setAttribute('aria-label', 'Full screen');
    controls.querySelector('.switch input[type="checkbox"]')?.setAttribute('aria-label', 'Skip inactive periods');
  }
  container.querySelector('iframe')?.setAttribute('title', FRAME_TITLE);
}

export async function mountConsoleReplay(container: HTMLElement, events: unknown[], root: ShadowRoot): Promise<boolean> {
  watchers.get(container)?.disconnect();
  const cleaned = events.map(cleanEvent);
  const { mountReplay } = await loadChunk(seams.replay);
  if (!container.isConnected) return false;
  container.replaceChildren();
  mountReplay(container, cleaned, root);
  nameControls(container);
  const observer = new MutationObserver(() => {
    if (!container.isConnected) {
      observer.disconnect();
      return;
    }
    nameControls(container);
  });
  observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'd'] });
  watchers.set(container, observer);
  return true;
}

export function pauseConsoleReplay(container: HTMLElement): void {
  const play = playButtonOf(container);
  if (play && isPlaying(play)) play.click();
}

export function stopConsoleReplay(container: HTMLElement): void {
  watchers.get(container)?.disconnect();
  watchers.delete(container);
  pauseConsoleReplay(container);
  container.replaceChildren();
}
