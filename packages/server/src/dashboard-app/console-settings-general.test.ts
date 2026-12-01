// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let current: ScreenTest | null = null;

afterEach(async () => {
  await current?.destroy();
  current = null;
  await shutdown();
});

const SEARCH = '?ui=console&view=settings&section=general&project=p1';

function fixtureWith(project: Record<string, unknown> = {}): Fixture {
  const fixture = createFixture();
  fixture.projects = [{ ...fixture.projects[0], name: 'Pocket Recipes', submission_count: 15, ...project }];
  return fixture;
}

async function mount(fixture: Fixture = fixtureWith(), options: { member?: boolean; width?: number } = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-general')).generalScreen, { search: SEARCH, fixture, ...options });
  return current;
}

function byText(root: ParentNode, selector: string, label: string): HTMLElement {
  const found = Array.from(root.querySelectorAll<HTMLElement>(selector)).find((node) => text(node) === label || text(node).startsWith(label));
  if (!found) throw new Error(`no ${selector} with text ${label}`);
  return found;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function requestsTo(fixture: Fixture, path: string, method: string): unknown[] {
  return fixture.requests.filter((request) => request.url === path && request.method === method).map((request) => request.body);
}

function modal(test: ScreenTest): HTMLElement {
  const found = test.root.querySelector<HTMLElement>('.mdl-overlay');
  if (!found) throw new Error('no modal is open');
  return found;
}

describe('general screen frame', () => {
  it('renders the page header with the app scope and no classic app settings chrome', async () => {
    const test = await mount();
    const root = test.ctx.screen;
    expect(text(root.querySelector('h1'))).toContain('general');
    expect(text(root.querySelector('.ui-page-scope'))).toBe('this app · pocket recipes');
    expect(root.querySelector('.cx-page.cxa-general')).not.toBeNull();
    expect(root.querySelector('.settings-tabs, .settings-heading, .section-card')).toBeNull();
    expect(text(root)).not.toContain('App settings');
  });

  it('shows the missing-app error block when the app is not in the list', async () => {
    const fixture = fixtureWith();
    fixture.projects = [];
    const test = await mount(fixture);
    expect(test.ctx.screen.querySelector('.load-error')).not.toBeNull();
    expect(test.ctx.screen.querySelector('form')).toBeNull();
  });

  it('declares that it needs an app', async () => {
    const { generalScreen } = await import('./console-settings-general');
    expect(generalScreen?.needsProject).toBe(true);
  });
});

describe('general: app name', () => {
  it('renames the app, tells the shell and shows saved', async () => {
    const test = await mount();
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!;
    expect(input.value).toBe('Pocket Recipes');
    type(input, 'Pocket Meals');
    byText(test.ctx.screen, 'form button', 'save').click();
    await settle();
    expect(requestsTo(test.fixture, '/api/projects/p1', 'PATCH')).toEqual([{ name: 'Pocket Meals' }]);
    expect(test.calls.renamed).toEqual([{ id: 'p1', name: 'Pocket Meals' }]);
    expect(text(test.ctx.screen.querySelector('.form-status'))).toBe('✓ saved');
    expect(text(test.ctx.screen.querySelector('.ui-page-scope'))).toBe('this app · pocket meals');
  });

  it('shows the field error for an empty name and sends nothing', async () => {
    const test = await mount();
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!, '   ');
    byText(test.ctx.screen, 'form button', 'save').click();
    await settle();
    expect(text(test.ctx.screen.querySelector('#cxa-app-name-error'))).toBe('Give your app a name.');
    expect(requestsTo(test.fixture, '/api/projects/p1', 'PATCH')).toHaveLength(0);
    expect(test.calls.renamed).toHaveLength(0);
  });

  it('sends one request for a double submit', async () => {
    const fixture = fixtureWith();
    fixture.hold = ['/api/projects/p1'];
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!, 'Pocket Meals');
    const save = byText(test.ctx.screen, 'form button', 'save');
    save.click();
    save.click();
    test.ctx.screen.querySelector('form')!.requestSubmit();
    await settle();
    for (const held of fixture.held) held.release();
    await settle();
    expect(requestsTo(fixture, '/api/projects/p1', 'PATCH')).toHaveLength(1);
  });

  it('shows a mapped failure in the form alert', async () => {
    const fixture = fixtureWith();
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/projects/p1' ? { status: 400, data: { error: '[body.name] too long' } } : undefined);
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!, 'Pocket Meals');
    byText(test.ctx.screen, 'form button', 'save').click();
    await settle();
    expect(text(test.ctx.screen.querySelector('.form-alert'))).toBe('Too long.');
    expect(test.calls.renamed).toHaveLength(0);
  });

  it('routes an auth error to the shell', async () => {
    const fixture = fixtureWith();
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/projects/p1' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!, 'Pocket Meals');
    byText(test.ctx.screen, 'form button', 'save').click();
    await settle();
    expect(test.calls.authErrors).toBe(1);
  });
});

describe('general: archive or delete', () => {
  it('lists the three rows with the exact copy', async () => {
    const test = await mount();
    const card = test.ctx.screen.querySelector<HTMLElement>('.cxk-card-danger')!;
    expect(text(card.querySelector('.cxk-card-heading'))).toBe('Archive or delete');
    const rows = Array.from(card.querySelectorAll<HTMLElement>('.cxa-general-row'));
    expect(rows.map((row) => text(row.querySelector('.cxa-general-row-label')))).toEqual(['Archive app [recommended]', 'Delete all reports', 'Delete app']);
    expect(text(rows[0].querySelector('.cxa-general-row-note'))).toBe('Stops new reports and hides the app from the switcher. You can restore it.');
    expect(text(rows[1].querySelector('.cxa-general-row-note'))).toBe('Removes every report and issue in this app. The app, its tokens and settings stay.');
    expect(text(rows[2].querySelector('.cxa-general-row-note'))).toBe("Removes the app, its reports, tokens and settings. This can't be undone.");
    expect(rows.map((row) => text(row.querySelector('button')))).toEqual(['archive', 'delete reports', 'delete app']);
    expect(rows[0].querySelector('button')!.classList.contains('ui-btn-secondary')).toBe(true);
    expect(rows[1].querySelector('button')!.classList.contains('ui-btn-danger')).toBe(true);
    expect(rows[2].querySelector('button')!.classList.contains('ui-btn-danger')).toBe(true);
  });

  it('archives without a confirm, toasts and tells the shell, then offers restore', async () => {
    const test = await mount();
    byText(test.ctx.screen, '.cxa-general-row button', 'archive').click();
    await settle();
    expect(requestsTo(test.fixture, '/api/projects/p1', 'PATCH')).toEqual([{ archived: true }]);
    expect(test.root.querySelector('.mdl-overlay')).toBeNull();
    expect(test.calls.toasts.map((toast) => toast.message)).toEqual(['archived Pocket Recipes']);
    expect(test.calls.appsChanged).toBe(1);
    const labels = Array.from(test.ctx.screen.querySelectorAll('.cxa-general-row-label')).map((node) => text(node));
    expect(labels[0]).toBe('Restore app');
  });

  it('restores an archived app', async () => {
    const test = await mount(fixtureWith({ archived: true }));
    const row = test.ctx.screen.querySelector<HTMLElement>('.cxa-general-row')!;
    expect(text(row.querySelector('.cxa-general-row-label'))).toBe('Restore app');
    expect(text(row.querySelector('.cxa-general-row-note'))).toBe('Accepts reports again and shows the app in the switcher.');
    byText(test.ctx.screen, '.cxa-general-row button', 'restore').click();
    await settle();
    expect(requestsTo(test.fixture, '/api/projects/p1', 'PATCH')).toEqual([{ archived: false }]);
    expect(test.calls.appsChanged).toBe(1);
    expect(text(test.ctx.screen.querySelector('.cxa-general-row-label'))).toContain('Archive app');
  });

  it('keeps the confirm for delete reports blocked until the phrase is typed, then purges', async () => {
    const fixture = fixtureWith();
    fixture.route = ({ method, url }) => (method === 'DELETE' && url.pathname === '/api/projects/p1/submissions' ? { status: 200, data: { ok: true, deleted: 15 } } : undefined);
    const test = await mount(fixture);
    byText(test.ctx.screen, '.cxa-general-row button', 'delete reports').click();
    const overlay = modal(test);
    expect(text(overlay.querySelector('.mdl-eyebrow'))).toBe('delete reports');
    expect(text(overlay.querySelector('.mdl-title'))).toBe('Delete every report in Pocket Recipes?');
    expect(text(overlay.querySelector('.mdl-body'))).toContain("15 reports and their issues, screenshots and replays are removed. This can't be undone.");
    expect(text(overlay.querySelector('.mdl-field-label'))).toBe('type delete reports to confirm');
    const confirm = overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!;
    expect(text(confirm)).toBe('delete 15 reports');
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    const input = overlay.querySelector<HTMLInputElement>('.mdl-input')!;
    type(input, 'delete report');
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    type(input, 'delete reports');
    expect(confirm.getAttribute('aria-disabled')).toBeNull();
    confirm.click();
    await settle();
    expect(requestsTo(fixture, '/api/projects/p1/submissions', 'DELETE')).toHaveLength(1);
    expect(test.calls.toasts.map((toast) => toast.message)).toEqual(['deleted 15 reports']);
    expect(test.root.querySelector('.mdl-overlay')).toBeNull();
  });

  it('shows a mapped failure inside the delete reports modal', async () => {
    const fixture = fixtureWith();
    fixture.route = ({ method, url }) => (method === 'DELETE' && url.pathname === '/api/projects/p1/submissions' ? { status: 500, data: { error: 'boom' } } : undefined);
    const test = await mount(fixture);
    byText(test.ctx.screen, '.cxa-general-row button', 'delete reports').click();
    const overlay = modal(test);
    type(overlay.querySelector<HTMLInputElement>('.mdl-input')!, 'delete reports');
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(text(overlay.querySelector('.mdl-error'))).toBe('Something went wrong on our side. Try again in a minute.');
    expect(test.root.querySelector('.mdl-overlay')).not.toBeNull();
  });

  it('leaves the count out of the delete reports confirm when the app has no count', async () => {
    const fixture = fixtureWith({ submission_count: undefined });
    const test = await mount(fixture);
    byText(test.ctx.screen, '.cxa-general-row button', 'delete reports').click();
    expect(text(modal(test).querySelector('.mdl-btn-danger'))).toBe('delete reports');
    expect(text(modal(test).querySelector('.mdl-body'))).not.toMatch(/\d/);
  });

  it('asks for the app slug before deleting the app, then deletes and tells the shell', async () => {
    const fixture = fixtureWith();
    fixture.route = ({ method, url }) => (method === 'DELETE' && url.pathname === '/api/projects/p1' ? { status: 200, data: { ok: true } } : undefined);
    const test = await mount(fixture);
    byText(test.ctx.screen, '.cxa-general-row button', 'delete app').click();
    const overlay = modal(test);
    expect(text(overlay.querySelector('.mdl-eyebrow'))).toBe('delete app');
    expect(text(overlay.querySelector('.mdl-title'))).toBe('Delete Pocket Recipes?');
    expect(text(overlay.querySelector('.mdl-field-label'))).toBe('type pocket-recipes to confirm');
    const confirm = overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!;
    expect(text(confirm)).toBe('delete pocket-recipes');
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    type(overlay.querySelector<HTMLInputElement>('.mdl-input')!, 'pocket-recipes');
    expect(confirm.getAttribute('aria-disabled')).toBeNull();
    confirm.click();
    await settle();
    expect(requestsTo(fixture, '/api/projects/p1', 'DELETE')).toHaveLength(1);
    expect(test.calls.appsChanged).toBe(1);
  });
});

describe('general: member view', () => {
  it('lets a member rename the app and shows no archive or delete card', async () => {
    const test = await mount(fixtureWith(), { member: true });
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!;
    expect(input.readOnly).toBe(false);
    expect(input.value).toBe('Pocket Recipes');
    expect(test.ctx.screen.querySelector('.cxk-card-danger')).toBeNull();
    expect(test.ctx.screen.querySelector('.cxa-general-row')).toBeNull();
    expect(text(test.ctx.screen)).not.toContain('delete');
    type(input, 'Pocket Meals');
    byText(test.ctx.screen, 'form button', 'save').click();
    await settle();
    expect(requestsTo(test.fixture, '/api/projects/p1', 'PATCH')).toEqual([{ name: 'Pocket Meals' }]);
    expect(test.calls.renamed).toEqual([{ id: 'p1', name: 'Pocket Meals' }]);
  });
});

describe('general: leave guard', () => {
  it('opens Leave without saving? when navigating with an edited name', async () => {
    const test = await mount();
    const state = await import('./state');
    let left = 0;
    state.guardNavigation(() => { left += 1; });
    expect(left).toBe(1);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!, 'Pocket Meals');
    expect(test.ctx.screen.querySelector('.cxk-card')!.getAttribute('data-dirty')).toBe('true');
    state.guardNavigation(() => { left += 1; });
    expect(left).toBe(1);
    expect(text(test.root.querySelector('.mdl-title'))).toBe('Leave without saving?');
  });

  it('clears the dirty mark once the name is saved', async () => {
    const test = await mount();
    const state = await import('./state');
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-app-name')!, 'Pocket Meals');
    byText(test.ctx.screen, 'form button', 'save').click();
    await settle();
    let left = 0;
    state.guardNavigation(() => { left += 1; });
    expect(left).toBe(1);
    expect(test.ctx.screen.querySelector('.cxk-card')!.getAttribute('data-dirty')).toBe('false');
  });
});
