// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootConsole, createFixture, historyBack, narrowViewport, press, settle, shutdown, text } from './console-test-kit';
import type { Harness } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  narrowViewport(false);
  await shutdown();
});

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

function link(harness: Harness, section: string): HTMLAnchorElement {
  return harness.root.querySelector<HTMLAnchorElement>(`.cx-subnav a[data-section="${section}"]`)!;
}

const GROUPS: Array<{ id: string; eyebrow: string; labels: string[] }> = [
  { id: 'app', eyebrow: 'this app · Demo', labels: ['general', 'install & domains', 'widget', 'ai analysis', 'alerts', 'data'] },
  { id: 'account', eyebrow: 'account', labels: ['agent access', 'integrations', 'team', 'billing & usage'] },
  { id: 'you', eyebrow: 'you', labels: ['account & security'] }
];

const TITLES: Record<string, string> = {
  general: 'General · Demo · Testosaurus',
  install: 'Install & domains · Demo · Testosaurus',
  widget: 'Widget · Demo · Testosaurus',
  ai: 'AI analysis · Demo · Testosaurus',
  alerts: 'Alerts · Demo · Testosaurus',
  data: 'Data · Demo · Testosaurus',
  agent: 'Agent access · Testosaurus',
  integrations: 'Integrations · Testosaurus',
  team: 'Team · Testosaurus',
  billing: 'Billing & usage · Testosaurus',
  security: 'Account & security · Testosaurus'
};

describe('console shell: settings sub-navigation', () => {
  it('lists three groups in order, with the app name, and marks the open page for every section', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=general');
    const nav = harness.root.querySelector('nav.cx-subnav')!;
    expect(nav.getAttribute('aria-label')).toBe('Settings sections');
    expect(nav.closest('main#view')).not.toBeNull();
    const groups = Array.from(nav.querySelectorAll('.cx-subnav-group'));
    expect(groups.map((group) => group.querySelector('.ui-eyebrow')!.id)).toEqual(['cx-subnav-app', 'cx-subnav-account', 'cx-subnav-you']);
    groups.forEach((group, index) => {
      expect(text(group.querySelector('.ui-eyebrow'))).toBe(GROUPS[index].eyebrow);
      expect(group.querySelector('ul')!.getAttribute('aria-labelledby')).toBe(`cx-subnav-${GROUPS[index].id}`);
      expect(Array.from(group.querySelectorAll('li a')).map((node) => text(node))).toEqual(GROUPS[index].labels);
    });
    for (const section of Object.keys(TITLES)) {
      const anchor = link(harness, section);
      expect(anchor.hasAttribute('data-cx-nav')).toBe(true);
      const target = new URL(anchor.href).searchParams;
      expect(target.get('view')).toBe('settings');
      expect(target.get('section')).toBe(section);
      expect(target.get('project')).toBe('p1');
      expect(target.get('ui')).toBe('console');
    }
    for (const section of Object.keys(TITLES)) {
      link(harness, section).click();
      await settle();
      expect(params().get('section'), section).toBe(section);
      const current = Array.from(harness.root.querySelectorAll('.cx-subnav a[aria-current="page"]'));
      expect(current.map((node) => node.getAttribute('data-section')), section).toEqual([section]);
      expect(document.title, section).toBe(TITLES[section]);
      expect(harness.root.querySelector('header a.ui-tab[aria-current="page"] .ui-tab-label')!.textContent).toBe('settings');
    }
  });

  it('records every visited page as a recent target with the key of its palette entry', async () => {
    const harness = await bootConsole('?ui=console&view=insights');
    const recent = (): Array<Record<string, string>> => JSON.parse(localStorage.getItem('testosaurus.recent:u1') ?? '[]');
    expect(recent()[0]).toEqual({ kind: 'page', key: 'go:insights', label: 'insights', context: 'Demo' });
    harness.root.querySelector<HTMLAnchorElement>('header a.ui-tab[href*="view=settings"]')!.click();
    await settle();
    link(harness, 'billing').click();
    await settle();
    expect(recent()[0]).toEqual({ kind: 'page', key: 'go:settings:billing', label: 'billing & usage', context: 'account' });
    link(harness, 'install').click();
    await settle();
    expect(recent()[0]).toEqual({ kind: 'page', key: 'go:settings:install', label: 'install & domains', context: 'this app · Demo' });
    expect(recent().map((entry) => entry.key)).toEqual(['go:settings:install', 'go:settings:billing', 'go:settings:general', 'go:insights']);
  });

  it('treats the issue routing section and tab as integrations, in the address too', async () => {
    for (const search of ['?ui=console&view=settings&section=routing', '?ui=console&view=settings&tab=routing']) {
      const harness = await bootConsole(search);
      expect(link(harness, 'integrations').getAttribute('aria-current'), search).toBe('page');
      expect(text(harness.root.querySelector('.cx-screen h1')), search).toBe('›integrations');
      expect(document.title, search).toBe('Integrations · Testosaurus');
      expect(params().get('section'), search).toBe('integrations');
      expect(params().has('tab'), search).toBe(false);
      expect(window.history.length, search).toBe(harness.historyBefore);
    }
  });

  it('shows the general page and its section when the settings tab has no section on a wide screen', async () => {
    const harness = await bootConsole('?ui=console&view=settings');
    expect(link(harness, 'general').getAttribute('aria-current')).toBe('page');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›general');
    expect(document.title).toBe('General · Demo · Testosaurus');
  });

  it('leaves the app group without a name when there is no app', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=agent', createFixture({ projects: [] }));
    expect(text(harness.root.querySelector('#cx-subnav-app'))).toBe('this app');
    expect(document.title).toBe('Agent access · Testosaurus');
  });

  it('follows an app rename in the group label and the title', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=general');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›general');
    const { getProjectsCache } = await import('./state');
    getProjectsCache()[0].name = 'Renamed';
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="widget"]')!.click();
    await settle();
    expect(text(harness.root.querySelector('#cx-subnav-app'))).toBe('this app · Renamed');
    expect(document.title).toBe('Widget · Renamed · Testosaurus');
  });
});

describe('console shell: settings headings', () => {
  const focusedHeading = (harness: Harness): string => text(harness.root.activeElement);

  it('does not move focus on the first load of a section', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=alerts');
    await settle();
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›alerts');
    expect(harness.root.activeElement).toBeNull();
  });

  it.each([
    ['alerts', '›alerts'],
    ['agent', '›agent access'],
    ['team', '›team'],
    ['data', '›data']
  ])('focuses the %s heading after a move to that section', async (section, label) => {
    const harness = await bootConsole('?ui=console&view=settings&section=general');
    link(harness, section).click();
    await settle();
    await vi.waitFor(() => expect(focusedHeading(harness)).toBe(label));
    expect(harness.root.activeElement!.closest('.cx-screen')).not.toBeNull();
  });

  it('focuses the heading again when Back lands on a section', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=general');
    link(harness, 'alerts').click();
    await settle();
    link(harness, 'data').click();
    await settle();
    (harness.root.activeElement as HTMLElement | null)?.blur();
    await historyBack();
    expect(params().get('section')).toBe('alerts');
    await vi.waitFor(() => expect(focusedHeading(harness)).toBe('›alerts'));
    expect(link(harness, 'alerts').getAttribute('aria-current')).toBe('page');
  });
});

describe('console shell: account and security page', () => {
  it('shows the account and security screen under the you group', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=security');
    const screen = harness.root.querySelector('.cx-screen')!;
    expect(text(screen.querySelector('h1'))).toBe('›account & security');
    expect(text(screen.querySelector('.ui-page-scope'))).toBe('you · dev@example.com');
    expect(link(harness, 'security').getAttribute('aria-current')).toBe('page');
    expect(document.title).toBe('Account & security · Testosaurus');
  });

  it('reaches the page from the account menu', async () => {
    const harness = await bootConsole('?ui=console');
    harness.root.getElementById('account-trigger')!.click();
    harness.root.getElementById('account-security')!.click();
    await settle();
    expect(params().get('section')).toBe('security');
    expect(harness.root.getElementById('account-menu')!.hidden).toBe(true);
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›account & security');
    expect(harness.root.activeElement).toBe(harness.root.querySelector('.cx-screen h1'));
  });
});

describe('console shell: settings on a phone', () => {
  async function bootNarrow(search: string, fixture = createFixture()): Promise<Harness> {
    return bootConsole(search, fixture, { prepare: () => narrowViewport(true) });
  }

  it('shows the root list and mounts nothing at the settings page', async () => {
    const harness = await bootNarrow('?ui=console&view=settings');
    const frame = harness.root.querySelector('.cx-frame')!;
    expect(frame.classList.contains('cx-settings')).toBe(true);
    expect(frame.classList.contains('is-root')).toBe(true);
    expect(text(frame.querySelector('h1'))).toBe('›settings');
    expect(harness.root.querySelector('.cx-screen')).toBeNull();
    expect(harness.root.getElementById('settings-tab-general')).toBeNull();
    const links = Array.from(frame.querySelectorAll<HTMLAnchorElement>('.cx-subnav a'));
    expect(links).toHaveLength(11);
    expect(links.some((node) => node.hasAttribute('aria-current'))).toBe(false);
    expect(document.title).toBe('Settings · Testosaurus');
    expect(harness.root.querySelector('.cx-back')).toBeNull();
    expect(harness.fixture.requests.filter((request) => request.url.startsWith('/api/projects/'))).toHaveLength(0);
  });

  it('opens a section full screen with a way back to the list', async () => {
    const harness = await bootNarrow('?ui=console&view=settings');
    link(harness, 'billing').click();
    await settle();
    expect(params().get('section')).toBe('billing');
    const back = harness.root.querySelector<HTMLAnchorElement>('a.cx-back')!;
    expect(text(back)).toBe('← settings');
    expect(back.hasAttribute('data-cx-nav')).toBe(true);
    const target = new URL(back.href).searchParams;
    expect(target.get('view')).toBe('settings');
    expect(target.has('section')).toBe(false);
    expect(harness.root.querySelector('.cx-screen')).not.toBeNull();
    back.click();
    await settle();
    expect(params().has('section')).toBe(false);
    expect(harness.root.querySelector('.cx-frame')!.classList.contains('is-root')).toBe(true);
    expect(harness.root.activeElement).toBe(harness.root.querySelector('.cx-frame h1'));
  });

  it('shows the back link on a section reached directly', async () => {
    const harness = await bootNarrow('?ui=console&view=settings&section=security');
    expect(text(harness.root.querySelector('a.cx-back'))).toBe('← settings');
    press(window, 'g');
    press(window, 's');
    await settle();
    expect(harness.root.querySelector('.cx-frame')!.classList.contains('is-root')).toBe(true);
  });
});
