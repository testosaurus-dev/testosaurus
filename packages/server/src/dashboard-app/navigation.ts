import type { View } from './state';

export type InboxDisplay = 'issues' | 'reports';

export interface InboxRoute {
  display: InboxDisplay;
  q: string;
  status: string;
  category: string;
  severity: string;
  processing: string;
  url: string;
  from: string;
  to: string;
  sort: string;
  order: 'asc' | 'desc';
  page: number;
  perPage: number;
}

export interface DashboardRoute {
  view: View;
  project: string | null;
  section: string | null;
  inbox: InboxRoute;
  id: string | null;
}

const VIEWS: View[] = ['submissions', 'home', 'insights', 'settings', 'usage', 'integrations', 'workspace', 'invite', 'beta', 'referrals'];
const SORTS = ['impact', 'created', 'project', 'category', 'severity', 'title', 'status'];
const FILTER_KEYS = ['q', 'status', 'category', 'severity', 'processing', 'url', 'from', 'to'] as const;

export function defaultInboxRoute(): InboxRoute {
  return { display: 'issues', q: '', status: '', category: '', severity: '', processing: '', url: '', from: '', to: '', sort: 'impact', order: 'desc', page: 1, perPage: 25 };
}

export function parseDashboardRoute(href: string): DashboardRoute {
  const params = new URL(href).searchParams;
  const inbox = defaultInboxRoute();
  inbox.display = params.get('display') === 'reports' ? 'reports' : 'issues';
  for (const key of FILTER_KEYS) inbox[key] = params.get(key) ?? '';
  const page = Number(params.get('page'));
  const perPage = Number(params.get('perPage'));
  inbox.page = Number.isSafeInteger(page) && page > 0 ? page : 1;
  inbox.perPage = [10, 25, 50, 100].includes(perPage) ? perPage : 25;
  inbox.sort = SORTS.includes(params.get('sort') ?? '') ? params.get('sort')! : 'impact';
  inbox.order = params.get('order') === 'asc' && inbox.sort !== 'impact' ? 'asc' : 'desc';
  const view = params.get('view') as View;
  return { view: VIEWS.includes(view) ? view : 'submissions', project: params.get('project') || null, section: params.get('section') || null, id: params.get('id') || null, inbox };
}

export function serializeDashboardRoute(route: DashboardRoute, href: string): string {
  const url = new URL(href);
  const put = (key: string, value: string | null): void => {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  };
  put('view', route.view);
  put('project', route.project);
  put('section', route.section);
  put('id', route.id);
  put('display', route.inbox.display === 'reports' ? 'reports' : null);
  for (const key of FILTER_KEYS) put(key, route.inbox[key]);
  put('sort', route.inbox.sort === 'impact' ? null : route.inbox.sort);
  put('order', route.inbox.order === 'desc' ? null : route.inbox.order);
  put('page', route.inbox.page === 1 ? null : String(route.inbox.page));
  put('perPage', route.inbox.perPage === 25 ? null : String(route.inbox.perPage));
  return url.toString();
}

export interface RouteVocabulary {
  read(params: URLSearchParams): { view: View; section: string | null };
  write(route: DashboardRoute, current: URLSearchParams): { view: string; section: string | null; replace?: boolean };
}

let routeVocabulary: RouteVocabulary | null = null;

export function setRouteVocabulary(vocabulary: RouteVocabulary | null): void {
  routeVocabulary = vocabulary;
}

export function readDashboardRoute(): DashboardRoute {
  const route = parseDashboardRoute(window.location.href);
  if (!routeVocabulary) return route;
  const { view, section } = routeVocabulary.read(new URL(window.location.href).searchParams);
  return { ...route, view, section };
}

let routeChangeListener: ((route: DashboardRoute) => void) | null = null;

export function setRouteChangeListener(listener: ((route: DashboardRoute) => void) | null): void {
  routeChangeListener = listener;
}

export function writeDashboardRoute(route: DashboardRoute, options: { replace?: boolean } = {}): void {
  let next = serializeDashboardRoute(route, window.location.href);
  let replace = options.replace === true;
  if (routeVocabulary) {
    const written = routeVocabulary.write(route, new URL(window.location.href).searchParams);
    const url = new URL(next);
    url.searchParams.set('view', written.view);
    if (written.section) url.searchParams.set('section', written.section);
    else url.searchParams.delete('section');
    next = url.toString();
    if (written.replace) replace = true;
  }
  if (next === window.location.href) return;
  if (replace) window.history.replaceState(window.history.state, '', next);
  else window.history.pushState({}, '', next);
  routeChangeListener?.(route);
}

export function updateSettingsSection(section: string, options: { replace?: boolean } = {}): void {
  writeDashboardRoute({ ...readDashboardRoute(), section }, options);
}
