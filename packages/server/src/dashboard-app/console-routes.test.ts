import { describe, expect, it } from 'vitest';
import {
  CONSOLE_VOCABULARY,
  SECTION_GROUP_LABELS,
  SETTINGS_SECTIONS,
  TOP_VIEWS,
  canonicalHref,
  consoleHref,
  consoleHrefForRoute,
  documentTitle,
  inboxHrefOf,
  locationOfRoute,
  mountFor,
  readConsoleLocation,
  screenKeyOf,
  skipLinkLabel,
  subNavOf,
  topViewOf,
} from './console-routes';
import type { ConsoleLocation, ConsoleSection } from './console-routes';
import { defaultInboxRoute } from './navigation';
import type { DashboardRoute } from './navigation';

const base = 'https://test.test/dashboard/';
const url = (search: string): string => `${base}${search}`;
const loc = (search: string): ConsoleLocation => readConsoleLocation(url(search));
const params = (search: string): URLSearchParams => new URL(url(search)).searchParams;
const route = (patch: Partial<DashboardRoute>): DashboardRoute => ({ view: 'submissions', project: null, section: null, id: null, inbox: defaultInboxRoute(), ...patch });

const allSections: ConsoleSection[] = ['general', 'install', 'widget', 'ai', 'alerts', 'data', 'agent', 'integrations', 'team', 'billing', 'security'];
const canonicalUrls = [
  '?view=inbox',
  '?view=insights',
  '?view=overview',
  '?view=settings',
  '?view=referrals',
  '?view=beta',
  '?view=invite',
  '?view=setup',
  '?view=setup&project=p1',
  '?view=inbox&project=p1&id=r1&q=x&severity=high&ui=console',
  ...allSections.map((section) => `?view=settings&section=${section}`),
];

describe('readConsoleLocation', () => {
  it('maps every view row', () => {
    const cases: Array<[string, string, string | null]> = [
      ['', 'inbox', null],
      ['?view=inbox', 'inbox', null],
      ['?view=submissions', 'inbox', null],
      ['?view=insights', 'insights', null],
      ['?view=overview', 'overview', null],
      ['?view=home', 'overview', null],
      ['?view=settings', 'settings', null],
      ['?view=workspace', 'settings', 'agent'],
      ['?view=usage', 'settings', 'billing'],
      ['?view=integrations', 'settings', 'integrations'],
      ['?view=referrals', 'referrals', null],
      ['?view=beta', 'beta', null],
      ['?view=invite', 'invite', null],
      ['?view=setup', 'setup', null],
      ['?view=nonsense', 'not-found', null],
      ['?id=x', 'inbox', null],
    ];
    for (const [search, page, section] of cases) expect(loc(search), search).toMatchObject({ page, section });
    expect(loc('?view=nonsense').rawView).toBe('nonsense');
    expect(loc('?id=x')).toMatchObject({ id: 'x', rawView: null, project: null });
    expect(loc('?view=inbox&project=p1')).toMatchObject({ project: 'p1', rawView: 'inbox' });
  });

  it('reads the setup page without a section or an item and keeps the app', () => {
    expect(loc('?view=setup')).toEqual({ page: 'setup', section: null, project: null, id: null, rawView: 'setup' });
    expect(loc('?view=setup&project=p1&id=r1&section=ai')).toEqual({ page: 'setup', section: null, project: 'p1', id: null, rawView: 'setup' });
  });

  it('reads the settings section parameter', () => {
    expect(loc('?view=settings&section=installation').section).toBe('install');
    expect(loc('?view=settings&section=access').section).toBe('agent');
    expect(loc('?view=settings&section=bogus').section).toBe('general');
    expect(loc('?view=settings&tab=routing').section).toBe('integrations');
    expect(loc('?view=settings&tab=routing&section=widget').section).toBe('widget');
    expect(loc('?view=settings&section=routing').section).toBe('integrations');
    expect(loc('?view=settings&section=routing&tab=routing').section).toBe('integrations');
    expect(loc('?view=settings&section=routing&project=p1')).toMatchObject({ page: 'settings', section: 'integrations', project: 'p1' });
    for (const section of allSections) expect(loc(`?view=settings&section=${section}`).section).toBe(section);
    expect(loc('?view=inbox&section=ai').section).toBeNull();
    expect(loc('?view=workspace&section=team')).toMatchObject({ page: 'settings', section: 'team' });
    expect(loc('?view=workspace&section=security')).toMatchObject({ page: 'settings', section: 'security' });
    for (const search of ['?view=workspace&section=agent', '?view=workspace&section=junk', '?view=workspace&section=billing', '?view=workspace']) expect(loc(search), search).toMatchObject({ page: 'settings', section: 'agent' });
  });

  it('falls back to the inbox for a malformed href', () => {
    expect(readConsoleLocation('not a url')).toEqual({ page: 'inbox', section: null, project: null, id: null, rawView: null });
  });
});

describe('canonicalHref', () => {
  it('redirects legacy vocabulary', () => {
    const canon = (search: string): URLSearchParams => new URL(canonicalHref(url(search))).searchParams;
    expect(canon('?view=workspace').toString()).toBe('view=settings&section=agent');
    expect(canon('?view=workspace&section=team').toString()).toBe('view=settings&section=team');
    expect(canon('?view=workspace&section=security').toString()).toBe('view=settings&section=security');
    expect(canon('?view=usage').toString()).toBe('view=settings&section=billing');
    expect(canon('?view=integrations').toString()).toBe('view=settings&section=integrations');
    expect(canon('?view=submissions').toString()).toBe('view=inbox');
    expect(canon('?view=home').toString()).toBe('view=overview');
    expect(canon('?view=settings&section=installation').toString()).toBe('view=settings&section=install');
    expect(canon('?view=settings&tab=routing').toString()).toBe('view=settings&section=integrations');
    expect(canon('?view=settings&section=routing').toString()).toBe('view=settings&section=integrations');
    expect(canon('?view=settings&section=routing&tab=routing').toString()).toBe('view=settings&section=integrations');
    expect(canon('').toString()).toBe('view=inbox');
    expect(canon('?view=inbox&section=ai').toString()).toBe('view=inbox');
    expect(canon('?view=setup&section=ai&tab=routing').toString()).toBe('view=setup');
  });

  it('is idempotent for the corrected workspace section links', () => {
    for (const search of ['?view=workspace&section=team', '?view=workspace&section=security']) {
      const once = canonicalHref(url(search));
      expect(canonicalHref(once)).toBe(once);
    }
  });

  it('keeps other parameters', () => {
    const result = new URL(canonicalHref(url('?view=submissions&project=p1&id=r1&q=x&severity=high&page=2&ui=console&tab=routing'))).searchParams;
    expect(result.get('project')).toBe('p1');
    expect(result.get('id')).toBe('r1');
    expect(result.get('q')).toBe('x');
    expect(result.get('severity')).toBe('high');
    expect(result.get('page')).toBe('2');
    expect(result.get('ui')).toBe('console');
    expect(result.has('tab')).toBe(false);
    expect(result.get('view')).toBe('inbox');
  });

  it('returns canonical URLs as the same string and is idempotent', () => {
    for (const search of canonicalUrls) expect(canonicalHref(url(search)), search).toBe(url(search));
    const matrix = ['', '?view=workspace', '?view=usage&project=p1', '?view=home&section=x', '?view=settings&section=bogus', '?view=settings&tab=routing', '?view=submissions&q=a%20b', '?view=nonsense'];
    for (const search of matrix) {
      const once = canonicalHref(url(search));
      expect(canonicalHref(once), search).toBe(once);
    }
  });

  it('leaves not-found and malformed hrefs alone', () => {
    expect(canonicalHref(url('?view=nonsense&tab=x'))).toBe(url('?view=nonsense&tab=x'));
    expect(canonicalHref('not a url')).toBe('not a url');
  });
});

describe('consoleHref', () => {
  it('sets view and section, keeping filters and ui', () => {
    const result = new URL(consoleHref({ page: 'settings', section: 'billing' }, url('?view=inbox&q=x&severity=high&ui=console&section=ai&tab=routing'))).searchParams;
    expect(result.get('view')).toBe('settings');
    expect(result.get('section')).toBe('billing');
    expect(result.get('q')).toBe('x');
    expect(result.get('severity')).toBe('high');
    expect(result.get('ui')).toBe('console');
    expect(result.has('tab')).toBe(false);
  });

  it('drops the section outside settings', () => {
    const result = new URL(consoleHref({ page: 'overview' }, url('?view=settings&section=ai'))).searchParams;
    expect(result.get('view')).toBe('overview');
    expect(result.has('section')).toBe(false);
    expect(new URL(consoleHref({ page: 'settings', section: null }, url('?view=settings&section=ai'))).searchParams.has('section')).toBe(false);
  });

  it('keeps, clears or sets the app', () => {
    expect(new URL(consoleHref({ page: 'inbox' }, url('?project=p1'))).searchParams.get('project')).toBe('p1');
    expect(new URL(consoleHref({ page: 'inbox', project: null }, url('?project=p1'))).searchParams.has('project')).toBe(false);
    expect(new URL(consoleHref({ page: 'inbox', project: 'p2' }, url('?project=p1'))).searchParams.get('project')).toBe('p2');
  });

  it('sets and clears the id', () => {
    expect(new URL(consoleHref({ page: 'inbox', id: 'r1' }, url(''))).searchParams.get('id')).toBe('r1');
    expect(new URL(consoleHref({ page: 'inbox', id: null }, url('?id=r1'))).searchParams.has('id')).toBe(false);
    expect(new URL(consoleHref({ page: 'inbox' }, url('?id=r1'))).searchParams.has('id')).toBe(false);
  });

  it('writes the setup page without a section or an item and keeps the app', () => {
    const result = new URL(consoleHref({ page: 'setup' }, url('?view=settings&section=ai&id=r1&project=p1&ui=console'))).searchParams;
    expect(Object.fromEntries(result.entries())).toEqual({ view: 'setup', project: 'p1', ui: 'console' });
    expect(new URL(consoleHref({ page: 'setup', project: null }, url('?project=p1'))).searchParams.has('project')).toBe(false);
  });
});

describe('consoleHrefForRoute', () => {
  it('writes inbox filters with the console view', () => {
    const inbox = { ...defaultInboxRoute(), severity: 'high', q: 'x' };
    const result = new URL(consoleHrefForRoute(route({ view: 'submissions', inbox }), url('?view=overview&tab=x&section=ai'))).searchParams;
    expect(result.get('view')).toBe('inbox');
    expect(result.get('severity')).toBe('high');
    expect(result.get('q')).toBe('x');
    expect(result.has('tab')).toBe(false);
    expect(result.has('section')).toBe(false);
  });

  it('maps legacy views to settings sections', () => {
    expect(new URL(consoleHrefForRoute(route({ view: 'usage' }), url('?view=inbox'))).search).toBe('?view=settings&section=billing');
    expect(new URL(consoleHrefForRoute(route({ view: 'settings', section: 'installation' }), url('?view=inbox'))).search).toBe('?view=settings&section=install');
    expect(new URL(consoleHrefForRoute(route({ view: 'home', section: 'installation' }), url('?view=inbox'))).search).toBe('?view=overview');
  });
});

describe('route and location mapping', () => {
  it('maps routes to locations', () => {
    const at = (patch: Partial<DashboardRoute>): ConsoleLocation => locationOfRoute(route(patch));
    expect(at({ view: 'submissions' })).toMatchObject({ page: 'inbox', section: null, rawView: null });
    expect(at({ view: 'home' }).page).toBe('overview');
    expect(at({ view: 'insights' }).page).toBe('insights');
    expect(at({ view: 'settings' })).toMatchObject({ page: 'settings', section: null });
    const settingsCases: Array<[string, ConsoleSection]> = [['general', 'general'], ['installation', 'install'], ['install', 'install'], ['widget', 'widget'], ['ai', 'ai'], ['integrations', 'integrations'], ['alerts', 'alerts'], ['data', 'data'], ['other', 'general']];
    for (const [section, expected] of settingsCases) expect(at({ view: 'settings', section }).section, section).toBe(expected);
    expect(at({ view: 'workspace' }).section).toBe('agent');
    expect(at({ view: 'workspace', section: 'team' }).section).toBe('team');
    expect(at({ view: 'workspace', section: 'security' }).section).toBe('security');
    expect(at({ view: 'workspace', section: 'junk' }).section).toBe('agent');
    expect(at({ view: 'usage' })).toMatchObject({ page: 'settings', section: 'billing' });
    expect(at({ view: 'integrations' })).toMatchObject({ page: 'settings', section: 'integrations' });
    for (const view of ['referrals', 'beta', 'invite'] as const) expect(at({ view }).page).toBe(view);
    expect(at({ project: 'p1', id: 'r1' })).toMatchObject({ project: 'p1', id: 'r1' });
  });
});

describe('mountFor', () => {
  it('leaves only the standalone pages, the not-found page and the phone settings root to the shell', () => {
    const mount = (search: string, narrow = false) => mountFor(loc(search), { narrow });
    for (const narrow of [false, true]) {
      for (const page of ['referrals', 'beta', 'invite']) expect(mount(`?view=${page}`, narrow)).toEqual({ view: page, placeholder: null });
      expect(mount('?view=nonsense', narrow)).toEqual({ view: null, placeholder: 'not-found' });
      expect(mount('?view=setup', narrow)).toEqual({ view: null, placeholder: null });
      for (const search of ['?view=inbox', '?view=insights', '?view=overview', '?view=settings&section=general', '?view=settings&section=routing', '?view=settings&section=security', '?view=settings&section=billing']) {
        expect(mount(search, narrow), search).toEqual({ view: null, placeholder: null });
      }
    }
    expect(mount('?view=settings', true)).toEqual({ view: null, placeholder: 'settings-root' });
    expect(mount('?view=settings', false)).toEqual({ view: null, placeholder: null });
  });
});

describe('vocabulary read', () => {
  it('reads every canonical console URL', () => {
    const expected: Record<string, [string, string | null]> = {
      '?view=inbox': ['submissions', null],
      '?view=insights': ['insights', null],
      '?view=overview': ['home', null],
      '?view=settings': ['settings', 'general'],
      '?view=referrals': ['referrals', null],
      '?view=beta': ['beta', null],
      '?view=invite': ['invite', null],
      '?view=setup': ['submissions', null],
      '?view=settings&section=general': ['settings', 'general'],
      '?view=settings&section=install': ['settings', 'installation'],
      '?view=settings&section=widget': ['settings', 'widget'],
      '?view=settings&section=ai': ['settings', 'ai'],
      '?view=settings&section=alerts': ['settings', 'general'],
      '?view=settings&section=data': ['settings', 'general'],
      '?view=settings&section=routing': ['integrations', null],
      '?view=settings&section=agent': ['workspace', null],
      '?view=settings&section=integrations': ['integrations', null],
      '?view=settings&section=team': ['workspace', null],
      '?view=settings&section=billing': ['usage', null],
      '?view=settings&section=security': ['workspace', null],
    };
    for (const [search, [view, section]] of Object.entries(expected)) expect(CONSOLE_VOCABULARY.read(params(search)), search).toEqual({ view, section });
  });

  it('passes the carried section through on other pages', () => {
    expect(CONSOLE_VOCABULARY.read(params('?view=overview&section=installation'))).toEqual({ view: 'home', section: 'installation' });
    expect(CONSOLE_VOCABULARY.read(params('?view=inbox&id=r1&section=ai'))).toEqual({ view: 'submissions', section: 'ai' });
    expect(CONSOLE_VOCABULARY.read(params('?view=settings&section=alerts'))).toEqual({ view: 'settings', section: 'general' });
  });
});

describe('vocabulary write', () => {
  const write = (search: string, patch: Partial<DashboardRoute>) => CONSOLE_VOCABULARY.write(route(patch), params(search));

  it('writes the carry and marks it as a replace', () => {
    expect(write('?view=overview', { view: 'home', section: 'installation' })).toEqual({ view: 'overview', section: 'installation', replace: true });
    expect(write('?view=overview&section=installation', { view: 'home', section: 'installation' })).toEqual({ view: 'overview', section: 'installation', replace: false });
    expect(write('?view=inbox&section=ai', { view: 'submissions', section: null })).toEqual({ view: 'inbox', section: null });
    expect(write('?view=settings&section=agent', { view: 'workspace', section: 'agent' })).toEqual({ view: 'settings', section: 'agent' });
  });

  it('keeps the URL own strings when the screen state matches', () => {
    expect(write('?view=settings&section=alerts', { view: 'settings', section: 'general' })).toEqual({ view: 'settings', section: 'alerts' });
    expect(write('?view=settings&section=data', { view: 'settings', section: 'general' })).toEqual({ view: 'settings', section: 'data' });
    expect(write('?view=settings&section=security', { view: 'workspace', section: null })).toEqual({ view: 'settings', section: 'security' });
    expect(write('?view=settings&section=team', { view: 'workspace', section: null })).toEqual({ view: 'settings', section: 'team' });
    expect(write('?view=settings', { view: 'settings', section: 'general' })).toEqual({ view: 'settings', section: null });
    expect(write('?view=inbox', { view: 'submissions' })).toEqual({ view: 'inbox', section: null });
  });

  it('writes canonical strings when the screen state changes', () => {
    expect(write('?view=settings&section=alerts', { view: 'settings', section: 'installation' })).toEqual({ view: 'settings', section: 'install' });
    expect(write('?view=inbox', { view: 'usage' })).toEqual({ view: 'settings', section: 'billing' });
    expect(write('?view=settings&section=install', { view: 'settings', section: 'integrations' })).toEqual({ view: 'settings', section: 'integrations' });
  });

  it('round trips every canonical console URL', () => {
    for (const search of canonicalUrls) {
      const current = params(search);
      const read = CONSOLE_VOCABULARY.read(current);
      const written = CONSOLE_VOCABULARY.write(route({ view: read.view, section: read.section }), current);
      expect(written.view, search).toBe(current.get('view'));
      expect(written.section, search).toBe(current.get('section'));
    }
  });
});

describe('titles and navigation helpers', () => {
  const title = (search: string, app: string | null = 'Demo', narrow = false): string => documentTitle(loc(search), app, { narrow });

  it('builds document titles', () => {
    expect(title('?view=inbox')).toBe('Inbox · Demo · Testosaurus');
    expect(title('?view=insights')).toBe('Insights · Demo · Testosaurus');
    expect(title('?view=overview')).toBe('Overview · Demo · Testosaurus');
    expect(title('?view=inbox', null)).toBe('Inbox · Testosaurus');
    expect(title('?view=settings')).toBe('General · Demo · Testosaurus');
    expect(title('?view=settings', 'Demo', true)).toBe('Settings · Testosaurus');
    expect(title('?view=settings&section=install')).toBe('Install & domains · Demo · Testosaurus');
    expect(title('?view=settings&section=install', null)).toBe('Install & domains · Testosaurus');
    expect(title('?view=settings&section=routing')).toBe('Integrations · Testosaurus');
    expect(title('?view=settings&section=routing', 'Demo', true)).toBe('Integrations · Testosaurus');
    expect(title('?view=settings&section=integrations')).toBe('Integrations · Testosaurus');
    expect(title('?view=settings&section=billing')).toBe('Billing & usage · Testosaurus');
    expect(title('?view=settings&section=agent', 'Demo', true)).toBe('Agent access · Testosaurus');
    expect(title('?view=settings&section=security')).toBe('Account & security · Testosaurus');
    expect(title('?view=referrals')).toBe('Invite friends · Testosaurus');
    expect(title('?view=beta')).toBe('Beta access · Testosaurus');
    expect(title('?view=invite')).toBe('Join workspace · Testosaurus');
    expect(title('?view=setup')).toBe('Set up · Testosaurus');
    expect(title('?view=setup', null, true)).toBe('Set up · Testosaurus');
    expect(title('?view=nonsense')).toBe('Page not found · Testosaurus');
  });

  it('labels the skip link', () => {
    expect(skipLinkLabel(loc('?view=inbox'))).toBe('Skip to issues');
    expect(skipLinkLabel(loc('?view=insights'))).toBe('Skip to insights');
    expect(skipLinkLabel(loc('?view=overview'))).toBe('Skip to overview');
    expect(skipLinkLabel(loc('?view=settings&section=team'))).toBe('Skip to settings');
    for (const page of ['referrals', 'beta', 'invite', 'nonsense']) expect(skipLinkLabel(loc(`?view=${page}`))).toBe('Skip to content');
    expect(skipLinkLabel(loc('?view=setup'))).toBe('Skip to setup');
  });

  it('finds the top view and sub-nav entry', () => {
    expect(topViewOf(loc('?view=inbox'))).toBe('inbox');
    expect(topViewOf(loc('?view=settings&section=team'))).toBe('settings');
    expect(topViewOf(loc('?view=beta'))).toBeNull();
    expect(topViewOf(loc('?view=setup'))).toBeNull();
    expect(topViewOf(loc('?view=nonsense'))).toBeNull();
    expect(subNavOf(loc('?view=inbox'), { narrow: false })).toBeNull();
    expect(subNavOf(loc('?view=settings&section=routing'), { narrow: false })).toBe('integrations');
    expect(subNavOf(loc('?view=settings&tab=routing'), { narrow: true })).toBe('integrations');
    expect(subNavOf(loc('?view=settings'), { narrow: false })).toBe('general');
    expect(subNavOf(loc('?view=settings'), { narrow: true })).toBeNull();
    expect(subNavOf(loc('?view=settings&section=billing'), { narrow: true })).toBe('billing');
  });
});

describe('static tables', () => {
  it('lists the top views in order', () => {
    expect(TOP_VIEWS.map((spec) => [spec.page, spec.label, spec.title, spec.skip])).toEqual([
      ['inbox', 'inbox', 'Inbox', 'Skip to issues'],
      ['insights', 'insights', 'Insights', 'Skip to insights'],
      ['overview', 'overview', 'Overview', 'Skip to overview'],
      ['settings', 'settings', 'Settings', 'Skip to settings'],
    ]);
  });

  it('lists the settings sections in order', () => {
    expect(SETTINGS_SECTIONS.map((spec) => [spec.section, spec.label, spec.title, spec.group])).toEqual([
      ['general', 'general', 'General', 'app'],
      ['install', 'install & domains', 'Install & domains', 'app'],
      ['widget', 'widget', 'Widget', 'app'],
      ['ai', 'ai analysis', 'AI analysis', 'app'],
      ['alerts', 'alerts', 'Alerts', 'app'],
      ['data', 'data', 'Data', 'app'],
      ['agent', 'agent access', 'Agent access', 'account'],
      ['integrations', 'integrations', 'Integrations', 'account'],
      ['team', 'team', 'Team', 'account'],
      ['billing', 'billing & usage', 'Billing & usage', 'account'],
      ['security', 'account & security', 'Account & security', 'you'],
    ]);
    expect(SECTION_GROUP_LABELS).toEqual({ app: 'this app', account: 'account', you: 'you' });
  });

  it('keeps keywords single lowercase words and tokens on agent access only', () => {
    const all = [...TOP_VIEWS, ...SETTINGS_SECTIONS];
    for (const spec of all) for (const keyword of spec.keywords) expect(keyword).toMatch(/^[a-z]+$/);
    const withTokens = SETTINGS_SECTIONS.filter((spec) => spec.keywords.includes('tokens')).map((spec) => spec.section);
    expect(withTokens).toEqual(['agent']);
    expect(TOP_VIEWS.some((spec) => spec.keywords.includes('tokens'))).toBe(false);
  });
});

describe('screenKeyOf', () => {
  it('maps the three top pages to their own key', () => {
    for (const narrow of [false, true]) {
      expect(screenKeyOf(loc('?view=inbox'), { narrow })).toBe('inbox');
      expect(screenKeyOf(loc('?view=insights'), { narrow })).toBe('insights');
      expect(screenKeyOf(loc('?view=overview'), { narrow })).toBe('overview');
    }
  });

  it('maps the settings root to general on desktop and to nothing on a phone', () => {
    expect(screenKeyOf(loc('?view=settings'), { narrow: false })).toBe('settings:general');
    expect(screenKeyOf(loc('?view=settings'), { narrow: true })).toBeNull();
  });

  it('maps every settings section to its own key, on desktop and on a phone', () => {
    expect(allSections).toHaveLength(11);
    for (const narrow of [false, true]) {
      for (const section of allSections) expect(screenKeyOf(loc(`?view=settings&section=${section}`), { narrow })).toBe(`settings:${section}`);
    }
  });

  it('maps the routing section and tab to the integrations screen', () => {
    for (const narrow of [false, true]) {
      expect(screenKeyOf(loc('?view=settings&section=routing'), { narrow })).toBe('settings:integrations');
      expect(screenKeyOf(loc('?view=settings&tab=routing'), { narrow })).toBe('settings:integrations');
    }
  });

  it('maps the setup page to its own key on desktop and on a phone', () => {
    for (const narrow of [false, true]) {
      expect(screenKeyOf(loc('?view=setup'), { narrow })).toBe('setup');
      expect(screenKeyOf(loc('?view=setup&project=p1&id=r1'), { narrow })).toBe('setup');
    }
  });

  it('maps the standalone pages and the not-found page to nothing', () => {
    for (const narrow of [false, true]) {
      expect(screenKeyOf(loc('?view=referrals'), { narrow })).toBeNull();
      expect(screenKeyOf(loc('?view=beta'), { narrow })).toBeNull();
      expect(screenKeyOf(loc('?view=invite'), { narrow })).toBeNull();
      expect(screenKeyOf(loc('?view=nowhere'), { narrow })).toBeNull();
    }
  });

  it('follows the legacy view names and ignores the item id', () => {
    expect(screenKeyOf(loc('?view=workspace'), { narrow: false })).toBe('settings:agent');
    expect(screenKeyOf(loc('?view=usage'), { narrow: true })).toBe('settings:billing');
    expect(screenKeyOf(loc('?view=integrations'), { narrow: false })).toBe('settings:integrations');
    expect(screenKeyOf(loc('?view=insights&id=r1'), { narrow: false })).toBe('insights');
    expect(screenKeyOf(loc('?'), { narrow: false })).toBe('inbox');
  });
});

describe('inboxHrefOf', () => {
  const current = url('?ui=console&view=insights&project=p1&id=r1&section=billing&tab=routing&q=old&status=all&severity=low&category=bug&url=%2Fx&from=2026-01-01&to=2026-02-01&display=reports&sort=created&order=asc&page=3&perPage=50&fix=shipped&processing=1');
  const paramsOf = (href: string): URLSearchParams => new URL(href).searchParams;

  it('keeps exactly the given filters, drops the item, the section and the tab, and keeps unknown parameters', () => {
    const next = paramsOf(inboxHrefOf(current, { severity: 'critical' }, 'p2'));
    expect(Object.fromEntries(next.entries())).toEqual({ ui: 'console', view: 'inbox', project: 'p2', severity: 'critical', processing: '1' });
  });

  it('writes every given parameter and skips empty values', () => {
    const next = paramsOf(inboxHrefOf(url('?ui=console'), { q: 'crash', status: 'all', display: 'reports', sort: 'reports', order: 'desc', page: '2', perPage: '50', fix: 'proposed', severity: '', category: '' }, 'p1'));
    expect(Object.fromEntries(next.entries())).toEqual({ ui: 'console', view: 'inbox', project: 'p1', q: 'crash', status: 'all', display: 'reports', sort: 'reports', order: 'desc', page: '2', perPage: '50', fix: 'proposed' });
  });

  it('removes the app when none is given and keeps the origin and path', () => {
    const next = inboxHrefOf(current, {}, null);
    expect(next.startsWith(base)).toBe(true);
    expect(paramsOf(next).has('project')).toBe(false);
    expect(paramsOf(next).get('view')).toBe('inbox');
  });
});
