// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installSnippet } from '@testosaurus/shared';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let current: ScreenTest | null = null;

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

const SEARCH = '?ui=console&view=settings&section=install&project=p1';
const HOUR = 3600_000;

interface Token {
  id: string;
  name: string;
  mode: 'passive' | 'active';
  token: string;
  created_at: string;
  revoked_at: string | null;
  submissionCount: number;
  lastUsedAt: string | null;
}

function token(over: Partial<Token> = {}): Token {
  return { id: 't1', name: 'website', mode: 'passive', token: 'tok_public_one', created_at: '2026-10-16T09:00:00Z', revoked_at: null, submissionCount: 3, lastUsedAt: null, ...over };
}

interface Setup {
  tokens?: Token[];
  status?: Record<string, unknown>;
  domains?: string;
  project?: Record<string, unknown>;
  saveDomains?: (typed: string) => string[];
}

function setup(options: Setup = {}): { fixture: Fixture; tokens: Token[] } {
  const fixture = createFixture();
  const tokens = options.tokens ?? [token()];
  fixture.projects = [{ ...fixture.projects[0], name: 'Pocket Recipes', domains: options.domains ?? 'app.example.com', first_submission_at: '2026-10-16T10:00:00Z', ...options.project }];
  fixture.responses['/testosaurus.version.json'] = { hash: 'abc', url: '/sdk/testosaurus.abc.js' };
  fixture.responses['/api/projects/p1/install-status'] = options.status ?? { rejection: null, firstReport: null };
  fixture.route = ({ method, url, body }) => {
    if (url.pathname === '/api/projects/p1/tokens' && method === 'GET') return { status: 200, data: { items: tokens } };
    if (url.pathname === '/api/projects/p1/tokens' && method === 'POST') {
      const minted = token({ id: `t${tokens.length + 1}`, name: '', token: 'tok_public_new' });
      tokens.push(minted);
      return { status: 201, data: { id: minted.id, name: minted.name, mode: minted.mode, token: minted.token } };
    }
    const tokenMatch = url.pathname.match(/^\/api\/tokens\/([^/]+)$/);
    if (tokenMatch && method === 'DELETE') {
      const index = tokens.findIndex((item) => item.id === tokenMatch[1]);
      tokens.splice(index, 1);
      return { status: 200, data: { ok: true } };
    }
    if (tokenMatch && method === 'PATCH') {
      const target = tokens.find((item) => item.id === tokenMatch[1])!;
      Object.assign(target, body);
      return { status: 200, data: { id: target.id, name: target.name, mode: target.mode } };
    }
    if (url.pathname === '/api/projects/p1' && method === 'PATCH') {
      const typed = String((body as { domains: string }).domains);
      const stored = options.saveDomains ? options.saveDomains(typed) : typed.split(',').map((entry) => entry.trim()).filter(Boolean);
      return { status: 200, data: { ok: true, domains: stored } };
    }
    return undefined;
  };
  return { fixture, tokens };
}

async function mount(fixture: Fixture, options: { member?: boolean; width?: number } = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-install')).installScreen, { search: SEARCH, fixture, ...options });
  return current;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function button(test: ScreenTest, label: string): HTMLButtonElement {
  const found = Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node.querySelector('.ui-btn-label') ?? node) === label);
  if (!found) throw new Error(`no button ${label}`);
  return found;
}

function bodiesTo(fixture: Fixture, path: string, method: string): unknown[] {
  return fixture.requests.filter((request) => request.url === path && request.method === method).map((request) => request.body);
}

function section(test: ScreenTest, heading: string): HTMLElement {
  const found = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.ui-section')).find((node) => text(node.querySelector('h2')) === heading);
  if (!found) throw new Error(`no section ${heading}`);
  return found;
}

function rejected(over: Record<string, unknown> = {}): Record<string, unknown> {
  const at = new Date(Date.now() - 2 * HOUR).toISOString();
  return { rejection: { code: 'cors_origin', host: '127.0.0.1', at }, recentRejection: { code: 'cors_origin', host: '127.0.0.1', at, ...over }, firstReport: null };
}

describe('install screen: snippet', () => {
  it('renders the header, the section headings and no classic chrome outside the advanced disclosure', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    const root = test.ctx.screen;
    expect(text(root.querySelector('h1'))).toContain('install & domains');
    expect(text(root.querySelector('.ui-page-scope'))).toBe('this app · pocket recipes');
    expect(Array.from(root.querySelectorAll('.ui-section > .ui-section-head h2')).map((node) => text(node))).toEqual(['Snippet', 'Allowed addresses', 'App tokens', 'Bot protection']);
    const classic = Array.from(root.querySelectorAll('.settings-tabs, .settings-heading, .section-card')).filter((node) => !node.closest('.cxa-install-advanced'));
    expect(classic).toHaveLength(0);
    expect(root.querySelector('.ui-btn-primary')).toBeNull();
  });

  it('shows the install snippet for the first live token with a copy snippet button', async () => {
    const { fixture } = setup({ tokens: [token({ id: 't0', token: 'tok_revoked', revoked_at: '2026-10-17T00:00:00Z' }), token()] });
    const test = await mount(fixture);
    const code = test.ctx.screen.querySelector('.cxa-install-snippet pre[aria-label="install snippet"]')!;
    expect(code.textContent).toBe(installSnippet(location.origin, new URL('/sdk/testosaurus.abc.js', location.origin).href, 'tok_public_one'));
    expect(button(test, 'copy snippet')).toBeTruthy();
    const link = test.ctx.screen.querySelector<HTMLAnchorElement>('a[href="/docs/quickstart"]')!;
    expect(text(link)).toBe('quickstart ↗');
    expect(link.target).toBe('_blank');
  });

  it('says to create a token when there is none', async () => {
    const { fixture } = setup({ tokens: [] });
    const test = await mount(fixture);
    expect(text(test.ctx.screen.querySelector('.cxa-install-snippet'))).toBe('Create an app token below to get your snippet.');
    expect(test.ctx.screen.querySelector('.cxa-install-snippet pre')).toBeNull();
  });

  it('keeps the agent prompt under other ways', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    const other = test.ctx.screen.querySelector<HTMLDetailsElement>('.cxa-install-snippet details')!;
    expect(text(other.querySelector('summary'))).toContain('other ways');
    const prompt = other.querySelector('pre[aria-label="agent install prompt"]')!;
    expect(prompt.textContent).toContain('Integrate the Testosaurus feedback widget into this app.');
    expect(prompt.textContent).toContain('tok_public_one');
    expect(prompt.textContent).toContain('Configured domains: app.example.com');
    expect(text(other)).toContain('copy prompt');
  });

  it('wraps the agent prompt and keeps code snippets scrolling with the copy button off their text', async () => {
    const { consoleAppSettingsStyles } = await import('./console-app-settings-styles');
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-snippet \.cxa-prose \.ui-code-scroll \{[^}]*white-space: pre-wrap/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-snippet \.cxa-code \{[^}]*flex-direction: column/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-blocked \{ flex-wrap: wrap; \}/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-blocked \.ui-notice-action \.ui-btn \{[^}]*white-space: normal[^}]*overflow-wrap: anywhere/);
    const { fixture } = setup();
    const test = await mount(fixture);
    const snippet = test.ctx.screen.querySelector('.cxa-install-snippet');
    expect(snippet!.querySelector('.ui-code.cxa-code pre[aria-label="install snippet"]')).not.toBeNull();
    expect(snippet!.querySelector('.ui-code.cxa-prose pre[aria-label="agent install prompt"]')).not.toBeNull();
    expect(snippet!.querySelector('.cxa-prose pre[aria-label="install snippet"]')).toBeNull();
  });

  it('shows a right-edge cue on the install snippet while it can scroll further and removes it at the end', async () => {
    const { consoleAppSettingsStyles } = await import('./console-app-settings-styles');
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-snippet \.cxa-code-more \.ui-code-scroll \{[^}]*mask-image: linear-gradient\(to right/);
    const { fixture } = setup();
    const test = await mount(fixture);
    const code = test.ctx.screen.querySelector<HTMLElement>('.cxa-install-snippet .ui-code.cxa-code')!;
    const scroller = code.querySelector<HTMLElement>('.ui-code-scroll')!;
    expect(code.classList.contains('cxa-code-more')).toBe(false);
    const measure = (scrollLeft: number): void => {
      Object.defineProperty(scroller, 'scrollWidth', { value: 900, configurable: true });
      Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true });
      Object.defineProperty(scroller, 'scrollLeft', { value: scrollLeft, configurable: true });
      scroller.dispatchEvent(new Event('scroll'));
    };
    measure(0);
    expect(code.classList.contains('cxa-code-more')).toBe(true);
    measure(250);
    expect(code.classList.contains('cxa-code-more')).toBe(true);
    measure(500);
    expect(code.classList.contains('cxa-code-more')).toBe(false);
    expect(code.querySelector('.ui-copy')).not.toBeNull();
    expect(scroller.closest('.cxa-prose')).toBeNull();
  });

  it('updates the snippet when a token is created for an app that had none', async () => {
    const { fixture } = setup({ tokens: [] });
    const test = await mount(fixture);
    button(test, 'new token').click();
    await settle();
    expect(test.ctx.screen.querySelector('.cxa-install-snippet pre')!.textContent).toContain('tok_public_new');
  });
});

describe('install screen: install status and blocked host', () => {
  it('says the first report arrived, with the date', async () => {
    const { fixture } = setup({ status: { rejection: null, firstReport: { id: 'r1', distillState: 'done', distillError: null } } });
    const test = await mount(fixture);
    expect(text(test.ctx.screen.querySelector('.cxa-install-status'))).toMatch(/^✓ first report received \w{3} \d{1,2}$/);
  });

  it('says it is waiting when there is no first report', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    expect(text(test.ctx.screen.querySelector('.cxa-install-status'))).toBe('… waiting for the first report');
    expect(test.ctx.screen.querySelector('.cxa-install-blocked')).toBeNull();
  });

  it('shows the blocked-host notice from the server field and allows the host', async () => {
    const { fixture } = setup({ status: rejected() });
    const test = await mount(fixture);
    const box = test.ctx.screen.querySelector('.cxa-install-blocked')!;
    expect(text(box.querySelector('.ui-notice-text'))).toBe("We saw reports from 127.0.0.1 in the last 24 hours. Pocket Recipes doesn't allow it yet.");
    button(test, 'allow 127.0.0.1').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toEqual([{ domains: 'app.example.com, 127.0.0.1' }]);
    expect(test.ctx.screen.querySelector('.cxa-install-blocked')).toBeNull();
    expect(text(test.ctx.screen.querySelector('.cxa-install-added'))).toBe('Added. Send the report again.');
    expect(test.ctx.screen.querySelector('.cxa-install-added')!.getAttribute('tabindex')).toBe('-1');
    expect(Array.from(test.ctx.screen.querySelectorAll('.cxa-install-host-name')).map((node) => text(node))).toEqual(['app.example.com', '127.0.0.1']);
  });

  it('shows a domain_mismatch rejection the server reports', async () => {
    const { fixture } = setup({ status: rejected({ code: 'domain_mismatch' }) });
    const test = await mount(fixture);
    expect(test.ctx.screen.querySelector('.cxa-install-blocked')).not.toBeNull();
  });

  it.each([
    ['no recent rejection from the server', { rejection: { code: 'cors_origin', host: '127.0.0.1', at: new Date(Date.now() - HOUR).toISOString() }, recentRejection: null, firstReport: null }],
    ['an answer without the field', { rejection: { code: 'cors_origin', host: '127.0.0.1', at: new Date(Date.now() - HOUR).toISOString() }, firstReport: null }],
    ['a host that is already allowed', rejected({ host: 'app.example.com' })]
  ])('shows no notice for %s', async (_name, status) => {
    const { fixture } = setup({ status });
    const test = await mount(fixture);
    expect(test.ctx.screen.querySelector('.cxa-install-blocked')).toBeNull();
  });

  it('keeps no local 24-hour filter', async () => {
    const fs = await vi.importActual<{ readFileSync(path: string, encoding: 'utf8'): string }>('node:fs');
    const source = fs.readFileSync('src/dashboard-app/console-settings-install.ts', 'utf8');
    expect(source).not.toMatch(/recentRejectionHost|DAY_MS|ORIGIN_CODES|3600_000/);
  });
});

describe('install screen: allowed addresses', () => {
  it('shows the hint, the saved hosts and a remove button on each', async () => {
    const { fixture } = setup({ domains: 'app.example.com, staging.example.com' });
    const test = await mount(fixture);
    const block = section(test, 'Allowed addresses');
    expect(text(block)).toContain('Reports are accepted only from these addresses. Enter hosts like app.example.com. localhost works on any port.');
    expect(Array.from(block.querySelectorAll('.cxa-install-host-name')).map((node) => text(node))).toEqual(['app.example.com', 'staging.example.com']);
    expect(Array.from(block.querySelectorAll('.cxa-install-host button')).map((node) => text(node))).toEqual(['remove', 'remove']);
    expect(text(block.querySelector('label[for="cxa-host"]'))).toBe('address');
    expect(text(block)).not.toContain('127.0.0.1 is a different address');
  });

  it('adds a host and says saved', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'staging.example.com');
    button(test, 'add').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toEqual([{ domains: 'app.example.com, staging.example.com' }]);
    expect(text(section(test, 'Allowed addresses').querySelector('.form-status'))).toBe('✓ saved');
    expect(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!.value).toBe('');
  });

  it('says what the server kept when it normalised the typed address', async () => {
    const { fixture } = setup({ saveDomains: (typed) => typed.split(',').map((entry) => entry.trim()).filter(Boolean).map((entry) => (entry.includes('://') ? new URL(entry).hostname : entry)) });
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'http://127.0.0.1:5173/path');
    button(test, 'add').click();
    await settle();
    expect(text(section(test, 'Allowed addresses').querySelector('.form-status'))).toBe('Saved as 127.0.0.1 (we keep the host only).');
  });

  it('shows the 127.0.0.1 hint once the list has localhost', async () => {
    const { fixture } = setup({ domains: 'localhost' });
    const test = await mount(fixture);
    expect(text(section(test, 'Allowed addresses'))).toContain('127.0.0.1 is a different address from localhost. Add it if you open your app that way.');
  });

  it('refuses an empty address and an address that is already there', async () => {
    const { fixture } = setup({ saveDomains: () => ['app.example.com'] });
    const test = await mount(fixture);
    button(test, 'add').click();
    await settle();
    expect(text(test.ctx.screen.querySelector('#cxa-host-error'))).toBe('Enter an address like app.example.com.');
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toHaveLength(0);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'app.example.com');
    button(test, 'add').click();
    await settle();
    expect(text(section(test, 'Allowed addresses').querySelector('.form-alert'))).toBe('That address is already on the list.');
  });

  it('removes a host, and keeps the last one', async () => {
    const { fixture } = setup({ domains: 'app.example.com, staging.example.com' });
    const test = await mount(fixture);
    section(test, 'Allowed addresses').querySelectorAll<HTMLButtonElement>('.cxa-install-host button')[1].click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toEqual([{ domains: 'app.example.com' }]);
    const last = section(test, 'Allowed addresses').querySelector<HTMLButtonElement>('.cxa-install-host button')!;
    expect(last.getAttribute('aria-disabled')).toBe('true');
    last.click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toHaveLength(1);
  });

  it('opens the leave guard while an address is typed but not added', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    const state = await import('./state');
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'staging.example.com');
    let left = 0;
    state.guardNavigation(() => { left += 1; });
    expect(left).toBe(0);
    expect(text(test.root.querySelector('.mdl-title'))).toBe('Leave without saving?');
  });
});

describe('install screen: app tokens', () => {
  it('lists tokens with the subtitle, columns and actions', async () => {
    const { fixture } = setup({ tokens: [token({ lastUsedAt: new Date(Date.now() - 3 * HOUR).toISOString() }), token({ id: 't2', name: 'staging', mode: 'active', token: 'tok_two' })] });
    const test = await mount(fixture);
    const block = section(test, 'App tokens');
    expect(text(block)).toContain('Public: they go in your page and are safe to ship.');
    expect(Array.from(block.querySelectorAll('th')).map((node) => text(node))).toEqual(['name', 'created', 'last used', 'actions']);
    const rows = Array.from(block.querySelectorAll<HTMLElement>('tbody tr'));
    expect(rows).toHaveLength(2);
    expect(text(rows[0].querySelector('td[data-col="name"]'))).toBe('website');
    expect(text(rows[0].querySelector('td[data-col="created"]'))).toMatch(/^Oct 16$/);
    expect(text(rows[0].querySelector('td[data-col="used"]'))).toBe('3 h ago');
    expect(text(rows[1].querySelector('td[data-col="used"]'))).toBe('never');
    expect(text(rows[1].querySelector('td[data-col="name"]'))).toContain('[test session]');
    expect(Array.from(rows[0].querySelectorAll('button')).map((node) => text(node))).toEqual(['copy token', 'revoke', 'more']);
  });

  it('shows the empty line', async () => {
    const { fixture } = setup({ tokens: [] });
    const test = await mount(fixture);
    expect(text(section(test, 'App tokens').querySelector('tbody'))).toBe('No app tokens yet.');
  });

  it('confirms before revoking and then removes the token', async () => {
    const { fixture, tokens } = setup({ tokens: [token(), token({ id: 't2', name: 'staging', token: 'tok_two' })] });
    const test = await mount(fixture);
    section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr button[class*="danger"]')!.click();
    const overlay = test.root.querySelector<HTMLElement>('.mdl-overlay')!;
    expect(text(overlay.querySelector('.mdl-title'))).toBe('Revoke website?');
    expect(text(overlay.querySelector('.mdl-body'))).toBe('Pages that use this token stop sending reports at once.');
    expect(fixture.requests.some((request) => request.method === 'DELETE')).toBe(false);
    expect(text(overlay.querySelector('.mdl-btn-danger'))).toBe('revoke token');
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(tokens.map((item) => item.id)).toEqual(['t2']);
    expect(section(test, 'App tokens').querySelectorAll('tbody tr')).toHaveLength(1);
    expect(test.ctx.screen.querySelector('.cxa-install-snippet pre')!.textContent).toContain('tok_two');
  });

  it('renames a token from the more menu', async () => {
    const { fixture, tokens } = setup();
    const test = await mount(fixture);
    section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr .cxk-action > button')!.click();
    const items = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'));
    expect(items.map((item) => text(item))).toEqual(['rename…', 'standard: testers opt in to each capture[current]', 'test session: one up-front consent covers screenshot and replay']);
    items[0].click();
    const overlay = test.root.querySelector<HTMLElement>('.mdl-overlay')!;
    const input = overlay.querySelector<HTMLInputElement>('#cxa-token-name')!;
    expect(input.value).toBe('website');
    type(input, 'main site');
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    expect(tokens[0].name).toBe('main site');
    expect(text(section(test, 'App tokens').querySelector('td[data-col="name"]'))).toBe('main site');
  });

  it('changes the token mode from the more menu', async () => {
    const { fixture, tokens } = setup();
    const test = await mount(fixture);
    section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr .cxk-action > button')!.click();
    Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'))[2].click();
    await settle();
    expect(tokens[0].mode).toBe('active');
    expect(bodiesTo(fixture, '/api/tokens/t1', 'PATCH')).toEqual([{ mode: 'active' }]);
  });

  it('creates a token and shows its value in a read-only field with copy', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    button(test, 'new token').click();
    await settle();
    const shown = test.ctx.screen.querySelector<HTMLInputElement>('#cxa-new-token')!;
    expect(shown.readOnly).toBe(true);
    expect(shown.value).toBe('tok_public_new');
    expect(text(test.ctx.screen.querySelector('.cxa-install-new-token'))).toContain('copy');
    expect(section(test, 'App tokens').querySelectorAll('tbody tr')).toHaveLength(2);
    expect(bodiesTo(fixture, '/api/projects/p1/tokens', 'POST')).toEqual([{ name: '' }]);
  });
});

describe('install screen: token names', () => {
  it('keeps short token names whole in the wide layout and lets them break only in the stacked one', async () => {
    const { consoleAppSettingsStyles } = await import('./console-app-settings-styles');
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-token-name \{[^}]*overflow-wrap: normal/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-table \.cxk-table td\[data-col="name"\] \{[^}]*min-width: \d+px/);
    const mobile = consoleAppSettingsStyles.slice(consoleAppSettingsStyles.indexOf('@media (max-width: 640px)', consoleAppSettingsStyles.indexOf('.cxa-install-advanced input[type="password"] { max-width')));
    expect(mobile).toMatch(/\.cxa-install-token-name \{[^}]*overflow-wrap: anywhere/);
    const { fixture } = setup();
    const test = await mount(fixture);
    expect(test.ctx.screen.querySelector('td[data-col="name"] .cxa-install-token-name')).not.toBeNull();
  });
});

describe('install screen: bot protection', () => {
  it('says on when bot protection is ready and mounts the classic card only in the disclosure', async () => {
    const { fixture } = setup({ project: { turnstile_sitekey: 'site', turnstile_source: 'auto' } });
    const test = await mount(fixture);
    const block = section(test, 'Bot protection');
    expect(text(block.querySelector('.cxa-install-bot'))).toBe('on · Turnstile checks each report');
    const details = block.querySelector('details')!;
    expect(text(details.querySelector('summary'))).toContain('advanced bot protection');
    expect(details.querySelector('.cxa-install-advanced .section-card')).not.toBeNull();
  });

  it('says setting up otherwise', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    expect(text(section(test, 'Bot protection').querySelector('.cxa-install-bot'))).toBe('setting up · reports are accepted once it is ready');
  });
});

describe('install screen: member view', () => {
  it('is read-only with the snippet and the managed line', async () => {
    const { fixture } = setup({ status: rejected() });
    const test = await mount(fixture, { member: true });
    const root = test.ctx.screen;
    expect(root.querySelector('.cxa-install-snippet pre')).not.toBeNull();
    expect(text(root.querySelector('.cxa-install-managed'))).toBe('Installation, allowed addresses, tokens and bot protection are managed by the workspace owner.');
    expect(root.querySelector('#cxa-host')).toBeNull();
    expect(root.querySelector('table')).toBeNull();
    expect(Array.from(root.querySelectorAll('h2')).map((node) => text(node))).toEqual(['Snippet']);
    expect(root.querySelector('.cxa-install-blocked')).toBeNull();
    expect(root.querySelector('.section-card')).toBeNull();
  });
});

function captureFlashTimers(): Array<() => void> {
  const captured: Array<() => void> = [];
  const real = window.setTimeout.bind(window);
  vi.spyOn(window, 'setTimeout').mockImplementation(((handler: () => void, delay?: number) => {
    if (delay === 2000) {
      captured.push(handler);
      return 0;
    }
    return real(handler, delay);
  }) as typeof window.setTimeout);
  return captured;
}

function failWrites(fixture: Fixture): void {
  const base = fixture.route!;
  fixture.route = (request) => (request.method === 'GET' ? base(request) : { status: 401, data: { error: 'unauthorized' } });
}

describe('install screen: concurrent address changes', () => {
  it('ignores a second remove while the first is saving, so no address comes back', async () => {
    const { fixture } = setup({ domains: 'a.example.com, b.example.com, c.example.com' });
    const test = await mount(fixture);
    fixture.hold = ['/api/projects/p1'];
    const removes = () => Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.cxa-install-host button'));
    removes()[0].click();
    await settle();
    expect(removes().every((node) => node.getAttribute('aria-disabled') === 'true')).toBe(true);
    removes()[1].click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toEqual([{ domains: 'b.example.com, c.example.com' }]);
    for (const held of fixture.held) held.release();
    await settle();
    expect(Array.from(test.ctx.screen.querySelectorAll('.cxa-install-host-name')).map((node) => text(node))).toEqual(['b.example.com', 'c.example.com']);
    expect(removes()[0].getAttribute('aria-disabled')).toBeNull();
  });

  it('queues an add behind a remove and builds the second list from the first result', async () => {
    const { fixture } = setup({ domains: 'a.example.com, b.example.com' });
    const test = await mount(fixture);
    fixture.hold = ['/api/projects/p1'];
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxa-install-host button')!.click();
    await settle();
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'd.example.com');
    button(test, 'add').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toHaveLength(1);
    fixture.hold = [];
    for (const held of fixture.held) held.release();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1', 'PATCH')).toEqual([{ domains: 'b.example.com' }, { domains: 'b.example.com, d.example.com' }]);
    expect(Array.from(test.ctx.screen.querySelectorAll('.cxa-install-host-name')).map((node) => text(node))).toEqual(['b.example.com', 'd.example.com']);
  });
});

describe('install screen: focus and status after changes', () => {
  it('keeps the address form mounted and focuses the next remove button after a remove', async () => {
    const { fixture } = setup({ domains: 'a.example.com, b.example.com, c.example.com' });
    const test = await mount(fixture);
    const form = test.ctx.screen.querySelector('#cxa-host')!.closest('form')!;
    const buttons = () => Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.cxa-install-host button'));
    buttons()[1].focus();
    buttons()[1].click();
    await settle();
    expect(test.ctx.screen.querySelector('#cxa-host')!.closest('form')).toBe(form);
    expect(buttons()).toHaveLength(2);
    expect(test.root.activeElement).toBe(buttons()[1]);
  });

  it('focuses the address field when one address is left', async () => {
    const { fixture } = setup({ domains: 'a.example.com, b.example.com' });
    const test = await mount(fixture);
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxa-install-host button')!.click();
    await settle();
    expect(test.root.activeElement).toBe(test.ctx.screen.querySelector('#cxa-host'));
  });

  it('keeps focus in the address field after adding by keyboard', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!;
    input.focus();
    type(input, 'staging.example.com');
    input.closest('form')!.requestSubmit();
    await settle();
    expect(test.ctx.screen.querySelector('#cxa-host')).toBe(input);
    expect(input.isConnected).toBe(true);
    expect(test.root.activeElement).toBe(input);
  });

  it('puts focus on the new token field after creating a token', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    button(test, 'new token').click();
    await settle();
    expect(test.root.activeElement).toBe(test.ctx.screen.querySelector('#cxa-new-token'));
  });

  it('returns focus to new token after a revoke and to the row menu after a mode change', async () => {
    const { fixture } = setup({ tokens: [token(), token({ id: 't2', name: 'staging', token: 'tok_two' })] });
    const test = await mount(fixture);
    section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr .cxk-action > button')!.click();
    Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'))[2].click();
    await settle();
    expect(test.root.activeElement).toBe(test.ctx.screen.querySelector('[id="cxa-token-more-t1"]'));
    section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr button[class*="danger"]')!.click();
    test.root.querySelector<HTMLButtonElement>('.mdl-overlay .mdl-btn-danger')!.click();
    await settle();
    expect(test.root.activeElement).toBe(button(test, 'new token'));
  });

  it('puts focus back on the row menu after a rename', async () => {
    const { fixture } = setup();
    const test = await mount(fixture);
    section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr .cxk-action > button')!.click();
    Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'))[0].click();
    const overlay = test.root.querySelector<HTMLElement>('.mdl-overlay')!;
    type(overlay.querySelector<HTMLInputElement>('#cxa-token-name')!, 'main site');
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    expect(test.root.activeElement).toBe(test.ctx.screen.querySelector('[id="cxa-token-more-t1"]'));
  });

  it('reverts saved and removed lines after two seconds', async () => {
    const { fixture } = setup({ domains: 'a.example.com, b.example.com' });
    const test = await mount(fixture);
    const timers = captureFlashTimers();
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'c.example.com');
    button(test, 'add').click();
    await settle();
    const block = section(test, 'Allowed addresses');
    expect(text(block.querySelector('.form-status'))).toBe('✓ saved');
    for (const run of timers.splice(0)) run();
    expect(text(block.querySelector('.form-status'))).toBe('');
    block.querySelector<HTMLButtonElement>('.cxa-install-host button')!.click();
    await settle();
    expect(text(block)).toContain('✓ removed');
    for (const run of timers.splice(0)) run();
    expect(text(block)).not.toContain('✓ removed');
  });
});

describe('install screen: auth errors and late responses', () => {
  it.each([
    ['allow', () => rejected(), async (test: ScreenTest) => button(test, 'allow 127.0.0.1').click()],
    ['remove', () => undefined, async (test: ScreenTest) => test.ctx.screen.querySelector<HTMLButtonElement>('.cxa-install-host button')!.click()],
    ['add', () => undefined, async (test: ScreenTest) => {
      type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-host')!, 'staging.example.com');
      button(test, 'add').click();
    }],
    ['new token', () => undefined, async (test: ScreenTest) => button(test, 'new token').click()],
    ['revoke', () => undefined, async (test: ScreenTest) => {
      section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr button[class*="danger"]')!.click();
      test.root.querySelector<HTMLButtonElement>('.mdl-overlay .mdl-btn-danger')!.click();
    }],
    ['rename', () => undefined, async (test: ScreenTest) => {
      section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr .cxk-action > button')!.click();
      Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'))[0].click();
      const overlay = test.root.querySelector<HTMLElement>('.mdl-overlay')!;
      type(overlay.querySelector<HTMLInputElement>('#cxa-token-name')!, 'main site');
      overlay.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    }],
    ['mode change', () => undefined, async (test: ScreenTest) => {
      section(test, 'App tokens').querySelector<HTMLButtonElement>('tbody tr .cxk-action > button')!.click();
      Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'))[2].click();
    }]
  ])('routes an auth error from %s to the shell once', async (_name, status, act) => {
    const { fixture } = setup({ domains: 'app.example.com, other.example.com', status: status() });
    const test = await mount(fixture);
    failWrites(fixture);
    await act(test);
    await settle();
    expect(test.calls.authErrors).toBe(1);
  });

  it('does not touch the page when a save resolves after the screen was left', async () => {
    const { fixture } = setup({ domains: 'a.example.com, b.example.com' });
    const test = await mount(fixture);
    fixture.hold = ['/api/projects/p1'];
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxa-install-host button')!.click();
    await settle();
    await test.destroy();
    const before = test.ctx.screen.innerHTML;
    for (const held of fixture.held) held.release();
    await settle();
    expect(test.ctx.screen.innerHTML).toBe(before);
    expect(test.calls.toasts).toHaveLength(0);
  });
});
