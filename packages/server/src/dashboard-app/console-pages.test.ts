// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';

type Pages = typeof import('./console-pages');
let pages: Pages;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  pages = await import('./console-pages');
});

const words = (node: Element | null): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('shell pages', () => {
  it('offers an owner the setup as the one next step', () => {
    const page = pages.projectRequiredPage({ member: false, ownerEmail: null, setupHref: '/dashboard/?view=setup' });
    expect(words(page.querySelector('.ui-eyebrow'))).toBe('your first app');
    expect(words(page.querySelector('h2'))).toBe('Create your first app');
    expect(words(page.querySelector('.ui-empty-body'))).toBe('Create an app, install the widget, and capture reports with the context you need to fix them.');
    const actions = Array.from(page.querySelectorAll('.ui-empty-actions > *'));
    expect(actions.map((node) => words(node))).toEqual(['set up your app']);
    const setup = actions[0] as HTMLAnchorElement;
    expect(setup.tagName).toBe('A');
    expect(setup.getAttribute('href')).toBe('/dashboard/?view=setup');
    expect(setup.hasAttribute('data-cx-nav')).toBe(true);
    expect(setup.className).toContain('ui-btn-primary');
    expect(setup.hasAttribute('target')).toBe(false);
    expect(page.querySelector('a[href="/docs/quickstart"]')).toBeNull();
  });

  it('tells a member to wait for the owner and names the owner when it knows them', () => {
    const named = pages.projectRequiredPage({ member: true, ownerEmail: 'owner@example.com', setupHref: '/dashboard/?view=setup' });
    expect(words(named.querySelector('.ui-eyebrow'))).toBe('waiting for an app');
    expect(words(named.querySelector('h2'))).toBe('No app to show yet.');
    expect(words(named.querySelector('.ui-empty-body'))).toBe('owner@example.com has not created an app in this workspace. It appears here as soon as they do.');
    const actions = named.querySelectorAll('.ui-empty-actions > *');
    expect(actions).toHaveLength(1);
    const quickstart = actions[0] as HTMLAnchorElement;
    expect(words(quickstart)).toBe('read the quickstart');
    expect(quickstart.getAttribute('href')).toBe('/docs/quickstart');
    expect(quickstart.getAttribute('target')).toBe('_blank');
    expect(quickstart.getAttribute('rel')).toBe('noopener noreferrer');
    expect(named.querySelector('a[href*="view=setup"]')).toBeNull();
    const anonymous = pages.projectRequiredPage({ member: true, ownerEmail: undefined, setupHref: '/dashboard/?view=setup' });
    expect(words(anonymous.querySelector('.ui-empty-body'))).toBe('The workspace owner has not created an app in this workspace. It appears here as soon as they do.');
  });

  it('names the page that does not exist and links back to the inbox inside the app', () => {
    const page = pages.notFoundPage('reportz', 'https://example.com/dashboard/?view=inbox');
    expect(words(page.querySelector('.ui-eyebrow'))).toBe('404');
    expect(words(page.querySelector('h2'))).toBe('Page not found');
    expect(words(page.querySelector('.ui-empty-body'))).toBe("There's no reportz page.");
    const link = page.querySelector('a')!;
    expect(words(link)).toBe('go to the inbox');
    expect(link.getAttribute('href')).toBe('https://example.com/dashboard/?view=inbox');
    expect(link.hasAttribute('data-cx-nav')).toBe(true);
  });

  it('puts the pixel Testo lane at the top of the not found block and makes the action a button', () => {
    const page = pages.notFoundPage('reportz', 'https://example.com/dashboard/?view=inbox');
    const lane = page.querySelector('.ui-empty-art > .agent-testo-lane');
    expect(lane).not.toBeNull();
    expect(lane!.querySelector('svg.agent-testo-48')).not.toBeNull();
    expect(page.firstElementChild).toBe(page.querySelector('.ui-empty-art'));
    expect(page.querySelector('a')!.className).toContain('ui-btn-secondary');
  });

  it('starts the Testo walk only once the page is attached and honours the in-app reduced motion choice', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const page = pages.notFoundPage('reportz', 'https://example.com/dashboard/?view=inbox');
    const lane = page.querySelector('.agent-testo-lane')!;
    expect(lane.querySelector('.agent-testo-walker')!.hasAttribute('data-walk')).toBe(false);
    host.setAttribute('data-motion', 'reduced');
    shadow.append(page);
    await Promise.resolve();
    expect(lane.querySelector('.agent-testo-walker')!.hasAttribute('data-walk')).toBe(false);
    host.remove();
  });

  it('walks when attached with system motion and stops when the page is left', async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const page = pages.notFoundPage('reportz', 'https://example.com/dashboard/?view=inbox');
    const walker = page.querySelector('.agent-testo-walker')!;
    shadow.append(page);
    await Promise.resolve();
    expect(walker.getAttribute('data-walk')).toBe('crossing');
    page.remove();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(walker.getAttribute('data-walk')).toBe('crossing');
    vi.useRealTimers();
    host.remove();
  });

  it('retries a failed apps load', () => {
    let retried = 0;
    const page = pages.appsFailedPage(() => { retried += 1; });
    expect(page.getAttribute('role')).toBe('alert');
    expect(words(page)).toContain("Couldn't load your apps.");
    page.querySelector<HTMLButtonElement>('.load-error-retry')!.click();
    expect(retried).toBe(1);
  });

  it('offers only a retry after a failed start', () => {
    window.history.replaceState({}, '', '/dashboard/?view=insights&project=p1');
    let retried = 0;
    const shell = pages.consoleFailedShell(() => { retried += 1; });
    expect(shell.className).toContain('cx-shell');
    expect(words(shell)).toContain("Couldn't load the console.");
    expect(shell.querySelector('a')).toBeNull();
    expect(shell.querySelectorAll('button')).toHaveLength(1);
    shell.querySelector<HTMLButtonElement>('.load-error-retry')!.click();
    expect(retried).toBe(1);
  });
});
