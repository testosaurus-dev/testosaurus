import { appSlug } from './console-topbar';
import { listen } from './console-dom';
import { applyMotion, readMotion, saveMotion } from './console-motion';
import type { MotionPreference } from './console-motion';
import { el } from './dom';
import { rovingList } from './roving-list';
import { readAppearance, setAppearance } from './theme';
import type { Appearance } from './theme';
import { kbd, segmented } from './ui';
import type { Project } from './api';

export interface MenuControl {
  open(opener?: HTMLElement | null): void;
  close(options?: { restoreFocus?: boolean }): void;
  isOpen(): boolean;
}

export interface AppSwitcherOptions {
  root: ShadowRoot;
  signal: AbortSignal;
  button: HTMLButtonElement;
  menu: HTMLElement;
  wrap: HTMLElement;
  apps: () => Project[];
  activeId: () => string | null;
  isMember: () => boolean;
  appLimit: () => number | null;
  openCount: (projectId: string) => Promise<number>;
  plansHref: () => string;
  beforeOpen: () => void;
  onSwitch: (id: string) => void;
  onCreate: () => void;
  onManage: () => void;
}

export interface AccountMenuOptions {
  root: ShadowRoot;
  signal: AbortSignal;
  trigger: HTMLButtonElement;
  popover: HTMLElement;
  wrap: HTMLElement;
  email: string;
  isOperator: () => boolean;
  referralsEnabled: () => boolean;
  securityHref: () => string;
  beforeOpen: () => void;
  onShortcuts: () => void;
  onBeta: () => void;
  onOffers: () => void;
  onReferrals: () => void;
  onLogout: () => void;
  reportProblem?: { available: () => boolean; open: () => void };
}

const COUNT_TTL_MS = 30_000;
const FOCUSABLE = 'a[href], button:not([disabled])';

function menuItem(id: string, tag: 'button' | 'a' = 'button'): HTMLElement {
  const item = el(tag, { id, class: 'cx-menu-item' });
  if (tag === 'button') item.setAttribute('type', 'button');
  item.setAttribute('role', 'menuitem');
  return item;
}

function planHint(limit: number): string {
  return limit === 1 ? 'Free includes one app' : `Your plan includes ${limit} apps`;
}

function outsideClick(root: ShadowRoot, signal: AbortSignal, inside: ReadonlyArray<HTMLElement>, onOutside: () => void): void {
  listen<MouseEvent>(root, 'click', (event) => {
    const path = event.composedPath();
    if (!inside.some((node) => path.includes(node))) onOutside();
  }, signal, true);
}

export function createAppSwitcher(options: AppSwitcherOptions): MenuControl {
  const { button, menu } = options;
  const counts = new Map<string, { value: number; at: number }>();
  const items = (): HTMLElement[] => Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const list = rovingList({ container: menu, items, letterKeys: () => false, keyOf: (item) => item.id, signal: options.signal });

  let opener: HTMLElement | null = null;

  const isOpen = (): boolean => !menu.hidden;

  const close = (closeOptions: { restoreFocus?: boolean } = {}): void => {
    if (!isOpen()) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    const restore = opener?.isConnected ? opener : button;
    opener = null;
    if (closeOptions.restoreFocus) restore.focus();
  };

  const fill = (projectId: string, value: number): void => {
    const slot = Array.from(menu.querySelectorAll<HTMLElement>('.cx-app-count')).find((node) => node.dataset.app === projectId);
    if (slot) slot.textContent = `· ${value} open`;
  };

  const loadCounts = (): void => {
    for (const app of options.apps()) {
      const cached = counts.get(app.id);
      if (cached && Date.now() - cached.at < COUNT_TTL_MS) {
        fill(app.id, cached.value);
        continue;
      }
      options.openCount(app.id).then((value) => {
        counts.set(app.id, { value, at: Date.now() });
        fill(app.id, value);
      }, () => undefined);
    }
  };

  const render = (): void => {
    const children: HTMLElement[] = [];
    for (const app of options.apps()) {
      const item = menuItem(`picker-app-${app.id}`);
      item.setAttribute('title', app.name);
      item.append(el('span', { class: 'cx-app-name', text: appSlug(app.name) }), el('span', { class: 'cx-app-count', 'data-app': app.id }));
      if (app.id === options.activeId()) item.setAttribute('aria-current', 'true');
      item.addEventListener('click', () => {
        close();
        options.onSwitch(app.id);
      });
      children.push(item);
    }
    const separator = el('div', { class: 'cx-menu-separator' });
    separator.setAttribute('role', 'separator');
    children.push(separator);
    if (!options.isMember()) {
      const create = menuItem('picker-new-project');
      create.textContent = '+ new app';
      const limit = options.appLimit();
      const atLimit = limit !== null && options.apps().length >= limit;
      if (atLimit) {
        create.setAttribute('aria-disabled', 'true');
        create.setAttribute('aria-describedby', 'picker-limit-hint');
      }
      create.addEventListener('click', () => {
        if (create.getAttribute('aria-disabled') === 'true') return;
        options.onCreate();
      });
      children.push(create);
      if (atLimit) {
        const hint = el('p', { id: 'picker-limit-hint', class: 'cx-menu-hint', text: planHint(limit) });
        hint.setAttribute('role', 'none');
        children.push(hint);
        const plans = menuItem('picker-see-plans', 'a');
        plans.textContent = 'see plans';
        plans.setAttribute('href', options.plansHref());
        plans.setAttribute('data-cx-nav', '');
        children.push(plans);
      }
    }
    const manage = menuItem('picker-manage');
    manage.textContent = 'manage apps…';
    manage.addEventListener('click', () => {
      close();
      options.onManage();
    });
    children.push(manage);
    menu.replaceChildren(...children);
    list.sync();
  };

  const open = (from?: HTMLElement | null): void => {
    options.beforeOpen();
    render();
    opener = from ?? null;
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    const all = items();
    const target = all.find((item) => item.getAttribute('aria-current') === 'true') ?? all[0];
    if (target) list.focusItem(target);
    loadCounts();
  };

  button.addEventListener('click', () => (isOpen() ? close() : open()));
  button.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (isOpen()) {
      const all = items();
      const target = all.find((item) => item.getAttribute('aria-current') === 'true') ?? all[0];
      if (target) list.focusItem(target);
    } else open();
  });
  options.wrap.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      close({ restoreFocus: true });
    } else if (event.key === 'Tab' && isOpen() && menu.contains(options.root.activeElement)) close();
  });
  outsideClick(options.root, options.signal, [menu, button], () => close());

  return { open, close, isOpen };
}

export function createAccountMenu(options: AccountMenuOptions): MenuControl {
  const { trigger, popover, root } = options;
  const isOpen = (): boolean => !popover.hidden;

  const close = (closeOptions: { restoreFocus?: boolean } = {}): void => {
    if (!isOpen()) return;
    popover.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (closeOptions.restoreFocus) trigger.focus();
  };

  const row = (label: string, control: HTMLElement): HTMLElement => el('div', { class: 'cx-popover-row' }, [el('span', { class: 'cx-popover-label', text: label }), control]);

  const link = (id: string | null, label: string, onClick: () => void): HTMLButtonElement => {
    const node = el('button', { class: 'cx-popover-link', type: 'button', text: label });
    if (id) node.id = id;
    node.addEventListener('click', () => {
      close();
      onClick();
    });
    return node;
  };

  const render = (): void => {
    const security = el('a', { id: 'account-security', class: 'cx-popover-link', 'data-cx-nav': '', href: options.securityHref(), text: 'account & security' });
    const appearance = segmented({
      label: 'appearance',
      options: [{ value: 'system', label: 'system' }, { value: 'light', label: 'light' }, { value: 'dark', label: 'dark' }],
      value: readAppearance(),
      onChange: (value) => setAppearance(root.host, value as Appearance)
    });
    const motion = segmented({
      label: 'motion',
      options: [{ value: 'system', label: 'system' }, { value: 'reduced', label: 'reduced' }],
      value: readMotion(),
      onChange: (value) => {
        saveMotion(value as MotionPreference);
        applyMotion(root.host, value as MotionPreference);
      }
    });
    const shortcuts = link('account-shortcuts', 'keyboard shortcuts', options.onShortcuts);
    shortcuts.classList.add('cx-fine-only');
    shortcuts.append(kbd('?'));
    const docs = el('a', { class: 'cx-popover-link', href: '/docs/' });
    docs.setAttribute('target', '_blank');
    docs.setAttribute('rel', 'noopener noreferrer');
    const docsLabel = el('span', { text: 'docs' });
    docsLabel.append(el('span', { 'aria-hidden': 'true', text: '\u00a0↗' }));
    docs.append(docsLabel, el('span', { class: 'sr-only', text: ' (opens in a new tab)' }));
    const children: HTMLElement[] = [
      el('p', { class: 'cx-signed-in', text: `signed in as ${options.email}` }),
      security,
      row('appearance', appearance.root),
      row('motion', motion.root),
      shortcuts,
      docs
    ];
    if (options.reportProblem?.available()) children.push(link('account-report-problem', 'report a problem', () => options.reportProblem?.open()));
    if (options.isOperator()) children.push(link(null, 'operator: beta invitations', options.onBeta), link(null, 'operator: offers', options.onOffers));
    if (options.referralsEnabled()) children.push(link(null, 'invite friends', options.onReferrals));
    children.push(el('hr', { class: 'cx-popover-divider' }), link('account-logout', 'log out', options.onLogout));
    popover.replaceChildren(...children);
  };

  const focusables = (): HTMLElement[] => {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    return Array.from(popover.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => !(coarse && node.classList.contains('cx-fine-only')));
  };

  const open = (): void => {
    options.beforeOpen();
    render();
    popover.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    popover.querySelector<HTMLElement>('a[href]')?.focus();
  };

  trigger.addEventListener('click', () => (isOpen() ? close() : open()));
  trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (isOpen()) popover.querySelector<HTMLElement>('a[href]')?.focus();
    else open();
  });
  popover.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const all = focusables();
    const index = all.indexOf(root.activeElement as HTMLElement);
    if (index < 0 || all.length === 0) return;
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? (index + 1) % all.length : (index + all.length - 1) % all.length;
    all[next].focus();
  });
  options.wrap.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    close({ restoreFocus: true });
  });
  listen<FocusEvent>(options.wrap, 'focusout', (event) => {
    const next = event.relatedTarget as Node | null;
    if (next && !options.wrap.contains(next)) close();
  }, options.signal);
  outsideClick(root, options.signal, [popover, trigger], () => close());

  return { open, close, isOpen };
}
