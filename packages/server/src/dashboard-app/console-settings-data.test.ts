// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { consoleAppSettingsStyles } from './console-app-settings-styles';

const exportState = vi.hoisted(() => ({ run: null as null | (() => Promise<Blob>) }));

vi.mock('./projects-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./projects-api')>()),
  exportProjectData: () => exportState.run!()
}));

let current: ScreenTest | null = null;
let downloads: string[] = [];

beforeEach(() => {
  downloads = [];
  exportState.run = async () => new Blob(['{}'], { type: 'application/json' });
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

const SEARCH = '?ui=console&view=settings&section=data&project=p1';
const MB = 1048576;

function fixtureWith(storage: Record<string, unknown> = { usedBytes: 5.5 * MB, objectCount: 12, quotaBytes: 1073741824 }, top: unknown[] = []): Fixture {
  const fixture = createFixture();
  fixture.projects = [{ ...fixture.projects[0], name: 'Pocket Recipes' }];
  fixture.responses['/api/storage'] = storage;
  fixture.responses['/api/storage/top'] = { items: top, orphanUploadHours: 48 };
  return fixture;
}

async function mount(fixture: Fixture = fixtureWith(), options: { member?: boolean } = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-data')).dataScreen, { search: SEARCH, fixture, ...options });
  return current;
}

function object(over: Record<string, unknown>): Record<string, unknown> {
  return { ref: 'shots/a', project: 'p1', projectName: 'Pocket Recipes', kind: 'shots', size: 2 * MB, submission_id: 'r1', title: 'Checkout button does nothing', created_at: '2026-10-01T00:00:00Z', ...over };
}

function open(test: ScreenTest): void {
  const details = test.ctx.screen.querySelector<HTMLDetailsElement>('details')!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
}

describe('data screen: storage', () => {
  it('renders the header, storage and export cards without classic chrome', async () => {
    const test = await mount();
    const root = test.ctx.screen;
    expect(text(root.querySelector('h1'))).toContain('data');
    expect(root.querySelector('.cx-page.cxa-data')).not.toBeNull();
    expect(root.querySelector('.settings-tabs, .settings-heading, .section-card')).toBeNull();
    expect(Array.from(root.querySelectorAll('.cxk-card-heading')).map((node) => text(node))).toEqual(['Storage', 'Export']);
  });

  it('formats the usage line and shows the meter', async () => {
    const test = await mount();
    expect(text(test.ctx.screen.querySelector('.cxa-data-usage'))).toBe('5.5 MB of 1 GB · 12 files');
    const meter = test.ctx.screen.querySelector('[role="meter"]')!;
    expect(meter.getAttribute('aria-label')).toBe('storage');
    expect(meter.getAttribute('aria-valuemax')).toBe(String(1073741824));
    expect(meter.getAttribute('aria-valuetext')).toBe('5.5 MB of 1 GB');
  });

  it('writes below 0.1 MB as <0.1 MB and singular file', async () => {
    const test = await mount(fixtureWith({ usedBytes: 2048, objectCount: 1, quotaBytes: 100 * MB }));
    expect(text(test.ctx.screen.querySelector('.cxa-data-usage'))).toBe('<0.1 MB of 100 MB · 1 file');
  });

  it('writes the same numbers as billing for the same account and keeps a visible fill for a non-zero meter', async () => {
    const test = await mount(fixtureWith({ usedBytes: 40_000, objectCount: 1, quotaBytes: 1073741824 }));
    expect(text(test.ctx.screen.querySelector('.cxa-data-usage'))).toBe('<0.1 MB of 1 GB · 1 file');
    const bar = test.ctx.screen.querySelector('.cxa-data-meter .ui-meter')!;
    expect(bar.getAttribute('data-nonzero')).toBe('true');
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-data-meter \.ui-meter-compact \{ display: flex; max-width: 240px; \}/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-data-meter \.ui-meter-compact \.ui-meter-track \{ width: auto; \}/);
    expect(consoleAppSettingsStyles).not.toMatch(/\.cxa-data-meter[^{]*\.ui-meter-track \{ width: min\(/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-data-meter \.ui-meter\[data-nonzero="true"\] \.ui-meter-fill \{ min-width: 2px/);
    const empty = await mount(fixtureWith({ usedBytes: 0, objectCount: 0, quotaBytes: 1073741824 }));
    expect(text(empty.ctx.screen.querySelector('.cxa-data-usage'))).toBe('0 MB of 1 GB · 0 files');
    expect(empty.ctx.screen.querySelector('.cxa-data-meter .ui-meter')!.getAttribute('data-nonzero')).toBeNull();
  });

  it('leaves the quota and the meter out when there is no limit', async () => {
    const test = await mount(fixtureWith({ usedBytes: 3 * MB, objectCount: 2, quotaBytes: -1 }));
    expect(text(test.ctx.screen.querySelector('.cxa-data-usage'))).toBe('3 MB · 2 files');
    expect(test.ctx.screen.querySelector('[role="meter"]')).toBeNull();
  });

  it('shows a retry when storage cannot be loaded and keeps export available', async () => {
    const fixture = fixtureWith();
    fixture.failPaths = ['/api/storage'];
    const test = await mount(fixture);
    expect(text(test.ctx.screen.querySelector('.cxa-data-storage-body'))).toContain("Couldn't load storage.");
    expect(Array.from(test.ctx.screen.querySelectorAll('button')).some((node) => text(node).startsWith('export data'))).toBe(true);
  });

  it('loads the largest files only when the disclosure opens and lists titles in Inter', async () => {
    const top = [
      object({}),
      object({ ref: 'replays/b', kind: 'replays', size: 0.3 * MB, submission_id: null, title: null, created_at: '2026-01-01T00:00:00Z' })
    ];
    const test = await mount(fixtureWith(undefined, top));
    expect(test.fixture.requests.some((request) => request.url.startsWith('/api/storage/top'))).toBe(false);
    open(test);
    await settle();
    expect(test.fixture.requests.filter((request) => request.url.startsWith('/api/storage/top'))).toHaveLength(1);
    const rows = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxa-data-file'));
    expect(rows).toHaveLength(2);
    expect(text(rows[0].querySelector('.cxa-data-file-title'))).toBe('Checkout button does nothing');
    expect(text(rows[0].querySelector('.cxa-data-file-meta'))).toMatch(/^screenshot · 2 MB · \w{3} \d{1,2}$/);
    expect(rows[0].querySelector('.tag')).toBeNull();
    expect(text(rows[1].querySelector('.cxa-data-file-name'))).toBe('Unattached replay');
    expect(text(rows[1].querySelector('.tag'))).toBe('[orphaned]');
    expect(text(rows[1].querySelector('.cxa-data-file-meta'))).toMatch(/^replay · 0\.3 MB · /);
    expect(rows.map((row) => text(row.querySelector('button')))).toEqual(['delete', 'delete']);
    expect(rows[0].querySelector('button')!.classList.contains('ui-btn-danger')).toBe(true);
    open(test);
    await settle();
    expect(test.fixture.requests.filter((request) => request.url.startsWith('/api/storage/top'))).toHaveLength(1);
  });

  it('links a file title to its report and leaves an orphan unlinked', async () => {
    const top = [object({}), object({ ref: 'shots/b', submission_id: null, title: null })];
    const test = await mount(fixtureWith(undefined, top));
    open(test);
    await settle();
    const names = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxa-data-file-name'));
    expect(names[0].tagName).toBe('A');
    expect(names[0].getAttribute('href')).toContain('id=r1');
    expect(names[0].hasAttribute('data-cx-nav')).toBe(true);
    expect(names[0].closest('.cxa-data-file-title')).not.toBeNull();
    expect(names[1].tagName).toBe('SPAN');
  });

  it('keeps usage, meter and the file list hidden until storage has loaded', async () => {
    const fixture = fixtureWith();
    fixture.hold = ['/api/storage'];
    const test = await mount(fixture);
    const hidden = (selector: string): boolean => test.ctx.screen.querySelector<HTMLElement>(selector)!.hidden;
    expect(hidden('.cxa-data-usage')).toBe(true);
    expect(hidden('.cxa-data-meter')).toBe(true);
    expect(hidden('details')).toBe(true);
    for (const held of fixture.held) held.release();
    await settle();
    expect(hidden('.cxa-data-usage')).toBe(false);
    expect(hidden('details')).toBe(false);
  });

  it('does not touch the page when storage resolves after the screen was left', async () => {
    const fixture = fixtureWith();
    fixture.hold = ['/api/storage'];
    const test = await mount(fixture);
    await test.destroy();
    const before = test.ctx.screen.innerHTML;
    for (const held of fixture.held) held.release();
    await settle();
    expect(test.ctx.screen.innerHTML).toBe(before);
    expect(test.calls.toasts).toHaveLength(0);
    expect(test.calls.authErrors).toBe(0);
  });

  it('routes an auth error from the storage load, the file list, a delete and the clean-up to the shell', async () => {
    const unauthorised = { status: 401, data: { error: 'unauthorized' } };
    const storage = await mount(Object.assign(fixtureWith(), { route: ({ url }: { url: URL }) => (url.pathname === '/api/storage' ? unauthorised : undefined) }));
    expect(storage.calls.authErrors).toBe(1);
    await storage.destroy();

    const list = await mount(Object.assign(fixtureWith(), { route: ({ url }: { url: URL }) => (url.pathname === '/api/storage/top' ? unauthorised : undefined) }));
    open(list);
    await settle();
    expect(list.calls.authErrors).toBe(1);
    await list.destroy();

    const remove = await mount(Object.assign(fixtureWith(undefined, [object({})]), { route: ({ method }: { method: string }) => (method === 'DELETE' ? unauthorised : undefined) }));
    open(remove);
    await settle();
    remove.ctx.screen.querySelector<HTMLButtonElement>('.cxa-data-file button')!.click();
    remove.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(remove.calls.authErrors).toBe(1);
    await remove.destroy();

    const clean = await mount(Object.assign(fixtureWith(), { route: ({ method }: { method: string }) => (method === 'POST' ? unauthorised : undefined) }));
    Array.from(clean.ctx.screen.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node) === 'clean up orphaned files in all apps')!.click();
    clean.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(clean.calls.authErrors).toBe(1);
  });

  it('sets file titles in the sans font and file facts in mono', () => {
    const title = consoleAppSettingsStyles.match(/\.cxa-data-file-title\s*\{[^}]*\}/)?.[0] ?? '';
    const meta = consoleAppSettingsStyles.match(/\.cxa-data-file-meta\s*\{[^}]*\}/)?.[0] ?? '';
    expect(title).toContain('var(--font-sans)');
    expect(title).not.toContain('var(--font-mono)');
    expect(meta).toContain('var(--font-mono)');
  });

  it('hides delete on an orphan that may still be uploading', async () => {
    const fresh = new Date(Date.now() - 3600_000).toISOString();
    const test = await mount(fixtureWith(undefined, [object({ ref: 'shots/c', submission_id: null, title: null, created_at: fresh })]));
    open(test);
    await settle();
    expect(test.ctx.screen.querySelector('.cxa-data-file button')).toBeNull();
  });

  it('confirms before deleting a file, then reloads the usage', async () => {
    const fixture = fixtureWith(undefined, [object({})]);
    fixture.route = ({ method, url }) => (method === 'DELETE' && url.pathname === '/api/storage/objects/shots%2Fa' ? { status: 200, data: { ok: true } } : undefined);
    const test = await mount(fixture);
    open(test);
    await settle();
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxa-data-file button')!.click();
    const overlay = test.root.querySelector<HTMLElement>('.mdl-overlay')!;
    expect(text(overlay.querySelector('.mdl-eyebrow'))).toBe('delete file');
    expect(text(overlay.querySelector('.mdl-btn-danger'))).toBe('delete file');
    expect(fixture.requests.some((request) => request.method === 'DELETE')).toBe(false);
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'DELETE').map((request) => request.url)).toEqual(['/api/storage/objects/shots%2Fa']);
    expect(test.root.querySelector('.mdl-overlay')).toBeNull();
  });

  it('cleans up orphaned files in all apps after a confirm and reports the count', async () => {
    const fixture = fixtureWith();
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/storage/cleanup' ? { status: 200, data: { removed: 3 } } : undefined);
    const test = await mount(fixture);
    const clean = Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node) === 'clean up orphaned files in all apps')!;
    expect(clean.classList.contains('ui-btn-secondary')).toBe(true);
    clean.click();
    expect(fixture.requests.some((request) => request.method === 'POST')).toBe(false);
    const overlay = test.root.querySelector<HTMLElement>('.mdl-overlay')!;
    expect(text(overlay.querySelector('.mdl-body'))).toContain('every app');
    expect(text(overlay.querySelector('.mdl-body'))).not.toContain('never attached');
    expect(text(overlay.querySelector('.mdl-body'))).toContain('Files from reports still being sent are kept.');
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'POST' && request.url === '/api/storage/cleanup')).toHaveLength(1);
    expect(text(test.ctx.screen.querySelector('.cxa-data-cleanup-status'))).toBe('✓ removed 3 orphaned files');
  });
});

describe('data screen: export', () => {
  function exportButton(test: ScreenTest): HTMLButtonElement {
    return Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node).startsWith('export data'))!;
  }

  it('describes the export and shows the E key hint without registering a key', async () => {
    const test = await mount();
    expect(text(test.ctx.screen)).toContain('Export everything in this app as JSON: reports, issues, AI summaries and recorded fixes.');
    const button = exportButton(test);
    expect(text(button.querySelector('.ui-btn-label'))).toBe('export data');
    expect(text(button.querySelector('.hint'))).toBe('E');
    expect(test.keys().some((binding) => binding.keys.join('') === 'e')).toBe(false);
  });

  it('shows exporting while it runs, then downloads the file and says so', async () => {
    let release: () => void = () => undefined;
    exportState.run = () => new Promise<Blob>((resolve) => { release = () => resolve(new Blob(['{}'])); });
    const test = await mount();
    const button = exportButton(test);
    button.click();
    await settle();
    expect(text(button.querySelector('.ui-btn-label'))).toBe('exporting');
    expect(button.getAttribute('aria-busy')).toBe('true');
    button.click();
    release();
    await settle();
    expect(downloads).toEqual(['testosaurus-pocket-recipes-export.json']);
    expect(text(button.querySelector('.ui-btn-label'))).toBe('export data');
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(text(test.ctx.screen.querySelector('.cxa-data-export-status'))).toBe('✓ downloaded testosaurus-pocket-recipes-export.json');
  });

  it('shows a mapped error in the status line', async () => {
    exportState.run = async () => {
      const { ApiError } = await import('./http');
      throw new ApiError(500, null, 'boom');
    };
    const test = await mount();
    exportButton(test).click();
    await settle();
    expect(downloads).toEqual([]);
    expect(text(test.ctx.screen.querySelector('.cxa-data-export-status'))).toBe('✗ Something went wrong on our side. Try again in a minute.');
  });
});

describe('data screen: export auth', () => {
  it('routes an auth error from the export to the shell', async () => {
    exportState.run = async () => {
      const { AuthError } = await import('./http');
      throw new AuthError();
    };
    const test = await mount();
    Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node).startsWith('export data'))!.click();
    await settle();
    expect(test.calls.authErrors).toBe(1);
  });
});

describe('data screen: member view', () => {
  it('shows only the export', async () => {
    const test = await mount(fixtureWith(), { member: true });
    expect(Array.from(test.ctx.screen.querySelectorAll('.cxk-card-heading')).map((node) => text(node))).toEqual(['Export']);
    expect(test.fixture.requests.some((request) => request.url.startsWith('/api/storage'))).toBe(false);
    expect(test.ctx.screen.querySelector('details')).toBeNull();
  });
});
