// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { controllableViewport, createFixture, installFetch, settle, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { ACTIVE_AGENT, DISTILLED, clearPartsLog, fixBody, hostFake, installPartsFakes, issueBody, seed, submissionBody } from './console-issue-test-data';
import type { HostFake, PartsLog } from './console-issue-test-data';
import type { IssueDetailHost, IssueNav, IssueView } from './console-issue-detail';

type Detail = typeof import('./console-issue-detail');
type Model = typeof import('./console-issue-model');

let detail: Detail;
let model: Model;
let shadow: ShadowRoot;
let log: PartsLog;
let fixture: Fixture;
let aborts: AbortController[];

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  log = installPartsFakes();
  detail = await import('./console-issue-detail');
  model = await import('./console-issue-model');
  shadow = (await import('./state')).shadow;
});

beforeEach(() => {
  controllableViewport(1280);
  shadow.replaceChildren();
  clearPartsLog(log);
  aborts = [];
  fixture = createFixture();
  installFetch(fixture);
});

afterEach(() => {
  for (const controller of aborts) controller.abort();
  shadow.replaceChildren();
});

const NAV: IssueNav = { position: () => ({ index: 0, total: 8 }), sortLabel: () => 'ranked by priority', move: () => undefined, close: () => undefined };

interface Mounted {
  target: HTMLElement;
  view: IssueView;
  fake: HostFake;
}

async function mount(hostOverrides: Partial<IssueDetailHost> = {}, layout: 'page' | 'phone' = 'page'): Promise<Mounted> {
  const target = document.createElement('div');
  shadow.append(target);
  const controller = new AbortController();
  aborts.push(controller);
  const fake = hostFake(hostOverrides);
  const actions = detail.createIssueActions(fake.host);
  const view = detail.mountIssuePage(target, 'r1', fake.host, actions, NAV, { layout, label: 'ISS-IR1', signal: controller.signal });
  await settle();
  return { target, view, fake };
}

function buttonText(node: Element): string {
  const label = node.querySelector('.ui-btn-label')?.textContent ?? '';
  const hint = node.querySelector('.hint')?.textContent ?? '';
  return hint ? `${label} ${hint}` : label;
}

function footerLabels(target: HTMLElement): string[] {
  return Array.from(target.querySelectorAll('.cxs-footer-row > .ui-btn:not([data-action="keys"]), .cxs-footer-row .cxk-action > .ui-btn')).map((node) => (node.closest('.cxk-action') ? text(node) : buttonText(node)));
}

function primaries(target: HTMLElement): HTMLElement[] {
  return Array.from(target.querySelectorAll<HTMLElement>('.ui-btn-primary'));
}

const NO_PR = fixBody({ prUrl: null });
const FAILED = fixBody({ tests: [{ command: 'npm test', passed: true }, { command: 'npm run lint', passed: false, note: '1 error' }] });

interface StateCase {
  name: string;
  kind: string;
  prepare: (fixtureOf: Fixture) => void;
  host?: Partial<IssueDetailHost>;
  primary: { label: string; hint: string; link?: string } | null;
  footer: string[];
  copy: string | null;
}

const CASES: StateCase[] = [
  {
    name: 'A: no agent connected and no fix',
    kind: 'A',
    prepare: (f) => seed(f),
    primary: { label: 'connect claude code to fix this', hint: '⏎' },
    footer: ['copy fix prompt C', 'resolve R', 'more ⋯'],
    copy: 'Connect once and Claude Code can read this issue, its screenshots and console, then record its fix here.'
  },
  {
    name: 'A-member: a member without an agent',
    kind: 'A-member',
    prepare: (f) => seed(f),
    host: { isMember: () => true, agent: () => null },
    primary: { label: 'copy fix prompt', hint: 'C' },
    footer: ['resolve R', 'more ⋯'],
    copy: 'Paste the prompt into your coding agent. It has the reports, steps and console.'
  },
  {
    name: 'B: agent connected and no fix',
    kind: 'B',
    prepare: (f) => seed(f),
    host: { agent: () => ACTIVE_AGENT },
    primary: { label: 'copy for claude code', hint: 'C' },
    footer: ['resolve R', 'more ⋯'],
    copy: 'Paste it into Claude Code. It reads the reports, screenshots and console over MCP.'
  },
  {
    name: 'C: fix proposed with a pull request',
    kind: 'C',
    prepare: (f) => seed(f, { fixes: [fixBody()] }),
    primary: { label: 'review pull request ↗', hint: 'P', link: 'https://github.com/example-org/pocket-recipes/pull/42' },
    footer: ['copy fix prompt C', 'resolve R', 'more ⋯'],
    copy: null
  },
  {
    name: 'C: fix proposed without a pull request',
    kind: 'C',
    prepare: (f) => seed(f, { fixes: [NO_PR] }),
    primary: { label: 'mark fix shipped', hint: 'S' },
    footer: ['copy fix prompt C', 'resolve R', 'more ⋯'],
    copy: null
  },
  {
    name: 'C-failed: fix proposed with a failing check',
    kind: 'C-failed',
    prepare: (f) => seed(f, { fixes: [FAILED] }),
    primary: { label: 'review pull request ↗', hint: 'P', link: 'https://github.com/example-org/pocket-recipes/pull/42' },
    footer: ['copy fix prompt C', 'resolve R', 'more ⋯'],
    copy: null
  },
  {
    name: 'D: fix shipped',
    kind: 'D',
    prepare: (f) => seed(f, { fixes: [fixBody({ state: 'shipped' })] }),
    primary: { label: 'resolve', hint: 'R' },
    footer: ['more ⋯'],
    copy: null
  },
  {
    name: 'E: resolved',
    kind: 'E',
    prepare: (f) => seed(f, { submission: submissionBody({ status: 'resolved', issue: issueBody({ status: 'resolved' }) }), fixes: [fixBody({ state: 'shipped' })] }),
    primary: null,
    footer: ['more ⋯'],
    copy: null
  },
  {
    name: 'F: sent to a tracker',
    kind: 'F',
    prepare: (f) => seed(f, { submission: submissionBody({ status: 'raised', raised_ref: 'https://github.com/example-org/pocket-recipes/issues/123', issue: issueBody({ status: 'raised' }) }) }),
    primary: null,
    footer: ['resolve R', 'more ⋯'],
    copy: null
  }
];

describe('the action block follows the fix state', () => {
  it.each(CASES)('$name', async (item) => {
    item.prepare(fixture);
    const { target } = await mount(item.host);
    const block = target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(block.dataset.state).toBe(item.kind);
    const found = primaries(target);
    if (item.primary === null) expect(found).toHaveLength(0);
    else {
      expect(found).toHaveLength(1);
      expect(buttonText(found[0])).toBe(`${item.primary.label} ${item.primary.hint}`);
      if (item.primary.link) {
        expect(found[0].tagName).toBe('A');
        expect(found[0].getAttribute('href')).toBe(item.primary.link);
        expect(found[0].getAttribute('target')).toBe('_blank');
        expect(found[0].getAttribute('rel')).toBe('noopener noreferrer');
      }
    }
    expect(footerLabels(target)).toEqual(item.footer);
    const copy = block.querySelector('.cxs-block-copy');
    if (item.copy === null) expect(copy).toBeNull();
    else expect(copy!.textContent).toBe(item.copy);
  });

  it('puts the primary of the plain states inside the block and the agent connection in B', async () => {
    seed(fixture);
    let mounted = await mount();
    let block = mounted.target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(block.querySelector('.ui-eyebrow')!.textContent).toBe('fix it');
    expect(block.contains(primaries(mounted.target)[0])).toBe(true);
    aborts[0].abort();
    shadow.replaceChildren();
    mounted = await mount({ agent: () => ACTIVE_AGENT });
    block = mounted.target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(block.querySelector('.ui-eyebrow')!.textContent).toBe('agent');
    expect(text(block.querySelector('.agent-connection'))).toBe('●claude-code · active 2 min ago');
  });

  it('draws the agent-loop card for C with the log, summary, in-card secondary and recorded time', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mount();
    const card = target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(card.classList.contains('loop-card')).toBe(true);
    expect(card.querySelector('svg.agent-testo')!.getAttribute('aria-hidden')).toBe('true');
    expect(card.querySelector('.loop-eyebrow')!.textContent).toBe('agent loop');
    expect(card.querySelector('.loop-agent')!.textContent).toBe('claude-code');
    const lines = Array.from(card.querySelectorAll('.loop-line')).map((node) => text(node));
    expect(lines).toEqual([
      '✓ fix proposed · commit 3fa9c21 · pull request example-org/pocket-recipes#42',
      '✓ 2 of 2 checks passed',
      '$ npm test -- recipes 14 passed'
    ]);
    expect(card.querySelector('.fix-word')!.textContent).toBe('fix proposed');
    expect(card.querySelector('.loop-summary code')!.textContent).toBe('POST /api/recipes');
    const row = card.querySelector('.loop-actions')!;
    expect(Array.from(row.querySelectorAll('.ui-btn')).map(buttonText)).toEqual(['review pull request ↗ P', 'mark fix shipped S']);
    expect(text(row.querySelector('.loop-recorded'))).toBe(`recorded ${model.shortDate('2026-10-16T12:31:00Z')}, ${model.clockTime('2026-10-16T12:31:00Z')}`);
  });

  it.each([
    ['the client slug for a key that has a client', { keyClient: 'claude-code', keyName: 'maya-laptop' }, 'claude-code'],
    ['the key name for a key without a client', { keyClient: null, keyName: 'ci-bot' }, 'ci-bot'],
    ['the key name for the other client', { keyClient: 'other', keyName: 'ci-bot' }, 'ci-bot'],
    ['the person for a fix shipped from the dashboard', { keyClient: null, keyName: null, userName: 'Alex' }, 'Alex']
  ])('names the agent by %s', async (_name, fields, expected) => {
    seed(fixture, { fixes: [fixBody(fields)] });
    const { target } = await mount();
    expect(target.querySelector('.loop-agent')!.textContent).toBe(expected);
  });

  it('shows no agent name when the fix carries neither a key nor a person', async () => {
    seed(fixture, { fixes: [fixBody({ keyClient: null, keyName: null, userName: null })] });
    const { target } = await mount();
    expect(target.querySelector('.loop-agent')).toBeNull();
  });

  it('keeps the pull request name in one span so it does not break at its hyphen, with the line text unchanged', async () => {
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mount();
    const line = target.querySelector('[data-section="action"] .loop-line')!;
    const name = line.querySelector('.cxs-pr')!;
    expect(name.textContent).toBe('example-org/pocket-recipes#42');
    expect(text(line)).toBe('✓ fix proposed · commit 3fa9c21 · pull request example-org/pocket-recipes#42');
  });

  it('leaves out the parts of the log the fix does not have', async () => {
    seed(fixture, { fixes: [fixBody({ prUrl: null, commit: null, tests: [], keyName: null, userName: 'Alex' })] });
    const { target } = await mount();
    const card = target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(Array.from(card.querySelectorAll('.loop-line')).map((node) => text(node))).toEqual(['✓ fix proposed']);
    expect(card.querySelector('.loop-agent')!.textContent).toBe('Alex');
  });

  it('shows failing checks in the danger line and keeps the pull request primary in C-failed', async () => {
    seed(fixture, { fixes: [FAILED] });
    const { target } = await mount();
    const failed = target.querySelector<HTMLElement>('.fix-checks-failed')!;
    expect(text(failed)).toBe('✗ 1 of 2 checks failed');
    expect(text(target.querySelector('.loop-note'))).toBe('1 error');
  });

  it('shows the shipped log in D with the resolve primary inside the card', async () => {
    seed(fixture, { fixes: [fixBody({ state: 'shipped' })] });
    const { target } = await mount();
    const card = target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(text(card.querySelector('.loop-line'))).toBe('✓ fix shipped · commit 3fa9c21 · pull request example-org/pocket-recipes#42');
    expect(card.querySelector('.fix-word')!.textContent).toBe('fix shipped');
    expect(Array.from(card.querySelectorAll('.loop-actions .ui-btn')).map(buttonText)).toEqual(['resolve R']);
    expect(card.querySelector('.cxs-block-copy')).toBeNull();
  });

  it('prints a muted resolved line with a secondary reopen in E, and the same for dismissed', async () => {
    seed(fixture, { submission: submissionBody({ status: 'resolved', issue: issueBody({ status: 'resolved' }) }) });
    let mounted = await mount();
    let block = mounted.target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(text(block.querySelector('.cxs-state-line'))).toBe('✓ resolved');
    const reopen = block.querySelector<HTMLElement>('[data-action="reopen"]')!;
    expect(buttonText(reopen)).toBe('reopen R');
    expect(reopen.classList.contains('ui-btn-secondary')).toBe(true);
    aborts[0].abort();
    shadow.replaceChildren();
    seed(fixture, { submission: submissionBody({ status: 'dismissed', issue: issueBody({ status: 'dismissed' }) }) });
    mounted = await mount();
    block = mounted.target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(block.dataset.state).toBe('E');
    expect(text(block.querySelector('.cxs-state-line'))).toBe('dismissed');
    expect(primaries(mounted.target)).toHaveLength(0);
  });

  it('prints the tracker link in F with the destination and the number', async () => {
    seed(fixture, { submission: submissionBody({ status: 'raised', raised_ref: 'https://github.com/example-org/pocket-recipes/issues/123', issue: issueBody({ status: 'raised' }) }) });
    const { target } = await mount();
    const link = target.querySelector<HTMLAnchorElement>('[data-section="action"] a')!;
    expect(text(link)).toBe('sent to GitHub · #123 ↗');
    expect(link.getAttribute('href')).toBe('https://github.com/example-org/pocket-recipes/issues/123');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('checks the status first: resolved wins over a shipped fix and raised wins over a proposal', async () => {
    seed(fixture, { submission: submissionBody({ status: 'raised', raised_ref: null, issue: issueBody({ status: 'raised' }) }), fixes: [fixBody()] });
    const { target } = await mount();
    const block = target.querySelector<HTMLElement>('[data-section="action"]')!;
    expect(block.dataset.state).toBe('F');
    expect(text(block)).toBe('sent to tracker');
  });
});

describe('what the buttons do', () => {
  async function click(selector: string, prepare: () => void, hostOverrides: Partial<IssueDetailHost> = {}): Promise<Mounted> {
    prepare();
    const mounted = await mount(hostOverrides);
    mounted.target.querySelector<HTMLElement>(selector)!.click();
    await settle();
    return mounted;
  }

  it('sends the connect primary to the agent access settings', async () => {
    const { fake } = await click('[data-section="action"] [data-action="connect"]', () => seed(fixture));
    expect(fake.calls.go).toEqual([{ page: 'settings', section: 'agent' }]);
  });

  it('calls the issue actions with the ref of the loaded issue', async () => {
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 200, data: { issue: issueBody({ revision: 4, status: 'resolved' }) } } : undefined);
    const { fake } = await click('.cxs-footer [data-action="resolve"]', () => seed(fixture));
    const patch = fixture.requests.find((request) => request.method === 'PATCH')!;
    expect(patch.body).toEqual({ status: 'resolved', expectedRevision: 3 });
    expect(fake.calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'status' }]);
  });

  it('marks the fix shipped from the card', async () => {
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/issues/i-r1/fixes' ? { status: 201, data: { fix: fixBody({ state: 'shipped' }) } } : undefined);
    const { fake } = await click('.loop-actions [data-action="ship"]', () => seed(fixture, { fixes: [fixBody()] }));
    expect(fixture.requests.find((request) => request.method === 'POST' && request.url === '/api/issues/i-r1/fixes')!.body).toEqual({ expectedRevision: 3 });
    expect(fake.calls.toasts.at(-1)).toMatchObject({ message: 'fix shipped · ISS-IR1', tone: 'done' });
  });

  it('copies the one-line instruction from the B primary', async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (value: string) => { written.push(value); }) } });
    await click('[data-section="action"] [data-action="copy-line"]', () => seed(fixture), { agent: () => ACTIVE_AGENT });
    expect(written).toEqual(['Fix Testosaurus issue i-r1 and record the fix with record_fix.']);
  });

  it('reopens from E', async () => {
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 200, data: { issue: issueBody({ revision: 5, status: 'new' }) } } : undefined);
    await click('[data-action="reopen"]', () => seed(fixture, { submission: submissionBody({ status: 'resolved', issue: issueBody({ status: 'resolved' }) }) }));
    expect(fixture.requests.find((request) => request.method === 'PATCH')!.body).toEqual({ status: 'new', expectedRevision: 3 });
  });

  it('opens the key sheet from "? keys" with the button as opener', async () => {
    seed(fixture);
    const { target, fake } = await mount();
    const keys = target.querySelector<HTMLElement>('.cxs-footer [data-action="keys"]')!;
    expect(text(keys)).toBe('? keys');
    keys.click();
    expect(fake.calls.keySheets).toEqual([keys]);
  });

  it('ignores a second click while an action is running', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => {
      if (method === 'PATCH' && url.pathname.endsWith('/status')) return { status: 200, data: { issue: issueBody({ revision: 4 }) } };
      return undefined;
    };
    fixture.hold.push('/status');
    const { target } = await mount();
    const resolve = target.querySelector<HTMLElement>('.cxs-footer [data-action="resolve"]')!;
    resolve.click();
    resolve.click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'PATCH')).toHaveLength(1);
    expect(resolve.getAttribute('aria-busy')).toBe('true');
    fixture.held.forEach((held) => held.release());
    await settle();
    expect(resolve.getAttribute('aria-busy')).toBeNull();
  });
});

describe('the meta line', () => {
  it('shows the high severity meter, the category tag, count, path and dates', async () => {
    seed(fixture);
    const { target } = await mount();
    const meta = target.querySelector<HTMLElement>('[data-section="meta"]')!;
    expect(meta.querySelector('.ui-sev-high')).not.toBeNull();
    expect(meta.querySelector('.cxs-chip')).toBeNull();
    expect(text(meta.querySelector('.tag'))).toBe('category [bug]');
    const line = text(meta);
    expect(line).toContain('4 reports');
    expect(line).toContain('/recipes/new');
    expect(line).toContain(`first seen ${model.shortDate('2026-10-05T12:00:00Z')} · last report ${model.shortDate('2026-10-16T12:00:00Z')}`);
    expect(line).not.toContain('resolved');
  });

  it('draws critical as a solid chip with the meter and the word', async () => {
    seed(fixture, { submission: submissionBody({ distilled: { ...DISTILLED, severity: 'critical' } }) });
    const { target } = await mount();
    const chip = target.querySelector<HTMLElement>('[data-section="meta"] .cxs-chip')!;
    expect(chip.querySelector('svg')).not.toBeNull();
    expect(text(chip)).toBe('critical');
    expect(chip.classList.contains('ui-sev-critical')).toBe(true);
  });

  it('has no chip, no meter and no tag for a report that was not analysed', async () => {
    seed(fixture, { submission: submissionBody({ distilled: null, distill_state: 'skipped', distill_error: 'ai_gateway_missing' }) });
    const { target } = await mount();
    const meta = target.querySelector<HTMLElement>('[data-section="meta"]')!;
    expect(meta.querySelector('.cxs-chip')).toBeNull();
    expect(meta.querySelector('.ui-sev')).toBeNull();
    expect(meta.querySelector('.tag')).toBeNull();
  });

  it('says received for a report without an issue and leaves out the count', async () => {
    seed(fixture, { submission: submissionBody({ issue: null }) });
    const { target } = await mount();
    const line = text(target.querySelector('[data-section="meta"]'));
    expect(line).toContain(`received ${model.shortDate('2026-10-16T12:00:00Z')}`);
    expect(line).not.toContain('reports');
    expect(line).not.toContain('first seen');
  });

  it.each(['resolved', 'dismissed'])('shows no %s status in the meta line, only in the action block', async (status) => {
    seed(fixture, { submission: submissionBody({ status, issue: issueBody({ status }) }) });
    const { target } = await mount();
    expect(target.querySelector('[data-section="meta"] .cxs-status')).toBeNull();
    expect(text(target.querySelector('[data-section="meta"]'))).not.toContain(status);
    expect(text(target.querySelector('[data-section="action"] .cxs-state-line'))).toBe(status === 'resolved' ? '✓ resolved' : 'dismissed');
  });

  it('shows no status for a sent issue in the meta line, and keeps the tracker link in the action block', async () => {
    seed(fixture, { submission: submissionBody({ status: 'raised', raised_ref: 'https://github.com/example-org/pocket-recipes/issues/123', issue: issueBody({ status: 'raised' }) }) });
    const { target } = await mount();
    const meta = target.querySelector<HTMLElement>('[data-section="meta"]')!;
    expect(meta.querySelector('.cxs-status')).toBeNull();
    expect(meta.querySelector('a')).toBeNull();
    expect(text(meta)).not.toContain('sent to');
    const link = target.querySelector<HTMLAnchorElement>('[data-section="action"] .cxs-state-line a')!;
    expect(text(link)).toBe('sent to GitHub · #123 ↗');
    expect(link.getAttribute('href')).toBe('https://github.com/example-org/pocket-recipes/issues/123');
  });

  it('prints the issue title as the heading with the real id', async () => {
    seed(fixture);
    const { target, view } = await mount();
    expect(target.querySelector('h2.cxs-title')!.textContent).toBe('Saving a recipe fails with a server error');
    expect(view.title()).toBe('Saving a recipe fails with a server error');
    expect(view.displayId()).toBe('ISS-IR1');
    expect(view.ref()).toEqual({ submissionId: 'r1', issueId: 'i-r1', revision: 3, status: 'new', fixState: null, prUrl: null, loadFailed: false });
  });

  it('puts the https pull request link of the latest fix into the ref, and null for a fix without one', async () => {
    seed(fixture, { fixes: [fixBody()] });
    let mounted = await mount();
    expect(mounted.view.ref()).toMatchObject({ fixState: 'proposed', prUrl: 'https://github.com/example-org/pocket-recipes/pull/42', loadFailed: false });
    aborts[0].abort();
    shadow.replaceChildren();
    seed(fixture, { fixes: [fixBody({ prUrl: null })] });
    mounted = await mount();
    expect(mounted.view.ref()).toMatchObject({ fixState: 'proposed', prUrl: null });
    aborts[1].abort();
    shadow.replaceChildren();
    seed(fixture, { fixes: [fixBody({ prUrl: 'http://github.com/example-org/pocket-recipes/pull/42' })] });
    mounted = await mount();
    expect(mounted.view.ref()).toMatchObject({ prUrl: null });
  });

  it('marks the ref of the page as a failed load while its error block shows, and clears it after a retry', async () => {
    seed(fixture);
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/submissions/r1' ? { status: 500, data: { error: 'down' } } : undefined);
    const { target, view } = await mount();
    expect(target.querySelector('.load-error')).not.toBeNull();
    expect(view.ref()).toEqual({ submissionId: 'r1', issueId: null, revision: null, status: '', fixState: null, prUrl: null, loadFailed: true });
    fixture.route = undefined;
    target.querySelector<HTMLElement>('.load-error-retry')!.click();
    await settle();
    await settle();
    expect(view.ref()).toMatchObject({ issueId: 'i-r1', loadFailed: false });
  });

  it('gives the title its programmatic focus without a focus ring, when the page mounts and when asked', async () => {
    seed(fixture);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const { target, view } = await mount();
    const title = target.querySelector<HTMLElement>('h2.cxs-title')!;
    expect(focus.mock.contexts.includes(title)).toBe(true);
    const calls = focus.mock.calls.filter((_call, index) => focus.mock.contexts[index] === title);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => (call[0] as { focusVisible?: boolean } | undefined)?.focusVisible === false)).toBe(true);
    focus.mockClear();
    view.focusHeading();
    expect(focus.mock.calls[0][0]).toEqual({ focusVisible: false });
    expect(shadow.activeElement).toBe(title);
    focus.mockRestore();
  });

  it('keeps the focus ring for the title when the focus comes from the keyboard and hides it otherwise', async () => {
    seed(fixture);
    const { target, view } = await mount();
    const title = target.querySelector<HTMLElement>('h2.cxs-title')!;
    expect(title.hasAttribute('data-quiet-focus')).toBe(true);
    const row = document.createElement('button');
    shadow.append(row);
    row.focus();
    const matches = vi.spyOn(row, 'matches').mockImplementation((selector: string) => selector === ':focus-visible');
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    view.focusHeading();
    expect(focus.mock.calls.find((_call, index) => focus.mock.contexts[index] === title)).toEqual([]);
    expect(title.hasAttribute('data-quiet-focus')).toBe(false);
    focus.mockClear();
    matches.mockImplementation(() => false);
    row.focus();
    view.focusHeading();
    expect(focus.mock.calls.find((_call, index) => focus.mock.contexts[index] === title)?.[0]).toEqual({ focusVisible: false });
    expect(title.hasAttribute('data-quiet-focus')).toBe(true);
    focus.mockRestore();
    matches.mockRestore();
    row.remove();
  });

  it('falls back to the report text when there is no analysis', async () => {
    seed(fixture, { submission: submissionBody({ distilled: null, distill_state: 'pending', issue: issueBody({ distilled: null, distillState: 'pending' }) }) });
    const { view } = await mount();
    expect(view.title()).toBe('Saving the lasagna recipe fails');
  });
});

describe('the AI summary and its notices', () => {
  function analysis(state: string, error: string | null, extra: { distilled?: boolean; outdated?: boolean } = {}): void {
    const distilled = extra.distilled === true ? DISTILLED : null;
    seed(fixture, {
      submission: submissionBody({ distilled, distill_state: state, distill_error: error, issue: issueBody({ distilled, distillState: state, distillError: error, analysisOutdated: extra.outdated === true }) })
    });
  }

  it('prints the eyebrow with the report count, the prose with code spans, and no model id', async () => {
    seed(fixture);
    const { target } = await mount();
    const section = target.querySelector<HTMLElement>('[data-section="summary"]')!;
    expect(section.querySelector('.ui-eyebrow')!.textContent).toBe('ai summary · from 4 reports');
    expect(section.querySelector('.cxs-prose code')!.textContent).toBe('Something went wrong');
    expect(section.querySelector('.ui-notice')).toBeNull();
    expect(text(section)).not.toMatch(/model|gpt|claude-/i);
  });

  it('counts one report in the singular', async () => {
    seed(fixture, { submission: submissionBody({ issue: issueBody({ reportCount: 1 }) }) });
    const { target } = await mount();
    expect(target.querySelector('[data-section="summary"] .ui-eyebrow')!.textContent).toBe('ai summary · from 1 report');
  });

  it('prints steps as a numbered list and the suggested cause with code spans, side by side in one block', async () => {
    seed(fixture);
    const { target } = await mount();
    const block = target.querySelector<HTMLElement>('[data-section="analysis"]')!;
    const eyebrows = Array.from(block.querySelectorAll('.ui-eyebrow')).map((node) => node.textContent);
    expect(eyebrows).toEqual(['steps to reproduce', 'suggested cause']);
    const steps = block.querySelectorAll('ol li');
    expect(steps).toHaveLength(3);
    expect(steps[0].querySelector('code')!.textContent).toBe('/recipes/new');
    expect(block.querySelector('.cxs-cause code')!.textContent).toBe('POST /api/recipes');
  });

  it('omits steps and cause when the analysis has none', async () => {
    seed(fixture, { submission: submissionBody({ distilled: { ...DISTILLED, steps: [], suggested_cause: 'none' } }) });
    const { target } = await mount();
    expect(target.querySelector('[data-section="analysis"]')).toBeNull();
  });

  const NOTICES: Array<{ name: string; prepare: () => void; host?: Partial<IssueDetailHost>; message: string; action: string | null }> = [
    { name: 'running', prepare: () => analysis('processing', null), message: 'AI analysis is running. This report updates when it finishes.', action: null },
    { name: 'pending', prepare: () => analysis('pending', null), message: 'AI analysis is running. This report updates when it finishes.', action: null },
    { name: 'failed', prepare: () => analysis('failed', 'The model timed out'), message: 'AI analysis failed: The model timed out.', action: 're-analyse' },
    { name: 'failed without a reason', prepare: () => analysis('failed', null), message: 'AI analysis failed.', action: 're-analyse' },
    { name: 'monthly AI limit', prepare: () => analysis('skipped', 'ai_credit_exhausted'), message: "This workspace reached this month's AI sorting limit, so this report waits unsorted. It is sorted automatically after the monthly reset.", action: 'open billing & usage' },
    { name: 'AI-sorted reports used', prepare: () => analysis('skipped', 'ai_report_cap'), message: "This month's AI-sorted reports are used, so this report waits unsorted. It is sorted automatically from the 1st of next month (UTC).", action: 'open billing & usage' },
    { name: 'daily cap', prepare: () => analysis('skipped', 'ai_daily_cap'), message: 'This workspace reached its daily AI analysis limit. Analysis resumes after 00:00 UTC.', action: null },
    { name: 'off for an owner', prepare: () => analysis('skipped', 'ai_disabled'), message: 'AI analysis is off for this app. Turn it on in AI analysis, then re-analyse.', action: 'open ai analysis' },
    { name: 'off for a member', prepare: () => analysis('skipped', 'ai_disabled'), host: { isMember: () => true, agent: () => null }, message: 'AI analysis is off for this app. The workspace owner can turn it on.', action: null },
    { name: 'gateway missing', prepare: () => analysis('skipped', 'ai_gateway_missing'), message: 'AI analysis is not available on this server right now. The report and its evidence are here.', action: null },
    { name: 'another skip', prepare: () => analysis('skipped', 'something_else'), message: 'AI analysis was skipped for this report. Re-analyse to request it.', action: null },
    { name: 'outdated', prepare: () => analysis('done', null, { distilled: true, outdated: true }), message: 'A report was removed after this summary was written, so it may not match the remaining reports.', action: 're-analyse' }
  ];

  it.each(NOTICES)('shows the $name notice', async (item) => {
    item.prepare();
    const { target } = await mount(item.host);
    const notice = target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice')!;
    expect(notice.querySelector('.ui-notice-text')!.textContent).toBe(item.message);
    const action = notice.querySelector<HTMLElement>('.ui-notice-action .ui-btn');
    if (item.action === null) expect(action).toBeNull();
    else expect(buttonText(action!)).toBe(item.action);
  });

  it('keeps the summary above the outdated notice', async () => {
    analysis('done', null, { distilled: true, outdated: true });
    const { target } = await mount();
    const section = target.querySelector<HTMLElement>('[data-section="summary"]')!;
    expect(section.querySelector('.ui-eyebrow')).not.toBeNull();
    expect(section.querySelector('.cxs-prose')!.compareDocumentPosition(section.querySelector('.ui-notice')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no eyebrow without a summary', async () => {
    analysis('skipped', 'ai_gateway_missing');
    const { target } = await mount();
    expect(target.querySelector('[data-section="summary"] .ui-eyebrow')).toBeNull();
  });

  it('opens billing and AI analysis from the notices', async () => {
    analysis('skipped', 'ai_credit_exhausted');
    let mounted = await mount();
    mounted.target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice-action .ui-btn')!.click();
    expect(mounted.fake.calls.go).toEqual([{ page: 'settings', section: 'billing' }]);
    aborts[0].abort();
    shadow.replaceChildren();
    analysis('skipped', 'ai_disabled');
    mounted = await mount();
    mounted.target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice-action .ui-btn')!.click();
    expect(mounted.fake.calls.go).toEqual([{ page: 'settings', section: 'ai' }]);
  });

  it('re-analyses with the issue revision and tells the host the analysis changed', async () => {
    analysis('failed', 'boom');
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/submissions/r1/re-distill' ? { status: 200, data: { issue: issueBody({ distillState: 'pending' }), queued: true } } : undefined);
    const { target, fake } = await mount();
    target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice-action .ui-btn')!.click();
    await settle();
    const post = fixture.requests.find((request) => request.url === '/api/submissions/r1/re-distill')!;
    expect(post.body).toEqual({ expectedRevision: 3 });
    expect(fake.calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'analysis' }]);
  });

  it('puts the re-analyse button into the loading state until the server answers', async () => {
    analysis('failed', 'boom');
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/submissions/r1/re-distill' ? { status: 200, data: { issue: issueBody({ distillState: 'pending' }), queued: true } } : undefined);
    fixture.hold.push('/re-distill');
    const { target } = await mount();
    const action = target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice-action .ui-btn')!;
    action.click();
    await settle();
    expect(action.getAttribute('aria-busy')).toBe('true');
    fixture.held[0].release();
    await settle();
    expect(action.hasAttribute('aria-busy')).toBe(false);
  });

  it('says so when the analysis was not queued, and reports a stale issue with the reload action', async () => {
    analysis('failed', 'boom');
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/submissions/r1/re-distill' ? { status: 200, data: { issue: issueBody(), queued: false } } : undefined);
    let mounted = await mount();
    mounted.target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice-action .ui-btn')!.click();
    await settle();
    expect(mounted.fake.calls.toasts.at(-1)).toMatchObject({ message: 'Analysis was not queued. Try again.', tone: 'error' });
    aborts[0].abort();
    shadow.replaceChildren();
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/submissions/r1/re-distill' ? { status: 409, data: { error: 'stale' } } : undefined);
    mounted = await mount();
    mounted.target.querySelector<HTMLElement>('[data-section="summary"] .ui-notice-action .ui-btn')!.click();
    await settle();
    expect(mounted.fake.calls.toasts.at(-1)?.message).toBe('This issue changed since you opened it. Reload it and try again.');
    expect(mounted.fake.calls.toasts.at(-1)?.options?.action?.label).toBe('reload');
  });

  it('marks a summary that is being rebuilt and offers no re-analysis while it runs', async () => {
    analysis('processing', null, { distilled: true });
    const { target } = await mount();
    const section = target.querySelector<HTMLElement>('[data-section="summary"]')!;
    expect(section.querySelector('.cxs-analysing')!.textContent).toBe('analysing…');
    expect(section.querySelector('.ui-notice')).toBeNull();
    expect(log.more).toHaveLength(0);
    const more = target.querySelector<HTMLElement>('#cxs-more')!;
    more.click();
    expect(log.more.at(-1)?.state.analysisRunning).toBe(true);
  });
});

describe('the parts and the more menu get plain data', () => {
  it('mounts evidence once with the data, the shadow root and the abort signal, and reports with the detail', async () => {
    const detailBody = { issue: issueBody(), occurrences: [{ id: 'r1' }], nextCursor: 'c1', links: [] };
    seed(fixture, { detail: detailBody });
    const { target } = await mount();
    expect(log.evidence).toHaveLength(1);
    const options = log.evidence[0].options;
    expect(options.data.submission.id).toBe('r1');
    expect(options.data.detail).toEqual(detailBody);
    expect(options.root).toBe(target.getRootNode());
    expect(options.signal.aborted).toBe(false);
    expect(log.reports).toHaveLength(1);
    expect(log.reports[0].options.detail).toEqual(detailBody);
    log.reports[0].options.onShowEvidence('r2');
    expect(log.evidence[0].handle.showReport).toHaveBeenCalledWith('r2');
    aborts[0].abort();
    expect(options.signal.aborted).toBe(true);
  });

  it('passes the evidence data with a null detail and mounts no reports for a report without an issue', async () => {
    seed(fixture, { submission: submissionBody({ issue: null }) });
    const { target } = await mount();
    expect(log.evidence[0].options.data.detail).toBeNull();
    expect(log.reports).toHaveLength(0);
    expect(target.querySelector('[data-section="reports"]')).toBeNull();
  });

  it('routes an auth error from a part to the host', async () => {
    seed(fixture);
    const { fake } = await mount();
    log.evidence[0].options.onAuthError();
    log.reports[0].options.onAuthError();
    expect(fake.calls.authErrors).toBe(2);
  });

  it('builds the more menu state from the loaded data when the menu opens', async () => {
    seed(fixture, {
      fixes: [fixBody()],
      integrations: { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: null },
      github: { repo: 'example-org/pocket-recipes', labels: [] },
      workflow: { repository: 'example-org/pocket-recipes', defaultBranch: 'main', branch: 'main', path: '.github/workflows/x.yml', status: 'installed', workflow: '', htmlUrl: '' }
    });
    const { target, fake, view } = await mount();
    target.querySelector<HTMLElement>('#cxs-more')!.click();
    const call = log.more.at(-1)!;
    expect(call.host).toBe(fake.host);
    expect(call.state.ref).toEqual(view.ref());
    expect(call.state.ref.fixState).toBe('proposed');
    expect(call.state.data.submission.id).toBe('r1');
    expect(call.state.trackers).toEqual({ github: true, linear: false });
    expect(call.state.codingWorkflow).toBe(true);
    expect(call.state.roles).toEqual([{ slug: 'frontend', label: 'Frontend' }, { slug: 'backend', label: 'Backend' }]);
    expect(call.state.analysisRunning).toBe(false);
    expect(call.state.guidance).not.toBeNull();
    const items = Array.from(target.querySelectorAll('#cxs-more-menu [role="menuitem"]')).map((node) => text(node));
    expect(items).toEqual(['send to GitHubT', 'dismiss']);
  });

  it('hands the more menu the view lifetime, which ends when the view is destroyed', async () => {
    seed(fixture);
    const { target } = await mount();
    target.querySelector<HTMLElement>('#cxs-more')!.click();
    const { signal } = log.more.at(-1)!.state;
    expect(signal.aborted).toBe(false);
    aborts[0].abort();
    expect(signal.aborted).toBe(true);
  });

  it('asks about the coding workflow only for owners and treats anything but installed as off', async () => {
    seed(fixture, { workflow: { repository: '', defaultBranch: 'main', branch: 'main', path: 'x', status: 'different', workflow: '', htmlUrl: '' } });
    let mounted = await mount();
    mounted.target.querySelector<HTMLElement>('#cxs-more')!.click();
    expect(log.more.at(-1)?.state.codingWorkflow).toBe(false);
    aborts[0].abort();
    shadow.replaceChildren();
    fixture.requests.length = 0;
    mounted = await mount({ isMember: () => true, agent: () => null });
    expect(fixture.requests.some((request) => request.url.includes('coding-workflow'))).toBe(false);
  });
});

describe('the footer by width', () => {
  it('keeps the primary out of the footer on wide screens and out of the block on narrow ones', async () => {
    const viewport = controllableViewport(1280);
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mount();
    expect(target.querySelector('.cxs-footer-row')!.getAttribute('data-compact')).toBe('false');
    expect(primaries(target)).toHaveLength(1);
    expect(target.querySelector('.cxs-footer .ui-btn-primary')).toBeNull();
    viewport.set(800);
    await settle();
    expect(target.querySelector('.cxs-footer-row')!.getAttribute('data-compact')).toBe('true');
    expect(primaries(target)).toHaveLength(1);
    expect(target.querySelector('.cxs-footer .ui-btn-primary')).not.toBeNull();
    expect(footerLabels(target)).toEqual(['review pull request ↗ P', '⋯']);
    viewport.set(1280);
    await settle();
    expect(target.querySelector('.cxs-footer-row')!.getAttribute('data-compact')).toBe('false');
    expect(target.querySelector('.cxs-footer .ui-btn-primary')).toBeNull();
    expect(primaries(target)).toHaveLength(1);
  });

  it('lists the state secondaries first in the compact menu, then the parts menu items', async () => {
    controllableViewport(800);
    seed(fixture, { fixes: [fixBody()] });
    const { target } = await mount();
    target.querySelector<HTMLElement>('#cxs-more')!.click();
    const items = Array.from(target.querySelectorAll('#cxs-more-menu [role="menuitem"]')).map((node) => text(node));
    expect(items).toEqual(['mark fix shippedS', 'copy fix promptC', 'resolveR', 'send to GitHubT', 'dismiss']);
  });
});
