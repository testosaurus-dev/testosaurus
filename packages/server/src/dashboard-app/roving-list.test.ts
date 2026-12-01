// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPollingObserver } from './console-test-kit';
import type { RovingList, RovingListOptions } from './roving-list';

type RovingModule = typeof import('./roving-list');

let roving: RovingModule;
let host: ShadowRoot;
let container: HTMLElement;
let created: RovingList[] = [];

function press(target: Element, key: string, init: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function row(id: string, children: HTMLElement[] = []): HTMLElement {
  const node = document.createElement('div');
  node.id = id;
  node.append(...children);
  return node;
}

function rows(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.row'));
}

function fill(ids: string[], inner: (id: string) => HTMLElement[] = () => []): void {
  container.replaceChildren(...ids.map((id) => {
    const node = row(id, inner(id));
    node.className = 'row';
    return node;
  }));
}

function build(overrides: Partial<RovingListOptions> = {}): RovingList {
  const list = roving.rovingList({ container, items: rows, ...overrides });
  created.push(list);
  return list;
}

function zeroes(): string[] {
  return rows().filter((item) => item.getAttribute('tabindex') === '0').map((item) => item.id);
}

beforeAll(async () => {
  installPollingObserver();
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  roving = await import('./roving-list');
  host = root.attachShadow({ mode: 'open' });
});

beforeEach(() => {
  container = document.createElement('div');
  host.replaceChildren(container);
  fill(['a', 'b', 'c', 'd']);
});

afterEach(() => {
  for (const list of created) list.destroy();
  created = [];
  host.replaceChildren();
});

describe('tab stop', () => {
  it('gives exactly one item tabindex 0', () => {
    build();
    expect(zeroes()).toEqual(['a']);
    expect(rows().filter((item) => item.getAttribute('tabindex') === '-1')).toHaveLength(3);
  });

  it('is stable across repeated syncs', () => {
    const list = build();
    list.sync();
    list.sync();
    expect(zeroes()).toEqual(['a']);
    expect(list.current()!.id).toBe('a');
  });

  it('makes an item current when it takes focus by script or click', () => {
    build();
    rows()[2].focus();
    expect(zeroes()).toEqual(['c']);
    const child = document.createElement('button');
    rows()[1].append(child);
    child.focus();
    expect(zeroes()).toEqual(['b']);
  });
});

describe('arrow keys', () => {
  it('moves with ArrowDown, ArrowUp, Home and End and does not wrap', () => {
    const list = build();
    const rowsNow = rows();
    rowsNow[0].focus();
    expect(press(rowsNow[0], 'ArrowDown').defaultPrevented).toBe(true);
    expect(host.activeElement).toBe(rowsNow[1]);
    expect(zeroes()).toEqual(['b']);
    press(rowsNow[1], 'ArrowUp');
    expect(host.activeElement).toBe(rowsNow[0]);
    press(rowsNow[0], 'ArrowUp');
    expect(host.activeElement).toBe(rowsNow[0]);
    press(rowsNow[0], 'End');
    expect(host.activeElement).toBe(rowsNow[3]);
    press(rowsNow[3], 'ArrowDown');
    expect(host.activeElement).toBe(rowsNow[3]);
    press(rowsNow[3], 'Home');
    expect(host.activeElement).toBe(rowsNow[0]);
    expect(list.current()).toBe(rowsNow[0]);
  });

  it('ignores other keys and modified arrows', () => {
    build();
    const first = rows()[0];
    first.focus();
    expect(press(first, 'Enter').defaultPrevented).toBe(false);
    expect(press(first, ' ').defaultPrevented).toBe(false);
    press(first, 'ArrowDown', { ctrlKey: true });
    press(first, 'ArrowDown', { metaKey: true });
    press(first, 'ArrowDown', { altKey: true });
    expect(host.activeElement).toBe(first);
  });
});

describe('letter keys', () => {
  it('moves with j and k only when letterKeys() is true and never with a modifier', () => {
    let letters = false;
    build({ letterKeys: () => letters });
    const rowsNow = rows();
    rowsNow[0].focus();
    expect(press(rowsNow[0], 'j').defaultPrevented).toBe(false);
    expect(host.activeElement).toBe(rowsNow[0]);
    letters = true;
    press(rowsNow[0], 'j');
    expect(host.activeElement).toBe(rowsNow[1]);
    press(rowsNow[1], 'k');
    expect(host.activeElement).toBe(rowsNow[0]);
    press(rowsNow[0], 'j', { ctrlKey: true });
    press(rowsNow[0], 'j', { metaKey: true });
    press(rowsNow[0], 'j', { altKey: true });
    expect(host.activeElement).toBe(rowsNow[0]);
  });

  it('does not move for keys pressed on a control inside an item', () => {
    fill(['a', 'b'], () => [Object.assign(document.createElement('button'), { type: 'button' })]);
    build({ letterKeys: () => true });
    const control = rows()[0].querySelector('button')!;
    control.focus();
    press(control, 'ArrowDown');
    press(control, 'j');
    expect(host.activeElement).toBe(control);
    expect(zeroes()).toEqual(['a']);
  });
});

describe('manageDescendants', () => {
  function controls(id: string): HTMLElement[] {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    const link = document.createElement('a');
    link.href = '#x';
    const custom = document.createElement('span');
    custom.setAttribute('tabindex', '2');
    return id === 'a' ? [checkbox, link] : [checkbox, link, custom];
  }

  it('parks descendants of non-current items and gives the original back', () => {
    fill(['a', 'b'], controls);
    const list = build({ manageDescendants: true });
    const [a, b] = rows();
    const [bCheckbox, bLink, bCustom] = Array.from(b.children) as HTMLElement[];
    expect(a.querySelector('input')!.hasAttribute('tabindex')).toBe(false);
    expect(bCheckbox.getAttribute('tabindex')).toBe('-1');
    expect(bLink.getAttribute('tabindex')).toBe('-1');
    expect(bCustom.getAttribute('tabindex')).toBe('-1');
    list.sync();
    expect(bCustom.getAttribute('data-roving-tabindex')).toBe('2');
    list.focusItem(b);
    expect(bCheckbox.hasAttribute('tabindex')).toBe(false);
    expect(bCheckbox.hasAttribute('data-roving-tabindex')).toBe(false);
    expect(bCustom.getAttribute('tabindex')).toBe('2');
    expect(a.querySelector('a')!.getAttribute('tabindex')).toBe('-1');
  });

  it('restores everything on destroy', () => {
    fill(['a', 'b'], controls);
    const list = build({ manageDescendants: true });
    const b = rows()[1];
    list.destroy();
    const [checkbox, link, custom] = Array.from(b.children) as HTMLElement[];
    expect(checkbox.hasAttribute('tabindex')).toBe(false);
    expect(link.hasAttribute('tabindex')).toBe(false);
    expect(custom.getAttribute('tabindex')).toBe('2');
    expect(container.querySelector('[data-roving-tabindex]')).toBeNull();
  });
});

describe('observe', () => {
  async function flush(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  it('keeps the current item by id across a re-render and falls back to the first', async () => {
    const list = build({ observe: true });
    list.focusItem(rows()[2]);
    fill(['a', 'b', 'c', 'd', 'e']);
    await flush();
    expect(zeroes()).toEqual(['c']);
    fill(['x', 'y']);
    await flush();
    expect(zeroes()).toEqual(['x']);
  });

  it('uses a custom keyOf', async () => {
    const list = build({ observe: true, keyOf: (item) => item.dataset.key ?? '' });
    rows().forEach((item, index) => { item.dataset.key = `k${index}`; });
    list.focusItem(rows()[1]);
    fill(['p', 'q', 'r', 's']);
    rows().forEach((item, index) => { item.dataset.key = `k${index}`; });
    await flush();
    expect(zeroes()).toEqual(['q']);
  });

  it('stops observing after destroy', async () => {
    const list = build({ observe: true });
    list.destroy();
    fill(['x', 'y']);
    await flush();
    expect(zeroes()).toEqual([]);
  });
});

describe('move', () => {
  it('calls onMove and returns the item', () => {
    const onMove = vi.fn();
    const list = build({ onMove });
    const moved = list.move(2);
    expect(moved).toBe(rows()[2]);
    expect(onMove).toHaveBeenCalledWith(rows()[2]);
    expect(list.move(-10)).toBe(rows()[0]);
    expect(list.move(10)).toBe(rows()[3]);
  });

  it('returns null with no items', () => {
    fill([]);
    const onMove = vi.fn();
    const list = build({ onMove });
    expect(list.move(1)).toBeNull();
    expect(list.current()).toBeNull();
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('teardown', () => {
  it('leaves the items alone when the signal is already aborted', () => {
    const controller = new AbortController();
    controller.abort();
    const list = build({ signal: controller.signal });
    expect(zeroes()).toEqual([]);
    expect(rows().some((item) => item.hasAttribute('tabindex'))).toBe(false);
    list.sync();
    expect(zeroes()).toEqual(['a']);
  });

  it('removes its listeners on destroy and when the signal aborts', () => {
    const controller = new AbortController();
    build({ signal: controller.signal });
    const first = rows()[0];
    first.focus();
    controller.abort();
    press(first, 'ArrowDown');
    expect(host.activeElement).toBe(first);
    const other = build();
    other.destroy();
    press(first, 'ArrowDown');
    expect(host.activeElement).toBe(first);
  });
});
