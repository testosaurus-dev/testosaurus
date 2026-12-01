// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MenuControl } from './console-menus';

type MenusModule = typeof import('./console-menus');

let menus: MenusModule;
let host: ShadowRoot;
let controller: AbortController;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  menus = await import('./console-menus');
  host = (await import('./state')).shadow;
});

beforeEach(() => {
  controller = new AbortController();
  host.replaceChildren();
});

afterEach(() => {
  controller.abort();
});

function buildAccount(): { menu: MenuControl; wrap: HTMLElement; popover: HTMLElement; trigger: HTMLButtonElement } {
  const wrap = document.createElement('div');
  const trigger = document.createElement('button');
  const popover = document.createElement('div');
  popover.hidden = true;
  wrap.append(trigger, popover);
  host.append(wrap);
  const menu = menus.createAccountMenu({
    root: host,
    signal: controller.signal,
    trigger,
    popover,
    wrap,
    email: 'you@example.com',
    isOperator: () => false,
    referralsEnabled: () => false,
    securityHref: () => '/dashboard/?view=settings&section=security',
    beforeOpen: () => undefined,
    onShortcuts: () => undefined,
    onBeta: () => undefined,
    onOffers: () => undefined,
    onReferrals: () => undefined,
    onLogout: () => undefined
  });
  return { menu, wrap, popover, trigger };
}

function focusOut(target: Element, relatedTarget: Element | null): void {
  target.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget }));
}

describe('account menu', () => {
  it('closes when focus leaves the wrapper', () => {
    const { menu, wrap, popover } = buildAccount();
    menu.open();
    const outside = document.createElement('button');
    host.append(outside);
    focusOut(popover.querySelector('#account-logout')!, outside);
    expect(popover.hidden).toBe(true);
    expect(wrap.contains(outside)).toBe(false);
  });

  it('stops listening for focus changes when the signal aborts', () => {
    const { menu, popover } = buildAccount();
    menu.open();
    controller.abort();
    const outside = document.createElement('button');
    host.append(outside);
    focusOut(popover.querySelector('#account-logout')!, outside);
    expect(popover.hidden).toBe(false);
  });

  it('sets the docs arrow inside the label so it stays next to the word', () => {
    const { menu, popover } = buildAccount();
    menu.open();
    const docs = popover.querySelector<HTMLAnchorElement>('a[href="/docs/"]')!;
    const label = docs.firstElementChild as HTMLElement;
    expect(label.textContent).toBe('docs ↗');
    expect(docs.querySelector('.sr-only')!.parentElement).toBe(docs);
    expect(docs.children).toHaveLength(2);
  });
});
