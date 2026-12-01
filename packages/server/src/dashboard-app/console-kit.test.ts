// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Kit = typeof import('./console-kit');
type State = typeof import('./state');

let kit: Kit;
let state: State;
let host: ShadowRoot;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  kit = await import('./console-kit');
  state = await import('./state');
  host = state.shadow;
});

beforeEach(() => {
  host.replaceChildren();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  state.setNavigationGuard(null);
  host.replaceChildren();
});

describe('card', () => {
  it('is a section labelled by its heading, with description, children and footer in order', () => {
    const body = document.createElement('p');
    body.textContent = 'inside';
    const save = document.createElement('button');
    const node = kit.card({ heading: 'Notifications', description: 'Pick what to be told about.', tag: 'beta', id: 'notes', children: [body], footer: [save] });
    expect(node.tagName).toBe('SECTION');
    expect(node.classList.contains('cxk-card')).toBe(true);
    expect(node.classList.contains('cxk-card-danger')).toBe(false);
    const heading = node.querySelector('h3')!;
    expect(heading.textContent).toBe('Notifications');
    expect(node.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(node.id).toBe('notes');
    expect(node.querySelector('.tag')!.textContent).toContain('beta');
    expect(node.querySelector('.cxk-card-description')!.textContent).toBe('Pick what to be told about.');
    expect(node.querySelector('.cxk-card-body p')).toBe(body);
    expect(node.querySelector('.cxk-card-footer button')).toBe(save);
    const order = Array.from(node.children).map((child) => child.className.split(' ')[0]);
    expect(order).toEqual(['cxk-card-head', 'cxk-card-description', 'cxk-card-body', 'cxk-card-footer']);
  });

  it('uses an h2 for level 2, adds the danger tone class and omits empty parts', () => {
    const node = kit.card({ heading: 'Delete app', tone: 'danger', level: 2 });
    expect(node.querySelector('h2')).not.toBeNull();
    expect(node.classList.contains('cxk-card-danger')).toBe(true);
    expect(node.querySelector('.cxk-card-body')).toBeNull();
    expect(node.querySelector('.cxk-card-footer')).toBeNull();
    expect(node.querySelector('.tag')).toBeNull();
  });

  it('gives two cards without ids different heading ids', () => {
    const first = kit.card({ heading: 'A' });
    const second = kit.card({ heading: 'B' });
    expect(first.getAttribute('aria-labelledby')).not.toBe(second.getAttribute('aria-labelledby'));
  });
});

describe('dataTable', () => {
  interface Row { id: string; name: string; count: number }
  const rows: Row[] = [{ id: 'a', name: 'Alpha', count: 3 }, { id: 'b', name: 'Beta', count: 5 }];
  const columns = [
    { key: 'name', label: 'name', cell: (row: Row) => row.name },
    { key: 'count', label: 'reports', align: 'end' as const, cell: (row: Row) => { const strong = document.createElement('strong'); strong.textContent = String(row.count); return strong; } }
  ];

  it('renders a hidden caption, column heads and labelled cells', () => {
    const wrap = kit.dataTable({ label: 'Access keys', columns, rows, empty: 'No keys yet.', rowKey: (row) => row.id });
    expect(wrap.classList.contains('cxk-table-wrap')).toBe(true);
    const table = wrap.querySelector('table.cxk-table')!;
    expect(table.querySelector('caption')!.textContent).toBe('Access keys');
    expect(table.querySelector('caption')!.classList.contains('cxk-sr')).toBe(true);
    expect(Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent)).toEqual(['name', 'reports']);
    expect(table.querySelector('thead th')!.getAttribute('scope')).toBe('col');
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    expect(bodyRows.map((row) => (row as HTMLElement).dataset.key)).toEqual(['a', 'b']);
    const cells = Array.from(bodyRows[0].querySelectorAll('td'));
    expect(cells.map((cell) => cell.getAttribute('data-label'))).toEqual(['name', 'reports']);
    expect(cells[0].textContent).toBe('Alpha');
    expect(cells[1].querySelector('strong')!.textContent).toBe('3');
    expect(cells[1].classList.contains('cxk-end')).toBe(true);
  });

  it('renders one full-width empty cell when there are no rows', () => {
    const wrap = kit.dataTable({ label: 'Access keys', columns, rows: [], empty: 'No keys yet.', rowKey: (row: Row) => row.id });
    const cells = wrap.querySelectorAll('tbody td');
    expect(cells).toHaveLength(1);
    expect(cells[0].getAttribute('colspan')).toBe('2');
    expect(cells[0].textContent).toBe('No keys yet.');
    expect(cells[0].classList.contains('cxk-table-empty')).toBe(true);
  });
});

describe('disclosure', () => {
  it('builds details with a summary, tag and chevron, and reports toggles', () => {
    const onToggle = vi.fn();
    const inner = document.createElement('p');
    const node = kit.disclosure({ summary: 'advanced', tag: 'optional', id: 'adv', children: [inner], onToggle });
    expect(node.tagName).toBe('DETAILS');
    expect(node.id).toBe('adv');
    expect(node.open).toBe(false);
    expect(node.querySelector('summary')!.textContent).toContain('advanced');
    expect(node.querySelector('summary .tag')!.textContent).toContain('optional');
    expect(node.querySelector('.cxk-chevron')!.getAttribute('aria-hidden')).toBe('true');
    expect(node.querySelector('.cxk-disclosure-body p')).toBe(inner);
    node.open = true;
    node.dispatchEvent(new Event('toggle'));
    expect(onToggle).toHaveBeenLastCalledWith(true);
    node.open = false;
    node.dispatchEvent(new Event('toggle'));
    expect(onToggle).toHaveBeenLastCalledWith(false);
  });

  it('starts open when asked', () => {
    expect(kit.disclosure({ summary: 's', open: true, children: [] }).open).toBe(true);
  });

  it('ignores the initial toggle event of an open disclosure', () => {
    const onToggle = vi.fn();
    const node = kit.disclosure({ summary: 's', open: true, children: [], onToggle });
    node.dispatchEvent(new Event('toggle'));
    expect(onToggle).not.toHaveBeenCalled();
    node.open = false;
    node.dispatchEvent(new Event('toggle'));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenLastCalledWith(false);
  });
});

describe('toggleRow', () => {
  it('wires a real checkbox to its label and hint', () => {
    const onChange = vi.fn();
    const row = kit.toggleRow({ id: 'notify-new', label: 'New reports', hint: 'Email me for every new report.', checked: true, onChange });
    host.append(row.root);
    expect(row.input.type).toBe('checkbox');
    expect(row.input.checked).toBe(true);
    const label = row.root.querySelector('label')!;
    expect(label.getAttribute('for')).toBe('notify-new');
    expect(label.textContent).toBe('New reports');
    const hint = row.root.querySelector('.cxk-toggle-hint')!;
    expect(row.input.getAttribute('aria-describedby')).toBe(hint.id);
    expect(hint.textContent).toBe('Email me for every new report.');
    row.input.checked = false;
    row.input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledWith(false);
    expect(row.checked()).toBe(false);
  });

  it('set() changes the state without calling onChange, and omits describedby without a hint', () => {
    const onChange = vi.fn();
    const row = kit.toggleRow({ id: 't', label: 'x', checked: false, disabled: true, onChange });
    row.set(true);
    expect(row.checked()).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(row.input.hasAttribute('aria-describedby')).toBe(false);
    expect(row.input.disabled).toBe(true);
  });
});

describe('statusLine', () => {
  it('writes saved text with role status and clears it after two seconds', () => {
    vi.useFakeTimers();
    const line = kit.statusLine();
    expect(line.element.tagName).toBe('P');
    expect(line.element.classList.contains('cxk-status')).toBe(true);
    line.saved();
    expect(line.element.textContent).toBe('✓ saved');
    expect(line.element.getAttribute('role')).toBe('status');
    vi.advanceTimersByTime(1999);
    expect(line.element.textContent).toBe('✓ saved');
    vi.advanceTimersByTime(2);
    expect(line.element.textContent).toBe('');
    line.saved('✓ key copied');
    expect(line.element.textContent).toBe('✓ key copied');
  });

  it('keeps an error with role alert until it is cleared, and info stays plain', () => {
    vi.useFakeTimers();
    const line = kit.statusLine();
    line.error('Could not save.');
    expect(line.element.textContent).toBe('✗ Could not save.');
    expect(line.element.getAttribute('role')).toBe('alert');
    vi.advanceTimersByTime(60_000);
    expect(line.element.textContent).toBe('✗ Could not save.');
    line.info('Saving…');
    expect(line.element.textContent).toBe('Saving…');
    expect(line.element.getAttribute('role')).toBe('status');
    line.clear();
    expect(line.element.textContent).toBe('');
  });

  it('does not let an old saved timer wipe a newer message', () => {
    vi.useFakeTimers();
    const line = kit.statusLine();
    line.saved();
    vi.advanceTimersByTime(1500);
    line.error('Failed.');
    vi.advanceTimersByTime(1000);
    expect(line.element.textContent).toBe('✗ Failed.');
  });
});

describe('scopeLabel', () => {
  it.each([
    ['app', 'Pocket Recipes', 'this app · pocket recipes'],
    ['app', null, 'this app'],
    ['account', null, 'account · all apps'],
    ['account', 'Acme', 'account · Acme'],
    ['you', 'you@example.com', 'you · you@example.com'],
    ['you', null, 'you']
  ] as const)('%s %s', (kind, name, expected) => {
    expect(kit.scopeLabel(kind, name)).toBe(expected);
  });
});

describe('keyValueRows', () => {
  it('builds a definition list of terms and values', () => {
    const link = document.createElement('a');
    link.textContent = 'open';
    const list = kit.keyValueRows([['plan', 'free'], ['site', link]]);
    expect(list.tagName).toBe('DL');
    expect(list.classList.contains('cxk-kv')).toBe(true);
    expect(Array.from(list.querySelectorAll('dt')).map((node) => node.textContent)).toEqual(['plan', 'site']);
    const values = list.querySelectorAll('dd');
    expect(values[0].textContent).toBe('free');
    expect(values[1].querySelector('a')).toBe(link);
  });
});

describe('richText', () => {
  it('turns only backtick spans into code', () => {
    const holder = document.createElement('p');
    holder.append(kit.richText('Add `data-testo` to the <b>page</b> and `npm i` it. *no* **markup** [x](y)'));
    const codes = Array.from(holder.querySelectorAll('code'));
    expect(codes.map((node) => node.textContent)).toEqual(['data-testo', 'npm i']);
    expect(codes[0].classList.contains('cxk-code')).toBe(true);
    expect(holder.querySelector('b')).toBeNull();
    expect(holder.textContent).toBe('Add data-testo to the <b>page</b> and npm i it. *no* **markup** [x](y)');
  });

  it('leaves an unmatched backtick as text and returns plain text untouched', () => {
    const holder = document.createElement('p');
    holder.append(kit.richText('one ` lonely'));
    expect(holder.querySelector('code')).toBeNull();
    expect(holder.textContent).toBe('one ` lonely');
    const empty = document.createElement('p');
    empty.append(kit.richText(''));
    expect(empty.textContent).toBe('');
  });
});

describe('downloadBlob', () => {
  it('clicks a temporary anchor with a download name and revokes the object URL', () => {
    const create = vi.fn(() => 'blob:fake');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: Array<{ href: string; download: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
    });
    kit.downloadBlob(new Blob(['x']), 'reports.json');
    expect(clicked).toEqual([{ href: 'blob:fake', download: 'reports.json' }]);
    expect(revoke).toHaveBeenCalledWith('blob:fake');
    expect(document.body.querySelector('a[download]')).toBeNull();
  });
});

describe('createLeaveGuard', () => {
  function modal(): HTMLElement | null {
    return host.querySelector('.mdl-overlay');
  }

  it('installs the navigation guard while dirty and removes it when clean', () => {
    const controller = new AbortController();
    const guard = kit.createLeaveGuard(controller.signal);
    const proceed = vi.fn();
    state.guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    guard.setDirty('name', true);
    expect(guard.isDirty()).toBe(true);
    guard.setDirty('email', true);
    guard.setDirty('name', false);
    expect(guard.isDirty()).toBe(true);
    state.guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(modal()).not.toBeNull();
    modal()!.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
    guard.setDirty('email', false);
    expect(guard.isDirty()).toBe(false);
    state.guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(2);
  });

  it('opens the modal with the exact copy; stay keeps the page and discard proceeds', () => {
    const controller = new AbortController();
    const guard = kit.createLeaveGuard(controller.signal);
    guard.setDirty('x', true);
    const proceed = vi.fn();
    state.guardNavigation(proceed);
    const overlay = modal()!;
    expect(overlay.querySelector('.mdl-eyebrow')!.textContent).toBe('unsaved changes');
    expect(overlay.querySelector('.mdl-title')!.textContent).toBe('Leave without saving?');
    expect(overlay.querySelector('.mdl-body')!.textContent).toBe('You have changes on this page that are not saved.');
    expect(overlay.querySelector('.mdl-btn-secondary')!.textContent).toContain('stay');
    expect(overlay.querySelector('.mdl-btn-primary')!.textContent).toBe('discard changes');
    overlay.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
    expect(proceed).not.toHaveBeenCalled();
    expect(modal()).toBeNull();
    state.guardNavigation(proceed);
    modal()!.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    return Promise.resolve().then(() => Promise.resolve()).then(() => {
      expect(proceed).toHaveBeenCalledTimes(1);
      expect(modal()).toBeNull();
    });
  });

  it('closing the dialog with the close button does not proceed', () => {
    const controller = new AbortController();
    const guard = kit.createLeaveGuard(controller.signal);
    guard.setDirty('x', true);
    const proceed = vi.fn();
    state.guardNavigation(proceed);
    modal()!.querySelector<HTMLButtonElement>('.mdl-close')!.click();
    expect(proceed).not.toHaveBeenCalled();
  });

  it('removes the navigation guard when the signal aborts and ignores later changes', () => {
    const controller = new AbortController();
    const guard = kit.createLeaveGuard(controller.signal);
    guard.setDirty('x', true);
    controller.abort();
    const proceed = vi.fn();
    state.guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(guard.isDirty()).toBe(false);
    guard.setDirty('x', true);
    state.guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(2);
  });

  it('dispose clears the guard', () => {
    const controller = new AbortController();
    const guard = kit.createLeaveGuard(controller.signal);
    guard.setDirty('x', true);
    guard.dispose();
    const proceed = vi.fn();
    state.guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
  });
});
