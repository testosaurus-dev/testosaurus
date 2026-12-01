// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { narrowViewport } from './console-test-kit';

type Menu = typeof import('./console-menu');

let menus: Menu;
let host: ShadowRoot;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  menus = await import('./console-menu');
  host = (await import('./state')).shadow;
});

beforeEach(() => {
  narrowViewport(false);
  host.replaceChildren();
});

afterEach(() => {
  host.replaceChildren();
});

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function active(): Element | null {
  return host.activeElement;
}

const SEVERITY = [
  { value: 'all', label: 'all' },
  { value: 'critical', label: 'critical' },
  { value: 'high', label: 'high' },
  { value: 'low', label: 'low', disabled: 'No reports are rated low yet' }
];

function pill(overrides: Partial<import('./console-menu').PillMenuOptions> = {}): { menu: import('./console-menu').PillMenu; onSelect: ReturnType<typeof vi.fn> } {
  const onSelect = vi.fn();
  const menu = menus.pillMenu({ id: 'f-severity', name: 'severity', options: SEVERITY, value: 'all', onSelect, ...overrides });
  host.append(menu.root);
  return { menu, onSelect };
}

function items(menu: { root: HTMLElement }): HTMLElement[] {
  return Array.from(menu.root.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
}

describe('pillMenu', () => {
  it('renders the trigger with name, selected label and the menu button attributes', () => {
    const { menu } = pill();
    const button = menu.button;
    expect(button.id).toBe('f-severity');
    expect(button.textContent).toBe('severityall');
    expect(button.querySelector('.cxk-pill-name')!.textContent).toBe('severity');
    expect(button.querySelector('.cxk-pill-value')!.textContent).toBe('all');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe('f-severity-menu');
    const popup = menu.root.querySelector('#f-severity-menu')!;
    expect(popup.getAttribute('role')).toBe('menu');
    expect(popup.hasAttribute('data-cx-layer')).toBe(false);
    expect((popup as HTMLElement).hidden).toBe(true);
  });

  it('marks the layer only while open and moves focus to the checked item', () => {
    const { menu } = pill({ value: 'high' });
    const popup = menu.root.querySelector('#f-severity-menu')!;
    menu.open();
    expect(menu.isOpen()).toBe(true);
    expect(popup.hasAttribute('data-cx-layer')).toBe(true);
    expect(menu.button.getAttribute('aria-expanded')).toBe('true');
    expect(items(menu).map((item) => item.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'false']);
    expect(active()).toBe(items(menu)[2]);
    menu.close();
    expect(menu.isOpen()).toBe(false);
    expect(popup.hasAttribute('data-cx-layer')).toBe(false);
    expect(menu.button.getAttribute('aria-expanded')).toBe('false');
  });

  it('toggles from the button and opens with the arrow keys', () => {
    const { menu } = pill();
    menu.button.click();
    expect(menu.isOpen()).toBe(true);
    menu.button.click();
    expect(menu.isOpen()).toBe(false);
    expect(active()).toBe(menu.button);
    press(menu.button, 'ArrowDown');
    expect(menu.isOpen()).toBe(true);
  });

  it('moves with arrows, Home and End', () => {
    const { menu } = pill();
    menu.open();
    const all = items(menu);
    expect(active()).toBe(all[0]);
    press(active()!, 'ArrowDown');
    expect(active()).toBe(all[1]);
    press(active()!, 'End');
    expect(active()).toBe(all[3]);
    press(active()!, 'ArrowUp');
    expect(active()).toBe(all[2]);
    press(active()!, 'Home');
    expect(active()).toBe(all[0]);
  });

  it('selects with Enter, closes, returns focus to the button and fires onSelect once', () => {
    const { menu, onSelect } = pill();
    menu.open();
    press(active()!, 'ArrowDown');
    press(active()!, 'Enter');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('critical');
    expect(menu.value()).toBe('critical');
    expect(menu.button.querySelector('.cxk-pill-value')!.textContent).toBe('critical');
    expect(menu.isOpen()).toBe(false);
    expect(active()).toBe(menu.button);
  });

  it('selects with Space and with a click', () => {
    const { menu, onSelect } = pill();
    menu.open();
    press(items(menu)[2], ' ');
    expect(onSelect).toHaveBeenLastCalledWith('high');
    menu.open();
    items(menu)[1].click();
    expect(onSelect).toHaveBeenLastCalledWith('critical');
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('does not fire onSelect when the value does not change, but still closes', () => {
    const { menu, onSelect } = pill();
    menu.open();
    press(active()!, 'Enter');
    expect(onSelect).not.toHaveBeenCalled();
    expect(menu.isOpen()).toBe(false);
  });

  it('closes on Escape and stops the event, returning focus', () => {
    const { menu } = pill();
    const outer = vi.fn();
    host.addEventListener('keydown', outer);
    menu.open();
    const event = press(active()!, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(outer).not.toHaveBeenCalled();
    expect(menu.isOpen()).toBe(false);
    expect(active()).toBe(menu.button);
    host.removeEventListener('keydown', outer);
  });

  it('closes on Tab without trapping it', () => {
    const { menu } = pill();
    menu.open();
    const event = press(active()!, 'Tab');
    expect(event.defaultPrevented).toBe(false);
    expect(menu.isOpen()).toBe(false);
  });

  it('closes on a click outside and stays open for a click inside', () => {
    const { menu } = pill();
    const elsewhere = document.createElement('button');
    host.append(elsewhere);
    menu.open();
    menu.root.querySelector<HTMLElement>('#f-severity-menu')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(menu.isOpen()).toBe(true);
    elsewhere.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(menu.isOpen()).toBe(false);
  });

  it('describes a disabled option with its reason and cannot choose it', () => {
    const { menu, onSelect } = pill();
    menu.open();
    const low = items(menu)[3];
    expect(low.getAttribute('aria-disabled')).toBe('true');
    const reason = low.querySelector('.cxk-menu-reason')!;
    expect(reason.textContent).toBe('No reports are rated low yet');
    expect(low.getAttribute('aria-describedby')).toBe(reason.id);
    low.click();
    press(low, 'Enter');
    expect(onSelect).not.toHaveBeenCalled();
    expect(menu.isOpen()).toBe(true);
    expect(menu.value()).toBe('all');
  });

  it('setValue repaints without firing onSelect and setOptions rebuilds the items', () => {
    const { menu, onSelect } = pill();
    menu.setValue('high');
    expect(onSelect).not.toHaveBeenCalled();
    expect(menu.button.querySelector('.cxk-pill-value')!.textContent).toBe('high');
    menu.setOptions([{ value: 'all', label: 'all' }, { value: 'high', label: 'high (2)' }]);
    expect(items(menu)).toHaveLength(2);
    expect(menu.button.querySelector('.cxk-pill-value')!.textContent).toBe('high (2)');
    menu.open();
    expect(items(menu)[1].getAttribute('aria-checked')).toBe('true');
  });

  it('opens a bottom sheet on a phone with one pressed button per option', () => {
    narrowViewport(true);
    const { menu, onSelect } = pill({ value: 'critical' });
    menu.open();
    expect(menu.isOpen()).toBe(true);
    const overlay = host.querySelector('.cx-sheet-overlay')!;
    expect(overlay.getAttribute('data-variant')).toBe('bottom');
    expect(overlay.querySelector('.cx-sheet-title')!.textContent).toBe('severity');
    const buttons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('.cxk-sheet-option'));
    expect(buttons.map((node) => node.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false']);
    expect(menu.root.querySelector('#f-severity-menu')!.hasAttribute('data-cx-layer')).toBe(false);
    buttons[3].click();
    expect(onSelect).not.toHaveBeenCalled();
    buttons[2].click();
    expect(onSelect).toHaveBeenCalledWith('high');
    expect(host.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(menu.isOpen()).toBe(false);
    expect(menu.button.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('actionMenu', () => {
  function build(itemsFn: () => import('./console-menu').ActionItem[]): import('./console-menu').ActionMenu {
    const menu = menus.actionMenu({ id: 'more', label: 'more ⋯', ariaLabel: 'More actions', items: itemsFn });
    host.append(menu.root);
    return menu;
  }

  const run = vi.fn();
  const sub = vi.fn();

  function standard(): import('./console-menu').ActionItem[] {
    return [
      { id: 'export', label: 'export reports', hint: 'E', run },
      { id: 'move', label: 'move to', items: [{ id: 'resolved', label: 'resolved', run: sub }, { id: 'dismissed', label: 'dismissed', tag: 'soft', run: sub }] },
      { id: 'delete', label: 'delete issue', danger: true, disabled: 'Only the owner can delete', run },
      { id: 'copy', label: 'copy link', tag: 'new', run }
    ];
  }

  function top(menu: { root: HTMLElement }): HTMLElement[] {
    return Array.from(menu.root.querySelector('#more-menu')!.children).filter((node): node is HTMLElement => node.getAttribute('role') === 'menuitem');
  }

  beforeEach(() => {
    run.mockReset();
    sub.mockReset();
  });

  function keyup(target: Element, key: string): KeyboardEvent {
    const event = new KeyboardEvent('keyup', { key, bubbles: true, composed: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  }

  it('swallows the Space keyup on the trigger after Space activates an item', () => {
    const menu = build(standard);
    menu.open();
    press(active()!, ' ');
    expect(run).toHaveBeenCalledTimes(1);
    expect(active()).toBe(menu.button);
    expect(keyup(menu.button, ' ').defaultPrevented).toBe(true);
    expect(keyup(menu.button, ' ').defaultPrevented).toBe(false);
  });

  it('does not arm the swallow when Space hits a disabled item', () => {
    const menu = build(standard);
    menu.open();
    top(menu)[2].focus();
    press(top(menu)[2], ' ');
    expect(run).not.toHaveBeenCalled();
    expect(menu.isOpen()).toBe(true);
    menu.close();
    menu.button.focus();
    expect(keyup(menu.button, ' ').defaultPrevented).toBe(false);
  });

  it('does not arm the swallow when run() moves focus away from the trigger', () => {
    const away = document.createElement('button');
    host.append(away);
    const menu = build(() => [{ id: 'go', label: 'go', run: () => away.focus() }]);
    menu.open();
    press(active()!, ' ');
    expect(active()).toBe(away);
    expect(keyup(menu.button, ' ').defaultPrevented).toBe(false);
  });

  it('drops a stale swallow on the next keydown on the trigger', () => {
    const menu = build(standard);
    menu.open();
    press(active()!, ' ');
    press(menu.button, 'ArrowDown');
    expect(keyup(menu.button, ' ').defaultPrevented).toBe(false);
  });

  it('renders a ghost button with menu semantics and an empty hidden menu', () => {
    const menu = build(standard);
    expect(menu.button.id).toBe('more');
    expect(menu.button.classList.contains('ui-btn-ghost')).toBe(true);
    expect(menu.button.getAttribute('aria-haspopup')).toBe('menu');
    expect(menu.button.getAttribute('aria-expanded')).toBe('false');
    expect(menu.button.getAttribute('aria-label')).toBe('More actions');
    expect(menu.root.querySelector<HTMLElement>('#more-menu')!.hidden).toBe(true);
  });

  it('opens with items, hint key cap, tag and danger class, and sets the layer marker', () => {
    const menu = build(standard);
    menu.open();
    const popup = menu.root.querySelector('#more-menu')!;
    expect(popup.hasAttribute('data-cx-layer')).toBe(true);
    const nodes = top(menu);
    expect(nodes.map((node) => node.querySelector('.cxk-menu-label')!.textContent)).toEqual(['export reports', 'move to', 'delete issue', 'copy link']);
    expect(nodes[0].querySelector('.cxk-keycap')!.textContent).toBe('E');
    expect(nodes[3].querySelector('.tag')!.textContent).toContain('new');
    expect(nodes[2].classList.contains('cxk-menu-danger')).toBe(true);
    expect(active()).toBe(nodes[0]);
    menu.close();
    expect(popup.hasAttribute('data-cx-layer')).toBe(false);
  });

  it('shows the reason of a disabled item and does not run it', () => {
    const menu = build(standard);
    menu.open();
    const del = top(menu)[2];
    expect(del.getAttribute('aria-disabled')).toBe('true');
    expect(del.querySelector('.cxk-menu-reason')!.textContent).toBe('Only the owner can delete');
    del.click();
    press(del, 'Enter');
    expect(run).not.toHaveBeenCalled();
    expect(menu.isOpen()).toBe(true);
  });

  it('runs an item on Enter after closing and returning focus to the button', () => {
    const menu = build(standard);
    let focusedAtRun: Element | null = null;
    run.mockImplementation(() => {
      focusedAtRun = active();
    });
    menu.open();
    press(active()!, 'Enter');
    expect(run).toHaveBeenCalledTimes(1);
    expect(menu.isOpen()).toBe(false);
    expect(focusedAtRun).toBe(menu.button);
  });

  it('moves with arrows, Home and End', () => {
    const menu = build(standard);
    menu.open();
    const nodes = top(menu);
    press(active()!, 'ArrowDown');
    expect(active()).toBe(nodes[1]);
    press(active()!, 'End');
    expect(active()).toBe(nodes[3]);
    press(active()!, 'Home');
    expect(active()).toBe(nodes[0]);
  });

  it('opens a submenu with Enter or the right arrow and returns with the left arrow or Escape', () => {
    const menu = build(standard);
    menu.open();
    const parent = top(menu)[1];
    expect(parent.getAttribute('aria-haspopup')).toBe('menu');
    expect(parent.getAttribute('aria-expanded')).toBe('false');
    press(top(menu)[0], 'ArrowDown');
    press(parent, 'Enter');
    const submenu = parent.nextElementSibling as HTMLElement;
    expect(submenu.hidden).toBe(false);
    expect(parent.getAttribute('aria-expanded')).toBe('true');
    const children = Array.from(submenu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(active()).toBe(children[0]);
    press(active()!, 'ArrowDown');
    expect(active()).toBe(children[1]);
    press(active()!, 'ArrowLeft');
    expect(submenu.hidden).toBe(true);
    expect(active()).toBe(parent);
    expect(menu.isOpen()).toBe(true);
    press(parent, 'ArrowRight');
    expect(submenu.hidden).toBe(false);
    const escape = press(active()!, 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(submenu.hidden).toBe(true);
    expect(active()).toBe(parent);
    expect(menu.isOpen()).toBe(true);
  });

  it('shows a closed arrow on a submenu parent and an open one while its items are showing', () => {
    const menu = build(standard);
    menu.open();
    const parent = top(menu)[1];
    const glyph = (): string => parent.querySelector('.cxk-menu-chevron')!.textContent ?? '';
    expect(glyph()).toBe('▸');
    expect(parent.getAttribute('aria-expanded')).toBe('false');
    parent.click();
    expect(glyph()).toBe('▾');
    expect(parent.getAttribute('aria-expanded')).toBe('true');
    parent.click();
    expect(glyph()).toBe('▸');
    expect(parent.getAttribute('aria-expanded')).toBe('false');
    press(parent, 'ArrowRight');
    expect(glyph()).toBe('▾');
    press(active()!, 'ArrowLeft');
    expect(glyph()).toBe('▸');
    expect(parent.textContent).not.toContain('→');
  });

  it('runs a submenu item, closing the whole menu', () => {
    const menu = build(standard);
    menu.open();
    const parent = top(menu)[1];
    parent.click();
    const submenu = parent.nextElementSibling as HTMLElement;
    press(submenu.querySelectorAll<HTMLElement>('[role="menuitem"]')[1], 'Enter');
    expect(sub).toHaveBeenCalledTimes(1);
    expect(menu.isOpen()).toBe(false);
  });

  it('closes the menu on Escape at the top level, returning focus, and on outside click and Tab', () => {
    const menu = build(standard);
    const outside = document.createElement('button');
    host.append(outside);
    menu.open();
    press(active()!, 'Escape');
    expect(menu.isOpen()).toBe(false);
    expect(active()).toBe(menu.button);
    menu.open();
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(menu.isOpen()).toBe(false);
    menu.open();
    const tab = press(active()!, 'Tab');
    expect(tab.defaultPrevented).toBe(false);
    expect(menu.isOpen()).toBe(false);
  });

  it('reads items() again on every open', () => {
    let owner = false;
    const itemsFn = vi.fn(() => (owner ? [{ id: 'a', label: 'rename', run }, { id: 'b', label: 'delete', run }] : [{ id: 'a', label: 'rename', run }]));
    const menu = build(itemsFn);
    menu.open();
    expect(top(menu)).toHaveLength(1);
    menu.close();
    owner = true;
    menu.open();
    expect(top(menu)).toHaveLength(2);
    expect(itemsFn).toHaveBeenCalledTimes(2);
  });

  it('does not open when there is nothing to show', () => {
    const menu = build(() => []);
    menu.open();
    expect(menu.isOpen()).toBe(false);
  });

  it('opens a bottom sheet on a phone listing every item with submenu groups', () => {
    narrowViewport(true);
    const menu = build(standard);
    menu.button.click();
    expect(menu.isOpen()).toBe(true);
    const overlay = host.querySelector('.cx-sheet-overlay')!;
    expect(overlay.getAttribute('data-variant')).toBe('bottom');
    expect(overlay.querySelector('.cx-sheet-title')!.textContent).toBe('More actions');
    expect(overlay.querySelector('.cxk-sheet-group')!.textContent).toBe('move to');
    const rows = Array.from(overlay.querySelectorAll<HTMLButtonElement>('.cxk-sheet-option'));
    expect(rows.map((row) => row.querySelector('.ui-btn-label')!.textContent)).toEqual(['export reports', 'resolved', 'dismissed', 'delete issue', 'copy link']);
    rows[3].click();
    expect(run).not.toHaveBeenCalled();
    rows[1].click();
    expect(sub).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(menu.isOpen()).toBe(false);
  });
});

describe('menu placement', () => {
  const INNER = { w: window.innerWidth, h: window.innerHeight };

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: INNER.w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: INNER.h });
  });

  function rect(left: number, top: number, width: number, height: number): DOMRect {
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
  }

  function viewport(width: number, height: number): void {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  }

  function actions(options: Partial<import('./console-menu').ActionMenuOptions> = {}): import('./console-menu').ActionMenu {
    const menu = menus.actionMenu({
      id: 'more',
      label: 'more',
      items: () => [{ id: 'a', label: 'first', run: () => undefined }, { id: 'b', label: 'second', run: () => undefined }],
      ...options
    });
    host.append(menu.root);
    return menu;
  }

  function place(menu: { root: HTMLElement; button: HTMLElement }, trigger: DOMRect, box: DOMRect): HTMLElement {
    const node = menu.root.querySelector<HTMLElement>('[role="menu"]')!;
    menu.button.getBoundingClientRect = () => trigger;
    node.getBoundingClientRect = () => box;
    return node;
  }

  it('opens below and left-aligned when the menu fits', () => {
    viewport(1280, 800);
    const menu = actions();
    const node = place(menu, rect(100, 100, 80, 32), rect(100, 136, 240, 120));
    menu.open();
    expect(node.hasAttribute('data-placement')).toBe(false);
    expect(node.hasAttribute('data-align')).toBe(false);
  });

  it('opens upward when it does not fit below and there is more room above', () => {
    viewport(1280, 800);
    const menu = actions();
    const node = place(menu, rect(100, 720, 80, 32), rect(100, 756, 240, 200));
    menu.open();
    expect(node.getAttribute('data-placement')).toBe('up');
  });

  it('stays below when it does not fit on either side but there is more room below', () => {
    viewport(1280, 400);
    const menu = actions();
    const node = place(menu, rect(100, 100, 80, 32), rect(100, 136, 240, 400));
    menu.open();
    expect(node.hasAttribute('data-placement')).toBe(false);
  });

  it('aligns to the trigger right edge when the menu would cross the viewport right edge', () => {
    viewport(1000, 800);
    const menu = actions();
    const node = place(menu, rect(900, 100, 80, 32), rect(900, 136, 240, 120));
    menu.open();
    expect(node.getAttribute('data-align')).toBe('end');
    expect(node.hasAttribute('data-placement')).toBe(false);
  });

  it('keeps the start alignment when the menu would not fit on the left either', () => {
    viewport(300, 800);
    const menu = actions();
    const node = place(menu, rect(200, 100, 80, 32), rect(200, 136, 290, 120));
    menu.open();
    expect(node.hasAttribute('data-align')).toBe(false);
  });

  it('measures again on every open', () => {
    viewport(1280, 800);
    const menu = actions();
    const node = place(menu, rect(100, 720, 80, 32), rect(100, 756, 240, 200));
    menu.open();
    expect(node.getAttribute('data-placement')).toBe('up');
    menu.close();
    menu.button.getBoundingClientRect = () => rect(100, 100, 80, 32);
    menu.open();
    expect(node.hasAttribute('data-placement')).toBe(false);
  });

  it('obeys forced placement and alignment', () => {
    viewport(1280, 800);
    const forcedUp = actions({ id: 'up', placement: 'up', align: 'end' });
    const upNode = place(forcedUp, rect(100, 100, 80, 32), rect(100, 136, 240, 120));
    forcedUp.open();
    expect(upNode.getAttribute('data-placement')).toBe('up');
    expect(upNode.getAttribute('data-align')).toBe('end');
    const forcedDown = actions({ id: 'down', placement: 'down', align: 'start' });
    const downNode = place(forcedDown, rect(900, 720, 80, 32), rect(900, 756, 600, 200));
    forcedDown.open();
    expect(downNode.hasAttribute('data-placement')).toBe(false);
    expect(downNode.hasAttribute('data-align')).toBe(false);
  });

  it('limits the menu height to the room on the side it opens toward when neither side fits it', () => {
    viewport(1280, 300);
    const menu = actions();
    const node = place(menu, rect(100, 100, 80, 32), rect(100, 136, 240, 400));
    menu.open();
    expect(node.hasAttribute('data-placement')).toBe(false);
    expect(node.style.getPropertyValue('--cxk-room')).toBe('156px');
    menu.close();
    menu.button.getBoundingClientRect = () => rect(100, 20, 80, 32);
    node.getBoundingClientRect = () => rect(100, 56, 240, 100);
    menu.open();
    expect(node.style.getPropertyValue('--cxk-room')).toBe('236px');
  });

  it('always limits the menu to the room on its side so a submenu that grows later scrolls inside it', () => {
    viewport(1280, 800);
    const menu = actions();
    const node = place(menu, rect(100, 100, 80, 32), rect(100, 136, 240, 120));
    menu.open();
    expect(node.style.getPropertyValue('--cxk-room')).toBe('656px');
    menu.close();
    menu.button.getBoundingClientRect = () => rect(100, 720, 80, 32);
    node.getBoundingClientRect = () => rect(100, 756, 240, 200);
    menu.open();
    expect(node.getAttribute('data-placement')).toBe('up');
    expect(node.style.getPropertyValue('--cxk-room')).toBe('708px');
  });

  describe('against the scrollbar', () => {
    afterEach(() => {
      Reflect.deleteProperty(document.documentElement, 'clientWidth');
      Reflect.deleteProperty(document.documentElement, 'clientHeight');
    });

    it('aligns to the end when the menu fits the window but not beside a page scrollbar and the edge gutter', () => {
      viewport(1000, 800);
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 985 });
      const menu = actions();
      const node = place(menu, rect(700, 100, 80, 32), rect(700, 136, 280, 120));
      menu.open();
      expect(node.getAttribute('data-align')).toBe('end');
    });

    it('reserves the edge gutter on the right, not only the vertical', () => {
      viewport(1000, 800);
      const menu = actions();
      const node = place(menu, rect(700, 100, 80, 32), rect(700, 136, 295, 120));
      menu.open();
      expect(node.getAttribute('data-align')).toBe('end');
      menu.close();
      node.getBoundingClientRect = () => rect(700, 136, 290, 120);
      menu.open();
      expect(node.hasAttribute('data-align')).toBe(false);
    });

    it('measures the height against the client height', () => {
      viewport(1280, 800);
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 300 });
      const menu = actions();
      const node = place(menu, rect(100, 200, 80, 32), rect(100, 236, 240, 100));
      menu.open();
      expect(node.getAttribute('data-placement')).toBe('up');
    });

  });

  describe('inside a table that scrolls sideways', () => {
    function inWrap(wide: boolean): { wrap: HTMLElement; menu: import('./console-menu').ActionMenu; node: HTMLElement } {
      viewport(1280, 800);
      const wrap = document.createElement('div');
      wrap.className = 'cxk-table-wrap';
      Object.defineProperty(wrap, 'scrollWidth', { configurable: true, value: wide ? 900 : 300 });
      Object.defineProperty(wrap, 'clientWidth', { configurable: true, value: 300 });
      const menu = actions();
      wrap.append(menu.root);
      host.append(wrap);
      const node = place(menu, rect(200, 100, 80, 32), rect(200, 136, 240, 120));
      return { wrap, menu, node };
    }

    it('keeps the scroll container and puts the menu at fixed coordinates when the table is wider than its frame', () => {
      const { wrap, menu, node } = inWrap(true);
      menu.open();
      expect(wrap.hasAttribute('data-cxk-wide')).toBe(true);
      expect(node.hasAttribute('data-fixed')).toBe(true);
      expect(node.style.top).toBe('136px');
      expect(node.style.left).toBe('200px');
      expect(node.style.bottom).toBe('auto');
      menu.close();
      expect(wrap.hasAttribute('data-cxk-wide')).toBe(false);
    });

    it('anchors a fixed menu by its bottom and right edges when it flips', () => {
      const { menu, node } = inWrap(true);
      menu.button.getBoundingClientRect = () => rect(1100, 720, 80, 32);
      node.getBoundingClientRect = () => rect(1100, 756, 240, 200);
      menu.open();
      expect(node.style.bottom).toBe('84px');
      expect(node.style.top).toBe('auto');
      expect(node.style.right).toBe('100px');
      expect(node.style.left).toBe('auto');
    });

    function sized(menu: import('./console-menu').ActionMenu, node: HTMLElement, trigger: DOMRect, plain: number, fixedWidth: number): void {
      menu.button.getBoundingClientRect = () => trigger;
      node.getBoundingClientRect = () => rect(trigger.left, trigger.bottom, node.hasAttribute('data-fixed') ? fixedWidth : plain, 120);
    }

    it('measures a fixed menu at the width it has once it is fixed and end-aligns it when that width does not fit', () => {
      const { menu, node } = inWrap(true);
      viewport(900, 800);
      sized(menu, node, rect(600, 100, 80, 32), 240, 520);
      menu.open();
      expect(node.getAttribute('data-align')).toBe('end');
      expect(node.style.left).toBe('auto');
      expect(node.style.right).toBe('220px');
    });

    it('keeps a fixed menu inside the window when neither alignment fits', () => {
      const { menu, node } = inWrap(true);
      viewport(600, 800);
      sized(menu, node, rect(100, 100, 80, 32), 240, 520);
      menu.open();
      expect(node.hasAttribute('data-align')).toBe(false);
      expect(node.style.right).toBe('auto');
      expect(Number.parseFloat(node.style.left)).toBe(72);
      expect(Number.parseFloat(node.style.left) + 520).toBeLessThanOrEqual(600 - 8);
    });

    it('clamps a fixed menu to the left gutter when its end alignment would cross the left edge', () => {
      const { menu, node } = inWrap(true);
      viewport(500, 800);
      sized(menu, node, rect(410, 100, 80, 32), 240, 485);
      menu.open();
      expect(node.getAttribute('data-align')).toBe('end');
      expect(node.style.right).toBe('auto');
      expect(Number.parseFloat(node.style.left)).toBe(8);
    });

    it('leaves the wrap and the menu alone when the table fits', () => {
      const { wrap, menu, node } = inWrap(false);
      menu.open();
      expect(wrap.hasAttribute('data-cxk-wide')).toBe(false);
      expect(node.hasAttribute('data-fixed')).toBe(false);
      expect(node.style.top).toBe('');
    });

    it('closes a fixed menu when something scrolls away from it, but not when the menu itself scrolls', async () => {
      const { wrap, menu, node } = inWrap(true);
      menu.open();
      await new Promise((done) => window.requestAnimationFrame(() => done(null)));
      node.dispatchEvent(new Event('scroll', { bubbles: false, composed: false }));
      expect(menu.isOpen()).toBe(true);
      wrap.dispatchEvent(new Event('scroll'));
      expect(menu.isOpen()).toBe(false);
      expect(wrap.hasAttribute('data-cxk-wide')).toBe(false);
    });
  });

  it('places a pill menu the same way', () => {
    viewport(1000, 600);
    const menu = menus.pillMenu({ id: 'pm', name: 'severity', options: [{ value: 'a', label: 'a' }, { value: 'b', label: 'b' }], value: 'a', onSelect: () => undefined });
    host.append(menu.root);
    const node = place(menu, rect(900, 540, 80, 32), rect(900, 576, 180, 120));
    menu.open();
    expect(node.getAttribute('data-placement')).toBe('up');
    expect(node.getAttribute('data-align')).toBe('end');
  });
});

describe('phone sheet groups', () => {
  function sheetOf(itemsFn: () => import('./console-menu').ActionItem[]): Element {
    narrowViewport(true);
    const menu = menus.actionMenu({ id: 'more', label: 'more', items: itemsFn });
    host.append(menu.root);
    menu.button.click();
    return host.querySelector('.cxk-sheet-options')!;
  }

  const noop = (): void => undefined;

  it('ends a group with a divider before the items that follow it', () => {
    const body = sheetOf(() => [
      { id: 'prompt', label: 'prompt style', items: [{ id: 'default', label: 'default', run: noop }, { id: 'terse', label: 'terse', run: noop }] },
      { id: 'reanalyse', label: 're-analyse', run: noop },
      { id: 'delete', label: 'delete this report', danger: true, run: noop }
    ]);
    const kinds = Array.from(body.children).map((node) => (node.classList.contains('cxk-sheet-group') ? 'group' : node.classList.contains('cxk-sheet-group-end') ? 'end' : 'row'));
    expect(kinds).toEqual(['group', 'row', 'row', 'end', 'row', 'row']);
    expect(body.querySelector('.cxk-sheet-group-end')!.getAttribute('role')).toBe('separator');
  });

  it('adds no divider when the group is the last thing in the sheet', () => {
    const body = sheetOf(() => [
      { id: 'first', label: 'first', run: noop },
      { id: 'prompt', label: 'prompt style', items: [{ id: 'default', label: 'default', run: noop }] }
    ]);
    expect(body.querySelector('.cxk-sheet-group-end')).toBeNull();
  });

  it('ends a nested group once, not twice', () => {
    const body = sheetOf(() => [
      { id: 'outer', label: 'outer', items: [{ id: 'inner', label: 'inner', items: [{ id: 'x', label: 'x', run: noop }] }] },
      { id: 'after', label: 'after', run: noop }
    ]);
    expect(body.querySelectorAll('.cxk-sheet-group-end')).toHaveLength(1);
  });
});
