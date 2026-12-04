// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { shutdown } from './console-test-kit';

const SEARCH = '?ui=console&view=settings&section=agent&project=p1';
const ONE_LINER = 'Add Testosaurus to this app by following http://localhost:3000/docs/connect.md (read it with curl -fsSL).';
const MINUTE = 60_000;

let current: ScreenTest | null = null;
let written: string[] = [];

beforeEach(() => {
  written = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { written.push(value); } }, configurable: true });
});

afterEach(async () => {
  await current?.destroy();
  current = null;
  await shutdown();
});

function key(overrides: Record<string, unknown>): Record<string, unknown> {
  return { id: 'k', name: 'key', prefix: 'abcd', createdAt: '2026-10-16T10:00:00Z', lastUsedAt: null, revokedAt: null, scope: 'triage', ...overrides };
}

function agoIso(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

async function mount(options: Parameters<typeof mountScreenForTest>[1] = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-agent')).agentScreen, { search: SEARCH, ...options });
  await settle();
  return current;
}

function modal(test: ScreenTest): HTMLElement {
  const found = test.root.querySelector<HTMLElement>('[aria-modal="true"]');
  if (!found) throw new Error('no modal is open');
  return found;
}

function buttonNamed(scope: ParentNode, label: string): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find((node) => node.querySelector('.ui-btn-label')?.textContent === label || node.textContent?.trim() === label);
  if (!found) throw new Error(`no button named ${label}`);
  return found;
}

function visibleText(test: ScreenTest): string {
  const clone = test.ctx.screen.cloneNode(true) as HTMLElement;
  for (const node of Array.from(clone.querySelectorAll('.ui-code-scroll'))) node.remove();
  return (clone.textContent ?? '').replace(/\s+/g, ' ');
}

function statefulKeys(fixture: Fixture, onMint?: (body: Record<string, unknown>) => void): void {
  fixture.route = ({ method, url, body }) => {
    if (method === 'DELETE' && url.pathname.startsWith('/api/management/keys/')) {
      const id = url.pathname.split('/').pop();
      fixture.keys = fixture.keys.map((item) => (item.id === id ? { ...item, revokedAt: new Date().toISOString() } : item));
      return { status: 200, data: { ok: true } };
    }
    if (method === 'POST' && url.pathname === '/api/management/keys') {
      onMint?.(body as Record<string, unknown>);
      const input = body as { name: string; scope: string };
      const created = key({ id: 'k-new', name: input.name, scope: input.scope, createdAt: new Date().toISOString() });
      fixture.keys = [...fixture.keys, created];
      return { status: 201, data: { id: 'k-new', name: input.name, key: 'sk_live_once_1234', prefix: 'once', createdAt: created.createdAt, scope: input.scope } };
    }
    if (method === 'POST' && url.pathname === '/api/management/bootstrap') return { status: 201, data: { token: 'tok_single_use', expiresAt: '2026-10-19T12:00:00Z' } };
    return undefined;
  };
}

describe('agent access page frame and copy', () => {
  it('shows the header, the intro and the connect card with the one-line command', async () => {
    const test = await mount();
    expect(test.ctx.screen.querySelector('h1')?.textContent).toBe('›agent access');
    expect(test.ctx.screen.querySelector('.ui-page-scope')?.textContent).toBe('account · all apps');
    expect(visibleText(test)).toContain('Your coding agent reads issues and records fixes with an access key. App tokens are different: they go in your page.');
    const headings = Array.from(test.ctx.screen.querySelectorAll('h2')).map((node) => node.textContent);
    expect(headings).toEqual(['Connect a coding agent', 'Access keys']);
    const line = test.ctx.screen.querySelector<HTMLElement>('[aria-label="agent connect line"]')!;
    expect(line.getAttribute('tabindex')).toBe('0');
    expect(line.textContent).toBe(ONE_LINER);
    expect(visibleText(test)).toContain("Paste it into Claude Code in your app's folder. You approve the request in this browser.");
    const copy = buttonNamed(test.ctx.screen, 'copy line');
    expect(copy.querySelector('.hint')?.textContent).toBe('C');
    expect(visibleText(test)).not.toMatch(/Workspace settings|Beta access|Delete account|management key|bootstrap/i);
  });

  it('shows the Claude Code plugin install lines under the connect line with their own copy button', async () => {
    const test = await mount();
    const block = test.ctx.screen.querySelector<HTMLElement>('[aria-label="Claude Code plugin install lines"]')!;
    expect(block.textContent).toBe('/plugin marketplace add testosaurus-dev/testosaurus-plugin\n/plugin install testosaurus@testosaurus');
    expect(visibleText(test)).toContain('Using Claude Code? Install the plugin for /testosaurus:fix and the other commands:');
    expect(buttonNamed(test.ctx.screen, 'copy')).toBeTruthy();
    const line = test.ctx.screen.querySelector<HTMLElement>('[aria-label="agent connect line"]')!;
    expect(line.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('copies the line from the button and from the c key, and offers the status hint', async () => {
    const test = await mount();
    buttonNamed(test.ctx.screen, 'copy line').click();
    await settle();
    expect(written).toEqual([ONE_LINER]);
    expect(test.keys().some((binding) => binding.id === 'copy-connect-line' && binding.keys.includes('c'))).toBe(true);
    written = [];
    test.press('c');
    await settle();
    expect(written).toEqual([ONE_LINER]);
    const handle = test.handle as { keyHints?: () => Array<{ keys: string; label: string }> | null };
    expect(handle.keyHints?.()?.[0]).toEqual({ keys: 'c', label: 'copy line' });
  });

  it('links to the agent skill reference and to the app tokens under install & domains', async () => {
    const test = await mount();
    const reference = Array.from(test.ctx.screen.querySelectorAll<HTMLAnchorElement>('a')).find((node) => node.textContent === 'agent skill reference ↗')!;
    expect(reference.getAttribute('href')).toBe('/docs/agent-skill.md');
    expect(reference.getAttribute('target')).toBe('_blank');
    const install = Array.from(test.ctx.screen.querySelectorAll<HTMLAnchorElement>('a[data-cx-nav]')).find((node) => node.textContent === "install & domains")!;
    expect(install.getAttribute('href')).toContain('section=install');
    expect(visibleText(test)).toContain("App tokens for your page live in each app's install & domains.");
  });
});

describe('the new key area', () => {
  it('starts with a real heading instead of a label that looks like a field label', async () => {
    const test = await mount({ fixture: createFixture() });
    const title = test.ctx.screen.querySelector('.cxu-agent-new > .cxu-agent-new-title')!;
    expect(title.tagName).toBe('H3');
    expect(title.textContent).toBe('New key');
    expect(test.ctx.screen.querySelectorAll('.cxu-agent-new label')[0].textContent).toBe('key name');
  });
});

describe('wrapped prose', () => {
  it('wraps the connect line and the setup prompt instead of scrolling them sideways', async () => {
    const { consoleAgentTeamStyles } = await import('./console-agent-team-styles');
    expect(consoleAgentTeamStyles).toMatch(/\.cxu-agent-code \.ui-code-scroll\.cxu-agent-line \{[^}]*white-space: pre-wrap[^}]*overflow-wrap: anywhere/);
    expect(consoleAgentTeamStyles).toMatch(/\.cxu-prose \.ui-code-scroll \{[^}]*white-space: pre-wrap/);
    const fixture = createFixture();
    statefulKeys(fixture);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'generate prompt').click();
    await settle();
    expect(test.ctx.screen.querySelector('.cxu-agent-prompt .ui-code.cxu-prose [aria-label="one-time setup prompt"]')).not.toBeNull();
  });
});

describe('the one-time setup prompt', () => {
  it('lives under other ways, mints a prompt and shows it once with a copy button', async () => {
    const fixture = createFixture();
    statefulKeys(fixture);
    const test = await mount({ fixture });
    const details = Array.from(test.ctx.screen.querySelectorAll('details')).find((node) => node.querySelector('summary')?.textContent?.includes('other ways'))!;
    expect(details.textContent).toContain("Single-use, expires in 30 minutes. Don't share it.");
    expect(details.textContent).toContain('one-time setup prompt');
    expect(details.querySelector('label')?.textContent).toBe('what should your agent do? (optional)');
    expect(details.textContent).toContain('Without it the agent gets a triage key: it reads issues and records fixes. With it the agent gets a full-access key and can change settings.');
    buttonNamed(details, 'generate prompt').click();
    await settle();
    const bootstrap = fixture.requests.filter((request) => request.url === '/api/management/bootstrap');
    expect(bootstrap).toEqual([{ url: '/api/management/bootstrap', method: 'POST', body: { intent: null } }]);
    const prompt = details.querySelector<HTMLElement>('[aria-label="one-time setup prompt"]')!;
    expect(prompt.textContent).toContain('Bearer tok_single_use');
    expect(prompt.textContent).toContain('TRIAGE key');
    expect(details.textContent).toContain('Shown once. Generate a new prompt if you lose it.');
    expect(visibleText(test)).not.toMatch(/bootstrap/i);
    buttonNamed(details, 'copy prompt').click();
    await settle();
    expect(written[0]).toContain('Bearer tok_single_use');
  });

  it('sends the intent and builds a prompt for a full-access key', async () => {
    const fixture = createFixture();
    statefulKeys(fixture);
    const test = await mount({ fixture });
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-agent-intent')!;
    input.value = 'allow app.example.com';
    buttonNamed(test.ctx.screen, 'generate prompt').click();
    await settle();
    expect(fixture.requests.find((request) => request.url === '/api/management/bootstrap')?.body).toEqual({ intent: 'allow app.example.com' });
    expect(test.ctx.screen.querySelector('[aria-label="one-time setup prompt"]')?.textContent).toContain('WRITABLE key');
  });

  it('does not send twice when generate is pressed twice at once', async () => {
    const fixture = createFixture();
    statefulKeys(fixture);
    const test = await mount({ fixture });
    const generate = buttonNamed(test.ctx.screen, 'generate prompt');
    generate.click();
    generate.click();
    await settle();
    expect(fixture.requests.filter((request) => request.url === '/api/management/bootstrap')).toHaveLength(1);
  });

  it('shows a mapped message in the form when minting fails', async () => {
    const fixture = createFixture();
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/management/bootstrap' ? { status: 500, data: { error: 'boom' } } : undefined);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'generate prompt').click();
    await settle();
    expect(test.ctx.screen.querySelector('.form-alert')?.textContent).toBe('Something went wrong on our side. Try again in a minute.');
    expect(test.ctx.screen.querySelector('[aria-label="one-time setup prompt"]')).toBeNull();
  });
});

describe('the access keys table', () => {
  it('shows the columns, the kinds and green only for an agent active within 15 minutes', async () => {
    const fixture = createFixture();
    fixture.keys = [
      key({ id: 'k1', name: 'claude-code on laptop', scope: 'triage', lastUsedAt: agoIso(2 * MINUTE), createdAt: '2026-10-16T10:00:00Z' }),
      key({ id: 'k2', name: 'old reader', scope: 'readonly', lastUsedAt: agoIso(3 * 24 * 60 * MINUTE), createdAt: '2026-10-09T10:00:00Z' }),
      key({ id: 'k3', name: 'admin', scope: 'full', lastUsedAt: null }),
      key({ id: 'k4', name: 'legacy reader', scope: undefined, readonly: true, lastUsedAt: null }),
      key({ id: 'k5', name: 'legacy full', scope: undefined, lastUsedAt: null }),
      key({ id: 'k6', name: 'gone', revokedAt: '2026-10-17T00:00:00Z' })
    ];
    const test = await mount({ fixture });
    const table = test.ctx.screen.querySelector('table')!;
    const headers = Array.from(table.querySelectorAll('th')).map((node) => node.textContent);
    expect(headers).toEqual(['name', 'kind', 'app', 'last active', 'created', '']);
    const rows = Array.from(table.querySelectorAll<HTMLElement>('tbody tr'));
    expect(rows.map((row) => row.dataset.key)).toEqual(['k1', 'k2', 'k3', 'k4', 'k5']);
    const cell = (index: number, col: string): HTMLElement => rows[index].querySelector<HTMLElement>(`[data-col="${col}"]`)!;
    expect(cell(0, 'name').textContent).toBe('claude-code on laptop');
    expect(cell(0, 'kind').textContent).toBe('triage key');
    expect(cell(1, 'kind').textContent).toBe('read-only key');
    expect(cell(2, 'kind').textContent).toBe('full-access key');
    expect(cell(3, 'kind').textContent).toBe('read-only key');
    expect(cell(4, 'kind').textContent).toBe('full-access key');
    expect(cell(0, 'app').textContent).toBe('all apps');
    expect(cell(0, 'created').textContent).toBe('Oct 16');
    expect(cell(0, 'last').textContent).toBe('● active 2 min ago');
    expect(cell(0, 'last').querySelector('.agent-connection-active')).not.toBeNull();
    expect(cell(0, 'last').querySelector('[aria-hidden="true"]')?.textContent).toBe('●');
    expect(cell(1, 'last').textContent).toBe('○ last active 3 d ago');
    expect(cell(2, 'last').textContent).toBe('○ not used yet');
    expect(table.querySelectorAll('.agent-connection-active')).toHaveLength(1);
    expect(table.textContent).not.toContain('gone');
  });

  it('keeps the green window at fifteen minutes', async () => {
    const fixture = createFixture();
    fixture.keys = [key({ id: 'in', name: 'in', lastUsedAt: agoIso(14 * MINUTE) }), key({ id: 'out', name: 'out', lastUsedAt: agoIso(16 * MINUTE) })];
    const test = await mount({ fixture });
    const inside = test.ctx.screen.querySelector('tr[data-key="in"]')!;
    const outside = test.ctx.screen.querySelector('tr[data-key="out"]')!;
    expect(inside.querySelector('.agent-connection-active')).not.toBeNull();
    expect(outside.querySelector('.agent-connection-active')).toBeNull();
    expect(outside.querySelector('[data-col="last"]')?.textContent).toBe('○ last active 16 min ago');
  });

  it('says what to do when there are no keys', async () => {
    const test = await mount();
    expect(test.ctx.screen.querySelector('.cxk-table-empty')?.textContent).toBe('No access keys yet. Connect an agent above and its key appears here.');
  });

  it('revokes after a confirmation with the exact copy, reloads the table and refreshes the status', async () => {
    const fixture = createFixture();
    fixture.keys = [key({ id: 'k1', name: 'claude-code on laptop' }), key({ id: 'k2', name: 'other' })];
    statefulKeys(fixture);
    const test = await mount({ fixture });
    const refresh = vi.fn(async () => undefined);
    test.ctx.status.refresh = refresh;
    const row = test.ctx.screen.querySelector('tr[data-key="k1"]')!;
    buttonNamed(row, 'revoke').click();
    const dialog = modal(test);
    expect(dialog.textContent).toContain('revoke key');
    expect(dialog.querySelector('h2')?.textContent).toBe('Revoke claude-code on laptop?');
    expect(dialog.textContent).toContain('Your agent loses access at once.');
    expect(dialog.querySelector('.mdl-btn-danger')?.textContent).toBe('revoke key');
    expect(fixture.requests.some((request) => request.method === 'DELETE')).toBe(false);
    (dialog.querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'DELETE').map((request) => request.url)).toEqual(['/api/management/keys/k1']);
    expect(test.ctx.screen.querySelector('tr[data-key="k1"]')).toBeNull();
    expect(test.ctx.screen.querySelector('tr[data-key="k2"]')).not.toBeNull();
    expect(refresh).toHaveBeenCalled();
    expect(test.root.querySelector('[aria-modal="true"]')).toBeNull();
  });

  it('keeps the modal open with a mapped message when revoking fails', async () => {
    const fixture = createFixture();
    fixture.keys = [key({ id: 'k1', name: 'claude-code on laptop' })];
    fixture.route = ({ method }) => (method === 'DELETE' ? { status: 500, data: { error: 'boom' } } : undefined);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'revoke').click();
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(modal(test).querySelector('.mdl-error')?.textContent).toBe("Couldn't revoke this key. Try again.");
  });
});

describe('creating a key', () => {
  it('creates a triage key by default, shows it once and adds the row', async () => {
    const fixture = createFixture();
    const minted: Array<Record<string, unknown>> = [];
    statefulKeys(fixture, (body) => minted.push(body));
    const test = await mount({ fixture });
    const hint = (): string => test.ctx.screen.querySelector('#cxu-key-kind-hint')?.textContent ?? '';
    expect(hint()).toBe("Reads issues and records fixes. It can't change settings, delete data or start paid runs.");
    const name = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-key-name')!;
    name.value = 'ci agent';
    buttonNamed(test.ctx.screen, 'create key').click();
    await settle();
    expect(minted).toEqual([{ name: 'ci agent', scope: 'triage' }]);
    const once = test.ctx.screen.querySelector<HTMLElement>('.cxu-agent-once')!;
    expect(once.textContent).toContain('sk_live_once_1234');
    expect(once.textContent).toContain("Copy it now. You won't see it again.");
    buttonNamed(once, 'copy key').click();
    await settle();
    expect(written).toEqual(['sk_live_once_1234']);
    const rows = Array.from(test.ctx.screen.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('[data-col="name"]')?.textContent).toBe('ci agent');
    expect(rows[0].querySelector('[data-col="kind"]')?.textContent).toBe('triage key');
    expect(name.value).toBe('');
  });

  it('sends the chosen kind and shows its hint', async () => {
    const fixture = createFixture();
    const minted: Array<Record<string, unknown>> = [];
    statefulKeys(fixture, (body) => minted.push(body));
    const test = await mount({ fixture });
    const kind = test.ctx.screen.querySelector<HTMLSelectElement>('#cxu-key-kind')!;
    expect(Array.from(kind.options).map((option) => option.textContent)).toEqual(['triage key', 'read-only key', 'full-access key']);
    kind.value = 'readonly';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
    expect(test.ctx.screen.querySelector('#cxu-key-kind-hint')?.textContent).toBe('Reads reports and issues. Every change is refused.');
    kind.value = 'full';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
    expect(test.ctx.screen.querySelector('#cxu-key-kind-hint')?.textContent).toBe('Can change settings and data like you can.');
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-key-name')!.value = 'admin tool';
    buttonNamed(test.ctx.screen, 'create key').click();
    await settle();
    expect(minted).toEqual([{ name: 'admin tool', scope: 'full' }]);
  });

  it('asks for a name before sending anything', async () => {
    const fixture = createFixture();
    statefulKeys(fixture);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'create key').click();
    await settle();
    expect(test.ctx.screen.querySelector('#cxu-key-name-error')?.textContent).toBe('Enter a name for the key.');
    expect(fixture.requests.some((request) => request.method === 'POST')).toBe(false);
  });

  it('does not create two keys when the form is submitted twice at once', async () => {
    const fixture = createFixture();
    statefulKeys(fixture);
    const test = await mount({ fixture });
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-key-name')!.value = 'twice';
    const create = buttonNamed(test.ctx.screen, 'create key');
    create.click();
    create.click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'POST' && request.url === '/api/management/keys')).toHaveLength(1);
  });

  it('explains each key kind in a disclosure', async () => {
    const test = await mount();
    const details = Array.from(test.ctx.screen.querySelectorAll('details')).find((node) => node.querySelector('summary')?.textContent?.includes('what can each key do?'))!;
    const terms = Array.from(details.querySelectorAll('dt')).map((node) => node.textContent);
    expect(terms).toEqual(['triage key', 'read-only key', 'full-access key']);
    expect(details.textContent).toContain("Reads issues and records fixes. It can't change settings, delete data or start paid runs.");
    expect(details.textContent).toContain('Reads reports and issues. Every change is refused.');
    expect(details.textContent).toContain('Can change settings and data like you can.');
  });
});

describe('roles and failures', () => {
  it('shows platform origins only to operators, as a native table and not the classic card', async () => {
    const owner = await mount();
    expect(owner.ctx.screen.textContent).not.toContain('Platform origins (operators)');
    expect(owner.fixture.requests.some((request) => request.url === '/api/origins')).toBe(false);
    await owner.destroy();
    const fixture = createFixture();
    fixture.access = { ...fixture.access, operator: true };
    fixture.responses['/api/origins'] = { items: ['https://app.example.com'] };
    const operator = await mount({ fixture });
    await settle();
    const heading = Array.from(operator.ctx.screen.querySelectorAll('h2')).map((node) => node.textContent);
    expect(heading[heading.length - 1]).toBe('Platform origins (operators)');
    expect(operator.ctx.screen.querySelector('#origins-section')).toBeNull();
    expect(operator.ctx.screen.querySelector('.cxu-agent-operator .btn-small')).toBeNull();
    const table = operator.ctx.screen.querySelector('#cxu-agent-operator table.cxk-table')!;
    expect(Array.from(table.querySelectorAll('th')).map((node) => node.textContent)).toEqual(['origin', '']);
    expect(Array.from(table.querySelectorAll('tbody td[data-col="origin"]')).map((node) => node.textContent)).toEqual(['https://app.example.com']);
    expect(buttonNamed(table, 'remove').getAttribute('aria-label')).toBe('remove https://app.example.com');
    expect(operator.fixture.requests.filter((request) => request.url === '/api/origins')).toHaveLength(1);
  });

  it('shows members only the managed-by card and loads nothing', async () => {
    const test = await mount({ member: true });
    expect(visibleText(test)).toContain('Your workspace owner owner@example.com manages agent access.');
    expect(Array.from(test.ctx.screen.querySelectorAll('h2')).map((node) => node.textContent)).toEqual(['Agent access']);
    expect(test.ctx.screen.querySelector('table')).toBeNull();
    expect(test.ctx.screen.querySelector('[aria-label="agent connect line"]')).toBeNull();
    expect(test.fixture.requests.some((request) => request.url === '/api/management/keys')).toBe(false);
    expect(test.keys().some((binding) => binding.id === 'copy-connect-line')).toBe(false);
  });

  it('names the workspace owner generically when the address is unknown', async () => {
    const fixture = createFixture();
    fixture.access = { ...fixture.access, workspaceRole: 'member', ownerEmail: null };
    const test = await mount({ fixture });
    expect(visibleText(test)).toContain('The workspace owner manages agent access.');
  });

  it('hands an expired session to the shell', async () => {
    const fixture = createFixture();
    fixture.failPaths = [];
    fixture.route = ({ url }) => (url.pathname === '/api/management/keys' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const test = await mount({ fixture });
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });

  it('shows a retry block when the keys do not load, then the table after a retry', async () => {
    const fixture = createFixture();
    fixture.failPaths = ['/api/management/keys'];
    const test = await mount({ fixture });
    await new Promise((resolve) => setTimeout(resolve, 450));
    await settle();
    const block = test.ctx.screen.querySelector('.load-error');
    expect(block).not.toBeNull();
    fixture.failPaths = [];
    (test.ctx.screen.querySelector('.load-error-retry') as HTMLButtonElement).click();
    await settle();
    expect(test.ctx.screen.querySelector('.load-error')).toBeNull();
    expect(test.ctx.screen.querySelector('table')).not.toBeNull();
  });
});

describe('leaving the page', () => {
  it('drops the c key when the screen goes away', async () => {
    const test = await mount();
    expect(test.keys().some((binding) => binding.id === 'copy-connect-line')).toBe(true);
    written = [];
    const press = test.press;
    await test.destroy();
    press('c');
    await settle();
    expect(written).toEqual([]);
  });

  it('does not retry or request again when the screen is gone and the reload after a revoke fails', async () => {
    const fixture = createFixture();
    fixture.keys = [key({ id: 'k1', name: 'claude-code on laptop' })];
    statefulKeys(fixture);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'revoke').click();
    fixture.hold.push('/api/management/keys');
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(fixture.held.length).toBe(1);
    fixture.held[0].answer(200, { ok: true });
    await settle();
    expect(fixture.held.length).toBe(2);
    await test.destroy();
    const before = fixture.requests.length;
    fixture.held[1].answer(500, { error: 'boom' });
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 450));
    await settle();
    expect(fixture.requests.length).toBe(before);
  });

  it('puts focus on the keys heading after a revoke', async () => {
    const fixture = createFixture();
    fixture.keys = [key({ id: 'k1', name: 'claude-code on laptop' }), key({ id: 'k2', name: 'other' })];
    statefulKeys(fixture);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen.querySelector('tr[data-key="k1"]')!, 'revoke').click();
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(test.root.activeElement?.closest('#cxu-agent-keys')).not.toBeNull();
  });
});

describe('platform origins for operators', () => {
  const STEP_UP_REQUIRED = { status: 403, data: { error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' } };

  function origins(fixture: Fixture, start: string[], options: { steppedUp?: boolean; addNeedsCode?: boolean } = {}): { list: () => string[] } {
    let items = [...start];
    let steppedUp = options.steppedUp ?? true;
    let addNeedsCode = options.addNeedsCode ?? false;
    fixture.access = { ...fixture.access, operator: true };
    fixture.route = ({ method, url, body }) => {
      if (url.pathname === '/api/operator/step-up' && method === 'POST') {
        steppedUp = true;
        addNeedsCode = false;
        return { status: 200, data: { steppedUp: true, expiresAt: '2026-12-01T12:00:00.000Z' } };
      }
      if (url.pathname.startsWith('/api/origins') && !steppedUp) return STEP_UP_REQUIRED;
      if (url.pathname === '/api/origins' && method === 'POST' && addNeedsCode) return STEP_UP_REQUIRED;
      if (url.pathname === '/api/origins' && method === 'GET') return { status: 200, data: { items } };
      if (url.pathname === '/api/origins' && method === 'POST') {
        const origin = (body as { origin: string }).origin;
        if (origin.endsWith('.bad')) return { status: 400, data: { error: 'invalid origin' } };
        items = [...items, origin];
        return { status: 200, data: { ok: true } };
      }
      if (method === 'DELETE' && url.pathname.startsWith('/api/origins/')) {
        const origin = decodeURIComponent(url.pathname.slice('/api/origins/'.length));
        items = items.filter((item) => item !== origin);
        return { status: 200, data: { ok: true } };
      }
      return undefined;
    };
    return { list: () => items };
  }

  function rowsOf(test: ScreenTest): string[] {
    return Array.from(test.ctx.screen.querySelectorAll('#cxu-agent-operator tbody td[data-col="origin"]')).map((node) => node.textContent ?? '');
  }

  function enterCode(test: ScreenTest, code: string): void {
    const input = test.root.querySelector<HTMLInputElement>('#cx-step-up-code');
    if (!input) throw new Error('no step-up dialog is open');
    input.value = code;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  }

  it('asks an operator without a step-up for the code instead of loading the list', async () => {
    const fixture = createFixture();
    origins(fixture, ['https://a.example.com'], { steppedUp: false });
    const test = await mount({ fixture });
    const card = test.ctx.screen.querySelector('#cxu-agent-operator')!;
    expect(card.textContent).toContain('Platform origins need your authenticator code.');
    expect(card.querySelector('table')).toBeNull();
    expect(test.root.querySelector('#cx-step-up')).toBeNull();
    buttonNamed(card, 'enter code').click();
    await settle();
    expect(test.root.querySelector('#cx-step-up h2')?.textContent).toBe('Enter your authenticator code');
    expect(test.root.activeElement?.id).toBe('cx-step-up-code');
    enterCode(test, '123456');
    await settle();
    expect(test.root.querySelector('#cx-step-up')).toBeNull();
    expect(fixture.requests.filter((request) => request.url === '/api/operator/step-up').map((request) => request.body)).toEqual([{ code: '123456' }]);
    expect(rowsOf(test)).toEqual(['https://a.example.com']);
    expect(card.textContent).not.toContain('Platform origins need your authenticator code.');
  });

  it('asks for the code when adding needs it, then sends the origin once more', async () => {
    const fixture = createFixture();
    const state = origins(fixture, ['https://a.example.com'], { addNeedsCode: true });
    const test = await mount({ fixture });
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-origin')!.value = 'https://b.example.com';
    buttonNamed(test.ctx.screen.querySelector('#cxu-agent-operator')!, 'add origin').click();
    await settle();
    expect(test.root.querySelector('#cx-step-up')).not.toBeNull();
    enterCode(test, '654321');
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'POST' && request.url === '/api/origins').map((request) => request.body)).toEqual([{ origin: 'https://b.example.com' }, { origin: 'https://b.example.com' }]);
    expect(state.list()).toEqual(['https://a.example.com', 'https://b.example.com']);
    expect(rowsOf(test)).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('adds an origin through a guarded form with the field origin and the button add origin', async () => {
    const fixture = createFixture();
    const state = origins(fixture, ['https://a.example.com']);
    const test = await mount({ fixture });
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-origin')!;
    expect(test.ctx.screen.querySelector('label[for="cxu-origin"]')?.textContent).toBe('origin');
    input.value = 'https://b.example.com';
    buttonNamed(test.ctx.screen.querySelector('#cxu-agent-operator')!, 'add origin').click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'POST' && request.url === '/api/origins').map((request) => request.body)).toEqual([{ origin: 'https://b.example.com' }]);
    expect(state.list()).toEqual(['https://a.example.com', 'https://b.example.com']);
    expect(rowsOf(test)).toEqual(['https://a.example.com', 'https://b.example.com']);
    expect(input.value).toBe('');
  });

  it('asks for an origin like https://app.example.com before sending anything', async () => {
    const fixture = createFixture();
    origins(fixture, []);
    const test = await mount({ fixture });
    const add = (): void => buttonNamed(test.ctx.screen.querySelector('#cxu-agent-operator')!, 'add origin').click();
    add();
    await settle();
    expect(test.ctx.screen.querySelector('#cxu-origin-error')?.textContent).toBe('Enter an origin like https://app.example.com.');
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-origin')!.value = 'ftp://files.example.com';
    add();
    await settle();
    expect(test.ctx.screen.querySelector('#cxu-origin-error')?.textContent).toBe('Enter an origin like https://app.example.com.');
    expect(fixture.requests.some((request) => request.method === 'POST')).toBe(false);
  });

  it('maps a refused origin to the same sentence in the form alert and never shows the raw answer', async () => {
    const fixture = createFixture();
    origins(fixture, []);
    const test = await mount({ fixture });
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-origin')!.value = 'https://nope.bad';
    buttonNamed(test.ctx.screen.querySelector('#cxu-agent-operator')!, 'add origin').click();
    await settle();
    const alert = test.ctx.screen.querySelector('#cxu-agent-operator .form-alert')!;
    expect(alert.textContent).toBe('Enter an origin like https://app.example.com.');
    expect(alert.textContent).not.toMatch(/invalid origin/i);
  });

  it('removes after a danger confirmation naming the origin', async () => {
    const fixture = createFixture();
    const state = origins(fixture, ['https://a.example.com', 'https://b.example.com']);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen.querySelector('tr[data-key="https://a.example.com"]')!, 'remove').click();
    const dialog = modal(test);
    expect(dialog.querySelector('h2')?.textContent).toBe('Remove https://a.example.com?');
    expect(dialog.querySelector('.mdl-btn-danger')?.textContent).toBe('remove origin');
    expect(fixture.requests.some((request) => request.method === 'DELETE')).toBe(false);
    (dialog.querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'DELETE').map((request) => request.url)).toEqual(['/api/origins/https%3A%2F%2Fa.example.com']);
    expect(state.list()).toEqual(['https://b.example.com']);
    expect(rowsOf(test)).toEqual(['https://b.example.com']);
    expect(test.root.querySelector('[aria-modal="true"]')).toBeNull();
    expect(test.root.activeElement?.textContent).toBe('Platform origins (operators)');
  });

  it('keeps the confirmation open with a mapped message when removing fails', async () => {
    const fixture = createFixture();
    origins(fixture, ['https://a.example.com']);
    const inner = fixture.route!;
    fixture.route = (request) => (request.method === 'DELETE' ? { status: 500, data: { error: 'boom' } } : inner(request));
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'remove').click();
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(modal(test).querySelector('.mdl-error')?.textContent).toBe("Couldn't remove this origin. Try again.");
    expect(rowsOf(test)).toEqual(['https://a.example.com']);
  });

  it('says so when no origin is added and when the list does not load', async () => {
    const fixture = createFixture();
    origins(fixture, []);
    const test = await mount({ fixture });
    expect(test.ctx.screen.querySelector('#cxu-agent-operator .cxk-table-empty')?.textContent).toBe('No platform origins added.');
    await test.destroy();
    const failing = createFixture();
    origins(failing, []);
    const inner = failing.route!;
    let broken = true;
    failing.route = (request) => (broken && request.url.pathname === '/api/origins' ? { status: 500, data: { error: 'boom' } } : inner(request));
    const down = await mount({ fixture: failing });
    await new Promise((resolve) => setTimeout(resolve, 450));
    await settle();
    expect(down.ctx.screen.querySelector('#cxu-agent-operator .load-error')).not.toBeNull();
    broken = false;
    (down.ctx.screen.querySelector('#cxu-agent-operator .load-error-retry') as HTMLButtonElement).click();
    await settle();
    expect(down.ctx.screen.querySelector('#cxu-agent-operator .cxk-table-empty')?.textContent).toBe('No platform origins added.');
  });

  it('hands an expired session to the shell', async () => {
    const fixture = createFixture();
    origins(fixture, []);
    const inner = fixture.route!;
    fixture.route = (request) => (request.url.pathname === '/api/origins' ? { status: 401, data: { error: 'unauthorized' } } : inner(request));
    const test = await mount({ fixture });
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });
});

describe('the client tag on access keys', () => {
  it('shows the agent slug next to the name of a key that was made by connecting an agent', async () => {
    const fixture = createFixture();
    fixture.keys = [
      key({ id: 'k1', name: 'claude-code on laptop', client: 'claude-code' }),
      key({ id: 'k2', name: 'codex box', client: 'codex' }),
      key({ id: 'k3', name: 'cursor box', client: 'cursor' }),
      key({ id: 'k4', name: 'manual key', client: null }),
      key({ id: 'k5', name: 'old key' }),
      key({ id: 'k6', name: 'other agent', client: 'other' })
    ];
    const test = await mount({ fixture });
    const tag = (id: string): string | null => test.ctx.screen.querySelector(`tr[data-key="${id}"] [data-col="name"] .cxu-key-client`)?.textContent ?? null;
    expect([tag('k1'), tag('k2'), tag('k3'), tag('k4'), tag('k5'), tag('k6')]).toEqual(['claude-code', 'codex', 'cursor', null, null, null]);
    const first = test.ctx.screen.querySelector('tr[data-key="k1"] [data-col="name"]')!;
    expect(first.querySelector('.cxu-key-name')?.textContent).toBe('claude-code on laptop');
    expect(test.ctx.screen.querySelector('tr[data-key="k1"] [data-col="last"]')?.textContent).toBe('○ not used yet');
  });

  it('names the app a connected key was made through as where it came from, not as its scope', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], name: 'Shop' }];
    fixture.keys = [
      key({ id: 'k1', name: 'Claude Code on studio-laptop.local · Shop', client: 'claude-code' }),
      key({ id: 'k2', name: 'manual · staging', client: null })
    ];
    const test = await mount({ fixture });
    const cell = (id: string): Element => test.ctx.screen.querySelector(`tr[data-key="${id}"] [data-col="name"]`)!;
    expect(cell('k1').querySelector('.cxu-key-name')?.textContent).toBe('Claude Code on studio-laptop.local');
    expect(cell('k1').querySelector('.cxu-key-origin')?.textContent).toBe('connected from Shop');
    expect(cell('k1').textContent).not.toContain(' · ');
    expect(test.ctx.screen.querySelector('tr[data-key="k1"] [data-col="app"]')?.textContent).toBe('all apps');
    expect(cell('k2').querySelector('.cxu-key-name')?.textContent).toBe('manual · staging');
    expect(cell('k2').querySelector('.cxu-key-origin')).toBeNull();
  });

  it('splits only at the name of an app the console knows, including an app whose own name has a separator', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], name: 'Shop · EU' }, { ...fixture.projects[0], id: 'p2', name: 'EU' }];
    fixture.keys = [key({ id: 'k1', name: 'Claude Code on studio-laptop.local · Shop · EU', client: 'claude-code' })];
    const test = await mount({ fixture });
    const cell = test.ctx.screen.querySelector('tr[data-key="k1"] [data-col="name"]')!;
    expect(cell.querySelector('.cxu-key-name')?.textContent).toBe('Claude Code on studio-laptop.local');
    expect(cell.querySelector('.cxu-key-origin')?.textContent).toBe('connected from Shop · EU');
  });

  it('shows the full name with no origin line for a truncated name, a renamed app or an unknown app', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], name: 'Shop Delivery Dashboard' }];
    fixture.keys = [
      key({ id: 'k1', name: 'Claude Code on a-very-long-studio-laptop.local · Shop Del', client: 'claude-code' }),
      key({ id: 'k2', name: 'Claude Code on studio-laptop.local · Old Name', client: 'claude-code' }),
      key({ id: 'k3', name: 'Shop Delivery Dashboard', client: 'claude-code' })
    ];
    const test = await mount({ fixture });
    for (const [id, name] of [['k1', 'Claude Code on a-very-long-studio-laptop.local · Shop Del'], ['k2', 'Claude Code on studio-laptop.local · Old Name'], ['k3', 'Shop Delivery Dashboard']]) {
      const cell = test.ctx.screen.querySelector(`tr[data-key="${id}"] [data-col="name"]`)!;
      expect(cell.querySelector('.cxu-key-name')?.textContent).toBe(name);
      expect(cell.querySelector('.cxu-key-origin')).toBeNull();
    }
  });

  it('shows full names when the app list does not load', async () => {
    const fixture = createFixture();
    fixture.failPaths = ['/api/projects'];
    fixture.keys = [key({ id: 'k1', name: 'Claude Code on studio-laptop.local · Demo', client: 'claude-code' })];
    const test = await mount({ fixture });
    const cell = test.ctx.screen.querySelector('tr[data-key="k1"] [data-col="name"]');
    expect(cell?.querySelector('.cxu-key-name')?.textContent).toBe('Claude Code on studio-laptop.local · Demo');
  });
});
