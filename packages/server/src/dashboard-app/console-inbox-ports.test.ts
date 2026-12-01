// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { InboxListPort } from './console-inbox-modes';
import type { InboxLivePort } from './console-inbox-live';
import { createFakes, installFakes, item, listBody, mainListRequests, mountInbox, resetFakes, rowsOf, textOf } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
import { settle, shutdown } from './console-test-kit';

let fakes: Fakes;
let current: InboxMount | null = null;

beforeEach(() => {
  fakes = createFakes();
  installFakes(fakes);
});

afterEach(async () => {
  await current?.test.destroy();
  current = null;
  await shutdown();
  resetFakes();
});

const ROWS = [
  item('r1', { issue_id: 'abcdef123', severity: 'critical', title: 'First' }),
  item('r2', { issue_id: 'fedcba987', severity: 'high', title: 'Second' }),
  item('r3', { issue_id: null, severity: 'low', title: 'Third' })
];

type Port = InboxListPort & InboxLivePort;

async function mount(options: Parameters<typeof mountInbox>[1] = {}): Promise<InboxMount & { port: Port }> {
  current = await mountInbox(fakes, { items: ROWS, ...options });
  return Object.assign(current, { port: fakes.modesOptions!.list as Port });
}

function rowOf(mounted: InboxMount, id: string): HTMLElement {
  return rowsOf(mounted.test.root).find((row) => row.dataset.id === id)!;
}

function linkOf(mounted: InboxMount, id: string): HTMLAnchorElement {
  return rowOf(mounted, id).querySelector<HTMLAnchorElement>('a.cxi-link')!;
}

describe('rows, labels, positions and neighbours', () => {
  it('returns the loaded rows of the page in display order', async () => {
    const { port } = await mount();
    expect(port.rows().map((row) => row.id)).toEqual(['r1', 'r2', 'r3']);
  });

  it('labels a loaded issue ISS and a loaded report without an issue or an unknown id REP', async () => {
    const { port } = await mount();
    expect(port.labelOf('r1')).toBe('ISS-ABCDEF');
    expect(port.labelOf('r2')).toBe('ISS-FEDCBA');
    expect(port.labelOf('r3')).toBe('REP-R3');
    expect(port.labelOf('a1b2c3d4-e5f6')).toBe('REP-A1B2C3');
  });

  it('answers synchronously before the list has loaded', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    fixture.hold = ['/api/issues'];
    const { port } = await mount({ fixture });
    expect(port.rows()).toEqual([]);
    expect(port.labelOf('abcdef0123')).toBe('REP-ABCDEF');
    expect(port.position('r1')).toBeNull();
    expect(port.neighbour('r1', 1)).toBeNull();
    expect(port.cursorId()).toBeNull();
    expect(port.totals()).toBeNull();
  });

  it('counts the position from zero with the page offset', async () => {
    const { port } = await mount({
      search: '?ui=console&view=inbox&project=p1&page=2&perPage=10',
      route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '10' ? listBody(ROWS, { total: 23 }) : undefined)
    });
    expect(port.position('r1')).toEqual({ index: 10, total: 23 });
    expect(port.position('r3')).toEqual({ index: 12, total: 23 });
    expect(port.position('nope')).toBeNull();
  });

  it('counts from zero on the first page', async () => {
    const { port } = await mount();
    expect(port.position('r1')).toEqual({ index: 0, total: 3 });
  });

  it('finds the next and previous loaded row and null at both ends or for an unknown row', async () => {
    const { port } = await mount();
    expect(port.neighbour('r1', 1)).toBe('r2');
    expect(port.neighbour('r2', 1)).toBe('r3');
    expect(port.neighbour('r3', 1)).toBeNull();
    expect(port.neighbour('r3', -1)).toBe('r2');
    expect(port.neighbour('r1', -1)).toBeNull();
    expect(port.neighbour('nope', 1)).toBeNull();
    expect(port.neighbour('nope', -1)).toBeNull();
  });

  it.each([
    ['', 'ranked by priority'],
    ['&sort=created', 'sorted by last report'],
    ['&sort=first', 'sorted by first seen'],
    ['&sort=reports', 'sorted by reports']
  ])('names the sort for %s', async (extra, expected) => {
    const { port } = await mount({ search: `?ui=console&view=inbox&project=p1${extra}` });
    expect(port.sortLabel()).toBe(expected);
  });
});

describe('the open row and the cursor', () => {
  it('marks the open row and shows its rank with the arrow', async () => {
    const { port, test } = await mount();
    port.setOpenRow('r2');
    expect(linkOf({ test } as InboxMount, 'r2').getAttribute('aria-current')).toBe('true');
    expect(rowOf({ test } as InboxMount, 'r2').hasAttribute('aria-current')).toBe(false);
    expect(textOf(rowOf({ test } as InboxMount, 'r2').querySelector('.cxi-rank'))).toBe('›02');
    expect(rowOf({ test } as InboxMount, 'r2').querySelector('.cxi-rank')!.classList.contains('ui-rank-selected')).toBe(true);
    expect(linkOf({ test } as InboxMount, 'r1').hasAttribute('aria-current')).toBe(false);
    port.setOpenRow('r3');
    expect(linkOf({ test } as InboxMount, 'r2').hasAttribute('aria-current')).toBe(false);
    expect(textOf(rowOf({ test } as InboxMount, 'r2').querySelector('.cxi-rank'))).toBe('02');
    expect(textOf(rowOf({ test } as InboxMount, 'r3').querySelector('.cxi-rank'))).toBe('›03');
    port.setOpenRow(null);
    expect(test.root.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
    expect(textOf(rowOf({ test } as InboxMount, 'r3').querySelector('.cxi-rank'))).toBe('03');
  });

  it('moves the roving cursor to the open row without moving focus', async () => {
    const { port, test } = await mount();
    const outside = test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    outside.focus();
    port.setOpenRow('r3');
    expect(test.root.activeElement).toBe(outside);
    expect(port.cursorId()).toBe('r3');
    const tabindex = (id: string): string | null => rowOf({ test } as InboxMount, id).querySelector('a')!.getAttribute('tabindex');
    expect(tabindex('r3')).toBe('0');
    expect(tabindex('r1')).toBe('-1');
    expect(rowOf({ test } as InboxMount, 'r3').querySelector('input')!.getAttribute('tabindex')).toBe('0');
    expect(rowOf({ test } as InboxMount, 'r1').querySelector('input')!.getAttribute('tabindex')).toBe('-1');
  });

  it('scrolls the open row into view, and not for a row id that is not in the list', async () => {
    const { port, test } = await mount();
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions): void {
      scrolled.push(`${(this as HTMLElement).dataset.id}:${typeof options === 'object' ? options.block : ''}`);
    };
    try {
      port.setOpenRow('r3');
      port.setOpenRow('nope');
      port.setOpenRow(null);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
    expect(scrolled).toEqual(['r3:nearest']);
    expect(linkOf({ test } as InboxMount, 'r3').getAttribute('aria-current')).toBe(null);
  });

  it('keeps the open mark when the list is reloaded and when rows are patched', async () => {
    const { port, test } = await mount();
    port.setOpenRow('r2');
    await port.reload('r2');
    expect(linkOf({ test } as InboxMount, 'r2').getAttribute('aria-current')).toBe('true');
    port.patchRows(port.rows().map((row) => ({ ...row })));
    expect(linkOf({ test } as InboxMount, 'r2').getAttribute('aria-current')).toBe('true');
  });

  it('ignores an unknown row id for the open mark', async () => {
    const { port, test } = await mount();
    port.setOpenRow('nope');
    expect(test.root.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
    expect(port.cursorId()).toBe('r1');
  });

  it('reports the cursor row, and null for an empty list', async () => {
    const { port } = await mount();
    expect(port.cursorId()).toBe('r1');
    const empty = await mount({ items: [], route: ({ url }) => (url.pathname === '/api/issues' ? listBody([], { total: 0 }) : undefined) });
    expect(empty.port.cursorId()).toBeNull();
  });
});

describe('focusRow', () => {
  it('focuses the link of that row', async () => {
    const { port, test } = await mount();
    port.focusRow('r2');
    expect(test.root.activeElement).toBe(linkOf({ test } as InboxMount, 'r2'));
    expect(port.cursorId()).toBe('r2');
  });

  it('falls back to the cursor row for null or an unknown id', async () => {
    const { port, test } = await mount();
    port.setOpenRow('r3');
    port.focusRow(null);
    expect(test.root.activeElement).toBe(linkOf({ test } as InboxMount, 'r3'));
    (test.root.activeElement as HTMLElement).blur();
    port.focusRow('nope');
    expect(test.root.activeElement).toBe(linkOf({ test } as InboxMount, 'r3'));
  });

  it('falls back to the first row, then to the filter field', async () => {
    const { port, test } = await mount();
    port.focusRow(null);
    expect(test.root.activeElement).toBe(linkOf({ test } as InboxMount, 'r1'));
    const empty = await mount({ items: [], route: ({ url }) => (url.pathname === '/api/issues' ? listBody([], { total: 0 }) : undefined) });
    empty.port.focusRow(null);
    expect(empty.test.root.activeElement).toBe(empty.test.root.querySelector('#inbox-search'));
    empty.port.focusRow('r1');
    expect(empty.test.root.activeElement).toBe(empty.test.root.querySelector('#inbox-search'));
  });
});

describe('setHidden', () => {
  it('hides the whole list wrapper and keeps it in the DOM and the page container visible', async () => {
    const { port, test } = await mount();
    const wrap = test.root.querySelector<HTMLElement>('.cxi-wrap')!;
    const page = test.root.querySelector<HTMLElement>('.cxi-page')!;
    expect(wrap.hidden).toBe(false);
    port.setHidden(true);
    expect(wrap.hidden).toBe(true);
    expect(page.hidden).toBe(false);
    expect(page.closest('[hidden]')).toBeNull();
    expect(wrap.contains(test.root.querySelector('.cxi-list'))).toBe(true);
    expect(wrap.contains(test.root.querySelector('.cxi-toolbar'))).toBe(true);
    expect(wrap.contains(test.root.querySelector('.ui-page-header'))).toBe(true);
    expect(wrap.contains(test.root.querySelector('.cxi-moment'))).toBe(true);
    expect(rowsOf(test.root)).toHaveLength(3);
    port.setHidden(false);
    expect(wrap.hidden).toBe(false);
  });

  it('does not let a hidden retry block answer r', async () => {
    const { port, test } = await mount({ route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? { status: 500, data: { error: 'down' } } : undefined) });
    const before = mainListRequests(test.fixture).length;
    port.setHidden(true);
    test.press('r');
    await settle();
    expect(mainListRequests(test.fixture)).toHaveLength(before);
  });
});

describe('loaded', () => {
  it('resolves once the first load has finished', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    fixture.issues = ROWS;
    fixture.hold = ['/api/issues'];
    const mounted = await mount({ fixture });
    let settled = false;
    void mounted.port.loaded().then(() => {
      settled = true;
    });
    await settle();
    expect(settled).toBe(false);
    fixture.hold = [];
    for (const held of fixture.held) held.release();
    await settle();
    expect(settled).toBe(true);
    expect(rowsOf(mounted.test.root)).toHaveLength(3);
  });

  it('resolves when the first load fails', async () => {
    const mounted = await mount({ route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? { status: 500, data: { error: 'down' } } : undefined) });
    await expect(mounted.port.loaded()).resolves.toBeUndefined();
  });

  it('stays resolved for later loads', async () => {
    const { port } = await mount();
    await port.loaded();
    await port.reload(null);
    await expect(port.loaded()).resolves.toBeUndefined();
  });
});

describe('query and totals', () => {
  it('gives the display and the exact parameters of the visible list', async () => {
    const { port } = await mount();
    expect(port.query()).toEqual({ display: 'issues', params: { project: 'p1', status: 'open', sort: 'impact', dir: 'desc', page: '1', perPage: '25' } });
  });

  it('includes the filters, the page and the page size', async () => {
    const { port } = await mount({
      search: '?ui=console&view=inbox&project=p1&severity=high&category=bug&q=save&status=resolved&sort=first&page=2&perPage=10&fix=proposed',
      route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '10' ? listBody(ROWS, { total: 30 }) : undefined)
    });
    expect(port.query()).toEqual({
      display: 'issues',
      params: { project: 'p1', q: 'save', status: 'resolved', category: 'bug', severity: 'high', sort: 'first', dir: 'desc', page: '2', perPage: '10', fix: 'proposed' }
    });
  });

  it('gives the reports display its own parameters', async () => {
    const { port } = await mount({ search: '?ui=console&view=inbox&project=p1&display=reports&severity=low' });
    expect(port.query()).toEqual({ display: 'reports', params: { project: 'p1', status: 'open', severity: 'low', sort: 'created', dir: 'desc', page: '1', perPage: '25' } });
  });

  it('follows the list after a filter change once it has loaded', async () => {
    const { port, test } = await mount();
    test.root.querySelector<HTMLButtonElement>('#inbox-severity')!.click();
    test.root.querySelector<HTMLButtonElement>('#inbox-severity-opt-high')!.click();
    await settle();
    expect(port.query().params.severity).toBe('high');
  });

  it('reports the issue and report totals of the last successful load', async () => {
    const { port } = await mount({ route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? listBody(ROWS, { total: 12, reportTotal: 31 }) : undefined) });
    expect(port.totals()).toEqual({ total: 12, reportTotal: 31 });
  });

  it('takes the totals from the extra count request in the reports display', async () => {
    const { port } = await mount({
      search: '?ui=console&view=inbox&project=p1&display=reports',
      route: ({ url }) => {
        if (url.pathname === '/api/issues') return listBody([], { total: 5, reportTotal: 9 });
        if (url.pathname === '/api/submissions') return listBody(ROWS, { total: 40 });
        return undefined;
      }
    });
    expect(port.totals()).toEqual({ total: 5, reportTotal: 9 });
  });

  it('keeps the last totals after a failed reload', async () => {
    let fail = false;
    const { port } = await mount({
      route: ({ url }) => {
        if (!(url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25')) return undefined;
        return fail ? { status: 500, data: { error: 'down' } } : listBody(ROWS, { total: 12, reportTotal: 31 });
      }
    });
    fail = true;
    await port.reload(null);
    expect(port.totals()).toEqual({ total: 12, reportTotal: 31 });
  });
});

describe('reload', () => {
  it('loads the current page with the current parameters again and reloads the briefing', async () => {
    const { port, test } = await mount({ search: '?ui=console&view=inbox&project=p1&severity=high' });
    const mains = mainListRequests(test.fixture).length;
    const briefs = (): number => test.fixture.requests.filter((request) => request.url.includes('perPage=100')).length;
    const before = briefs();
    await port.reload('r2');
    expect(mainListRequests(test.fixture)).toHaveLength(mains + 1);
    const last = mainListRequests(test.fixture).at(-1)!;
    expect(last.searchParams.get('severity')).toBe('high');
    expect(briefs()).toBe(before + 1);
  });

  it('keeps the cursor on the row when it is still listed and does not move focus', async () => {
    const { port, test } = await mount();
    port.setOpenRow('r2');
    const outside = test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    outside.focus();
    await port.reload('r3');
    expect(port.cursorId()).toBe('r3');
    expect(test.root.activeElement).toBe(outside);
  });

  it('keeps the cursor at the same index when the row left the list', async () => {
    let rows = ROWS;
    const { port } = await mount({ route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? listBody(rows) : undefined) });
    port.setOpenRow('r2');
    rows = [ROWS[0], ROWS[2]];
    await port.reload('r2');
    expect(port.cursorId()).toBe('r3');
    rows = [ROWS[0]];
    await port.reload('r3');
    expect(port.cursorId()).toBe('r1');
  });

  it('keeps the selection of the rows that are still listed', async () => {
    let rows = ROWS;
    const { port, test } = await mount({ route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? listBody(rows) : undefined) });
    for (const id of ['r1', 'r2']) {
      const input = rowOf({ test } as InboxMount, id).querySelector<HTMLInputElement>('input')!;
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    rows = [ROWS[1], ROWS[2]];
    await port.reload(null);
    const checked = rowsOf(test.root).filter((row) => row.querySelector<HTMLInputElement>('input')!.checked).map((row) => row.dataset.id);
    expect(checked).toEqual(['r2']);
    expect(textOf(test.root.querySelector('.cxi-bulk-count'))).toBe('1 selected');
  });

  it('shows the empty state when the reload finds nothing', async () => {
    let rows = ROWS;
    const { port, test } = await mount({
      route: ({ url }) => {
        if (url.pathname !== '/api/issues') return undefined;
        if (url.searchParams.get('perPage') === '25') return listBody(rows);
        return listBody([], { total: 4, reportTotal: 4 });
      }
    });
    rows = [];
    await port.reload(null);
    expect(textOf(test.root.querySelector('.ui-empty h2'))).toBe('No open issues');
    expect(rowsOf(test.root)).toHaveLength(0);
    expect(port.rows()).toEqual([]);
  });

  it('keeps showing the list and toasts an error when a reload fails', async () => {
    let fail = false;
    const { port, test } = await mount({
      route: ({ url }) => {
        if (!(url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25')) return undefined;
        return fail ? { status: 500, data: { error: 'down' } } : listBody(ROWS);
      }
    });
    fail = true;
    await port.reload(null);
    expect(rowsOf(test.root)).toHaveLength(3);
    expect(test.calls.toasts.at(-1)).toMatchObject({ tone: 'error', message: 'Something went wrong on our side. Try again in a minute.' });
  });
});

describe('patchRows', () => {
  it('re-renders the rows in place and keeps focus, cursor, selection and the open mark', async () => {
    const { port, test } = await mount({ snapshot: { agent: { kind: 'ready' } } });
    const link = linkOf({ test } as InboxMount, 'r2');
    link.focus();
    port.setOpenRow('r1');
    link.focus();
    const input = rowOf({ test } as InboxMount, 'r3').querySelector<HTMLInputElement>('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const cursor = port.cursorId();
    const patched = port.rows().map((row) => (row.id === 'r2' ? { ...row, fix_state: 'proposed' as const, fix_agent: 'claude-code', severity: 'medium' } : row));
    port.patchRows(patched);
    expect(test.root.activeElement).toBe(link);
    expect(linkOf({ test } as InboxMount, 'r2')).toBe(link);
    expect(port.cursorId()).toBe(cursor);
    expect(rowOf({ test } as InboxMount, 'r3').querySelector<HTMLInputElement>('input')!.checked).toBe(true);
    expect(linkOf({ test } as InboxMount, 'r1').getAttribute('aria-current')).toBe('true');
    expect(textOf(rowOf({ test } as InboxMount, 'r2').querySelector('.agent-chip'))).toBe('●claude-code→fix proposed');
    expect(Array.from(rowOf({ test } as InboxMount, 'r2').classList)).toContain('ui-rail-medium');
    expect(port.rows()[1].fix_state).toBe('proposed');
  });
});

describe('the moment slot', () => {
  it('is an empty element between the toolbar and the list that the list never writes into', async () => {
    const { port, test } = await mount();
    const slot = port.momentSlot;
    expect(slot.childNodes).toHaveLength(0);
    expect(slot.previousElementSibling).toBe(test.root.querySelector('.cxi-bar'));
    expect(slot.nextElementSibling).toBe(test.root.querySelector('.cxi-region'));
    await port.reload(null);
    port.patchRows(port.rows().map((row) => ({ ...row })));
    port.setOpenRow('r2');
    expect(slot.childNodes).toHaveLength(0);
  });
});

describe('the fold with the pane open', () => {
  const FIXES = [item('r1', { fix_state: 'proposed', fix_agent: 'claude-code' }), item('r2')];

  function open(test: InboxMount['test'], on: boolean): void {
    if (on) test.ctx.frame.setAttribute('data-pane-open', 'true');
    else test.ctx.frame.removeAttribute('data-pane-open');
    window.dispatchEvent(new Event('resize'));
  }

  function holdFrames(): { run: () => void; restore: () => void } {
    const queue = new Map<number, FrameRequestCallback>();
    const request = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    let next = 1;
    window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      const id = next++;
      queue.set(id, callback);
      return id;
    };
    window.cancelAnimationFrame = (id: number): void => {
      queue.delete(id);
    };
    return {
      run: () => {
        const callbacks = [...queue.values()];
        queue.clear();
        callbacks.forEach((callback) => callback(0));
      },
      restore: () => {
        window.requestAnimationFrame = request;
        window.cancelAnimationFrame = cancel;
      }
    };
  }

  function headLabels(test: InboxMount['test']): string[] {
    return Array.from(test.root.querySelector('.cxi-head-cells')!.children).map((cell) => textOf(cell));
  }

  it('moves the agent cell into the meta line and drops the column head at 1100 px with the pane open', async () => {
    const { test } = await mount({ items: FIXES, width: 1100, snapshot: { agent: { kind: 'ready' } } });
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    expect(rowsOf(test.root)[0].querySelector('.cxi-link > .cxi-agent')).not.toBeNull();
    open(test, true);
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports']);
    for (const row of rowsOf(test.root)) {
      expect(row.querySelector('.cxi-link > .cxi-agent')).toBeNull();
      expect(row.querySelector('.cxi-meta > .cxi-agent .agent-chip')).not.toBeNull();
    }
    expect(textOf(rowsOf(test.root)[0].querySelector('.cxi-meta .agent-chip'))).toBe('●claude-code→fix proposed');
    expect(test.root.querySelector('.cxi-region')!.hasAttribute('data-fold')).toBe(true);
    expect(rowsOf(test.root)[0].querySelector('.cxi-title')).not.toBeNull();
    open(test, false);
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    expect(rowsOf(test.root)[0].querySelector('.cxi-link > .cxi-agent')).not.toBeNull();
    expect(rowsOf(test.root)[0].querySelector('.cxi-meta .cxi-agent')).toBeNull();
  });

  it('folds at 1280 px with the pane open, where the list column is too narrow for five columns', async () => {
    const { test } = await mount({ items: FIXES, width: 1280, snapshot: { agent: { kind: 'ready' } } });
    open(test, true);
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports']);
    expect(rowsOf(test.root)[0].querySelector('.cxi-meta > .cxi-agent')).not.toBeNull();
    open(test, false);
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
  });

  it('keeps the full row at 1440 px and wider with the pane open', async () => {
    const { test } = await mount({ items: FIXES, width: 1440, snapshot: { agent: { kind: 'ready' } } });
    open(test, true);
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    expect(rowsOf(test.root)[0].querySelector('.cxi-link > .cxi-agent')).not.toBeNull();
  });

  it('keeps the full row at 1100 px when the pane is closed and at 1023 px', async () => {
    const { test } = await mount({ items: FIXES, width: 1100, snapshot: { agent: { kind: 'ready' } } });
    expect(rowsOf(test.root)[0].querySelector('.cxi-link > .cxi-agent')).not.toBeNull();
    window.innerWidth = 1023;
    open(test, true);
    expect(headLabels(test)).toContain('agent');
  });

  it('drops the last report column and the time from the folded row but keeps a status chip', async () => {
    const mounted = await mount({
      items: [item('r1'), item('r2', { status: 'resolved' })],
      width: 1100,
      search: '?ui=console&view=inbox&project=p1&status=all',
      snapshot: { agent: { kind: 'none' } }
    });
    expect(headLabels(mounted.test)).toContain('last report');
    open(mounted.test, true);
    expect(headLabels(mounted.test)).toEqual(['#', 'severity', 'issue', 'reports']);
    const rows = rowsOf(mounted.test.root);
    expect(rows[0].querySelector('.cxi-agent')).toBeNull();
    expect(textOf(rows[1].querySelector('.cxi-meta .cxi-agent'))).toBe('✓resolved');
  });

  it('folds when the port opens a row with the pane already marked open', async () => {
    const { test, port } = await mount({ items: FIXES, width: 1100, snapshot: { agent: { kind: 'ready' } } });
    test.ctx.frame.setAttribute('data-pane-open', 'true');
    port.setOpenRow('r1');
    expect(headLabels(test)).toEqual(['#', 'severity', 'issue', 'reports']);
    test.ctx.frame.removeAttribute('data-pane-open');
    port.setOpenRow(null);
    expect(headLabels(test)).toContain('agent');
  });

  it('scrolls the open row into view again once the pane has folded the rows, and not for a later fold', async () => {
    const { test, port } = await mount({ items: FIXES, width: 1100, snapshot: { agent: { kind: 'ready' } } });
    const scrolled: string[] = [];
    const frames = holdFrames();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions): void {
      const folded = test.root.querySelector('.cxi-region')!.hasAttribute('data-fold');
      scrolled.push(`${(this as HTMLElement).dataset.id}:${typeof options === 'object' ? options.block : ''}:${folded ? 'folded' : 'full'}`);
    };
    try {
      port.setOpenRow('r2');
      open(test, true);
      expect(scrolled).toEqual(['r2:nearest:full', 'r2:nearest:folded']);
      await settle();
      const inFrame = scrolled.length;
      expect(scrolled.slice(1).every((entry) => entry === 'r2:nearest:folded')).toBe(true);
      frames.run();
      open(test, false);
      await settle();
      expect(scrolled).toHaveLength(inFrame);
    } finally {
      Element.prototype.scrollIntoView = original;
      frames.restore();
    }
  });

  it('scrolls the open row into view again when the pane opens without folding the rows', async () => {
    const { test, port } = await mount({ items: FIXES, width: 1500, snapshot: { agent: { kind: 'ready' } } });
    const scrolled: string[] = [];
    const frames = holdFrames();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions): void {
      const paneOpen = test.ctx.frame.hasAttribute('data-pane-open');
      scrolled.push(`${(this as HTMLElement).dataset.id}:${typeof options === 'object' ? options.block : ''}:${paneOpen ? 'open' : 'closed'}`);
    };
    try {
      port.setOpenRow('r2');
      open(test, true);
      expect(test.root.querySelector('.cxi-region')!.hasAttribute('data-fold')).toBe(false);
      expect(scrolled).toEqual(['r2:nearest:closed', 'r2:nearest:open']);
      await settle();
      const inFrame = scrolled.length;
      expect(scrolled.slice(1).every((entry) => entry === 'r2:nearest:open')).toBe(true);
      frames.run();
      open(test, false);
      await settle();
      expect(scrolled).toHaveLength(inFrame);
    } finally {
      Element.prototype.scrollIntoView = original;
      frames.restore();
    }
  });

  it('keeps the focus on the focused row through the fold', async () => {
    const { test } = await mount({ items: FIXES, width: 1100, snapshot: { agent: { kind: 'ready' } } });
    const link = rowsOf(test.root)[1].querySelector<HTMLAnchorElement>('a.cxi-link')!;
    link.focus();
    open(test, true);
    expect(test.root.activeElement).toBe(link);
  });
});

describe('the phone rows', () => {
  const PHONE = [
    item('r1', { severity: 'critical', category: 'bug', report_count: 4, title: 'Saving a recipe fails', url: 'https://app.example.com/recipes/new', fix_state: 'proposed', fix_agent: 'claude-code' }),
    item('r2', { severity: 'high', category: 'confusing', title: 'No way to delete', url: 'https://app.example.com/settings' })
  ];

  it('writes rail, content and count with the rank before the title and the meter on the second line', async () => {
    const { test } = await mount({ items: PHONE, width: 390, snapshot: { agent: { kind: 'ready' } } });
    const row = rowsOf(test.root)[0];
    const link = row.querySelector('a.cxi-link')!;
    expect(link.classList.contains('cxi-link-phone')).toBe(true);
    expect(row.classList.contains('ui-rail-critical')).toBe(true);
    const lines = Array.from(link.querySelectorAll('.cxi-line'));
    expect(textOf(lines[0])).toBe('01Saving a recipe fails');
    expect(lines[0].firstElementChild!.classList.contains('cxi-rank')).toBe(true);
    expect(textOf(lines[1])).toBe('critical·category [bug]·/recipes/new');
    expect(lines[1].querySelector('.cxi-sev svg')).not.toBeNull();
    expect(textOf(lines[2])).toBe('●claude-code→fix proposed');
    expect(textOf(link.querySelector('.cxi-count'))).toBe('4reports');
    expect(link.querySelector('.cxi-agent')).toBeNull();
    expect(link.querySelector('.cxi-id')).toBeNull();
    expect(link.querySelector('.cxi-ago')).toBeNull();
  });

  it('shows a phone row sent to a tracker its chip on a third line so it does not look untouched', async () => {
    const { test } = await mount({
      items: [item('r9', { status: 'raised', raised_ref: 'https://github.com/acme/app/issues/12', severity: 'medium', title: 'Cups to grams converter' })],
      search: '?ui=console&view=inbox&project=p1&status=all',
      width: 390,
      snapshot: { agent: { kind: 'ready' } }
    });
    const lines = Array.from(rowsOf(test.root)[0].querySelectorAll('a.cxi-link .cxi-line'));
    expect(textOf(lines[2])).toBe('sent to GitHub #12↗');
  });

  it('shows the agent line only when a fix exists', async () => {
    const { test } = await mount({ items: PHONE, width: 390, snapshot: { agent: { kind: 'ready' } } });
    const row = rowsOf(test.root)[1];
    expect(row.querySelectorAll('.cxi-line')).toHaveLength(2);
    expect(row.querySelector('.agent-chip')).toBeNull();
  });

  it('shows no status column, no agent or last report column and no new chip for any state', async () => {
    const { test } = await mount({ items: [item('r1', { status: 'resolved' })], width: 390, search: '?ui=console&view=inbox&project=p1&status=all', snapshot: { agent: { kind: 'none' } } });
    const row = rowsOf(test.root)[0];
    expect(row.querySelector('.cxi-agent, .cxi-last, .chip, .agent-chip')).toBeNull();
    expect(test.root.querySelector('.cxi-head-cells')!.textContent).not.toMatch(/agent|last report/);
  });

  it('drops the rank under another sort', async () => {
    const { test } = await mount({ items: PHONE, width: 390, search: '?ui=console&view=inbox&project=p1&sort=created' });
    expect(test.root.querySelector('.cxi-rank')).toBeNull();
    expect(textOf(rowsOf(test.root)[0].querySelector('.cxi-line1'))).toBe('Saving a recipe fails');
  });

  it('writes report rows as text, the issue and when it was received', async () => {
    const { test } = await mount({ items: PHONE, width: 390, search: '?ui=console&view=inbox&project=p1&display=reports' });
    const lines = Array.from(rowsOf(test.root)[0].querySelectorAll('.cxi-line'));
    expect(textOf(lines[1])).toMatch(/^critical·→ ISS-IR1·received /);
  });

  it('keeps the select all checkbox in a compact head on the phone', async () => {
    const { test } = await mount({ items: PHONE, width: 390 });
    expect(test.root.querySelector('#inbox-select-all')).not.toBeNull();
    expect(test.root.querySelector('.cxi-head-phone')).not.toBeNull();
  });
});
