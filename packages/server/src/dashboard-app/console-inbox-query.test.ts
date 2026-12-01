import { describe, expect, it } from 'vitest';
import {
  activeFilters,
  apiStatusOf,
  changePatch,
  countParams,
  exportParams,
  hasOtherFilters,
  inboxParamsOf,
  listParams,
  normalizeState,
  readInboxState,
  effectiveSort,
  sortPhrase,
  sortSwitch,
  statusWord
} from './console-inbox-query';
import type { InboxState } from './console-inbox-query';

const DEFAULTS: InboxState = {
  q: '',
  status: 'open',
  category: '',
  severity: '',
  url: '',
  from: '',
  to: '',
  display: 'issues',
  sort: 'impact',
  order: 'desc',
  page: 1,
  perPage: 25,
  fix: null
};

function state(search: string): InboxState {
  return readInboxState(search);
}

describe('readInboxState', () => {
  it('reads the defaults from an empty URL', () => {
    expect(state('')).toEqual(DEFAULTS);
    expect(state('?ui=console&view=inbox&project=p1')).toEqual(DEFAULTS);
  });

  it('reads every parameter', () => {
    expect(state('?q=crash&status=resolved&category=bug&severity=high&url=%2Fcheckout&from=2026-10-01&to=2026-10-19&sort=created&order=asc&page=3&perPage=50&fix=proposed')).toEqual({
      q: 'crash',
      status: 'resolved',
      category: 'bug',
      severity: 'high',
      url: '/checkout',
      from: '2026-10-01',
      to: '2026-10-19',
      display: 'issues',
      sort: 'created',
      order: 'asc',
      page: 3,
      perPage: 50,
      fix: 'proposed'
    });
  });

  it.each([
    ['', 'open'],
    ['?status=new', 'open'],
    ['?status=open', 'open'],
    ['?status=resolved', 'resolved'],
    ['?status=dismissed', 'dismissed'],
    ['?status=raised', 'raised'],
    ['?status=all', 'all'],
    ['?status=failed', 'open'],
    ['?status=bogus', 'open'],
    ['?status=', 'open']
  ])('maps the status in %s to %s', (search, expected) => {
    expect(state(search).status).toBe(expected);
  });

  it.each([
    ['?status=new', 'open'],
    ['?status=open', 'open'],
    ['', 'open'],
    ['?status=resolved', 'resolved'],
    ['?status=dismissed', 'dismissed'],
    ['?status=raised', 'raised'],
    ['?status=all', '']
  ])('sends the status in %s to the API as "%s"', (search, expected) => {
    expect(apiStatusOf(state(search).status)).toBe(expected);
  });

  it.each([
    ['', 'issues'],
    ['?display=issues', 'issues'],
    ['?display=reports', 'reports'],
    ['?display=bogus', 'issues']
  ])('reads the display in %s as %s', (search, expected) => {
    expect(state(search).display).toBe(expected);
  });

  it.each([
    ['', 'impact'],
    ['?sort=impact', 'impact'],
    ['?sort=created', 'created'],
    ['?sort=first', 'first'],
    ['?sort=reports', 'reports'],
    ['?sort=title', 'impact'],
    ['?sort=severity', 'impact'],
    ['?sort=bogus', 'impact']
  ])('reads the sort in %s as %s in the issues display', (search, expected) => {
    expect(state(search).sort).toBe(expected);
  });

  it('keeps the requested sort in the reports display and only sends the received sort', () => {
    expect(state('?display=reports').sort).toBe('impact');
    expect(state('?display=reports&sort=first').sort).toBe('first');
    expect(effectiveSort('reports', 'first')).toBe('created');
    expect(effectiveSort('issues', 'first')).toBe('first');
    expect(listParams(state('?display=reports&sort=first'), 'p1').sort).toBe('created');
    expect(listParams(state('?sort=first'), 'p1').sort).toBe('first');
    expect(normalizeState(state('?display=reports&sort=first')).sort).toBe('first');
    expect(state('?display=reports&sort=first&order=asc').order).toBe('asc');
  });

  it('drops the fix filter in the reports display', () => {
    expect(state('?display=reports&fix=proposed').fix).toBeNull();
    expect(state('?display=issues&fix=shipped').fix).toBe('shipped');
  });

  it.each([
    ['?fix=proposed', 'proposed'],
    ['?fix=shipped', 'shipped'],
    ['?fix=none', null],
    ['?fix=', null],
    ['', null]
  ])('reads the fix filter in %s as %s', (search, expected) => {
    expect(state(search).fix).toBe(expected);
  });

  it.each([
    ['', 'desc'],
    ['?order=desc', 'desc'],
    ['?order=asc&sort=created', 'asc'],
    ['?order=asc&sort=first', 'asc'],
    ['?order=asc', 'desc'],
    ['?order=asc&sort=impact', 'desc'],
    ['?order=sideways&sort=created', 'desc'],
    ['?display=reports&order=asc', 'asc']
  ])('reads the order in %s as %s', (search, expected) => {
    expect(state(search).order).toBe(expected);
  });

  it.each([
    ['', 1],
    ['?page=1', 1],
    ['?page=7', 7],
    ['?page=0', 1],
    ['?page=-2', 1],
    ['?page=2.5', 1],
    ['?page=abc', 1],
    ['?page=', 1]
  ])('reads the page in %s as %i', (search, expected) => {
    expect(state(search).page).toBe(expected);
  });

  it.each([
    ['', 25],
    ['?perPage=10', 10],
    ['?perPage=25', 25],
    ['?perPage=50', 50],
    ['?perPage=100', 100],
    ['?perPage=20', 25],
    ['?perPage=1000', 25],
    ['?perPage=abc', 25]
  ])('reads the page size in %s as %i', (search, expected) => {
    expect(state(search).perPage).toBe(expected);
  });

  it.each([
    ['?severity=critical', 'critical'],
    ['?severity=high', 'high'],
    ['?severity=medium', 'medium'],
    ['?severity=low', 'low'],
    ['?severity=urgent', ''],
    ['?severity=', '']
  ])('reads the severity in %s as "%s"', (search, expected) => {
    expect(state(search).severity).toBe(expected);
  });

  it.each([
    ['?category=bug', 'bug'],
    ['?category=confusing', 'confusing'],
    ['?category=my-custom_1', 'my-custom_1'],
    ['?category=a%20b', ''],
    ['?category=%3Cscript%3E', ''],
    ['?category=', '']
  ])('reads the category in %s as "%s"', (search, expected) => {
    expect(state(search).category).toBe(expected);
  });

  it('trims the filter text and keeps the page URL as written', () => {
    expect(state('?q=%20%20save%20%20').q).toBe('save');
    expect(state('?q=%20%20').q).toBe('');
    expect(state('?url=%2Frecipes%2Fnew').url).toBe('/recipes/new');
  });

  it.each([
    ['?from=2026-10-01&to=2026-10-19', '2026-10-01', '2026-10-19'],
    ['?from=yesterday&to=2026-13', '', ''],
    ['?from=2026-10-1', '', '']
  ])('reads the dates in %s', (search, from, to) => {
    expect(state(search).from).toBe(from);
    expect(state(search).to).toBe(to);
  });

  it('accepts a URLSearchParams as well as a string', () => {
    expect(readInboxState(new URLSearchParams('severity=high'))).toMatchObject({ severity: 'high' });
  });
});

describe('listParams', () => {
  it('sends the issues display to /api/issues with priority, newest first, page 1 and 25 per page', () => {
    expect(listParams(DEFAULTS, 'p1')).toEqual({ project: 'p1', status: 'open', sort: 'impact', dir: 'desc', page: '1', perPage: '25' });
  });

  it('adds every filter that is set and leaves out the ones that are empty', () => {
    const full = state('?q=crash&status=resolved&category=bug&severity=high&url=%2Fcheckout&from=2026-10-01&to=2026-10-19&sort=first&order=asc&page=2&perPage=50&fix=shipped');
    expect(listParams(full, 'p1')).toEqual({
      project: 'p1',
      q: 'crash',
      status: 'resolved',
      category: 'bug',
      severity: 'high',
      url: '/checkout',
      from: '2026-10-01',
      to: '2026-10-19',
      sort: 'first',
      dir: 'asc',
      page: '2',
      perPage: '50',
      fix: 'shipped'
    });
  });

  it('sends no status for all and no project without an app', () => {
    const params = listParams(state('?status=all'), null);
    expect(params).not.toHaveProperty('status');
    expect(params).not.toHaveProperty('project');
  });

  it('sends the reports display with the received sort and without the fix filter', () => {
    const reports = state('?display=reports&severity=low&fix=proposed&page=2&perPage=10&sort=impact');
    expect(listParams(reports, 'p1')).toEqual({ project: 'p1', status: 'open', severity: 'low', sort: 'created', dir: 'desc', page: '2', perPage: '10' });
  });

  it.each([
    ['', 'impact'],
    ['?sort=created', 'created'],
    ['?sort=first', 'first'],
    ['?sort=reports', 'reports']
  ])('sends the sort in %s as %s', (search, expected) => {
    expect(listParams(state(search), 'p1').sort).toBe(expected);
  });
});

describe('countParams', () => {
  it('asks for one issue with the same filters, whatever the page and sort', () => {
    const current = state('?display=reports&q=crash&status=resolved&category=bug&page=4&perPage=50');
    expect(countParams(current, 'p1')).toEqual({ project: 'p1', q: 'crash', status: 'resolved', category: 'bug', page: '1', perPage: '1' });
  });
});

describe('exportParams', () => {
  it('sends the filters only', () => {
    const full = state('?q=crash&status=resolved&category=bug&severity=high&url=%2Fcheckout&from=2026-10-01&to=2026-10-19&sort=first&page=2&perPage=50&fix=shipped');
    expect(exportParams(full, 'p1')).toEqual({ project: 'p1', q: 'crash', status: 'resolved', category: 'bug', severity: 'high', url: '/checkout', from: '2026-10-01', to: '2026-10-19' });
  });

  it('sends the open status by default', () => {
    expect(exportParams(DEFAULTS, 'p1')).toEqual({ project: 'p1', status: 'open' });
  });
});

describe('changePatch', () => {
  it.each([
    [{ severity: 'high', page: 1 }, { severity: 'high', page: null }],
    [{ severity: '', page: 1 }, { severity: null, page: null }],
    [{ category: 'bug', page: 1 }, { category: 'bug', page: null }],
    [{ status: 'all', page: 1 }, { status: 'all', page: null }],
    [{ status: 'open', page: 1 }, { status: null, page: null }],
    [{ status: 'raised', page: 1 }, { status: 'raised', page: null }],
    [{ q: 'save', page: 1 }, { q: 'save', page: null }],
    [{ q: '', page: 1 }, { q: null, page: null }],
    [{ sort: 'created', order: 'desc', page: 1 }, { sort: 'created', order: null, page: null }],
    [{ sort: 'impact', order: 'desc', page: 1 }, { sort: null, order: null, page: null }],
    [{ display: 'reports', page: 1, fix: null }, { display: 'reports', page: null, fix: null }],
    [{ display: 'issues', page: 1 }, { display: null, page: null }],
    [{ page: 3 }, { page: '3' }],
    [{ page: 1 }, { page: null }],
    [{ perPage: 50, page: 1 }, { perPage: '50', page: null }],
    [{ perPage: 25, page: 1 }, { perPage: null, page: null }],
    [{ fix: 'proposed', page: 1 }, { fix: 'proposed', page: null }],
    [{ fix: null, page: 1 }, { fix: null, page: null }],
    [{ order: 'asc' }, { order: 'asc' }]
  ] as Array<[Partial<InboxState>, Record<string, string | null>]>)('writes %j as %j', (change, expected) => {
    expect(changePatch(change)).toEqual(expected);
  });
});

describe('inboxParamsOf', () => {
  it('writes only what differs from the defaults, in URL form', () => {
    expect(inboxParamsOf(DEFAULTS)).toEqual({});
    expect(inboxParamsOf(state('?severity=high&sort=created&status=all&display=reports&perPage=50&page=2&fix=proposed'))).toEqual({
      severity: 'high',
      status: 'all',
      display: 'reports',
      perPage: '50',
      page: '2'
    });
  });

  it('applies overrides on top', () => {
    expect(inboxParamsOf(state('?severity=high'), { sort: 'created' })).toEqual({ severity: 'high', sort: 'created' });
    expect(inboxParamsOf(state('?severity=high&sort=created'), { sort: 'impact' })).toEqual({ severity: 'high' });
  });
});

describe('phrases', () => {
  it.each([
    ['', 'ranked by priority'],
    ['?sort=created', 'sorted by last report'],
    ['?sort=first', 'sorted by first seen'],
    ['?sort=reports', 'sorted by reports'],
    ['?display=reports', 'sorted by received']
  ])('names the sort in %s "%s"', (search, expected) => {
    expect(sortPhrase(state(search))).toBe(expected);
  });

  it('names the other sort a switch link offers', () => {
    expect(sortSwitch(state(''))).toEqual({ lead: 'priority = severity, then report count', link: 'switch to last report', sort: 'created' });
    expect(sortSwitch(state('?sort=created'))).toEqual({ lead: 'sorted by last report', link: 'switch to priority', sort: 'impact' });
    expect(sortSwitch(state('?sort=first'))).toEqual({ lead: 'sorted by first seen', link: 'switch to priority', sort: 'impact' });
    expect(sortSwitch(state('?sort=reports'))).toEqual({ lead: 'sorted by reports', link: 'switch to priority', sort: 'impact' });
    expect(sortSwitch(state('?display=reports'))).toBeNull();
  });

  it.each([
    ['', 'open issues'],
    ['?status=resolved', 'resolved issues'],
    ['?status=dismissed', 'dismissed issues'],
    ['?status=raised', 'issues sent to a tracker'],
    ['?status=all', 'issues'],
    ['?display=reports', 'reports'],
    ['?display=reports&status=resolved', 'reports']
  ])('names what the end line counts in %s "%s"', (search, expected) => {
    expect(statusWord(state(search))).toBe(expected);
  });
});

describe('filters', () => {
  it('has no other filters by default or with only a non-default status', () => {
    expect(hasOtherFilters(DEFAULTS)).toBe(false);
    expect(hasOtherFilters(state('?status=resolved'))).toBe(false);
    expect(hasOtherFilters(state('?sort=created&page=2&perPage=50&display=reports'))).toBe(false);
  });

  it.each(['?q=save', '?severity=high', '?category=bug', '?url=%2Fx', '?from=2026-10-01', '?to=2026-10-01', '?fix=proposed'])('counts %s as a filter', (search) => {
    expect(hasOtherFilters(state(search))).toBe(true);
  });

  it('lists the active filters in reading order', () => {
    expect(activeFilters(state('?severity=high&category=bug'))).toEqual(['Severity: high', 'Category: bug']);
    expect(activeFilters(state('?status=dismissed&q=save&fix=shipped&url=%2Fcheckout&from=2026-10-01&to=2026-10-19&category=idea&severity=low'))).toEqual([
      'Status: dismissed',
      'Severity: low',
      'Category: idea',
      'Fix: shipped',
      'Page: /checkout',
      'From: 2026-10-01',
      'To: 2026-10-19',
      'Filter: “save”'
    ]);
    expect(activeFilters(state('?status=raised'))).toEqual(['Status: sent to tracker']);
    expect(activeFilters(DEFAULTS)).toEqual([]);
  });
});
