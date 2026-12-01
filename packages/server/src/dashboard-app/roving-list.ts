export interface RovingListOptions {
  container: HTMLElement;
  items: () => HTMLElement[];
  letterKeys?: () => boolean;
  manageDescendants?: boolean;
  observe?: boolean;
  keyOf?: (item: HTMLElement) => string;
  onMove?: (item: HTMLElement) => void;
  signal?: AbortSignal;
}

export interface RovingList {
  current(): HTMLElement | null;
  move(step: number): HTMLElement | null;
  focusItem(item: HTMLElement): void;
  sync(): void;
  destroy(): void;
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
const SAVED_ATTRIBUTE = 'data-roving-tabindex';

function restoreDescendant(node: HTMLElement): void {
  const saved = node.getAttribute(SAVED_ATTRIBUTE);
  if (saved === null) return;
  if (saved === '') node.removeAttribute('tabindex');
  else node.setAttribute('tabindex', saved);
  node.removeAttribute(SAVED_ATTRIBUTE);
}

function parkDescendant(node: HTMLElement): void {
  if (!node.hasAttribute(SAVED_ATTRIBUTE)) node.setAttribute(SAVED_ATTRIBUTE, node.getAttribute('tabindex') ?? '');
  node.setAttribute('tabindex', '-1');
}

export function rovingList(options: RovingListOptions): RovingList {
  const { container } = options;
  const keyOf = options.keyOf ?? ((item: HTMLElement) => item.id);
  let currentKey: string | null = null;
  let observer: MutationObserver | null = null;
  let destroyed = false;

  const currentIn = (items: HTMLElement[]): HTMLElement | null => {
    if (items.length === 0) return null;
    return items.find((item) => keyOf(item) === currentKey) ?? items[0];
  };

  const sync = (): void => {
    const items = options.items();
    const current = currentIn(items);
    if (current === null) return;
    currentKey = keyOf(current);
    for (const item of items) {
      item.setAttribute('tabindex', item === current ? '0' : '-1');
      if (!options.manageDescendants) continue;
      for (const node of Array.from(item.querySelectorAll<HTMLElement>(FOCUSABLE))) {
        if (item === current) restoreDescendant(node);
        else parkDescendant(node);
      }
    }
  };

  const goTo = (target: (items: HTMLElement[], index: number) => number): HTMLElement | null => {
    const items = options.items();
    if (items.length === 0) return null;
    const current = currentIn(items);
    const index = current === null ? 0 : items.indexOf(current);
    const next = items[Math.min(items.length - 1, Math.max(0, target(items, index)))];
    currentKey = keyOf(next);
    sync();
    next.focus();
    options.onMove?.(next);
    return next;
  };

  const move = (step: number): HTMLElement | null => goTo((_items, index) => index + step);

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof HTMLElement) || !options.items().includes(event.target)) return;
    const letters = options.letterKeys?.() === true;
    let handled = true;
    if (event.key === 'ArrowDown' || (letters && event.key === 'j')) move(1);
    else if (event.key === 'ArrowUp' || (letters && event.key === 'k')) move(-1);
    else if (event.key === 'Home') goTo(() => 0);
    else if (event.key === 'End') goTo((items) => items.length - 1);
    else handled = false;
    if (handled) event.preventDefault();
  };

  const onFocusin = (event: FocusEvent): void => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    const owner = options.items().find((item) => item.contains(target));
    if (!owner) return;
    currentKey = keyOf(owner);
    sync();
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    container.removeEventListener('keydown', onKeydown);
    container.removeEventListener('focusin', onFocusin);
    observer?.disconnect();
    observer = null;
    options.signal?.removeEventListener('abort', destroy);
    for (const node of Array.from(container.querySelectorAll<HTMLElement>(`[${SAVED_ATTRIBUTE}]`))) restoreDescendant(node);
  };

  container.addEventListener('keydown', onKeydown);
  container.addEventListener('focusin', onFocusin);
  if (options.observe) {
    observer = new MutationObserver(sync);
    observer.observe(container, { childList: true, subtree: true });
  }
  if (options.signal?.aborted) destroy();
  else {
    options.signal?.addEventListener('abort', destroy, { once: true });
    sync();
  }

  return {
    current: () => currentIn(options.items()),
    move,
    focusItem: (item) => {
      currentKey = keyOf(item);
      sync();
      item.focus();
    },
    sync,
    destroy
  };
}
