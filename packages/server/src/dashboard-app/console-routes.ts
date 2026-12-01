import { INBOX_PARAMS } from './console-screen';
import type { ConsoleScreenKey, InboxParams } from './console-screen';
import type { View } from './state';
import { serializeDashboardRoute } from './navigation';
import type { DashboardRoute, RouteVocabulary } from './navigation';

export type ConsolePage = 'inbox' | 'insights' | 'overview' | 'settings' | 'referrals' | 'beta' | 'invite' | 'setup' | 'not-found';
export type TopView = 'inbox' | 'insights' | 'overview' | 'settings';
export type ConsoleSection = 'general' | 'install' | 'widget' | 'ai' | 'alerts' | 'data' | 'agent' | 'integrations' | 'team' | 'billing' | 'security';
export type SectionGroup = 'app' | 'account' | 'you';
export type ConsoleReveal = { selector: string } | { heading: string | ReadonlyArray<string> };

export interface ConsoleLocation {
  page: ConsolePage;
  section: ConsoleSection | null;
  project: string | null;
  id: string | null;
  rawView: string | null;
}

export interface ConsoleTarget {
  page: Exclude<ConsolePage, 'not-found'>;
  section?: ConsoleSection | null;
  project?: string | null;
  id?: string | null;
}

export interface ConsoleMount {
  view: View | null;
  placeholder: 'not-found' | 'settings-root' | null;
}

export interface TopViewSpec { page: TopView; label: string; title: string; skip: string; keywords: ReadonlyArray<string>; }
export interface SectionSpec { section: ConsoleSection; label: string; title: string; group: SectionGroup; keywords: ReadonlyArray<string>; }

export const TOP_VIEWS: ReadonlyArray<TopViewSpec> = [
  { page: 'inbox', label: 'inbox', title: 'Inbox', skip: 'Skip to issues', keywords: ['inbox', 'feedback', 'reports', 'issues', 'bugs', 'triage', 'queue'] },
  { page: 'insights', label: 'insights', title: 'Insights', skip: 'Skip to insights', keywords: ['insights', 'analytics', 'trends', 'charts', 'stats', 'pages'] },
  { page: 'overview', label: 'overview', title: 'Overview', skip: 'Skip to overview', keywords: ['overview', 'home', 'dashboard', 'summary', 'start'] },
  { page: 'settings', label: 'settings', title: 'Settings', skip: 'Skip to settings', keywords: ['settings', 'workspace', 'configure', 'configuration', 'preferences'] },
];

export const SETTINGS_SECTIONS: ReadonlyArray<SectionSpec> = [
  { section: 'general', label: 'general', title: 'General', group: 'app', keywords: ['general', 'name', 'rename', 'archive', 'delete', 'lifecycle', 'app', 'project'] },
  { section: 'install', label: 'install & domains', title: 'Install & domains', group: 'app', keywords: ['install', 'installation', 'snippet', 'script', 'embed', 'domains', 'domain', 'origins', 'localhost', 'token', 'turnstile', 'bot'] },
  { section: 'widget', label: 'widget', title: 'Widget', group: 'app', keywords: ['widget', 'theme', 'colors', 'launcher', 'button', 'position', 'branding'] },
  { section: 'ai', label: 'ai analysis', title: 'AI analysis', group: 'app', keywords: ['ai', 'analysis', 'models', 'summary', 'categories', 'coding', 'fixes'] },
  { section: 'alerts', label: 'alerts', title: 'Alerts', group: 'app', keywords: ['alerts', 'notifications', 'email', 'webhook', 'notify'] },
  { section: 'data', label: 'data', title: 'Data', group: 'app', keywords: ['data', 'storage', 'export', 'download', 'screenshots', 'replays'] },
  { section: 'agent', label: 'agent access', title: 'Agent access', group: 'account', keywords: ['agent', 'access', 'management', 'keys', 'key', 'tokens', 'api', 'mcp', 'claude', 'codex', 'connect'] },
  { section: 'integrations', label: 'integrations', title: 'Integrations', group: 'account', keywords: ['integrations', 'connections', 'github', 'linear', 'tracker', 'oauth', 'routing', 'destinations'] },
  { section: 'team', label: 'team', title: 'Team', group: 'account', keywords: ['team', 'members', 'invite', 'teammates', 'seats', 'people', 'workspace'] },
  { section: 'billing', label: 'billing & usage', title: 'Billing & usage', group: 'account', keywords: ['billing', 'plan', 'usage', 'invoice', 'invoices', 'credit', 'balance', 'upgrade', 'pro', 'limits'] },
  { section: 'security', label: 'account & security', title: 'Account & security', group: 'you', keywords: ['security', 'account', 'password', 'email', 'sessions', 'devices', 'delete'] },
];

export const SECTION_GROUP_LABELS: Readonly<Record<SectionGroup, string>> = { app: 'this app', account: 'account', you: 'you' };

const CONSOLE_SECTIONS: ReadonlyArray<string> = ['general', 'install', 'widget', 'ai', 'alerts', 'data', 'agent', 'integrations', 'team', 'billing', 'security'];

interface LegacyState { view: View; section: string | null }

const SETTINGS_LEGACY: Readonly<Record<ConsoleSection, LegacyState>> = {
  general: { view: 'settings', section: 'general' },
  install: { view: 'settings', section: 'installation' },
  widget: { view: 'settings', section: 'widget' },
  ai: { view: 'settings', section: 'ai' },
  alerts: { view: 'settings', section: 'general' },
  data: { view: 'settings', section: 'general' },
  agent: { view: 'workspace', section: null },
  team: { view: 'workspace', section: null },
  integrations: { view: 'integrations', section: null },
  billing: { view: 'usage', section: null },
  security: { view: 'workspace', section: null },
};

function viewParam(page: Exclude<ConsolePage, 'not-found'>): string {
  return page;
}

function settingsSectionOf(params: URLSearchParams): ConsoleSection | null {
  const value = params.get('section');
  if (!value) return params.get('tab') === 'routing' ? 'integrations' : null;
  if (value === 'routing') return 'integrations';
  if (CONSOLE_SECTIONS.includes(value)) return value as ConsoleSection;
  if (value === 'installation') return 'install';
  if (value === 'access') return 'agent';
  return 'general';
}

function locationOfParams(params: URLSearchParams): ConsoleLocation {
  const rawView = params.get('view');
  const project = params.get('project') || null;
  const id = params.get('id') || null;
  const at = (page: ConsolePage, section: ConsoleSection | null): ConsoleLocation => ({ page, section, project, id, rawView });
  switch (rawView) {
    case null:
    case 'inbox':
    case 'submissions':
      return at('inbox', null);
    case 'insights':
      return at('insights', null);
    case 'overview':
    case 'home':
      return at('overview', null);
    case 'settings':
      return at('settings', settingsSectionOf(params));
    case 'workspace': {
      const section = params.get('section');
      return at('settings', section === 'team' || section === 'security' ? section : 'agent');
    }
    case 'usage':
      return at('settings', 'billing');
    case 'integrations':
      return at('settings', 'integrations');
    case 'referrals':
    case 'beta':
    case 'invite':
      return at(rawView, null);
    case 'setup':
      return { page: 'setup', section: null, project, id: null, rawView };
    default:
      return at('not-found', null);
  }
}

export function readConsoleLocation(href: string): ConsoleLocation {
  try {
    return locationOfParams(new URL(href).searchParams);
  } catch {
    return { page: 'inbox', section: null, project: null, id: null, rawView: null };
  }
}

export function canonicalHref(href: string): string {
  const location = readConsoleLocation(href);
  if (location.page === 'not-found') return href;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  const wantedSection = location.page === 'settings' ? location.section : null;
  const params = url.searchParams;
  if (params.get('view') === viewParam(location.page) && params.get('section') === wantedSection && !params.has('tab')) return href;
  params.set('view', viewParam(location.page));
  if (wantedSection) params.set('section', wantedSection);
  else params.delete('section');
  params.delete('tab');
  return url.toString();
}

export function consoleHref(target: ConsoleTarget, href: string): string {
  const url = new URL(href);
  const params = url.searchParams;
  params.set('view', viewParam(target.page));
  if (target.page === 'settings' && target.section) params.set('section', target.section);
  else params.delete('section');
  if (target.project === null) params.delete('project');
  else if (target.project !== undefined) params.set('project', target.project);
  if (target.id) params.set('id', target.id);
  else params.delete('id');
  params.delete('tab');
  return url.toString();
}

export function inboxHrefOf(href: string, params: InboxParams, project: string | null): string {
  const url = new URL(href);
  url.searchParams.set('view', 'inbox');
  if (project) url.searchParams.set('project', project);
  else url.searchParams.delete('project');
  for (const name of ['id', 'section', 'tab', ...INBOX_PARAMS]) url.searchParams.delete(name);
  for (const name of INBOX_PARAMS) {
    const value = params[name];
    if (value) url.searchParams.set(name, value);
  }
  return url.toString();
}

export function withProject(href: string, project: string | null): string {
  const url = new URL(href);
  if (project) url.searchParams.set('project', project);
  else url.searchParams.delete('project');
  return url.toString();
}

function legacySettingsSection(section: string | null): ConsoleSection | null {
  switch (section) {
    case null:
      return null;
    case 'installation':
    case 'install':
      return 'install';
    case 'widget':
    case 'ai':
    case 'alerts':
    case 'data':
    case 'integrations':
      return section;
    default:
      return 'general';
  }
}

export function locationOfRoute(route: DashboardRoute): ConsoleLocation {
  const at = (page: ConsolePage, section: ConsoleSection | null): ConsoleLocation => ({ page, section, project: route.project, id: route.id, rawView: null });
  switch (route.view) {
    case 'submissions':
      return at('inbox', null);
    case 'home':
      return at('overview', null);
    case 'insights':
      return at('insights', null);
    case 'settings':
      return at('settings', legacySettingsSection(route.section));
    case 'workspace':
      return at('settings', route.section === 'agent' || route.section === 'team' || route.section === 'security' ? route.section : 'agent');
    case 'usage':
      return at('settings', 'billing');
    case 'integrations':
      return at('settings', 'integrations');
    case 'referrals':
    case 'beta':
    case 'invite':
      return at(route.view, null);
  }
}

export function consoleHrefForRoute(route: DashboardRoute, href: string): string {
  const url = new URL(serializeDashboardRoute(route, href));
  const location = locationOfRoute(route);
  url.searchParams.set('view', viewParam(location.page as Exclude<ConsolePage, 'not-found'>));
  if (location.page === 'settings' && location.section) url.searchParams.set('section', location.section);
  else url.searchParams.delete('section');
  url.searchParams.delete('tab');
  return url.toString();
}

export function mountFor(location: ConsoleLocation, options: { narrow: boolean }): ConsoleMount {
  switch (location.page) {
    case 'referrals':
    case 'beta':
    case 'invite':
      return { view: location.page, placeholder: null };
    case 'not-found':
      return { view: null, placeholder: 'not-found' };
    case 'settings':
      return { view: null, placeholder: location.section === null && options.narrow ? 'settings-root' : null };
    default:
      return { view: null, placeholder: null };
  }
}

function legacyStateOf(location: ConsoleLocation): LegacyState {
  switch (location.page) {
    case 'inbox':
    case 'setup':
    case 'not-found':
      return { view: 'submissions', section: null };
    case 'insights':
      return { view: 'insights', section: null };
    case 'overview':
      return { view: 'home', section: null };
    case 'settings':
      return SETTINGS_LEGACY[location.section ?? 'general'];
    default:
      return { view: location.page, section: null };
  }
}

export function screenKeyOf(location: ConsoleLocation, options: { narrow: boolean }): ConsoleScreenKey | null {
  switch (location.page) {
    case 'inbox':
    case 'insights':
    case 'overview':
    case 'setup':
      return location.page;
    case 'settings':
      if (location.section === null) return options.narrow ? null : 'settings:general';
      return `settings:${location.section}`;
    default:
      return null;
  }
}

export function topViewOf(location: ConsoleLocation): TopView | null {
  switch (location.page) {
    case 'inbox':
    case 'insights':
    case 'overview':
    case 'settings':
      return location.page;
    default:
      return null;
  }
}

export function subNavOf(location: ConsoleLocation, options: { narrow: boolean }): ConsoleSection | null {
  if (location.page !== 'settings') return null;
  if (location.section === null) return options.narrow ? null : 'general';
  return location.section;
}

const STANDALONE_TITLES: Readonly<Record<'referrals' | 'beta' | 'invite' | 'setup' | 'not-found', string>> = {
  referrals: 'Invite friends',
  beta: 'Beta access',
  invite: 'Join workspace',
  setup: 'Set up',
  'not-found': 'Page not found',
};

export function documentTitle(location: ConsoleLocation, appName: string | null, options: { narrow: boolean }): string {
  const scoped = (leaf: string): string => (appName ? `${leaf} · ${appName} · Testosaurus` : `${leaf} · Testosaurus`);
  const unscoped = (leaf: string): string => `${leaf} · Testosaurus`;
  switch (location.page) {
    case 'inbox':
    case 'insights':
    case 'overview':
      return scoped(TOP_VIEWS.find((spec) => spec.page === location.page)!.title);
    case 'settings': {
      if (location.section === null && options.narrow) return unscoped('Settings');
      const spec = SETTINGS_SECTIONS.find((candidate) => candidate.section === (location.section ?? 'general'))!;
      return spec.group === 'app' ? scoped(spec.title) : unscoped(spec.title);
    }
    default:
      return unscoped(STANDALONE_TITLES[location.page]);
  }
}

export function skipLinkLabel(location: ConsoleLocation): string {
  if (location.page === 'setup') return 'Skip to setup';
  const top = topViewOf(location);
  return top ? TOP_VIEWS.find((spec) => spec.page === top)!.skip : 'Skip to content';
}

const SETTINGS_VIEW_SECTIONS: ReadonlyArray<string> = ['general', 'installation', 'widget', 'ai', 'integrations'];

export const CONSOLE_VOCABULARY: RouteVocabulary = {
  read(params) {
    const location = locationOfParams(params);
    const { view, section } = legacyStateOf(location);
    return { view, section: location.page === 'settings' ? section : params.get('section') || null };
  },
  write(route, current) {
    const target = locationOfRoute(route);
    if (route.section && target.page !== 'settings') {
      return { view: viewParam(target.page as Exclude<ConsolePage, 'not-found'>), section: route.section, replace: current.get('section') !== route.section };
    }
    const kept = CONSOLE_VOCABULARY.read(current);
    const wanted = route.view === 'settings' ? (route.section && SETTINGS_VIEW_SECTIONS.includes(route.section) ? route.section : 'general') : null;
    if (kept.view === route.view && kept.section === wanted) return { view: current.get('view') ?? 'inbox', section: current.get('section') };
    return { view: viewParam(target.page as Exclude<ConsolePage, 'not-found'>), section: target.page === 'settings' ? target.section : null };
  },
};
