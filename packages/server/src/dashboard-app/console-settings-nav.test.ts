// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';
import type { SettingsNavState } from './console-settings-nav';

type NavModule = typeof import('./console-settings-nav');

let nav: NavModule;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  nav = await import('./console-settings-nav');
});

function state(appName: string | null): SettingsNavState {
  return { location: { page: 'settings', section: 'billing', project: null, id: null, rawView: null }, href: 'https://example.com/dashboard/?ui=console&view=settings', appName, narrow: false };
}

const appEyebrow = (element: HTMLElement): HTMLElement => element.querySelector<HTMLElement>('#cx-subnav-app')!;

describe('settings sub-nav eyebrow', () => {
  it('names the app in the first group and carries the full text in a title', () => {
    const settingsNav = nav.createSettingsNav();
    settingsNav.update(state('Pocket Recipes Companion Web'));
    expect(appEyebrow(settingsNav.element).textContent).toBe('this app · Pocket Recipes Companion Web');
    expect(appEyebrow(settingsNav.element).getAttribute('title')).toBe('this app · Pocket Recipes Companion Web');
  });

  it('has no title without an app name and drops it when the app goes away', () => {
    const settingsNav = nav.createSettingsNav();
    settingsNav.update(state('Demo'));
    settingsNav.update(state(null));
    expect(appEyebrow(settingsNav.element).textContent).toBe('this app');
    expect(appEyebrow(settingsNav.element).hasAttribute('title')).toBe(false);
    expect(settingsNav.element.querySelector('#cx-subnav-account')!.hasAttribute('title')).toBe(false);
  });
});
