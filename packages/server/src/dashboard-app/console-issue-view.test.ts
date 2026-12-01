// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { controllableViewport, createFixture, installFetch, narrowViewport, settle, settleFake, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { ACTIVE_AGENT, DISTILLED, clearPartsLog, fixBody, hostFake, installPartsFakes, issueBody, seed, submissionBody } from './console-issue-test-data';
import type { HostFake, PartsLog } from './console-issue-test-data';
import type { IssueDetailHost, IssueNav, IssuePaneOptions, IssueView } from './console-issue-detail';
import type { SplitPane } from './split-pane';

type Detail = typeof import('./console-issue-detail');
type PaneModule = typeof import('./split-pane');

let detail: Detail;
let paneModule: PaneModule;
let shadow: ShadowRoot;
let log: PartsLog;
let fixture: Fixture;
let aborts: AbortController[];
let panes: SplitPane[];

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  log = installPartsFakes();
  detail = await import('./console-issue-detail');
  paneModule = await import('./split-pane');
  shadow = (await import('./state')).shadow;
});

beforeEach(() => {
  controllableViewport(1280);
  shadow.replaceChildren();
  clearPartsLog(log);
  aborts = [];
  panes = [];
  fixture = createFixture();
  installFetch(fixture);
});

afterEach(() => {
  for (const pane of panes) pane.destroy();
  for (const controller of aborts) controller.abort();
  shadow.replaceChildren();
  vi.useRealTimers();
});

function makeNav(overrides: Partial<IssueNav> = {}): IssueNav & { move: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> } {
  return { position: () => ({ index: 0, total: 8 }), sortLabel: () => 'ranked by priority', ...overrides, move: vi.fn(), close: vi.fn() } as IssueNav & { move: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };
}

interface PaneRig {
  pane: SplitPane;
  options: IssuePaneOptions & { onView: ReturnType<typeof vi.fn>; openFullPage: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; labelOf: ReturnType<typeof vi.fn> };
  fake: HostFake;
  layout: HTMLElement;
  views: Array<IssueView | null>;
}

async function openPane(hostOverrides: Partial<IssueDetailHost> = {}, label: string = 'ISS-IR1'): Promise<PaneRig> {
  const layout = document.createElement('div');
  shadow.append(layout);
  const views: Array<IssueView | null> = [];
  const options = {
    labelOf: vi.fn(() => label),
    onView: vi.fn((view: IssueView | null) => { views.push(view); }),
    openFullPage: vi.fn(),
    close: vi.fn()
  };
  const made = hostFake(hostOverrides);
  const actions = detail.createIssueActions(made.host);
  const pane = paneModule.createSplitPane(detail.issuePaneProvider(made.host, actions, options), { layout, position: () => ({ index: 0, total: 8 }), onRequestClose: vi.fn() });
  layout.append(pane.element);
  panes.push(pane);
  pane.open('r1');
  await settle();
  return { pane, options, fake: made, layout, views };
}

function sectionsOf(container: Element): string[] {
  return Array.from(container.children).map((node) => (node as HTMLElement).dataset.section ?? '').filter((name) => name !== '' && name !== 'status');
}

describe('the pane provider', () => {
  it('labels the pane from the host and writes the issue title into the heading slot', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { pane, options } = await openPane();
    expect(options.labelOf).toHaveBeenCalledWith('r1');
    expect(pane.element.getAttribute('aria-label')).toBe('Issue ISS-IR1');
    expect(pane.element.querySelector('.cx-pane-heading')!.textContent).toBe('Saving a recipe fails with a server error');
    expect(pane.element.hasAttribute('aria-busy')).toBe(false);
  });

  it('fills the body in the order of spec 4.10 with the parts in places 8 and 9', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { pane } = await openPane();
    const body = pane.element.querySelector<HTMLElement>('.cx-pane-body')!;
    expect(body.hidden).toBe(false);
    expect(sectionsOf(body)).toEqual(['meta', 'action', 'summary', 'analysis', 'notes', 'evidence', 'reports']);
    expect(body.contains(log.evidence[0].handle.element)).toBe(true);
    expect(body.contains(log.reports[0].handle.element)).toBe(true);
    expect(body.children[body.children.length - 1]).toBe(log.reports[0].handle.element);
  });

  it('shows no reports section for a report without an issue', async () => {
    seed(fixture, { submission: submissionBody({ issue: null }) });
    const { pane } = await openPane();
    const body = pane.element.querySelector<HTMLElement>('.cx-pane-body')!;
    expect(sectionsOf(body)).toEqual(['meta', 'action', 'summary', 'analysis', 'notes', 'evidence']);
    expect(log.reports).toHaveLength(0);
  });

  it('puts the state buttons, the more menu and the key sheet in the sticky footer', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { pane } = await openPane();
    const footer = pane.element.querySelector<HTMLElement>('.cx-pane-footer')!;
    const labels = Array.from(footer.querySelectorAll('.cxs-footer-row > .ui-btn, .cxs-footer-row .cxk-action > .ui-btn')).map((node) => text(node));
    expect(labels).toEqual(['copy fix promptC', 'resolveR', 'more ⋯', '? keys']);
  });

  it('adds one ghost "open full page" button to the pane bar that calls openFullPage with the report id', async () => {
    seed(fixture);
    const { pane, options } = await openPane();
    const buttons = Array.from(pane.element.querySelectorAll<HTMLElement>('.cx-pane-bar .ui-btn'));
    expect(buttons.map((node) => text(node))).toEqual(['open full page']);
    expect(buttons[0].classList.contains('ui-btn-ghost')).toBe(true);
    buttons[0].click();
    expect(options.openFullPage).toHaveBeenCalledWith('r1');
  });

  it('updates the bar label with the real display id when the list label was a placeholder', async () => {
    seed(fixture);
    const { pane } = await openPane({}, 'REP-R1');
    expect(pane.element.querySelector('.cx-pane-id')!.textContent).toBe('ISS-IR1');
    expect(pane.element.getAttribute('aria-label')).toBe('Issue ISS-IR1');
  });

  it('calls onView once with a working view when the issue is loaded and with null when the pane moves on', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { pane, options, views } = await openPane();
    expect(options.onView).toHaveBeenCalledTimes(1);
    const view = views[0]!;
    expect(view.ref()).toEqual({ submissionId: 'r1', issueId: 'i-r1', revision: 3, status: 'new', fixState: 'proposed', prUrl: 'https://github.com/example-org/pocket-recipes/pull/42', loadFailed: false });
    expect(view.displayId()).toBe('ISS-IR1');
    expect(view.title()).toBe('Saving a recipe fails with a server error');
    view.focusHeading();
    expect(shadow.activeElement).toBe(pane.element.querySelector('.cx-pane-heading'));
    pane.close();
    expect(options.onView).toHaveBeenCalledTimes(2);
    expect(views[1]).toBeNull();
  });

  it('marks the body with its layout so the title gap can differ between the pane and the page', async () => {
    seed(fixture);
    const { pane } = await openPane();
    expect(pane.element.querySelector<HTMLElement>('.cx-pane-body')!.dataset.layout).toBe('pane');
  });

  it('reloads in place: the parts are updated, not mounted again, and the notes draft and focus survive', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { pane, views } = await openPane();
    const notes = pane.element.querySelector<HTMLTextAreaElement>('.cxs-notes textarea')!;
    notes.value = 'keep the draft';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    notes.focus();
    const before = fixture.requests.length;
    seed(fixture, { submission: submissionBody({ issue: issueBody({ reportCount: 5, revision: 4 }) }), fixes: [fixBody()] });
    views[0]!.reload();
    await settle();
    expect(fixture.requests.length).toBeGreaterThan(before);
    expect(log.evidence).toHaveLength(1);
    expect(log.reports).toHaveLength(1);
    expect(log.evidence[0].handle.update).toHaveBeenCalledTimes(1);
    expect(log.reports[0].handle.update).toHaveBeenCalledTimes(1);
    expect(log.evidence[0].handle.update.mock.calls[0][0].submission.issue.reportCount).toBe(5);
    expect(pane.element.querySelector('.cxs-notes textarea')).toBe(notes);
    expect(notes.value).toBe('keep the draft');
    expect(shadow.activeElement).toBe(notes);
    expect(views[0]!.ref()?.revision).toBe(4);
    expect(pane.element.querySelector('[data-section="summary"] .ui-eyebrow')!.textContent).toBe('ai summary · from 5 reports');
  });

  it('moves focus to the more menu when the focused footer button leaves after a reload', async () => {
    seed(fixture);
    const { pane, views } = await openPane();
    const resolve = pane.element.querySelector<HTMLElement>('.cxs-footer-row [data-action="resolve"]')!;
    resolve.focus();
    seed(fixture, { submission: submissionBody({ status: 'resolved', issue: issueBody({ status: 'resolved' }) }) });
    views[0]!.reload();
    await settle();
    expect(pane.element.querySelector('[data-section="action"]')!.getAttribute('data-state')).toBe('E');
    expect(resolve.isConnected).toBe(false);
    expect(shadow.activeElement).toBe(pane.element.querySelector('#cxs-more'));
  });

  it('keeps the footer buttons when only the data changes, so focus stays put', async () => {
    seed(fixture);
    const { pane, views } = await openPane();
    const resolve = pane.element.querySelector<HTMLElement>('.cxs-footer-row [data-action="resolve"]')!;
    resolve.focus();
    views[0]!.reload();
    await settle();
    expect(pane.element.querySelector('.cxs-footer-row [data-action="resolve"]')).toBe(resolve);
    expect(shadow.activeElement).toBe(resolve);
  });

  it('shows the missing issue in place when a reload answers 404', async () => {
    seed(fixture);
    const { pane, views } = await openPane();
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 404, data: { error: 'not found' } } : undefined);
    views[0]!.reload();
    await settle();
    expect(pane.element.querySelector('.ui-empty-heading')!.textContent).toBe('Issue not found');
    expect(pane.element.querySelector('.cxs-footer-row')).toBeNull();
  });

  it('toasts a failed reload and leaves the view as it was', async () => {
    seed(fixture);
    const { pane, views, fake } = await openPane();
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 500, data: { error: 'down' } } : undefined);
    views[0]!.reload();
    await settle();
    expect(fake.calls.toasts.at(-1)).toMatchObject({ message: 'Something went wrong on our side. Try again in a minute.', tone: 'error' });
    expect(pane.element.querySelector('[data-section="action"]')).not.toBeNull();
  });

  it('mounts reports and rebuilds the notes when a reload finds an issue for a report that had none', async () => {
    seed(fixture, { submission: submissionBody({ issue: null }) });
    const { pane, views } = await openPane();
    expect(pane.element.querySelector('.cxs-notes')!.textContent).toContain('Notes become available once this report is grouped into an issue.');
    seed(fixture);
    views[0]!.reload();
    await settle();
    expect(log.reports).toHaveLength(1);
    expect(sectionsOf(pane.element.querySelector('.cx-pane-body')!)).toEqual(['meta', 'action', 'summary', 'analysis', 'notes', 'evidence', 'reports']);
    expect(pane.element.querySelector('.cxs-notes .guidance-panel')).not.toBeNull();
  });
});

describe('load failures in the pane', () => {
  it('shows the server-side load error with a retry in the pane after a 5xx, and a retry loads the issue', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 500, data: { error: 'down' } } : undefined);
    const { pane, options, views } = await openPane();
    const block = pane.element.querySelector<HTMLElement>('.load-error')!;
    expect(text(block.querySelector('.load-error-title'))).toBe('✗ Couldn\'t load ISS-IR1.');
    expect(text(block.querySelector('.load-error-detail'))).toBe("This is on Testosaurus's side, not your connection.");
    expect(options.onView).toHaveBeenCalledTimes(1);
    expect(views[0]!.ref()).toEqual({ submissionId: 'r1', issueId: null, revision: null, status: '', fixState: null, prUrl: null, loadFailed: true });
    fixture.route = undefined;
    pane.element.querySelector<HTMLElement>('.load-error-retry')!.click();
    await settle();
    expect(pane.element.querySelector('.load-error')).toBeNull();
    expect(options.onView).toHaveBeenCalledTimes(2);
    expect(views[1]!.ref()).toMatchObject({ submissionId: 'r1', issueId: 'i-r1', loadFailed: false });
    expect(views[1]).toBe(views[0]);
    expect(pane.element.querySelector('.cx-pane-heading')!.textContent).toBe('Saving a recipe fails with a server error');
  });

  it('keeps the connection hint in the pane when the request never reaches the server, and a failing retry shows the block again', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/submissions/r1') throw new TypeError('Failed to fetch');
      return undefined;
    };
    const { pane, options } = await openPane();
    expect(text(pane.element.querySelector('.load-error-detail'))).toBe('Check your connection.');
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 502, data: { error: 'down' } } : undefined);
    pane.element.querySelector<HTMLElement>('.load-error-retry')!.click();
    await settle();
    expect(pane.element.querySelectorAll('.load-error')).toHaveLength(1);
    expect(text(pane.element.querySelector('.load-error-detail'))).toBe("This is on Testosaurus's side, not your connection.");
    expect(options.onView).toHaveBeenCalledTimes(1);
  });

  it('starts one load for two quick retry clicks and marks the pane busy while it runs', async () => {
    seed(fixture);
    let reads = 0;
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 500, data: { error: 'down' } } : undefined);
    const { pane, options } = await openPane();
    fixture.route = ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/submissions/r1') reads += 1;
      return undefined;
    };
    const retry = pane.element.querySelector<HTMLElement>('.load-error-retry')!;
    retry.click();
    retry.click();
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    expect(pane.element.querySelector('[aria-busy="true"]')).not.toBeNull();
    await settle();
    expect(reads).toBe(1);
    expect(options.onView).toHaveBeenCalledTimes(2);
    expect(pane.element.querySelector('[aria-busy="true"]')).toBeNull();
    expect(pane.element.querySelector('.cx-pane-heading')!.textContent).toBe('Saving a recipe fails with a server error');
  });

  it('rejects when the issue page cannot be read, because the state depends on it', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/issues/i-r1/fixes' ? { status: 500, data: { error: 'down' } } : undefined);
    const { pane } = await openPane();
    expect(pane.element.querySelector('.load-error')).not.toBeNull();
  });

  it('still loads when the tracker flags, the coding workflow and the roles cannot be read', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => {
      if (method === 'GET' && (url.pathname === '/api/integrations' || url.pathname.endsWith('/coding-workflow') || url.pathname === '/api/issues/i-r1/guidance')) return { status: 500, data: { error: 'down' } };
      return undefined;
    };
    const { pane } = await openPane();
    expect(pane.element.querySelector('.load-error')).toBeNull();
    pane.element.querySelector<HTMLElement>('#cxs-more')!.click();
    expect(log.more.at(-1)?.state.trackers).toEqual({ github: false, linear: false });
    expect(log.more.at(-1)?.state.roles).toEqual([]);
  });

  it('sends an expired session to onAuthError and shows no error block', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const { pane, fake } = await openPane();
    expect(fake.calls.authErrors).toBe(1);
    expect(pane.element.querySelector('.load-error')).toBeNull();
  });

  it('shows "Issue not found" with the app name and a back action that closes the pane', async () => {
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 404, data: { error: 'not found' } } : undefined);
    const { pane, options, views } = await openPane();
    const block = pane.element.querySelector<HTMLElement>('.ui-empty')!;
    expect(block.querySelector('.ui-empty-heading')!.textContent).toBe('Issue not found');
    expect(block.querySelector('.ui-empty-body')!.textContent).toBe('No issue has the ID ISS-IR1 in Demo. It may have been deleted, or it belongs to another app.');
    expect(views[0]!.ref()).toBeNull();
    expect(views[0]!.title()).toBeNull();
    expect(views[0]!.displayId()).toBe('ISS-IR1');
    const back = block.querySelector<HTMLElement>('.ui-empty-actions .ui-btn')!;
    expect(text(back)).toBe('back to the inbox');
    back.click();
    expect(options.close).toHaveBeenCalledTimes(1);
  });

  it('ends the sentence with "this app" when the app name is unknown', async () => {
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 404, data: { error: 'not found' } } : undefined);
    const { pane } = await openPane({ appName: () => null });
    expect(pane.element.querySelector('.ui-empty-body')!.textContent).toBe('No issue has the ID ISS-IR1 in this app. It may have been deleted, or it belongs to another app.');
  });
});

describe('notes for your agent', () => {
  it('mounts the classic guidance panel inside .cxs-notes under its own eyebrow and hint', async () => {
    seed(fixture);
    const { pane } = await openPane();
    const notes = pane.element.querySelector<HTMLElement>('.cxs-notes')!;
    expect(notes.dataset.section).toBe('notes');
    expect(notes.querySelector('.ui-eyebrow')!.textContent).toBe('notes for your agent');
    expect(notes.querySelector('.cxs-hint')!.textContent).toBe("Your agent reads these with the issue. Editing notes doesn't use AI analysis.");
    expect(notes.querySelector('.guidance-panel')).not.toBeNull();
    expect(notes.querySelector('textarea')!.getAttribute('aria-label')).toBe('notes for your agent');
    expect(notes.querySelector('.guidance-panel')!.hasAttribute('aria-label')).toBe(false);
    expect(notes.querySelector('[data-guidance-copy]')).not.toBeNull();
    expect(notes.querySelector('details.guidance-notes')!.hasAttribute('open')).toBe(true);
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/issues/i-r1/guidance')).length).toBeGreaterThanOrEqual(1);
  });

  it('sets the example placeholder, hides the classic first paragraph and names the history notes history', async () => {
    seed(fixture);
    const { pane } = await openPane();
    const notes = pane.element.querySelector<HTMLElement>('.cxs-notes')!;
    expect(notes.querySelector('textarea')!.getAttribute('placeholder')).toBe('e.g. keep the draft in localStorage, the API change ships separately');
    const classic = notes.querySelector<HTMLElement>('details.guidance-notes > p')!;
    expect(classic.textContent).toContain('Pointers, constraints and acceptance criteria');
    expect(classic.hidden).toBe(true);
    expect(notes.textContent).not.toContain('Guidance history');
    expect(notes.querySelector('details.guidance-history > summary')!.textContent).toBe('notes history');
    expect(notes.querySelector('details.guidance-notes > p:not([hidden])')?.textContent ?? '').not.toContain('AI credit');
  });

  it('words the classic status lines and buttons of the panel as notes', async () => {
    seed(fixture);
    const { pane } = await openPane();
    const notes = pane.element.querySelector<HTMLElement>('.cxs-notes')!;
    await vi.waitFor(() => {
      expect(notes.textContent).not.toMatch(/guidance/i);
      expect(Array.from(notes.querySelectorAll('button')).map((node) => node.textContent)).toContain('Save notes');
    });
    notes.querySelector<HTMLElement>('.guidance-state-row [role="status"]')!.textContent = 'Saved · ready for a proposal or external agent prompt.';
    await vi.waitFor(() => {
      expect(notes.querySelector('.guidance-state-row [role="status"]')!.textContent).toBe('Saved · your agent reads these notes.');
    });
  });

  it('prints the fallback line and no panel without an issue', async () => {
    seed(fixture, { submission: submissionBody({ issue: null }) });
    const { pane } = await openPane();
    const notes = pane.element.querySelector<HTMLElement>('.cxs-notes')!;
    expect(notes.querySelector('.guidance-panel')).toBeNull();
    expect(notes.querySelector('.cxs-muted')!.textContent).toBe('Notes become available once this report is grouped into an issue.');
  });

  it('hands the panel controller to the more menu as guidance', async () => {
    seed(fixture);
    const { pane } = await openPane();
    pane.element.querySelector<HTMLElement>('#cxs-more')!.click();
    const guidance = log.more.at(-1)!.state.guidance!;
    expect(typeof guidance.getState).toBe('function');
    expect(typeof guidance.subscribe).toBe('function');
    expect(guidance.getState().issueId).toBe('i-r1');
  });

  it('passes null guidance without an issue', async () => {
    seed(fixture, { submission: submissionBody({ issue: null }) });
    const { pane } = await openPane();
    pane.element.querySelector<HTMLElement>('#cxs-more')!.click();
    expect(log.more.at(-1)!.state.guidance).toBeNull();
  });

  it('refuses to copy a prompt while the notes are unsaved', async () => {
    seed(fixture);
    const { pane, fake } = await openPane();
    const notes = pane.element.querySelector<HTMLTextAreaElement>('.cxs-notes textarea')!;
    notes.value = 'a new pointer';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    pane.element.querySelector<HTMLElement>('.cxs-footer-row [data-action="copy-prompt"]')!.click();
    await settle();
    expect(fake.calls.toasts.at(-1)?.message).toBe('Save or discard your notes first, then copy the prompt.');
  });
});

describe('the full page', () => {
  interface PageRig {
    target: HTMLElement;
    view: IssueView;
    fake: HostFake;
    nav: ReturnType<typeof makeNav>;
    controller: AbortController;
  }

  async function mountPage(layout: 'page' | 'phone', options: { nav?: ReturnType<typeof makeNav>; fake?: boolean; host?: Partial<IssueDetailHost> } = {}): Promise<PageRig> {
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake(options.host);
    const nav = options.nav ?? makeNav();
    const view = detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), nav, { layout, label: 'ISS-IR1', signal: controller.signal });
    if (options.fake) await settleFake();
    else await settle();
    return { target, view, fake: made, nav, controller };
  }

  it('prints the header bar with the position and the sort label, the key hints and a way back', async () => {
    seed(fixture);
    const { target, nav } = await mountPage('page');
    const bar = target.querySelector<HTMLElement>('.cxs-bar')!;
    expect(bar.dataset.variant).toBe('page');
    expect(text(bar.querySelector('.cxs-back'))).toBe('← inbox');
    expect(bar.querySelector('.cxs-bar-id')!.textContent).toBe('ISS-IR1');
    expect(bar.querySelector('.cxs-bar-pos')!.textContent).toBe('1 of 8 · ranked by priority');
    expect(Array.from(bar.querySelectorAll('.cxs-bar-hint')).map((node) => text(node))).toEqual(['KJ prev / next issue', 'esc back to inbox']);
    bar.querySelector<HTMLElement>('.cxs-back')!.click();
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('leaves the position out when the issue is not in the list', async () => {
    seed(fixture);
    const { target } = await mountPage('page', { nav: makeNav({ position: () => null }) });
    expect(target.querySelector('.cxs-bar-pos')).toBeNull();
    expect(target.querySelector('.cxs-bar-id')!.textContent).toBe('ISS-IR1');
  });

  it('shows the id at once and the title once loaded, focusing the h2 on mount', async () => {
    seed(fixture);
    const target = document.createElement('div');
    shadow.append(target);
    fixture.hold.push('/api/submissions/r1');
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake();
    const view = detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    expect(target.querySelector('.cxs-bar-id')!.textContent).toBe('ISS-IR1');
    expect(target.querySelector('h2.cxs-title')!.textContent).toBe('ISS-IR1');
    expect(view.title()).toBeNull();
    expect(view.ref()).toBeNull();
    expect(view.displayId()).toBe('ISS-IR1');
    expect(shadow.activeElement).toBe(target.querySelector('h2.cxs-title'));
    fixture.held.forEach((held) => held.release());
    await settle();
    expect(target.querySelector('h2.cxs-title')!.textContent).toBe('Saving a recipe fails with a server error');
    expect(target.querySelector('h2.cxs-title')!.getAttribute('tabindex')).toBe('-1');
    expect(shadow.activeElement).toBe(target.querySelector('h2.cxs-title'));
  });

  it('puts evidence and reports in a side column of their own and the rest in the main one', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mountPage('page');
    const main = target.querySelector<HTMLElement>('.cxs-col-main')!;
    const side = target.querySelector<HTMLElement>('.cxs-col-side')!;
    expect(sectionsOf(main.querySelector('.cxs-content')!)).toEqual(['meta', 'action', 'summary', 'analysis', 'notes']);
    expect(sectionsOf(side)).toEqual(['evidence', 'reports']);
    expect(main.querySelector('h2.cxs-title')).not.toBeNull();
    expect(target.querySelector('footer.cxs-footer .cxs-footer-row')).not.toBeNull();
  });

  it('shows "Issue not found" with a back action that calls nav.close', async () => {
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 404, data: { error: 'not found' } } : undefined);
    const { target, nav, view } = await mountPage('page');
    expect(target.querySelector('.ui-empty-heading')!.textContent).toBe('Issue not found');
    expect(target.querySelector('.ui-empty-body')!.textContent).toBe('No issue has the ID ISS-IR1 in Demo. It may have been deleted, or it belongs to another app.');
    expect(view.ref()).toBeNull();
    target.querySelector<HTMLElement>('.ui-empty-actions .ui-btn')!.click();
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('shows the load error block with a retry when the load fails', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 500, data: { error: 'down' } } : undefined);
    const { target } = await mountPage('page');
    const block = target.querySelector<HTMLElement>('.load-error')!;
    expect(text(block.querySelector('.load-error-title'))).toBe('✗ Couldn\'t load ISS-IR1.');
    expect(text(block.querySelector('.load-error-detail'))).toMatch(/^This is on Testosaurus's side, not your connection\. Retrying in \d+ s\.$/);
    fixture.route = undefined;
    block.querySelector<HTMLElement>('.load-error-retry')!.click();
    await settle();
    expect(target.querySelector('.load-error')).toBeNull();
    expect(target.querySelector('[data-section="meta"]')).not.toBeNull();
  });

  it('tears itself down when the signal aborts and stops reloading', async () => {
    seed(fixture);
    const { target, view, controller } = await mountPage('page');
    controller.abort();
    expect(target.children).toHaveLength(0);
    const before = fixture.requests.length;
    view.reload();
    await settle();
    expect(fixture.requests.length).toBe(before);
    expect(log.evidence[0].options.signal.aborted).toBe(true);
  });

  it('removes only its own page when it is destroyed, so a page mounted into the same container later survives', async () => {
    seed(fixture);
    const first = await mountPage('page');
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake();
    detail.mountIssuePage(first.target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    await settle();
    expect(first.target.querySelectorAll('.cxs-page')).toHaveLength(1);
    first.controller.abort();
    expect(first.target.querySelectorAll('.cxs-page')).toHaveLength(1);
    expect(first.target.querySelector('.cxs-title')).not.toBeNull();
  });

  it('keeps the newer reload when the first load answers last', async () => {
    seed(fixture);
    fixture.hold.push('/api/submissions/r1');
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake();
    const view = detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    await settle();
    view.reload();
    await settle();
    expect(fixture.held).toHaveLength(2);
    const [firstLoad, reload] = fixture.held;
    fixture.hold.length = 0;
    reload.answer(200, submissionBody({ distilled: { ...DISTILLED, title: 'Newer title' } }));
    await settle();
    expect(target.querySelector('h2.cxs-title')!.textContent).toBe('Newer title');
    firstLoad.answer(200, submissionBody({ distilled: { ...DISTILLED, title: 'Older title' } }));
    await settle();
    expect(target.querySelector('h2.cxs-title')!.textContent).toBe('Newer title');
  });

  it('does not report an expired session to the host once the view is destroyed', async () => {
    seed(fixture);
    fixture.hold.push('/api/submissions/r1');
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake();
    detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    await settle();
    controller.abort();
    fixture.held[0].answer(401, { error: 'unauthorized' });
    await settle();
    expect(made.calls.authErrors).toBe(0);
  });

  it('returns a dead view when the signal is already aborted', async () => {
    seed(fixture);
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    controller.abort();
    const made = hostFake();
    const view = detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    await settle();
    expect(fixture.requests.filter((request) => request.url === '/api/submissions/r1')).toHaveLength(0);
    expect(view.ref()).toBeNull();
  });
});

describe('the phone view', () => {
  async function mountPhone(host: Partial<IssueDetailHost> = {}): Promise<{ target: HTMLElement; nav: ReturnType<typeof makeNav>; fake: HostFake }> {
    narrowViewport(true);
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    aborts.push(controller);
    const nav = makeNav();
    const made = hostFake(host);
    detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), nav, { layout: 'phone', label: 'ISS-IR1', signal: controller.signal });
    await settle();
    return { target, nav, fake: made };
  }

  it('has the compact header with a back button, the id with the position, and the pager', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { target, nav } = await mountPhone();
    const bar = target.querySelector<HTMLElement>('.cxs-bar')!;
    expect(bar.dataset.variant).toBe('phone');
    expect(text(bar.querySelector('.cxs-back'))).toBe('← inbox');
    expect(bar.querySelector('.cxs-bar-id')!.textContent).toBe('ISS-IR1');
    expect(bar.querySelector('.cxs-bar-pos')!.textContent).toBe('1 of 8');
    expect(bar.querySelector('.cxs-bar-keys')).toBeNull();
    const [up, down] = Array.from(bar.querySelectorAll<HTMLElement>('.cxs-pager button'));
    expect(up.getAttribute('aria-label')).toBe('previous issue');
    expect(down.getAttribute('aria-label')).toBe('next issue');
    expect([up, down, bar.querySelector<HTMLElement>('.cxs-back')!].every((node) => node.classList.contains('cxs-bar-button'))).toBe(true);
    up.click();
    down.click();
    expect(nav.move.mock.calls).toEqual([[-1], [1]]);
    bar.querySelector<HTMLElement>('.cxs-back')!.click();
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('keeps one primary and the three-dot menu in the footer and nothing else', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mountPhone();
    const footer = target.querySelector<HTMLElement>('footer.cxs-footer')!;
    expect(footer.querySelectorAll('.ui-btn')).toHaveLength(2);
    expect(text(footer.querySelector('.ui-btn-primary'))).toBe('review pull request ↗P');
    expect(footer.querySelector('#cxs-more')!.getAttribute('aria-label')).toBe('more');
    expect(text(footer.querySelector('#cxs-more'))).toBe('⋯');
    expect(target.querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    expect(target.querySelector('[data-section="action"] .loop-actions')).toBeNull();
  });

  it('lists the state secondaries and then the parts menu items in the bottom sheet', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mountPhone();
    target.querySelector<HTMLElement>('#cxs-more')!.click();
    const sheet = shadow.querySelector<HTMLElement>('.cx-sheet-overlay')!;
    expect(sheet.dataset.variant).toBe('bottom');
    const rows = Array.from(sheet.querySelectorAll('.cxk-sheet-option')).map((node) => text(node));
    expect(rows).toEqual(['mark fix shipped', 'copy fix prompt', 'resolve', 'send to GitHub', 'dismiss']);
  });

  it('runs a sheet row against the loaded issue', async () => {
    seed(fixture, { fixes: [fixBody()] });
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 200, data: { issue: issueBody({ revision: 4 }) } } : undefined);
    const { target } = await mountPhone();
    target.querySelector<HTMLElement>('#cxs-more')!.click();
    Array.from(shadow.querySelectorAll<HTMLElement>('.cxk-sheet-option')).find((node) => text(node) === 'resolve')!.click();
    await settle();
    expect(fixture.requests.find((request) => request.method === 'PATCH')!.body).toEqual({ status: 'resolved', expectedRevision: 3 });
  });

  it('keeps reopen in the block for a resolved issue and shows only the three-dot menu in the footer', async () => {
    seed(fixture, { submission: submissionBody({ status: 'resolved', issue: issueBody({ status: 'resolved' }) }) });
    const { target } = await mountPhone();
    expect(target.querySelector('footer.cxs-footer .ui-btn-primary')).toBeNull();
    expect(Array.from(target.querySelectorAll('footer.cxs-footer .ui-btn')).map((node) => text(node))).toEqual(['more ⋯']);
    expect(target.querySelector('[data-section="action"] [data-action="reopen"]')).not.toBeNull();
  });

  it('puts the connect primary in the footer for a state A phone view and keeps the block free of buttons', async () => {
    seed(fixture);
    const { target } = await mountPhone();
    expect(text(target.querySelector('footer.cxs-footer .ui-btn-primary'))).toBe('connect claude code to fix this⏎');
    expect(target.querySelector('[data-section="action"] .ui-btn')).toBeNull();
    const rows = (() => {
      target.querySelector<HTMLElement>('#cxs-more')!.click();
      return Array.from(shadow.querySelectorAll('.cxk-sheet-option')).map((node) => text(node));
    })();
    expect(rows).toEqual(['copy fix prompt', 'resolve', 'send to GitHub', 'dismiss']);
  });

  it('shows the agent connection for B and a copy primary in the footer', async () => {
    seed(fixture);
    const { target } = await mountPhone({ agent: () => ACTIVE_AGENT });
    expect(text(target.querySelector('footer.cxs-footer .ui-btn-primary'))).toBe('copy for claude codeC');
    expect(target.querySelector('[data-section="action"] .agent-connection')).not.toBeNull();
  });
});

describe('live refresh while the analysis runs', () => {
  function pendingSubmission(): Record<string, unknown> {
    return submissionBody({ distilled: null, distill_state: 'pending', issue: issueBody({ distilled: null, distillState: 'pending' }) });
  }

  function reads(): number {
    return fixture.requests.filter((request) => request.method === 'GET' && request.url === '/api/submissions/r1').length;
  }

  async function mountLive(): Promise<{ target: HTMLElement; view: IssueView; controller: AbortController }> {
    vi.useFakeTimers();
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake();
    const view = detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    await settleFake();
    return { target, view, controller };
  }

  it('polls every 4 s, growing by half up to 15 s, and stops 180 s after it started', async () => {
    seed(fixture, { submission: pendingSubmission() });
    await mountLive();
    expect(reads()).toBe(1);
    await vi.advanceTimersByTimeAsync(3999);
    expect(reads()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads()).toBe(2);
    await vi.advanceTimersByTimeAsync(5999);
    expect(reads()).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads()).toBe(3);
    await vi.advanceTimersByTimeAsync(8999);
    expect(reads()).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads()).toBe(4);
    await vi.advanceTimersByTimeAsync(13499);
    expect(reads()).toBe(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads()).toBe(5);
    await vi.advanceTimersByTimeAsync(14999);
    expect(reads()).toBe(5);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads()).toBe(6);
    await vi.advanceTimersByTimeAsync(180_000 - 47_500);
    const atDeadline = reads();
    expect(atDeadline).toBe(14);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(reads()).toBe(atDeadline);
  });

  it('re-renders in place when the analysis finishes, updates the parts, announces it and keeps focus', async () => {
    seed(fixture, { submission: pendingSubmission() });
    const { target } = await mountLive();
    expect(target.querySelector('[data-section="summary"] .ui-notice-text')!.textContent).toBe('AI analysis is running. This report updates when it finishes.');
    const more = target.querySelector<HTMLElement>('#cxs-more')!;
    more.focus();
    seed(fixture, { submission: submissionBody() });
    await vi.advanceTimersByTimeAsync(4000);
    await settleFake();
    expect(target.querySelector('[data-section="summary"] .ui-notice')).toBeNull();
    expect(target.querySelector('[data-section="summary"] .cxs-prose')!.textContent).toBe('Pressing Save shows Something went wrong and nothing is stored.');
    expect(target.querySelector('[data-section="analysis"]')).not.toBeNull();
    expect(target.querySelector('h2.cxs-title')!.textContent).toBe('Saving a recipe fails with a server error');
    expect(log.evidence).toHaveLength(1);
    expect(log.evidence[0].handle.update).toHaveBeenCalled();
    expect(log.reports[0].handle.update).toHaveBeenCalled();
    expect(shadow.activeElement).toBe(more);
    const status = target.querySelector<HTMLElement>('[role="status"].sr-only')!;
    expect(status.textContent).toBe('');
    await vi.advanceTimersByTimeAsync(50);
    expect(status.textContent).toBe('Analysis finished.');
    const reading = reads();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads()).toBe(reading);
  });

  it('does not re-render when nothing changed between two polls', async () => {
    seed(fixture, { submission: pendingSubmission() });
    await mountLive();
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(6000);
    expect(log.evidence[0].handle.update).not.toHaveBeenCalled();
  });

  it('stops polling when the view is destroyed', async () => {
    seed(fixture, { submission: pendingSubmission() });
    const { view } = await mountLive();
    await vi.advanceTimersByTimeAsync(4000);
    expect(reads()).toBe(2);
    view.destroy();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(reads()).toBe(2);
  });

  it('does not poll a report whose analysis is not pending', async () => {
    seed(fixture);
    await mountLive();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads()).toBe(1);
  });

  it('starts polling again after a reload that finds the analysis pending', async () => {
    seed(fixture);
    const { view } = await mountLive();
    seed(fixture, { submission: pendingSubmission() });
    view.reload();
    await settleFake();
    const before = reads();
    await vi.advanceTimersByTimeAsync(4000);
    expect(reads()).toBe(before + 1);
  });

  it('shows the skeleton after 300 ms while the first load is slow', async () => {
    vi.useFakeTimers();
    seed(fixture);
    fixture.hold.push('/api/submissions/r1');
    const target = document.createElement('div');
    shadow.append(target);
    const controller = new AbortController();
    aborts.push(controller);
    const made = hostFake();
    detail.mountIssuePage(target, 'r1', made.host, detail.createIssueActions(made.host), makeNav(), { layout: 'page', label: 'ISS-IR1', signal: controller.signal });
    await vi.advanceTimersByTimeAsync(299);
    expect(target.querySelector('.skel')).toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    expect(target.querySelector('.skel')).not.toBeNull();
    expect(target.querySelector('.cxs-content')!.getAttribute('aria-busy')).toBe('true');
    fixture.held.forEach((held) => held.release());
    await vi.advanceTimersByTimeAsync(1000);
    expect(target.querySelector('.skel')).toBeNull();
    expect(target.querySelector('.cxs-content')!.hasAttribute('aria-busy')).toBe(false);
  });
});
