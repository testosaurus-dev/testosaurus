import { TOP_VIEWS, consoleHref, skipLinkLabel, topViewOf } from './console-routes';
import type { ConsoleLocation, TopView } from './console-routes';
import { el } from './dom';
import { brandMark, tabs } from './ui';

export interface ChromeState {
  location: ConsoleLocation;
  href: string;
  appName: string | null;
  openCount: number | null;
}

export interface TopbarParts {
  email: string;
  search: HTMLButtonElement;
  statusButton: HTMLButtonElement;
}

export interface Topbar {
  skip: HTMLAnchorElement;
  header: HTMLElement;
  tabbar: HTMLElement;
  switcher: HTMLElement;
  switcherButton: HTMLButtonElement;
  switcherMenu: HTMLElement;
  mobileSearch: HTMLButtonElement;
  account: HTMLElement;
  accountTrigger: HTMLButtonElement;
  accountMenu: HTMLElement;
  update(state: ChromeState): void;
}

const ICON_SEARCH = `<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>`;

export function appSlug(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}

function viewTabs(className: string, bar: boolean): HTMLElement {
  const nav = tabs({
    kind: 'links',
    label: 'This app',
    items: TOP_VIEWS.map((spec) => ({ id: spec.page, label: spec.label, href: '#' })),
    current: '',
    bar
  });
  nav.classList.add(className);
  for (const link of Array.from(nav.querySelectorAll('a.ui-tab'))) link.setAttribute('data-cx-nav', '');
  return nav;
}

function setInboxCount(link: HTMLElement, count: number | null): void {
  const existing = link.querySelector('.ui-tab-count');
  if (count === null) {
    existing?.remove();
    link.removeAttribute('aria-label');
    return;
  }
  if (existing) existing.textContent = String(count);
  else link.append(el('span', { class: 'ui-tab-count', text: String(count) }));
  link.setAttribute('aria-label', `inbox, ${count} open`);
}

function syncTabs(nav: HTMLElement, state: ChromeState, current: TopView | null): void {
  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a.ui-tab'));
  TOP_VIEWS.forEach((spec, index) => {
    const link = links[index];
    link.setAttribute('href', spec.page === 'settings' ? consoleHref({ page: 'settings', section: null }, state.href) : consoleHref({ page: spec.page }, state.href));
    if (spec.page === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    if (spec.page === 'inbox') setInboxCount(link, state.openCount);
  });
}

function wordmarkLink(): HTMLAnchorElement {
  const short = el('span', { class: 'cx-mark-t wordmark', 'aria-hidden': 'true', text: 't' });
  short.append(el('span', { class: 'wordmark-dot', text: '.' }));
  const link = el('a', { class: 'cx-wordmark', 'data-cx-nav': '', 'aria-label': 'Testosaurus, go to inbox', href: '#' }, [brandMark(17), short]);
  return link;
}

function docsLink(): HTMLAnchorElement {
  const link = el('a', { class: 'cx-docs', href: '/docs/' });
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  link.append('docs', el('span', { 'aria-hidden': 'true', text: '\u00a0↗' }), el('span', { class: 'sr-only', text: ' (opens in a new tab)' }));
  return link;
}

export function buildTopbar(parts: TopbarParts): Topbar {
  const skip = el('a', { class: 'cx-skip', href: '#view', text: 'Skip to issues' });
  const wordmark = wordmarkLink();
  const initial = el('span', { class: 'cx-app-initial', 'aria-hidden': 'true' });
  const slug = el('span', { class: 'cx-app-slug', text: 'select app' });
  const switcherButton = el('button', {
    id: 'project-picker',
    class: 'cx-switcher-button',
    type: 'button',
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': 'project-picker-menu',
    'aria-label': 'App: none. Switch app'
  }, [initial, slug, el('span', { class: 'cx-chev', 'aria-hidden': 'true', text: '▾' })]);
  const switcherMenu = el('div', { id: 'project-picker-menu', class: 'cx-menu', hidden: true, 'aria-label': 'Apps' });
  switcherMenu.setAttribute('role', 'menu');
  const switcher = el('div', { class: 'cx-switcher' }, [switcherButton, switcherMenu]);

  const views = viewTabs('cx-views', true);
  const tabbar = viewTabs('cx-tabbar', false);

  const mobileSearch = el('button', {
    id: 'mobile-search',
    class: 'cx-icon-button',
    type: 'button',
    'aria-label': 'Search and commands',
    'aria-haspopup': 'dialog',
    innerHTML: ICON_SEARCH
  });
  const accountTrigger = el('button', {
    id: 'account-trigger',
    class: 'cx-account-button',
    type: 'button',
    'aria-label': `Account menu, ${parts.email}`,
    'aria-expanded': 'false',
    'aria-controls': 'account-menu',
    text: (parts.email.charAt(0) || '?').toUpperCase()
  });
  const accountMenu = el('div', { id: 'account-menu', class: 'cx-popover', hidden: true, 'aria-label': 'Account' });
  accountMenu.setAttribute('role', 'group');
  const account = el('div', { class: 'cx-account' }, [accountTrigger, accountMenu]);

  const right = el('div', { class: 'cx-topbar-right' }, [docsLink(), parts.statusButton, mobileSearch, account]);
  const header = el('header', { class: 'cx-topbar' }, [
    wordmark,
    el('span', { class: 'cx-sep', 'aria-hidden': 'true', text: '/' }),
    switcher,
    views,
    parts.search,
    right
  ]);

  return {
    skip,
    header,
    tabbar,
    switcher,
    switcherButton,
    switcherMenu,
    mobileSearch,
    account,
    accountTrigger,
    accountMenu,
    update(state) {
      const current = topViewOf(state.location);
      syncTabs(views, state, current);
      syncTabs(tabbar, state, current);
      wordmark.setAttribute('href', consoleHref({ page: 'inbox' }, state.href));
      skip.textContent = skipLinkLabel(state.location);
      const name = state.appName;
      slug.textContent = name ? appSlug(name) : 'select app';
      initial.textContent = name ? name.charAt(0).toUpperCase() : '';
      initial.hidden = !name;
      switcherButton.setAttribute('aria-label', `App: ${name ?? 'none'}. Switch app`);
      if (name) switcherButton.setAttribute('title', name);
      else switcherButton.removeAttribute('title');
    }
  };
}
