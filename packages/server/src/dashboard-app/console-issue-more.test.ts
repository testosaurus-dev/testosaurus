// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { detailOf, fakeActions, fakeHost, issueOf, occurrence, refOf, submissionOf } from './console-issue-parts-fixtures';
import { createFixture, installFetch, narrowViewport, settle } from './console-test-kit';
import type { FakeActions, FakeHost } from './console-issue-parts-fixtures';
import type { Fixture } from './console-test-kit';
import type { ActionItem } from './console-menu';
import type { MoreMenuState } from './console-issue-parts';

const classic = vi.hoisted(() => ({
  coding: vi.fn(),
  projects: [] as Array<{ id: string; distill_enabled?: boolean }>
}));

vi.mock('./views-coding-runs', () => ({
  buildCodingPanel: classic.coding
}));

type More = typeof import('./console-issue-more');

let more: More;
let root: ShadowRoot;
let fixture: Fixture;
let host: FakeHost;
let actions: FakeActions;
let store: Record<string, string>;
let storageFails: boolean;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  more = await import('./console-issue-more');
  const state = await import('./state');
  root = state.shadow;
});

beforeEach(() => {
  narrowViewport(false);
  fixture = createFixture();
  installFetch(fixture);
  host = fakeHost();
  actions = fakeActions();
  store = {};
  storageFails = false;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      if (storageFails) throw new Error('blocked');
      return key in store ? store[key] : null;
    },
    setItem: (key: string, value: string) => {
      if (storageFails) throw new Error('blocked');
      store[key] = value;
    },
    removeItem: (key: string) => {
      if (storageFails) throw new Error('blocked');
      delete store[key];
    }
  });
  classic.coding.mockReset();
  classic.coding.mockImplementation(() => Object.assign(document.createElement('section'), { className: 'fake-coding' }));
});

afterEach(() => {
  root.replaceChildren();
  vi.unstubAllGlobals();
});

const ROLES = [
  { slug: 'strict', label: 'strict reviewer' },
  { slug: 'quick', label: 'quick fixer' }
];

function state(overrides: Partial<MoreMenuState> = {}): MoreMenuState {
  const submission = submissionOf({ id: 'r1', issue: issueOf() });
  return {
    ref: refOf(),
    data: { submission, detail: detailOf([occurrence('r1')]) },
    trackers: { github: false, linear: false },
    codingWorkflow: false,
    roles: [],
    guidance: null,
    analysisRunning: false,
    signal: new AbortController().signal,
    ...overrides
  };
}

function build(overrides: Partial<MoreMenuState> = {}, hostOverrides = host): ActionItem[] {
  return more.moreMenuItems(state(overrides), hostOverrides, actions);
}

function ids(items: ActionItem[]): string[] {
  return items.map((item) => item.id);
}

function item(items: ActionItem[], id: string): ActionItem {
  const found = items.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no item ${id}`);
  return found;
}

const EVERYTHING: Partial<MoreMenuState> = { trackers: { github: true, linear: true }, codingWorkflow: true, roles: ROLES };

describe('moreMenuItems presence and order', () => {
  it('lists every item in order for an open issue with both trackers, roles and the coding workflow', () => {
    const items = build(EVERYTHING);
    expect(ids(items)).toEqual(['send-github', 'send-linear', 'link-issue', 'dismiss', 'copy-link', 'prompt-style', 're-analyse', 'merge-split', 'run-fix', 'delete']);
    expect(items.map((entry) => entry.label)).toEqual([
      'send to GitHub',
      'send to Linear',
      'link an existing issue…',
      'dismiss',
      'copy link',
      'prompt style: default',
      're-analyse',
      'merge or split…',
      'run a fix in GitHub',
      'delete this report…'
    ]);
    expect(item(items, 'run-fix').tag).toBe('beta');
    expect(item(items, 'delete').danger).toBe(true);
    expect(item(items, 'send-github').hint).toBe('T');
    expect(item(items, 'send-linear').hint).toBeUndefined();
  });

  it('keeps only the items that apply for a plain open report without an issue', () => {
    const submission = submissionOf({ id: 'solo', issue: null });
    const items = build({ ref: refOf({ submissionId: 'solo', issueId: null, revision: null }), data: { submission, detail: null } });
    expect(ids(items)).toEqual(['link-issue', 'dismiss', 'copy-link', 're-analyse', 'delete']);
  });

  it('offers only the configured trackers', () => {
    expect(ids(build({ trackers: { github: true, linear: false } }))).toContain('send-github');
    expect(ids(build({ trackers: { github: true, linear: false } }))).not.toContain('send-linear');
    expect(ids(build({ trackers: { github: false, linear: true } }))).not.toContain('send-github');
    const onlyLinear = build({ trackers: { github: false, linear: true } });
    expect(item(onlyLinear, 'send-linear').hint).toBe('T');
    expect(ids(build())).not.toContain('send-linear');
  });

  it('hides the tracker items for a report that was only linked and has no issue', () => {
    const items = build({ trackers: { github: true, linear: true }, ref: refOf({ status: 'raised', issueId: null }) });
    expect(ids(items)).not.toContain('send-github');
    expect(ids(items)).not.toContain('send-linear');
  });

  it('shows dismiss only while open or raised and reopen only when resolved, dismissed or raised', () => {
    expect(ids(build({ ref: refOf({ status: 'new' }) }))).toContain('dismiss');
    expect(ids(build({ ref: refOf({ status: 'new' }) }))).not.toContain('reopen');
    for (const status of ['resolved', 'dismissed']) {
      const items = build({ ref: refOf({ status }) });
      expect(ids(items)).toContain('reopen');
      expect(ids(items)).not.toContain('dismiss');
    }
    const raised = build({ ref: refOf({ status: 'raised' }) });
    expect(ids(raised)).toContain('dismiss');
    expect(ids(raised)).toContain('reopen');
  });

  it('puts reopen right before copy link', () => {
    expect(ids(build({ ref: refOf({ status: 'resolved' }) })).slice(0, 3)).toEqual(['link-issue', 'reopen', 'copy-link']);
  });

  it('leaves out the prompt style item when the app has no roles', () => {
    expect(ids(build())).not.toContain('prompt-style');
  });

  it('leaves out the fix item without the coding workflow', () => {
    expect(ids(build({ codingWorkflow: false }))).not.toContain('run-fix');
    expect(ids(build({ codingWorkflow: true }))).toContain('run-fix');
  });

  it('leaves out merge or split when there is no issue', () => {
    const solo = submissionOf({ issue: null });
    expect(ids(build({ data: { submission: solo, detail: null } }))).not.toContain('merge-split');
  });

  it('hides re-analyse while an analysis is running', () => {
    expect(ids(build({ analysisRunning: true }))).not.toContain('re-analyse');
    expect(ids(build({ analysisRunning: false }))).toContain('re-analyse');
  });

  it('hides re-analyse when analysis was skipped because the app turned it off', () => {
    classic.projects = [{ id: 'p1', distill_enabled: false }];
    const submission = submissionOf({ projectId: 'p1', distill_state: 'skipped', distill_error: 'ai_disabled', issue: issueOf() });
    return import('./state').then((module) => {
      module.setProjectsCache(classic.projects as never);
      expect(ids(build({ data: { submission, detail: null } }))).not.toContain('re-analyse');
      module.setProjectsCache([{ id: 'p1', distill_enabled: true }] as never);
      expect(ids(build({ data: { submission, detail: null } }))).toContain('re-analyse');
      module.setProjectsCache([]);
    });
  });

  it('gives members exactly what the classic detail gives them', () => {
    const owner = ids(build(EVERYTHING));
    const member = ids(more.moreMenuItems(state(EVERYTHING), fakeHost({ isMember: () => true }), actions));
    expect(member).toEqual(owner);
  });
});

describe('moreMenuItems status and tracker actions', () => {
  it('goes through IssueActions with the ref it was given', () => {
    const ref = refOf({ status: 'dismissed' });
    const items = build({ ref, trackers: { github: true, linear: true } });
    item(items, 'send-github').run!();
    item(items, 'send-linear').run!();
    item(items, 'reopen').run!();
    item(items, 'copy-link').run!();
    expect(actions.calls).toEqual([
      { name: 'sendToTracker', ref, kind: 'github' },
      { name: 'sendToTracker', ref, kind: 'linear' },
      { name: 'reopen', ref },
      { name: 'copyLink', ref }
    ]);
    const open = build({ ref: refOf({ status: 'new' }) });
    actions.calls.length = 0;
    item(open, 'dismiss').run!();
    expect(actions.calls.map((call) => call.name)).toEqual(['dismiss']);
  });
});

describe('moreMenuItems link an existing issue', () => {
  it('sits after the send items and before dismiss with no key hint', () => {
    const items = build({ trackers: { github: true, linear: true } });
    const order = ids(items);
    expect(order.indexOf('link-issue')).toBe(order.indexOf('send-linear') + 1);
    expect(order.indexOf('link-issue')).toBe(order.indexOf('dismiss') - 1);
    expect(item(items, 'link-issue').label).toBe('link an existing issue…');
    expect(item(items, 'link-issue').hint).toBeUndefined();
  });

  it('shows for open, resolved and dismissed reports, with no tracker connected, and hides for raised ones', () => {
    for (const status of ['new', 'resolved', 'dismissed']) expect(ids(build({ ref: refOf({ status }) })), status).toContain('link-issue');
    expect(ids(build({ ref: refOf({ status: 'raised' }) }))).not.toContain('link-issue');
    expect(ids(build({ ref: refOf({ status: 'raised', issueId: null }) }))).not.toContain('link-issue');
    expect(ids(build({ trackers: { github: false, linear: false } }))).toContain('link-issue');
  });

  it('shows for members', () => {
    expect(ids(more.moreMenuItems(state(), fakeHost({ isMember: () => true }), actions))).toContain('link-issue');
  });
});

describe('link an existing issue dialog', () => {
  const GITHUB = 'https://github.com/you/app/issues/1';
  let toasts: Array<{ message: string; tone: string | undefined; options: { action?: { label: string; run: () => void } } | undefined }>;

  beforeEach(() => {
    toasts = [];
    host = fakeHost({
      toast: (message, tone, options) => {
        toasts.push({ message, tone, options });
        return { dismiss: vi.fn(), isVisible: () => true };
      }
    });
  });

  function openLink(overrides: Partial<MoreMenuState> = {}): HTMLElement {
    item(build(overrides), 'link-issue').run!();
    return root.querySelector<HTMLElement>('.mdl-overlay')!;
  }

  function submitUrl(overlay: HTMLElement, value: string): void {
    const input = overlay.querySelector<HTMLInputElement>('#cxe-link-url')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    overlay.querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
  }

  function statusRequests(): Array<{ url: string; method: string; body: unknown }> {
    return fixture.requests.filter((request) => request.method === 'PATCH' && request.url === '/api/submissions/r1/status');
  }

  it('asks for one address with the one primary', () => {
    const overlay = openLink();
    expect(overlay.querySelector('.mdl-eyebrow')!.textContent).toBe('link an issue');
    expect(overlay.querySelector('.mdl-title')!.textContent).toBe('Link an existing issue');
    expect(overlay.querySelector('.mdl-body')!.textContent).toContain('Paste the address of an issue you already filed in GitHub, Linear or another tracker. This report is then marked as sent and links to that issue.');
    const inputs = overlay.querySelectorAll('input');
    expect(inputs).toHaveLength(1);
    expect(inputs[0].getAttribute('name')).toBe('url');
    expect(inputs[0].getAttribute('type')).toBe('url');
    expect(inputs[0].getAttribute('placeholder')).toBe('https://github.com/you/app/issues/1');
    expect(inputs[0].getAttribute('autocomplete')).toBe('off');
    expect(overlay.querySelector('label[for="cxe-link-url"]')!.textContent).toBe('issue URL');
    const primaries = Array.from(overlay.querySelectorAll('.ui-btn-primary, .mdl-btn-primary'));
    expect(primaries).toHaveLength(1);
    expect(primaries[0].textContent).toContain('link issue');
    expect(overlay.querySelector('.mdl-btn-danger')).toBeNull();
  });

  it('refuses a value that is not an http or https address and sends nothing', async () => {
    const overlay = openLink();
    for (const value of ['not a link', 'ftp://x', '']) {
      submitUrl(overlay, value);
      await settle();
      expect(overlay.querySelector('.field-error')!.textContent, value).toBe('Enter an http or https address.');
    }
    expect(statusRequests()).toHaveLength(0);
    expect(host.changes).toEqual([]);
    expect(toasts).toEqual([]);
    expect(root.querySelector('.mdl-overlay')).not.toBeNull();
  });

  it('links the issue, closes, toasts with an open action and reports a raised change', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const overlay = openLink();
    submitUrl(overlay, `  ${GITHUB}  `);
    await settle();
    expect(statusRequests()).toHaveLength(1);
    expect(statusRequests()[0].body).toEqual({ status: 'raised', ref: GITHUB, expectedRevision: 3 });
    expect(root.querySelector('.mdl-overlay')).toBeNull();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].message).toBe('linked the issue');
    expect(toasts[0].tone).toBe('done');
    expect(toasts[0].options?.action?.label).toBe('open');
    toasts[0].options!.action!.run();
    expect(open).toHaveBeenCalledWith(GITHUB, '_blank', 'noopener,noreferrer');
    expect(host.changes).toEqual([{ submissionId: 'r1', issueId: 'iss-1', kind: 'raised' }]);
    open.mockRestore();
  });

  it('takes the revision from the issue when the ref has none, and omits it for a report without an issue', async () => {
    let overlay = openLink({ ref: refOf({ revision: null }), data: { submission: submissionOf({ id: 'r1', issue: issueOf({ revision: 7 }) }), detail: null } });
    submitUrl(overlay, GITHUB);
    await settle();
    expect(statusRequests()[0].body).toEqual({ status: 'raised', ref: GITHUB, expectedRevision: 7 });
    overlay = openLink({ ref: refOf({ revision: null, issueId: null }), data: { submission: submissionOf({ id: 'r1', issue: null }), detail: null } });
    submitUrl(overlay, GITHUB);
    await settle();
    expect(statusRequests()[1].body).toEqual({ status: 'raised', ref: GITHUB });
  });

  it('accepts an http address and offers no open action for it', async () => {
    const overlay = openLink();
    submitUrl(overlay, 'http://tracker.example.com/issues/4');
    await settle();
    expect(statusRequests()[0].body).toMatchObject({ ref: 'http://tracker.example.com/issues/4' });
    expect(toasts[0].message).toBe('linked the issue');
    expect(toasts[0].options?.action).toBeUndefined();
    expect(host.changes).toHaveLength(1);
  });

  it('closes on a stale answer and shows the reload toast', async () => {
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 409, data: { error: 'stale' } } : undefined);
    const overlay = openLink();
    submitUrl(overlay, GITHUB);
    await settle();
    expect(root.querySelector('.mdl-overlay')).toBeNull();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].tone).toBe('error');
    expect(toasts[0].options?.action?.label).toBe('reload');
    toasts[0].options!.action!.run();
    expect(host.changes).toEqual([{ submissionId: 'r1', issueId: 'iss-1', kind: 'status' }]);
  });

  it('keeps the dialog open with the mapped message when the server refuses the address', async () => {
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 400, data: { error: '[body.ref] must be an http or https url' } } : undefined);
    const overlay = openLink();
    submitUrl(overlay, GITHUB);
    await settle();
    expect(root.querySelector('.mdl-overlay')).not.toBeNull();
    expect(overlay.querySelector('.form-alert')!.textContent).toBe('Must be an http or https url.');
    expect(host.changes).toEqual([]);
    expect(toasts).toEqual([]);
  });

  it('sends a signed out answer to onAuthError and closes', async () => {
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 401, data: {} } : undefined);
    const overlay = openLink();
    submitUrl(overlay, GITHUB);
    await settle();
    expect(host.authErrors).toBe(1);
    expect(root.querySelector('.mdl-overlay')).toBeNull();
    expect(host.changes).toEqual([]);
  });
});

describe('moreMenuItems prompt style', () => {
  it('offers default and each role with the current one marked', () => {
    const sub = item(build({ roles: ROLES }), 'prompt-style').items!;
    expect(sub.map((entry) => entry.label)).toEqual(['default', 'strict reviewer', 'quick fixer']);
    expect(sub.map((entry) => entry.tag ?? null)).toEqual(['current', null, null]);
    store['testosaurus.promptStyle'] = 'quick';
    const next = item(build({ roles: ROLES }), 'prompt-style');
    expect(next.label).toBe('prompt style: quick fixer');
    expect(next.items!.map((entry) => entry.tag ?? null)).toEqual([null, null, 'current']);
  });

  it('treats a stored style that is not a role as the default', () => {
    store['testosaurus.promptStyle'] = 'gone';
    const entry = item(build({ roles: ROLES }), 'prompt-style');
    expect(entry.label).toBe('prompt style: default');
    expect(entry.items![0].tag).toBe('current');
  });

  it('writes the chosen slug and removes it for default', () => {
    const sub = item(build({ roles: ROLES }), 'prompt-style').items!;
    sub[1].run!();
    expect(store['testosaurus.promptStyle']).toBe('strict');
    expect(host.toasts.at(-1)).toEqual({ message: 'prompt style: strict reviewer', tone: 'done' });
    sub[0].run!();
    expect('testosaurus.promptStyle' in store).toBe(false);
    expect(host.toasts.at(-1)).toEqual({ message: 'prompt style: default', tone: 'done' });
  });

  it('survives storage that throws', () => {
    storageFails = true;
    const entry = item(build({ roles: ROLES }), 'prompt-style');
    expect(entry.label).toBe('prompt style: default');
    expect(() => entry.items![1].run!()).not.toThrow();
  });
});

describe('moreMenuItems re-analyse', () => {
  it('requests a new analysis with the issue revision and tells the host', async () => {
    item(build(), 're-analyse').run!();
    await settle();
    const request = fixture.requests.find((entry) => entry.url === '/api/submissions/r1/re-distill')!;
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ expectedRevision: 3 });
    expect(host.toasts).toEqual([{ message: 'analysis requested', tone: 'done' }]);
    expect(host.changes).toEqual([{ submissionId: 'r1', issueId: 'iss-1', kind: 'analysis' }]);
  });

  it('sends no revision for a report without an issue', async () => {
    const submission = submissionOf({ id: 'solo', issue: null });
    item(build({ ref: refOf({ submissionId: 'solo', issueId: null, revision: null }), data: { submission, detail: null } }), 're-analyse').run!();
    await settle();
    expect(fixture.requests.find((entry) => entry.url === '/api/submissions/solo/re-distill')!.body).toEqual({});
    expect(host.changes[0]).toEqual({ submissionId: 'solo', issueId: null, kind: 'analysis' });
  });

  it('says so when the request was not queued', async () => {
    fixture.responses['/api/submissions/r1/re-distill'] = { ok: true, queued: false };
    item(build(), 're-analyse').run!();
    await settle();
    expect(host.toasts).toEqual([{ message: "The analysis wasn't queued. Try again in a moment.", tone: 'error' }]);
    expect(host.changes).toHaveLength(1);
  });

  it('shows a mapped error and refreshes when the issue changed under it', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/submissions/r1/re-distill' ? { status: 409, data: { error: '[body.expectedRevision] Issue changed. Refresh and retry' } } : undefined);
    item(build(), 're-analyse').run!();
    await settle();
    expect(host.toasts).toEqual([{ message: 'Issue changed. Refresh and retry.', tone: 'error' }]);
    expect(host.changes).toEqual([{ submissionId: 'r1', issueId: 'iss-1', kind: 'analysis' }]);
  });

  it('shows the server problem text for a server error and does not refresh', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/submissions/r1/re-distill' ? { status: 500, data: { error: 'stack trace' } } : undefined);
    item(build(), 're-analyse').run!();
    await settle();
    expect(host.toasts[0].tone).toBe('error');
    expect(host.toasts[0].message).not.toContain('stack');
    expect(host.changes).toEqual([]);
  });

  it('sends a signed out answer to onAuthError without a toast', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/submissions/r1/re-distill' ? { status: 401, data: {} } : undefined);
    item(build(), 're-analyse').run!();
    await settle();
    expect(host.authErrors).toBe(1);
    expect(host.toasts).toEqual([]);
  });

  it('ignores a second request while the first is on its way', async () => {
    fixture.hold = ['/api/submissions/r1/re-distill'];
    const entry = item(build(), 're-analyse');
    entry.run!();
    entry.run!();
    item(build(), 're-analyse').run!();
    await settle();
    expect(fixture.requests.filter((request) => request.url.endsWith('/re-distill'))).toHaveLength(1);
    fixture.held.forEach((held) => held.release());
    await settle();
    item(build(), 're-analyse').run!();
    await settle();
    expect(fixture.requests.filter((request) => request.url.endsWith('/re-distill'))).toHaveLength(2);
  });
});

describe('moreMenuItems merge or split', () => {
  it('opens the native grouping sheet with its eyebrow and title and loads the issue', async () => {
    item(build(), 'merge-split').run!();
    await settle();
    const sheet = root.querySelector<HTMLElement>('.cx-sheet-overlay')!;
    expect(sheet.querySelector('.ui-eyebrow')!.textContent).toBe('issue grouping');
    expect(sheet.querySelector('.cx-sheet-title')!.textContent).toBe('merge or split');
    const panel = sheet.querySelector('.cx-sheet')!;
    expect(panel.classList.contains('cxe-sheet')).toBe(true);
    expect(sheet.querySelector('.cxe-grouping')).not.toBeNull();
    expect(sheet.querySelector('.issue-grouping')).toBeNull();
    expect(fixture.requests.filter((request) => request.url === '/api/issues/iss-1')).toHaveLength(1);
  });

  it('routes a signed out answer to the host', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/issues/iss-1' ? { status: 401, data: {} } : undefined);
    item(build(), 'merge-split').run!();
    await settle();
    expect(host.authErrors).toBe(1);
  });

  it('uses a bottom sheet on a phone', () => {
    narrowViewport(true);
    item(build(), 'merge-split').run!();
    expect(root.querySelector('.cx-sheet-overlay')!.getAttribute('data-variant')).toBe('bottom');
  });
});

describe('moreMenuItems run a fix in GitHub', () => {
  const current = (): MoreMenuState => state({ codingWorkflow: true });

  it('opens a sheet with the classic coding panel for this report', async () => {
    const guidance = { getState: vi.fn(), subscribe: vi.fn() };
    const current = state({ codingWorkflow: true, guidance: guidance as never });
    item(more.moreMenuItems(current, host, actions), 'run-fix').run!();
    await settle();
    const sheet = root.querySelector<HTMLElement>('.cx-sheet-overlay')!;
    expect(sheet.querySelector('.fake-coding')).not.toBeNull();
    expect(sheet.querySelector('.cx-sheet-title')!.textContent).toBe('Run a fix in GitHub');
    expect(sheet.querySelector('.ui-eyebrow')!.textContent).toBe('beta');
    const [report, onAuthError, close, passed] = classic.coding.mock.calls[0];
    expect(report).toEqual({ id: 'r1', projectId: 'p1', distilled: false });
    expect(passed).toBe(guidance);
    onAuthError();
    expect(host.authErrors).toBe(1);
    close();
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
  });

  it('passes undefined without a guidance controller and marks distilled reports', async () => {
    const submission = submissionOf({ distilled: { title: 't', category: 'bug', severity: 'high', summary: 's', steps: [] }, issue: issueOf() });
    item(more.moreMenuItems(state({ codingWorkflow: true, data: { submission, detail: null } }), host, actions), 'run-fix').run!();
    await settle();
    const [report, , , passed] = classic.coding.mock.calls[0];
    expect(report.distilled).toBe(true);
    expect(passed).toBeUndefined();
  });

  it('says so in a toast and opens no sheet when the fix panel cannot load', async () => {
    const lazy = await import('./lazy-seams');
    vi.spyOn(lazy.seams, 'codingRuns').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
    sessionStorage.setItem('testosaurus.chunkReload', String(Date.now()));
    item(more.moreMenuItems(state({ codingWorkflow: true }), host, actions), 'run-fix').run!();
    await settle();
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(host.toasts.at(-1)).toEqual({ message: 'A new version is available.', tone: 'error' });
    expect(reload).not.toHaveBeenCalled();
    sessionStorage.removeItem('testosaurus.chunkReload');
  });

  it('opens no sheet when the view changes while the fix panel loads', async () => {
    const lazy = await import('./lazy-seams');
    const state = await import('./state');
    let release: (value: unknown) => void = () => undefined;
    vi.spyOn(lazy.seams, 'codingRuns').mockImplementation(() => new Promise((resolve) => (release = resolve)) as never);
    item(more.moreMenuItems(current(), host, actions), 'run-fix').run!();
    state.nextViewGen();
    release({ buildCodingPanel: classic.coding });
    await settle();
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(classic.coding).not.toHaveBeenCalled();
    expect(host.toasts).toEqual([]);
  });

  it('toasts nothing when the view changes before the fix panel fails to load', async () => {
    const lazy = await import('./lazy-seams');
    const state = await import('./state');
    let fail: (reason: unknown) => void = () => undefined;
    vi.spyOn(lazy.seams, 'codingRuns').mockImplementation(() => new Promise((_, reject) => (fail = reject)) as never);
    item(more.moreMenuItems(current(), host, actions), 'run-fix').run!();
    state.nextViewGen();
    fail(new Error('boom'));
    await settle();
    expect(host.toasts).toEqual([]);
  });

  it('opens no sheet and toasts nothing when the issue view ends while the fix panel loads, and a click on the next issue loads', async () => {
    const lazy = await import('./lazy-seams');
    const releases: Array<(value: unknown) => void> = [];
    const spy = vi.spyOn(lazy.seams, 'codingRuns').mockImplementation(() => new Promise((resolve) => releases.push(resolve)) as never);
    const first = new AbortController();
    item(more.moreMenuItems(state({ codingWorkflow: true, signal: first.signal }), host, actions), 'run-fix').run!();
    first.abort();
    const second = new AbortController();
    item(more.moreMenuItems(state({ codingWorkflow: true, signal: second.signal }), host, actions), 'run-fix').run!();
    expect(spy).toHaveBeenCalledTimes(2);
    releases[0]({ buildCodingPanel: classic.coding });
    await settle();
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(classic.coding).not.toHaveBeenCalled();
    expect(host.toasts).toEqual([]);
    releases[1]({ buildCodingPanel: classic.coding });
    await settle();
    expect(root.querySelectorAll('.cx-sheet-overlay')).toHaveLength(1);
    expect(classic.coding).toHaveBeenCalledTimes(1);
  });

  it('toasts nothing when the issue view ends before the fix panel fails to load', async () => {
    const lazy = await import('./lazy-seams');
    let fail: (reason: unknown) => void = () => undefined;
    vi.spyOn(lazy.seams, 'codingRuns').mockImplementation(() => new Promise((_, reject) => (fail = reject)) as never);
    const view = new AbortController();
    item(more.moreMenuItems(state({ codingWorkflow: true, signal: view.signal }), host, actions), 'run-fix').run!();
    view.abort();
    fail(new Error('boom'));
    await settle();
    expect(host.toasts).toEqual([]);
  });

  it('ignores a second run a fix click while the first load is pending', async () => {
    const lazy = await import('./lazy-seams');
    let release: (value: unknown) => void = () => undefined;
    const spy = vi.spyOn(lazy.seams, 'codingRuns').mockImplementation(() => new Promise((resolve) => (release = resolve)) as never);
    const run = item(more.moreMenuItems(current(), host, actions), 'run-fix').run!;
    run();
    run();
    release({ buildCodingPanel: classic.coding });
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll('.cx-sheet-overlay')).toHaveLength(1);
  });

  it('offers a reload action when the fix panel is out of date', async () => {
    const lazy = await import('./lazy-seams');
    vi.spyOn(lazy.seams, 'codingRuns').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
    const calls: Array<unknown> = [];
    const toastHost = fakeHost({ toast: (message, tone, options) => (calls.push({ message, tone, options }), { dismiss: vi.fn() } as never) });
    sessionStorage.setItem('testosaurus.chunkReload', String(Date.now()));
    item(more.moreMenuItems(current(), toastHost, actions), 'run-fix').run!();
    await settle();
    const options = (calls.at(-1) as { options?: { action?: { label: string; run: () => void } } }).options;
    expect(options?.action?.label).toBe('reload');
    options!.action!.run();
    expect(reload).toHaveBeenCalledTimes(1);
    sessionStorage.removeItem('testosaurus.chunkReload');
  });

  it('keeps a plain failure to load the fix panel out of the toast text', async () => {
    const lazy = await import('./lazy-seams');
    vi.spyOn(lazy.seams, 'codingRuns').mockRejectedValue(new Error('boom'));
    item(more.moreMenuItems(state({ codingWorkflow: true }), host, actions), 'run-fix').run!();
    await settle();
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(host.toasts.at(-1)).toEqual({ message: "Couldn't open the fix panel. Try again.", tone: 'error' });
  });
});

describe('moreMenuItems delete', () => {
  function openDelete(): HTMLElement {
    item(build(), 'delete').run!();
    return root.querySelector<HTMLElement>('.mdl-overlay')!;
  }

  it('asks first with the danger copy', () => {
    const overlay = openDelete();
    expect(overlay.querySelector('.mdl-eyebrow')!.textContent).toBe('delete report');
    expect(overlay.querySelector('.mdl-title')!.textContent).toBe('Delete this report?');
    expect(overlay.querySelector('.mdl-body')!.textContent).toBe("The report, its screenshot and replay are removed. This can't be undone.");
    expect(overlay.querySelector('.mdl-btn-danger')!.textContent).toBe('delete report');
    expect(overlay.querySelector('.mdl-btn-secondary')!.textContent).toContain('cancel');
    expect(fixture.requests.some((request) => request.method === 'DELETE')).toBe(false);
  });

  it('deletes, shows a toast and tells the host', async () => {
    const overlay = openDelete();
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    const request = fixture.requests.find((entry) => entry.method === 'DELETE')!;
    expect(request.url).toBe('/api/submissions/r1');
    expect(host.toasts).toEqual([{ message: 'deleted the report', tone: 'done' }]);
    expect(host.changes).toEqual([{ submissionId: 'r1', issueId: 'iss-1', kind: 'deleted' }]);
    expect(root.querySelector('.mdl-overlay')).toBeNull();
  });

  it('does nothing on cancel', async () => {
    const overlay = openDelete();
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
    await settle();
    expect(fixture.requests.some((request) => request.method === 'DELETE')).toBe(false);
    expect(host.toasts).toEqual([]);
    expect(host.changes).toEqual([]);
    expect(root.querySelector('.mdl-overlay')).toBeNull();
  });

  it('keeps the modal open with a mapped error when the delete fails', async () => {
    fixture.route = ({ method }) => (method === 'DELETE' ? { status: 500, data: { error: 'stack trace' } } : undefined);
    const overlay = openDelete();
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(root.querySelector('.mdl-overlay')).not.toBeNull();
    expect(overlay.querySelector('.mdl-error')!.textContent).toBe('Something went wrong on our side. Try again in a minute.');
    expect(host.toasts).toEqual([]);
    expect(host.changes).toEqual([]);
  });

  it('sends a signed out answer to onAuthError and closes', async () => {
    fixture.route = ({ method }) => (method === 'DELETE' ? { status: 401, data: {} } : undefined);
    const overlay = openDelete();
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(host.authErrors).toBe(1);
    expect(host.changes).toEqual([]);
    expect(root.querySelector('.mdl-overlay')).toBeNull();
  });

  it('works for a report without an issue', async () => {
    const submission = submissionOf({ id: 'solo', issue: null });
    item(build({ ref: refOf({ submissionId: 'solo', issueId: null, revision: null }), data: { submission, detail: null } }), 'delete').run!();
    root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(fixture.requests.find((entry) => entry.method === 'DELETE')!.url).toBe('/api/submissions/solo');
    expect(host.changes).toEqual([{ submissionId: 'solo', issueId: null, kind: 'deleted' }]);
  });
});
