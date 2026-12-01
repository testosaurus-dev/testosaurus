import type { InboxParams } from './console-screen';

export type InboxDisplay = 'issues' | 'reports';
export type InboxSort = 'impact' | 'created' | 'first' | 'reports';
export type InboxStatus = 'open' | 'resolved' | 'dismissed' | 'raised' | 'all';
export type InboxFix = 'proposed' | 'shipped';

export interface InboxState {
  q: string;
  status: InboxStatus;
  category: string;
  severity: string;
  url: string;
  from: string;
  to: string;
  display: InboxDisplay;
  sort: InboxSort;
  order: 'asc' | 'desc';
  page: number;
  perPage: number;
  fix: InboxFix | null;
}

export type UrlPatch = Record<string, string | null>;

export const PER_PAGE_OPTIONS: ReadonlyArray<number> = [10, 25, 50, 100];
export const DEFAULT_PER_PAGE = 25;

const SORTS: ReadonlyArray<InboxSort> = ['impact', 'created', 'first', 'reports'];
const STATUSES: ReadonlyArray<InboxStatus> = ['resolved', 'dismissed', 'raised', 'all'];
const SEVERITIES: ReadonlyArray<string> = ['critical', 'high', 'medium', 'low'];
const FIXES: ReadonlyArray<InboxFix> = ['proposed', 'shipped'];
const CATEGORY = /^[A-Za-z0-9_-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_LIMIT = 200;
const URL_LIMIT = 2000;

const SORT_PHRASES: Readonly<Record<InboxSort, string>> = {
  impact: 'ranked by priority',
  created: 'sorted by last report',
  first: 'sorted by first seen',
  reports: 'sorted by reports'
};

const SORT_NAMES: Readonly<Record<Exclude<InboxSort, 'impact'>, string>> = {
  created: 'last report',
  first: 'first seen',
  reports: 'reports'
};

const STATUS_NAMES: Readonly<Record<InboxStatus, string>> = {
  open: 'open',
  resolved: 'resolved',
  dismissed: 'dismissed',
  raised: 'sent to tracker',
  all: 'all'
};

const STATUS_WORDS: Readonly<Record<InboxStatus, string>> = {
  open: 'open issues',
  resolved: 'resolved issues',
  dismissed: 'dismissed issues',
  raised: 'issues sent to a tracker',
  all: 'issues'
};

export const DEFAULT_STATE: InboxState = {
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
  perPage: DEFAULT_PER_PAGE,
  fix: null
};

function textOf(value: string | null, limit: number): string {
  return (value ?? '').trim().slice(0, limit);
}

export function effectiveSort(display: InboxDisplay, sort: InboxSort): InboxSort {
  return display === 'reports' ? 'created' : sort;
}

export function readInboxState(search: string | URLSearchParams): InboxState {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const display = params.get('display') === 'reports' ? 'reports' : 'issues';
  const requestedSort = params.get('sort') as InboxSort | null;
  const sort: InboxSort = requestedSort !== null && SORTS.includes(requestedSort) ? requestedSort : 'impact';
  const status = params.get('status') as InboxStatus | null;
  const page = Number(params.get('page'));
  const perPage = Number(params.get('perPage'));
  const category = textOf(params.get('category'), URL_LIMIT);
  const severity = textOf(params.get('severity'), URL_LIMIT);
  const from = textOf(params.get('from'), URL_LIMIT);
  const to = textOf(params.get('to'), URL_LIMIT);
  const fix = params.get('fix') as InboxFix | null;
  return {
    q: textOf(params.get('q'), TEXT_LIMIT),
    status: status !== null && STATUSES.includes(status) ? status : 'open',
    category: CATEGORY.test(category) ? category : '',
    severity: SEVERITIES.includes(severity) ? severity : '',
    url: textOf(params.get('url'), URL_LIMIT),
    from: DATE.test(from) ? from : '',
    to: DATE.test(to) ? to : '',
    display,
    sort,
    order: params.get('order') === 'asc' && effectiveSort(display, sort) !== 'impact' ? 'asc' : 'desc',
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    perPage: PER_PAGE_OPTIONS.includes(perPage) ? perPage : DEFAULT_PER_PAGE,
    fix: display === 'issues' && fix !== null && FIXES.includes(fix) ? fix : null
  };
}

export function normalizeState(state: InboxState): InboxState {
  const reports = state.display === 'reports';
  return {
    ...state,
    order: state.order === 'asc' && effectiveSort(state.display, state.sort) !== 'impact' ? 'asc' : 'desc',
    fix: reports ? null : state.fix
  };
}

export function apiStatusOf(status: InboxStatus): string {
  if (status === 'open') return 'open';
  if (status === 'all') return '';
  return status;
}

function filterParams(state: InboxState, projectId: string | null): Record<string, string> {
  const params: Record<string, string> = {};
  if (projectId) params.project = projectId;
  if (state.q) params.q = state.q;
  const status = apiStatusOf(state.status);
  if (status) params.status = status;
  if (state.category) params.category = state.category;
  if (state.severity) params.severity = state.severity;
  if (state.url) params.url = state.url;
  if (state.from) params.from = state.from;
  if (state.to) params.to = state.to;
  return params;
}

export function listParams(state: InboxState, projectId: string | null): Record<string, string> {
  const reports = state.display === 'reports';
  const params: Record<string, string> = {
    ...filterParams(state, projectId),
    sort: effectiveSort(state.display, state.sort),
    dir: state.order,
    page: String(state.page),
    perPage: String(state.perPage)
  };
  if (!reports && state.fix) params.fix = state.fix;
  return params;
}

export function countParams(state: InboxState, projectId: string | null): Record<string, string> {
  return { ...filterParams(state, projectId), page: '1', perPage: '1' };
}

export function exportParams(state: InboxState, projectId: string | null): Record<string, string> {
  return filterParams(state, projectId);
}

function urlValue(key: keyof InboxState, value: InboxState[keyof InboxState]): string | null {
  switch (key) {
    case 'status':
      return value === 'open' ? null : String(value);
    case 'display':
      return value === 'reports' ? 'reports' : null;
    case 'sort':
      return value === 'impact' ? null : String(value);
    case 'order':
      return value === 'asc' ? 'asc' : null;
    case 'page':
      return value === 1 ? null : String(value);
    case 'perPage':
      return value === DEFAULT_PER_PAGE ? null : String(value);
    default:
      return value === '' || value === null ? null : String(value);
  }
}

export function changePatch(change: Partial<InboxState>): UrlPatch {
  const patch: UrlPatch = {};
  for (const key of Object.keys(change) as Array<keyof InboxState>) patch[key] = urlValue(key, change[key] as InboxState[keyof InboxState]);
  return patch;
}

export function inboxParamsOf(state: InboxState, overrides: Partial<InboxState> = {}): InboxParams {
  const next = normalizeState({ ...state, ...overrides });
  const params: InboxParams = {};
  for (const key of Object.keys(DEFAULT_STATE) as Array<keyof InboxState>) {
    const value = urlValue(key, next[key]);
    if (value !== null) params[key] = value;
  }
  if (next.display === 'reports') delete params.sort;
  return params;
}

export function sortPhrase(state: InboxState): string {
  return state.display === 'reports' ? 'sorted by received' : SORT_PHRASES[state.sort];
}

export interface SortSwitch {
  lead: string;
  link: string;
  sort: InboxSort;
}

export function sortSwitch(state: InboxState): SortSwitch | null {
  if (state.display === 'reports') return null;
  if (state.sort === 'impact') return { lead: 'priority = severity, then report count', link: `switch to ${SORT_NAMES.created}`, sort: 'created' };
  return { lead: SORT_PHRASES[state.sort], link: 'switch to priority', sort: 'impact' };
}

export function statusWord(state: InboxState): string {
  return state.display === 'reports' ? 'reports' : STATUS_WORDS[state.status];
}

export function hasOtherFilters(state: InboxState): boolean {
  return Boolean(state.q || state.category || state.severity || state.url || state.from || state.to || state.fix);
}

export function activeFilters(state: InboxState): string[] {
  const filters: string[] = [];
  if (state.status !== 'open') filters.push(`Status: ${STATUS_NAMES[state.status]}`);
  if (state.severity) filters.push(`Severity: ${state.severity}`);
  if (state.category) filters.push(`Category: ${state.category}`);
  if (state.fix) filters.push(`Fix: ${state.fix}`);
  if (state.url) filters.push(`Page: ${state.url}`);
  if (state.from) filters.push(`From: ${state.from}`);
  if (state.to) filters.push(`To: ${state.to}`);
  if (state.q) filters.push(`Filter: “${state.q}”`);
  return filters;
}
