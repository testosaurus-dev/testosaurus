// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, createServer, mountManual, token } from './console-setup-manual-test-kit';
import type { ManualTest } from './console-setup-manual-test-kit';
import { settle, shutdown, text } from './console-test-kit';

let current: ManualTest | null = null;

afterEach(async () => {
  vi.restoreAllMocks();
  vi.doUnmock('./installation');
  await current?.destroy();
  current = null;
  await shutdown();
});

async function atInstall(options: { tokens?: ReturnType<typeof token>[]; hosts?: string[]; versionFailures?: number } = {}): Promise<ManualTest> {
  const server = createServer();
  server.tokens = options.tokens ?? [];
  server.versionFailures = options.versionFailures ?? 0;
  current = await mountManual({ server });
  await createApp(current, options.hosts ?? ['localhost']);
  await settle();
  return current;
}

function heading(test: ManualTest): string {
  return text(test.root.querySelector('h1')).replace(/^›\s*/, '');
}

function tabNames(test: ManualTest): string[] {
  return Array.from(test.root.querySelectorAll('[role="tab"]')).map((item) => text(item));
}

function button(test: ManualTest, label: string): HTMLButtonElement {
  return Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === label)!;
}

describe('manual setup step 2: install', () => {
  it('shows the heading with focus, the step strip and the default tab', async () => {
    const test = await atInstall({ tokens: [token()] });
    expect(heading(test)).toBe('add the widget');
    expect(test.shadow.activeElement).toBe(test.root.querySelector('h1'));
    expect(Array.from(test.canvas.foot.querySelectorAll('li')).map((item) => text(item))).toEqual(['✓ 1 name', '› 2 install', '3 verify']);
    expect(tabNames(test)).toEqual(['paste it yourself', 'ask your coding agent']);
    expect(test.root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('paste it yourself');
  });

  it('has no npm tab while the package is unpublished', async () => {
    const test = await atInstall({ tokens: [token()] });
    expect(tabNames(test)).not.toContain('npm');
  });

  it('adds the npm tab when the package is published', async () => {
    const actual = await vi.importActual<typeof import('./installation')>('./installation');
    vi.doMock('./installation', () => ({ ...actual, NPM_SDK_PUBLISHED: true, snippets: (...args: Parameters<typeof actual.snippets>) => ({ ...actual.snippets(...args), npm: "import { init } from 'testosaurus-sdk';" }) }));
    const test = await atInstall({ tokens: [token()] });
    expect(tabNames(test)).toEqual(['paste it yourself', 'ask your coding agent', 'npm']);
    const panel = test.root.querySelector<HTMLElement>('#cxq-install-panel-npm')!;
    expect(panel.textContent).toContain('npm install testosaurus-sdk');
    expect(panel.textContent).toContain("import { init } from 'testosaurus-sdk';");
  });

  it('uses the app token that exists and mints none', async () => {
    const test = await atInstall({ tokens: [token({ token: 'tok_public_one' })] });
    expect(test.requests('POST', '/api/projects/p7/tokens')).toHaveLength(0);
    expect((test.root.querySelector('#cxq-token') as HTMLInputElement).value).toBe('tok_public_one');
  });

  it('skips revoked tokens', async () => {
    const test = await atInstall({ tokens: [token({ id: 't0', token: 'tok_revoked', revoked_at: '2026-10-19T10:00:00Z' }), token({ id: 't1', token: 'tok_live' })] });
    expect(test.requests('POST', '/api/projects/p7/tokens')).toHaveLength(0);
    expect((test.root.querySelector('#cxq-token') as HTMLInputElement).value).toBe('tok_live');
  });

  it('mints one app token named Web application only when none exists', async () => {
    const test = await atInstall();
    expect(test.requests('POST', '/api/projects/p7/tokens')).toEqual([{ url: '/api/projects/p7/tokens', body: { name: 'Web application' } }]);
    expect((test.root.querySelector('#cxq-token') as HTMLInputElement).value).toBe('tok_public_new');
  });

  it('labels the token row and its copy button', async () => {
    const test = await atInstall({ tokens: [token()] });
    expect(text(test.root.querySelector('label[for="cxq-token"]'))).toBe('app token · safe to ship in your page');
    expect(text(test.root.querySelector('.ui-field .ui-copy'))).toContain('copy token');
  });

  it('shows the script tag from snippets with copy snippet', async () => {
    const test = await atInstall({ tokens: [token()], hosts: ['localhost'] });
    const { snippets } = await import('./installation');
    const expected = snippets('tok_public_one', { url: '/sdk/testosaurus.abc.js' }, 'localhost');
    const panel = test.root.querySelector<HTMLElement>('#cxq-install-panel-paste')!;
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('code')?.textContent).toBe(expected.script);
    expect(text(panel.querySelector('.ui-copy'))).toContain('copy snippet');
    expect(panel.querySelector('code')?.textContent).toContain('tok_public_one');
  });

  it('shows the agent prompt, copy prompt and the line that hands over to the agent path', async () => {
    const test = await atInstall({ tokens: [token()], hosts: ['localhost'] });
    const { snippets } = await import('./installation');
    const expected = snippets('tok_public_one', { url: '/sdk/testosaurus.abc.js' }, 'localhost');
    (test.root.querySelector('#cxq-install-tab-agent') as HTMLButtonElement).click();
    const panel = test.root.querySelector<HTMLElement>('#cxq-install-panel-agent')!;
    expect(panel.hidden).toBe(false);
    expect(test.root.querySelector<HTMLElement>('#cxq-install-panel-paste')!.hidden).toBe(true);
    expect(panel.querySelector('code')?.textContent).toBe(expected.agent);
    expect(text(panel.querySelector('.ui-copy'))).toContain('copy prompt');
    expect(text(panel.querySelector('.cxq-agent-line'))).toBe('Let Claude Code do the whole setup');
    expect(tabNames(test)).not.toContain(text(panel.querySelector('.cxq-agent-line button')));
    panel.querySelector<HTMLButtonElement>('.cxq-agent-line button')!.click();
    expect(test.calls.choosePath).toEqual(['agent']);
  });

  it('lets the whole snippet show while the long agent prompt scrolls with a cue and whole lines', async () => {
    const test = await atInstall({ tokens: [token()] });
    expect(test.root.querySelector('#cxq-install-panel-paste')!.classList.contains('cxq-panel-paste')).toBe(true);
    expect(test.root.querySelector('#cxq-install-panel-agent')!.classList.contains('cxq-panel-agent')).toBe(true);
    const { consoleSetupManualStyles } = await import('./console-setup-manual-styles');
    expect(consoleSetupManualStyles).not.toMatch(/\.cxq-panel \.ui-code-scroll \{[^}]*max-height/);
    const agentRule = consoleSetupManualStyles.split('\n').find((line) => line.startsWith('.cxq-manual .cxq-panel-agent .ui-code-scroll'))!;
    expect(agentRule).toContain('max-height: calc(24px + 12 * 20px)');
    expect(agentRule).toContain('no-repeat local');
    expect(agentRule).toContain('no-repeat scroll');
  });

  it('keeps the token and its copy button inside one box on narrow screens', async () => {
    const { consoleSetupManualStyles } = await import('./console-setup-manual-styles');
    const narrow = consoleSetupManualStyles.slice(consoleSetupManualStyles.indexOf('@media (max-width: 640px), (pointer: coarse)'));
    expect(narrow).toContain('.cxq-manual .ui-field-readonly .ui-field-control { flex-direction: column;');
    expect(narrow).toContain('.cxq-manual .ui-field-readonly .ui-copy { position: static;');
    expect(narrow).toContain('font-size: clamp(10px, 2.8vw, 12px)');
  });

  it('goes on to the test report with the primary button', async () => {
    const test = await atInstall({ tokens: [token()] });
    const next = button(test, 'Next: send a test report⏎');
    expect(next.getAttribute('aria-keyshortcuts')).toBe('Enter');
    next.click();
    await settle();
    expect(heading(test)).toBe('send a test report');
    expect(Array.from(test.canvas.foot.querySelectorAll('li')).map((item) => text(item))).toEqual(['✓ 1 name', '✓ 2 install', '› 3 verify']);
  });

  it('keeps the app and offers another try when the snippet cannot be prepared', async () => {
    const test = await atInstall({ tokens: [token()], versionFailures: 1 });
    expect(text(test.root.querySelector('[role="alert"]'))).toContain("Couldn't prepare the snippet. Your app is saved.");
    button(test, 'try again').click();
    await settle();
    expect(test.root.querySelector('#cxq-install-panel-paste')).not.toBeNull();
    expect(test.requests('POST', '/api/projects')).toHaveLength(1);
  });

  it('uses only builder words', async () => {
    const test = await atInstall({ tokens: [token()] });
    const copy = test.root.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.ui-code').forEach((block) => block.remove());
    expect(text(copy)).not.toMatch(/project|submission|distillation|bootstrap token|connections|issue destinations|management key|server default|overage/i);
  });

  it('offers finish later', async () => {
    const test = await atInstall({ tokens: [token()] });
    button(test, 'finish later').click();
    expect(test.calls.finishLater).toBe(1);
  });
});
