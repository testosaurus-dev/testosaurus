import { isNarrow } from './console-dom';
import { openSheet } from './console-sheet';
import type { SheetHandle } from './console-sheet';
import { el } from './dom';
import { rovingList } from './roving-list';
import { button, keyShortcut, tag } from './ui';
import type { ButtonSize, ButtonVariant } from './ui';

export interface MenuOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: string | null;
}

export type MenuPlacement = 'auto' | 'down' | 'up';
export type MenuAlign = 'auto' | 'start' | 'end';

export interface PillMenuOptions {
  id: string;
  name: string;
  options: MenuOption[];
  value: string;
  onSelect: (value: string) => void;
  placement?: MenuPlacement;
  align?: MenuAlign;
}

export interface PillMenu {
  root: HTMLElement;
  button: HTMLButtonElement;
  value(): string;
  setValue(value: string): void;
  setOptions(options: MenuOption[]): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
}

export interface ActionItem {
  id: string;
  label: string;
  hint?: string;
  tag?: string;
  danger?: boolean;
  disabled?: string | null;
  run?: () => void;
  items?: ActionItem[];
}

export interface ActionMenuOptions {
  id: string;
  label: string;
  ariaLabel?: string;
  items: () => ActionItem[];
  variant?: 'ghost' | 'secondary';
  size?: 'default' | 'dense' | 'large';
  placement?: MenuPlacement;
  align?: MenuAlign;
}

export interface ActionMenu {
  root: HTMLElement;
  button: HTMLButtonElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
}

function outsideScope(node: Node): Document | ShadowRoot {
  const scope = node.getRootNode();
  return scope instanceof ShadowRoot || scope instanceof Document ? scope : document;
}

function buttonNode(className: string, role: string): HTMLButtonElement {
  const node = el('button', { class: className });
  node.setAttribute('type', 'button');
  node.setAttribute('role', role);
  node.setAttribute('tabindex', '-1');
  return node;
}

const SWALLOW_MS = 600;
const CHEVRON_CLOSED = '▸';
const CHEVRON_OPEN = '▾';

function setChevron(parent: HTMLElement, glyph: string): void {
  const chevron = parent.querySelector('.cxk-menu-chevron');
  if (chevron) chevron.textContent = glyph;
}

function focusedWithin(node: HTMLElement): Element | null {
  const root = node.getRootNode();
  return root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
}

function swallowSpaceKeyup(target: HTMLElement): void {
  let timer = 0;
  const disarm = (): void => {
    window.clearTimeout(timer);
    target.removeEventListener('keyup', onKeyup, true);
    target.removeEventListener('keydown', disarm, true);
  };
  function onKeyup(event: KeyboardEvent): void {
    disarm();
    if (event.key === ' ') event.preventDefault();
  }
  target.addEventListener('keyup', onKeyup, true);
  target.addEventListener('keydown', disarm, true);
  timer = window.setTimeout(disarm, SWALLOW_MS);
}

const MENU_GAP = 4;
const MENU_EDGE = 8;

function viewportSize(): { width: number; height: number } {
  const root = document.documentElement;
  return { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight };
}

function lockWrap(trigger: HTMLElement): (() => void) | null {
  const wrap = trigger.closest<HTMLElement>('.cxk-table-wrap');
  if (!wrap || wrap.scrollWidth <= wrap.clientWidth) return null;
  wrap.setAttribute('data-cxk-wide', '');
  return () => wrap.removeAttribute('data-cxk-wide');
}

function placeMenu(trigger: HTMLElement, menu: HTMLElement, placement: MenuPlacement, align: MenuAlign, fixed: boolean): void {
  menu.removeAttribute('data-placement');
  menu.removeAttribute('data-align');
  menu.removeAttribute('data-fixed');
  for (const side of ['top', 'right', 'bottom', 'left']) menu.style.removeProperty(side);
  menu.style.removeProperty('--cxk-room');
  if (fixed) {
    menu.setAttribute('data-fixed', '');
    menu.style.top = '0';
    menu.style.left = '0';
    menu.style.right = 'auto';
    menu.style.bottom = 'auto';
  }
  const anchor = trigger.getBoundingClientRect();
  const box = menu.getBoundingClientRect();
  const view = viewportSize();
  const below = view.height - anchor.bottom;
  const above = anchor.top;
  const up = placement === 'up' || (placement === 'auto' && box.height + MENU_GAP + MENU_EDGE > below && above > below);
  const end = align === 'end' || (align === 'auto' && anchor.left + box.width + MENU_EDGE > view.width && anchor.right - box.width >= 0);
  if (up) menu.setAttribute('data-placement', 'up');
  const room = (up ? above : below) - MENU_GAP - MENU_EDGE;
  if (room > 0) menu.style.setProperty('--cxk-room', `${room}px`);
  if (end) menu.setAttribute('data-align', 'end');
  if (!fixed) return;
  const natural = end ? anchor.right - box.width : anchor.left;
  const left = Math.max(MENU_EDGE, Math.min(natural, view.width - box.width - MENU_EDGE));
  const clamped = left !== natural;
  menu.style.top = up ? 'auto' : `${anchor.bottom + MENU_GAP}px`;
  menu.style.bottom = up ? `${view.height - anchor.top + MENU_GAP}px` : 'auto';
  menu.style.left = end && !clamped ? 'auto' : `${left}px`;
  menu.style.right = end && !clamped ? `${view.width - anchor.right}px` : 'auto';
}

function armMenu(root: HTMLElement, close: () => void, unlock: (() => void) | null): () => void {
  const scope = outsideScope(root);
  const onOutside = (event: Event): void => {
    if (!event.composedPath().includes(root)) close();
  };
  const onScroll = (event: Event): void => {
    const path = event.composedPath();
    const inside = path.some((node) => node instanceof HTMLElement && node.getAttribute('role') === 'menu' && root.contains(node));
    if (!inside) close();
  };
  scope.addEventListener('click', onOutside, true);
  let frame = 0;
  if (unlock) {
    frame = window.requestAnimationFrame(() => {
      scope.addEventListener('scroll', onScroll, true);
      window.addEventListener('scroll', onScroll, true);
    });
  }
  return () => {
    window.cancelAnimationFrame(frame);
    scope.removeEventListener('click', onOutside, true);
    scope.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('scroll', onScroll, true);
    unlock?.();
  };
}

let reasonCounter = 0;

function reasonLine(reason: string, owner: HTMLElement): HTMLElement {
  reasonCounter += 1;
  const line = el('span', { class: 'cxk-menu-reason', id: `cxk-reason-${reasonCounter}`, text: reason });
  owner.setAttribute('aria-describedby', line.id);
  return line;
}

function siblingsOf(menu: HTMLElement, role: string): HTMLElement[] {
  return Array.from(menu.children).filter((child): child is HTMLElement => child instanceof HTMLElement && child.getAttribute('role') === role);
}

export function pillMenu(options: PillMenuOptions): PillMenu {
  const menuId = `${options.id}-menu`;
  let current = options.value;
  let list = options.options;
  let sheet: SheetHandle | null = null;
  let menuOpen = false;
  let detach: (() => void) | null = null;

  const nameNode = el('span', { class: 'cxk-pill-name', text: options.name });
  const valueNode = el('span', { class: 'cxk-pill-value' });
  const trigger = el('button', { id: options.id, class: 'cxk-pill-button' }, [nameNode, valueNode]);
  trigger.setAttribute('type', 'button');
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', menuId);
  const menu = el('div', { id: menuId, class: 'cxk-menu cxk-pill-menu' });
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', options.name);
  menu.hidden = true;
  const root = el('div', { class: 'cxk-pill' }, [trigger, menu]);

  const itemNodes = (): HTMLElement[] => siblingsOf(menu, 'menuitemradio');
  const roving = rovingList({ container: menu, items: itemNodes, keyOf: (item) => item.dataset.value ?? '' });

  const labelOf = (): string => list.find((option) => option.value === current)?.label ?? current;

  const paintTrigger = (): void => {
    valueNode.textContent = labelOf();
  };

  const select = (value: string): void => {
    const option = list.find((candidate) => candidate.value === value);
    if (!option || option.disabled) return;
    const changed = value !== current;
    current = value;
    paintTrigger();
    renderItems();
    if (changed) options.onSelect(value);
  };

  const close = (closeOptions: { restoreFocus: boolean } = { restoreFocus: false }): void => {
    if (sheet) {
      const handle = sheet;
      sheet = null;
      trigger.setAttribute('aria-expanded', 'false');
      handle.close();
      return;
    }
    if (!menuOpen) return;
    menuOpen = false;
    menu.hidden = true;
    menu.removeAttribute('data-cx-layer');
    trigger.setAttribute('aria-expanded', 'false');
    detach?.();
    detach = null;
    if (closeOptions.restoreFocus) trigger.focus();
  };

  const choose = (value: string, viaSpace: boolean): void => {
    const option = list.find((candidate) => candidate.value === value);
    if (!option || option.disabled) return;
    close({ restoreFocus: true });
    if (viaSpace) swallowSpaceKeyup(trigger);
    select(value);
  };

  function renderItems(): void {
    menu.replaceChildren();
    for (const option of list) {
      const item = buttonNode('cxk-menu-item', 'menuitemradio');
      item.dataset.value = option.value;
      item.id = `${options.id}-opt-${option.value}`;
      item.setAttribute('aria-checked', String(option.value === current));
      item.append(el('span', { class: 'cxk-menu-mark', 'aria-hidden': 'true', text: option.value === current ? '●' : '' }), el('span', { class: 'cxk-menu-label', text: option.label }));
      if (option.hint) item.append(el('span', { class: 'cxk-menu-hint', text: option.hint }));
      if (option.disabled) {
        item.setAttribute('aria-disabled', 'true');
        item.append(reasonLine(option.disabled, item));
      }
      item.addEventListener('click', () => choose(option.value, false));
      menu.append(item);
    }
    roving.sync();
  }

  const openMenu = (): void => {
    menuOpen = true;
    const unlock = lockWrap(trigger);
    menu.hidden = false;
    menu.setAttribute('data-cx-layer', '');
    placeMenu(trigger, menu, options.placement ?? 'auto', options.align ?? 'auto', unlock !== null);
    trigger.setAttribute('aria-expanded', 'true');
    roving.sync();
    const items = itemNodes();
    const target = items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0];
    if (target) roving.focusItem(target);
    detach = armMenu(root, () => close(), unlock);
  };

  const openSheetVariant = (): void => {
    const body = el('div', { class: 'cxk-sheet-options' });
    for (const option of list) {
      const row = button({ label: option.label, variant: 'secondary', pressed: option.value === current });
      row.classList.add('cxk-sheet-option');
      if (option.hint) row.append(el('span', { class: 'cxk-menu-hint', text: option.hint }));
      if (option.disabled) {
        row.setAttribute('aria-disabled', 'true');
        row.append(reasonLine(option.disabled, row));
      }
      row.addEventListener('click', () => {
        if (option.disabled) return;
        close();
        select(option.value);
      });
      body.append(row);
    }
    trigger.setAttribute('aria-expanded', 'true');
    sheet = openSheet({
      title: options.name,
      body: [body],
      variant: 'bottom',
      opener: trigger,
      id: `${options.id}-sheet`,
      onClose: () => {
        sheet = null;
        trigger.setAttribute('aria-expanded', 'false');
      }
    });
  };

  const open = (): void => {
    if (menuOpen || sheet) return;
    if (isNarrow()) openSheetVariant();
    else openMenu();
  };

  trigger.addEventListener('click', () => {
    if (menuOpen || sheet) close({ restoreFocus: true });
    else open();
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    open();
  });

  menu.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close({ restoreFocus: true });
      return;
    }
    if (event.key === 'Tab') {
      trigger.focus();
      close();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (!(target instanceof HTMLElement) || target.getAttribute('role') !== 'menuitemradio') return;
      event.preventDefault();
      choose(target.dataset.value ?? '', event.key === ' ');
    }
  });

  paintTrigger();
  renderItems();

  return {
    root,
    button: trigger,
    value: () => current,
    setValue: (value) => {
      current = value;
      paintTrigger();
      renderItems();
    },
    setOptions: (next) => {
      list = next;
      paintTrigger();
      renderItems();
    },
    open,
    close: () => close(),
    isOpen: () => menuOpen || sheet !== null
  };
}

export function actionMenu(options: ActionMenuOptions): ActionMenu {
  const menuId = `${options.id}-menu`;
  const variant: ButtonVariant = options.variant ?? 'ghost';
  const size: ButtonSize = options.size ?? 'default';
  let sheet: SheetHandle | null = null;
  let menuOpen = false;
  let detach: (() => void) | null = null;

  const trigger = button({ label: options.label, variant, size, id: options.id, ariaLabel: options.ariaLabel });
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', menuId);
  const menu = el('div', { id: menuId, class: 'cxk-menu cxk-action-menu' });
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', options.ariaLabel ?? options.label);
  menu.hidden = true;
  const root = el('div', { class: 'cxk-action' }, [trigger, menu]);

  const close = (closeOptions: { restoreFocus: boolean } = { restoreFocus: false }): void => {
    if (sheet) {
      const handle = sheet;
      sheet = null;
      trigger.setAttribute('aria-expanded', 'false');
      handle.close();
      return;
    }
    if (!menuOpen) return;
    menuOpen = false;
    menu.hidden = true;
    menu.removeAttribute('data-cx-layer');
    menu.replaceChildren();
    trigger.setAttribute('aria-expanded', 'false');
    detach?.();
    detach = null;
    if (closeOptions.restoreFocus) trigger.focus();
  };

  const activate = (item: ActionItem, viaSpace: boolean): void => {
    if (item.disabled) return;
    close({ restoreFocus: true });
    if (viaSpace) swallowSpaceKeyup(trigger);
    item.run?.();
  };

  const openSubmenu = (parent: HTMLElement, submenu: HTMLElement, focusFirst: boolean): void => {
    submenu.hidden = false;
    parent.setAttribute('aria-expanded', 'true');
    setChevron(parent, CHEVRON_OPEN);
    if (focusFirst) siblingsOf(submenu, 'menuitem')[0]?.focus();
  };

  const closeSubmenu = (parent: HTMLElement, submenu: HTMLElement, focusParent: boolean): void => {
    submenu.hidden = true;
    parent.setAttribute('aria-expanded', 'false');
    setChevron(parent, CHEVRON_CLOSED);
    if (focusParent) parent.focus();
  };

  const buildItem = (item: ActionItem, container: HTMLElement): void => {
    const node = buttonNode(item.danger ? 'cxk-menu-item cxk-menu-danger' : 'cxk-menu-item', 'menuitem');
    node.id = `${options.id}-item-${item.id}`;
    node.dataset.item = item.id;
    node.append(el('span', { class: 'cxk-menu-label', text: item.label }));
    if (item.tag) node.append(tag(item.tag, ''));
    if (item.hint) {
      node.append(el('span', { class: 'cxk-keycap', 'aria-hidden': 'true', text: item.hint }));
      node.setAttribute('aria-keyshortcuts', keyShortcut(item.hint));
    }
    if (item.disabled) {
      node.setAttribute('aria-disabled', 'true');
      node.append(reasonLine(item.disabled, node));
    }
    container.append(node);
    if (!item.items) {
      node.addEventListener('click', () => activate(item, false));
      return;
    }
    node.append(el('span', { class: 'cxk-menu-chevron', 'aria-hidden': 'true', text: CHEVRON_CLOSED }));
    node.setAttribute('aria-haspopup', 'menu');
    node.setAttribute('aria-expanded', 'false');
    const submenu = el('div', { class: 'cxk-submenu' });
    submenu.setAttribute('role', 'menu');
    submenu.setAttribute('aria-label', item.label);
    submenu.hidden = true;
    for (const child of item.items) buildItem(child, submenu);
    container.append(submenu);
    node.addEventListener('click', () => {
      if (item.disabled) return;
      if (submenu.hidden) openSubmenu(node, submenu, true);
      else closeSubmenu(node, submenu, true);
    });
    node.dataset.submenu = 'true';
  };

  const openMenu = (items: ActionItem[]): void => {
    menu.replaceChildren();
    for (const item of items) buildItem(item, menu);
    menuOpen = true;
    const unlock = lockWrap(trigger);
    menu.hidden = false;
    menu.setAttribute('data-cx-layer', '');
    placeMenu(trigger, menu, options.placement ?? 'auto', options.align ?? 'auto', unlock !== null);
    trigger.setAttribute('aria-expanded', 'true');
    siblingsOf(menu, 'menuitem')[0]?.focus();
    detach = armMenu(root, () => close(), unlock);
  };

  const appendSheetItems = (body: HTMLElement, items: ActionItem[]): void => {
    items.forEach((item, index) => {
      if (item.items) {
        body.append(el('p', { class: 'cxk-sheet-group', text: item.label }));
        appendSheetItems(body, item.items);
        if (index < items.length - 1) body.append(el('div', { class: 'cxk-sheet-group-end', role: 'separator' }));
        return;
      }
      const row = button({ label: item.label, variant: item.danger ? 'danger' : 'secondary' });
      row.classList.add('cxk-sheet-option');
      if (item.tag) row.append(tag(item.tag, ''));
      if (item.disabled) {
        row.setAttribute('aria-disabled', 'true');
        row.append(reasonLine(item.disabled, row));
      }
      row.addEventListener('click', () => {
        if (item.disabled) return;
        close();
        item.run?.();
      });
      body.append(row);
    });
  };

  const openSheetVariant = (items: ActionItem[]): void => {
    const body = el('div', { class: 'cxk-sheet-options' });
    appendSheetItems(body, items);
    trigger.setAttribute('aria-expanded', 'true');
    sheet = openSheet({
      title: options.ariaLabel ?? options.label,
      body: [body],
      variant: 'bottom',
      opener: trigger,
      id: `${options.id}-sheet`,
      onClose: () => {
        sheet = null;
        trigger.setAttribute('aria-expanded', 'false');
      }
    });
  };

  const open = (): void => {
    if (menuOpen || sheet) return;
    const items = options.items();
    if (items.length === 0) return;
    if (isNarrow()) openSheetVariant(items);
    else openMenu(items);
  };

  trigger.addEventListener('click', () => {
    if (menuOpen || sheet) close({ restoreFocus: true });
    else open();
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    open();
  });

  const menuOf = (node: Element): HTMLElement => (node.closest('[role="menu"]') as HTMLElement | null) ?? menu;

  menu.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const owner = menuOf(target);
    const inSubmenu = owner !== menu;
    const items = siblingsOf(owner, 'menuitem');
    const index = items.indexOf(target);
    const focusAt = (next: number): void => {
      event.preventDefault();
      items[Math.min(items.length - 1, Math.max(0, next))]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        focusAt(index + 1);
        return;
      case 'ArrowUp':
        focusAt(index - 1);
        return;
      case 'Home':
        focusAt(0);
        return;
      case 'End':
        focusAt(items.length - 1);
        return;
      case 'ArrowRight': {
        const submenu = target.nextElementSibling;
        if (target.dataset.submenu === 'true' && submenu instanceof HTMLElement && target.getAttribute('aria-disabled') !== 'true') {
          event.preventDefault();
          openSubmenu(target, submenu, true);
        }
        return;
      }
      case 'ArrowLeft': {
        if (!inSubmenu) return;
        event.preventDefault();
        const parent = owner.previousElementSibling;
        if (parent instanceof HTMLElement) closeSubmenu(parent, owner, true);
        return;
      }
      case 'Escape': {
        event.preventDefault();
        event.stopPropagation();
        const parent = owner.previousElementSibling;
        if (inSubmenu && parent instanceof HTMLElement) closeSubmenu(parent, owner, true);
        else close({ restoreFocus: true });
        return;
      }
      case 'Tab':
        trigger.focus();
        close();
        return;
      case 'Enter':
      case ' ': {
        if (target.getAttribute('role') !== 'menuitem') return;
        event.preventDefault();
        if (target.dataset.submenu === 'true') {
          const submenu = target.nextElementSibling;
          if (submenu instanceof HTMLElement && target.getAttribute('aria-disabled') !== 'true') openSubmenu(target, submenu, true);
          return;
        }
        target.click();
        if (event.key === ' ' && target.getAttribute('aria-disabled') !== 'true' && focusedWithin(trigger) === trigger) swallowSpaceKeyup(trigger);
        return;
      }
      default:
    }
  });

  return {
    root,
    button: trigger,
    open,
    close: () => close(),
    isOpen: () => menuOpen || sheet !== null
  };
}
