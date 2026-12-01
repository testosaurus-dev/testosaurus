// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { ConnectApiError } from './connect-api';
import type { ConnectPendingLookup, ConnectProjectOption } from './connect-api';
import {
  addHost,
  ageText,
  appMode,
  appSubLabel,
  approveBody,
  approveFailure,
  caretAfter,
  denyFailure,
  formatCodeInput,
  hostSubLabel,
  initialChoice,
  initialHosts,
  initialName,
  isLocalHost,
  limitSentence,
  locationsDiffer,
  lookupFailure,
  mismatchLead,
  originParts,
  placeLabel,
  planSentence,
  preselectedProjects,
  regionName,
  requestedHostsAllowedBy,
  submitState,
  validateCodeInput
} from './console-connect-logic';
import type { HostEntry } from './console-connect-logic';

vi.hoisted(() => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
});

const NOW = Date.parse('2026-10-20T12:00:00.000Z');
const region = (code: string): string => new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;

function pending(over: Partial<ConnectPendingLookup> = {}): ConnectPendingLookup {
  return {
    status: 'pending',
    code: 'BCDF-GHJK',
    client: 'claude-code',
    deviceName: 'dev-laptop',
    app: { name: 'my-app', framework: 'next-app', domains: ['localhost', 'app.example.com'] },
    createdAt: new Date(NOW - 2 * 60_000).toISOString(),
    expiresAt: new Date(NOW + 13 * 60_000).toISOString(),
    requester: { country: 'RO', city: 'Bucharest' },
    viewer: { country: 'RO', city: 'Bucharest' },
    plan: { label: 'Free', projectLimit: 1, projectCount: 0 },
    projects: [],
    canCreate: true,
    suggested: { create: 'my-app' },
    ...over
  };
}

const SHOP: ConnectProjectOption = { id: 'p-shop', name: 'shop', domains: ['shop.example.com'], match: null };

function project(id: string, name: string, domains: string[]): ConnectProjectOption {
  return { id, name, domains, match: null };
}

function hosts(...names: string[]): HostEntry[] {
  return names.map((host) => ({ host, checked: true, origin: 'requested' as const }));
}

function error(status: number, code: string, body: Record<string, unknown> = {}): ConnectApiError {
  return new ConnectApiError(status, code, body);
}

describe('loopback hosts', () => {
  it.each(['localhost', '127.0.0.1', '127.1.2.3', '0.0.0.0', '::1', '[::1]', 'app.localhost'])('treats %s as local', (host) => {
    expect(isLocalHost(host)).toBe(true);
  });

  it.each(['app.example.com', '128.0.0.1', 'localhost.example.com', '10.0.0.1'])('does not treat %s as local', (host) => {
    expect(isLocalHost(host)).toBe(false);
  });

  it('never lets a loopback host count as already allowed', () => {
    const web = project('p-web', 'web', ['localhost', '127.0.0.1', 'x.localhost', 'app.example.com']);
    const lookup = pending({ app: { name: 'my-app', framework: null, domains: ['localhost', '127.0.0.1', 'x.localhost', 'app.example.com'] } });
    expect(requestedHostsAllowedBy(web, lookup)).toEqual(['app.example.com']);
  });
});

describe('preselect', () => {
  it('chooses create for a request no app matches', () => {
    expect(initialChoice(pending())).toBe('create');
  });

  it('preselects the one app that already allows a requested non-local host', () => {
    const shop = project('p-shop', 'shop', ['shop.example.com', 'app.example.com']);
    const lookup = pending({ plan: { label: 'Pro', projectLimit: 10, projectCount: 1 }, projects: [shop] });
    expect(initialChoice(lookup)).toBe('p-shop');
    expect(appSubLabel(shop, lookup)).toBe('already allows app.example.com');
  });

  it('lists only the non-local requested hosts in the sub-label', () => {
    const web = project('p-web', 'web', ['localhost', 'app.example.com']);
    const lookup = pending({ plan: { label: 'Pro', projectLimit: 10, projectCount: 2 }, projects: [SHOP, web] });
    expect(initialChoice(lookup)).toBe('p-web');
    expect(appSubLabel(web, lookup)).toBe('already allows app.example.com');
    expect(appSubLabel(SHOP, lookup)).toBeNull();
  });

  it('keeps create for a localhost-only request even when an app allows localhost', () => {
    const web = project('p-web', 'web', ['localhost', '127.0.0.1', 'x.localhost']);
    const lookup = pending({ app: { name: 'my-app', framework: null, domains: ['localhost'] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 1 }, projects: [web] });
    expect(initialChoice(lookup)).toBe('create');
    expect(appSubLabel(web, lookup)).toBeNull();
  });

  it.each(['127.0.0.1', '127.1.2.3', '0.0.0.0', '::1', '[::1]', 'app.localhost', 'localhost'])('never matches an app on the local host %s', (host) => {
    const web = project('p-web', 'web', [host]);
    const lookup = pending({ app: { name: 'my-app', framework: null, domains: [host] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 1 }, projects: [web] });
    expect(initialChoice(lookup)).toBe('create');
  });

  it('falls back to the one app with exactly the requested name when no host matches', () => {
    const same = project('p-same', 'My-App', ['localhost']);
    const lookup = pending({ app: { name: 'my-app', framework: null, domains: ['localhost'] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 2 }, projects: [SHOP, same] });
    expect(preselectedProjects(lookup)).toEqual([same]);
    expect(initialChoice(lookup)).toBe('p-same');
    expect(appSubLabel(same, lookup)).toBe('same name as the app that asked');
  });

  it('preselects nothing when two apps share the requested name', () => {
    const lookup = pending({ app: { name: 'my-app', framework: null, domains: ['localhost'] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 2 }, projects: [project('p1', 'my-app', []), project('p2', 'my-app', [])] });
    expect(initialChoice(lookup)).toBe('');
  });

  it('preselects nothing when several apps allow the requested host', () => {
    const lookup = pending({
      app: { name: 'my-app', framework: null, domains: ['app.example.com'] },
      plan: { label: 'Pro', projectLimit: 10, projectCount: 2 },
      projects: [project('p1', 'one', ['app.example.com']), project('p2', 'two', ['app.example.com', 'x.example.com'])]
    });
    expect(initialChoice(lookup)).toBe('');
  });

  it('keeps create when the only candidate matches by name through the server but not by host or exact name', () => {
    const lookup = pending({ plan: { label: 'Pro', projectLimit: 10, projectCount: 1 }, projects: [{ ...SHOP, match: 'name' }] });
    expect(initialChoice(lookup)).toBe('create');
  });

  it('forces the one app for a Free plan that has reached its single app', () => {
    const lookup = pending({ plan: { label: 'Free', projectLimit: 1, projectCount: 1 }, projects: [SHOP], canCreate: false });
    expect(appMode(lookup)).toBe('single');
    expect(initialChoice(lookup)).toBe('p-shop');
  });

  it('asks to choose when a paid plan is at its limit', () => {
    const lookup = pending({ plan: { label: 'Pro', projectLimit: 10, projectCount: 10 }, projects: [SHOP, project('p2', 'blog', [])], canCreate: false });
    expect(appMode(lookup)).toBe('choose');
    expect(initialChoice(lookup)).toBe('');
    expect(limitSentence(lookup)).toBe("You've reached your plan's limit of 10 apps, so choose one of them.");
  });

  it('blocks when the limit is reached and nothing can be offered', () => {
    const lookup = pending({ plan: { label: 'Free', projectLimit: 1, projectCount: 1 }, projects: [], canCreate: false });
    expect(appMode(lookup)).toBe('blocked');
  });

  it('names the plan sentence with the plan label, the agent and the app', () => {
    const lookup = pending({ plan: { label: 'Free', projectLimit: 1, projectCount: 1 }, projects: [SHOP], canCreate: false });
    expect(planSentence(lookup, 'Claude Code', 'shop')).toBe('Your Free plan includes one app, so Claude Code will use “shop” and add the addresses below to it.');
  });

  it('suggests the create name from the lookup, else the reported app name, else nothing', () => {
    expect(initialName(pending())).toBe('my-app');
    expect(initialName(pending({ suggested: null }))).toBe('my-app');
    expect(initialName(pending({ suggested: null, app: { name: null, framework: null, domains: [] } }))).toBe('');
    expect(initialName(pending({ suggested: { projectId: 'p1' } }))).toBe('my-app');
  });

  it('ticks every requested host', () => {
    expect(initialHosts(pending())).toEqual([
      { host: 'localhost', checked: true, origin: 'requested' },
      { host: 'app.example.com', checked: true, origin: 'requested' }
    ]);
  });
});

describe('places and ages', () => {
  it('says near city and country, the country alone, nothing, or the Tor network', () => {
    expect(placeLabel({ country: 'DE', city: 'Berlin' })).toBe(`near Berlin, ${region('DE')}`);
    expect(placeLabel({ country: 'DE', city: null })).toBe(region('DE'));
    expect(placeLabel({ country: null, city: 'Berlin' })).toBe('near Berlin');
    expect(placeLabel({ country: null, city: null })).toBeNull();
    expect(placeLabel({ country: 'T1', city: null })).toBe('the Tor network');
    expect(regionName('T1')).toBe('the Tor network');
  });

  it('detects a location mismatch only when both countries are known and differ', () => {
    expect(locationsDiffer(pending({ requester: { country: 'DE', city: null } }))).toBe(true);
    expect(locationsDiffer(pending())).toBe(false);
    expect(locationsDiffer(pending({ requester: { country: null, city: null } }))).toBe(false);
    expect(locationsDiffer(pending({ viewer: { country: null, city: null } }))).toBe(false);
  });

  it('writes the mismatch lead with region names and the Tor network', () => {
    const lookup = pending({ requester: { country: 'DE', city: 'Berlin' } });
    expect(mismatchLead(lookup)).toBe(`This request came from ${region('DE')}, but you are in ${region('RO')}. That can be normal if your agent runs on a remote or cloud machine.`);
    expect(mismatchLead(pending({ requester: { country: 'T1', city: null } }))).toContain(`from the Tor network, but you are in ${region('RO')}`);
    expect(mismatchLead(pending())).toBe('This request seems to come from a different place than your browser. That can be normal if your agent runs on a remote or cloud machine.');
  });

  it('writes just now under a minute and minutes after', () => {
    expect(ageText(new Date(NOW - 5_000).toISOString(), NOW)).toBe('just now');
    expect(ageText(new Date(NOW + 5_000).toISOString(), NOW)).toBe('just now');
    expect(ageText(new Date(NOW - 60_000).toISOString(), NOW)).toBe('1 min ago');
    expect(ageText(new Date(NOW - 12 * 60_000).toISOString(), NOW)).toBe('12 min ago');
    expect(ageText('not a date', NOW)).toBe('just now');
  });

  it('writes the origin parts and leaves out what the server did not send', () => {
    const texts = (lookup: ReturnType<typeof pending>): string[] => originParts(lookup, NOW).map((part) => part.text);
    expect(texts(pending())).toEqual(['from dev-laptop', `near Bucharest, ${region('RO')}`, '2 min ago']);
    expect(originParts(pending(), NOW).map((part) => [part.text, part.device])).toEqual([['from dev-laptop', true], [`near Bucharest, ${region('RO')}`, false], ['2 min ago', false]]);
    expect(texts(pending({ deviceName: null }))).toEqual([`near Bucharest, ${region('RO')}`, '2 min ago']);
    expect(texts(pending({ requester: { country: null, city: null } }))).toEqual(['from dev-laptop', '2 min ago']);
    expect(texts(pending({ deviceName: null, requester: { country: null, city: null }, createdAt: new Date(NOW - 1000).toISOString() }))).toEqual(['just now']);
  });
});

describe('address rules', () => {
  it('labels an address by whether the chosen app already allows it', () => {
    const entry = (host: string, origin: 'requested' | 'added' = 'requested'): HostEntry => ({ host, checked: true, origin });
    expect(hostSubLabel(entry('localhost'), ['localhost'], 'Claude Code')).toBe('already allowed · every port');
    expect(hostSubLabel(entry('app.example.com'), ['app.example.com'], 'Claude Code')).toBe('already allowed');
    expect(hostSubLabel(entry('app.example.com'), [], 'Claude Code')).toBe('new · requested by Claude Code');
    expect(hostSubLabel(entry('localhost'), ['other.example.com'], 'Claude Code')).toBe('new · requested by Claude Code');
    expect(hostSubLabel(entry('mine.example.com', 'added'), [], 'Claude Code')).toBe('new · added by you');
    expect(hostSubLabel(entry('mine.example.com', 'added'), ['mine.example.com'], 'Claude Code')).toBe('already allowed');
    expect(hostSubLabel(entry('shared.example'), null, 'Claude Code')).toBe('requested by Claude Code');
    expect(hostSubLabel(entry('mine.example.com', 'added'), null, 'Claude Code')).toBe('added by you');
  });

  it('adds a valid host normalised and ticked', () => {
    const result = addHost(hosts('localhost'), 'https://Shop.Example.com/checkout');
    expect(result).toEqual({ ok: true, entries: [{ host: 'localhost', checked: true, origin: 'requested' }, { host: 'shop.example.com', checked: true, origin: 'added' }] });
  });

  it.each(['*', '*.vercel.app', 'exa mple.com', 'ftp://example.com', ''])('rejects %j with the hosts-only message', (raw) => {
    expect(addHost(hosts('localhost'), raw)).toEqual({ ok: false, error: 'Hosts only, no port or path, no wildcards: app.example.com, localhost' });
  });

  it('ticks a listed address again instead of duplicating it', () => {
    const entries: HostEntry[] = [{ host: 'localhost', checked: false, origin: 'requested' }];
    expect(addHost(entries, 'LOCALHOST')).toEqual({ ok: true, entries: [{ host: 'localhost', checked: true, origin: 'requested' }] });
  });

  it('stops at ten addresses per request', () => {
    const full = hosts(...Array.from({ length: 10 }, (_, index) => `h${index}.example.com`));
    expect(addHost(full, 'one-more.example.com')).toEqual({ ok: false, error: 'You can add up to 10 addresses at once.' });
    expect(addHost(full, 'h3.example.com').ok).toBe(true);
  });
});

describe('submit state', () => {
  const base = { mode: 'choose' as const, choice: 'create', project: null, hosts: hosts('localhost', 'app.example.com'), needsConfirm: false, confirmed: false };

  it('allows a new app with ticked addresses', () => {
    expect(submitState(base)).toEqual({ blocked: false, hint: '' });
  });

  it('asks to choose one while no app is chosen', () => {
    expect(submitState({ ...base, choice: '' })).toEqual({ blocked: true, hint: 'Choose one to continue.' });
  });

  it('blocks with a reason while no address is ticked on a new app', () => {
    const none = base.hosts.map((entry) => ({ ...entry, checked: false }));
    expect(submitState({ ...base, hosts: none })).toEqual({ blocked: true, hint: "Choose at least one address, or the widget can't send reports." });
  });

  it('keeps Allow open when the chosen app already has addresses', () => {
    const none = base.hosts.map((entry) => ({ ...entry, checked: false }));
    expect(submitState({ ...base, choice: 'p-shop', project: SHOP, hosts: none })).toEqual({ blocked: false, hint: '' });
  });

  it('blocks when the merge would pass twenty addresses', () => {
    const full = Array.from({ length: 20 }, (_, index) => `full${index}.example.com`);
    const shop = project('p-shop', 'shop', full);
    expect(submitState({ ...base, choice: 'p-shop', project: shop }).hint).toBe('“shop” already has 20 allowed addresses, the maximum. Remove one in app settings → install & domains, then allow again.');
    const some = project('p-some', 'some', full.slice(0, 19));
    expect(submitState({ ...base, choice: 'p-some', project: some }).hint).toBe('An app can list at most 20 allowed addresses. Untick some, or remove one in app settings → install & domains, then allow again.');
    const none = base.hosts.map((entry) => ({ ...entry, checked: false }));
    expect(submitState({ ...base, choice: 'p-shop', project: shop, hosts: none }).blocked).toBe(false);
  });

  it('asks for the location tick and says what to tick', () => {
    const state = { ...base, needsConfirm: true };
    expect(submitState(state)).toEqual({ blocked: true, hint: 'Tick “I started this request myself” to continue.' });
    expect(submitState({ ...state, confirmed: true })).toEqual({ blocked: false, hint: '' });
  });

  it('blocks without a hint when the plan limit is reached and nothing is offered', () => {
    expect(submitState({ ...base, mode: 'blocked', choice: '' })).toEqual({ blocked: true, hint: '' });
  });
});

describe('allow body', () => {
  const fields = { code: 'BCDF-GHJK', choice: 'p-shop', name: 'x', hosts: hosts('localhost', 'app.example.com'), needsConfirm: false, confirmed: true, userId: 'u1' };

  it('sends an existing app by id with the ticked addresses and the account the page showed', () => {
    expect(approveBody({ ...fields, hosts: [{ host: 'localhost', checked: false, origin: 'requested' }, { host: 'app.example.com', checked: true, origin: 'requested' }] })).toEqual({
      code: 'BCDF-GHJK',
      project: { id: 'p-shop' },
      domains: ['app.example.com'],
      confirmed_location: false,
      user_id: 'u1'
    });
  });

  it('creates a new app with the trimmed name, or My app when empty', () => {
    expect(approveBody({ ...fields, choice: 'create', name: '  Shop front  ' }).project).toEqual({ create: { name: 'Shop front' } });
    expect(approveBody({ ...fields, choice: 'create', name: '   ' }).project).toEqual({ create: { name: 'My app' } });
  });

  it('confirms the location only when the card asked for it and the box is ticked', () => {
    expect(approveBody({ ...fields, needsConfirm: true, confirmed: true }).confirmed_location).toBe(true);
    expect(approveBody({ ...fields, needsConfirm: true, confirmed: false }).confirmed_location).toBe(false);
    expect(approveBody({ ...fields, needsConfirm: false, confirmed: true }).confirmed_location).toBe(false);
  });
});

describe('failures', () => {
  it.each([
    [error(403, 'owner_required'), { kind: 'member' }],
    [error(409, 'account_changed'), { kind: 'restart' }],
    [error(409, 'not_pending'), { kind: 'reload', notice: null }],
    [error(403, 'project_limit'), { kind: 'reload', notice: "Your plan's app limit was reached. Choose an existing app." }],
    [error(409, 'project_changed'), { kind: 'reload', notice: "That app's allowed addresses changed while you were deciding. Check them and allow again." }],
    [error(404, 'project_not_found'), { kind: 'reload', notice: 'That app is no longer available. Choose another.' }],
    [error(422, 'project_archived'), { kind: 'reload', notice: 'That app is no longer available. Choose another.' }],
    [error(409, 'confirm_location'), { kind: 'confirm-location' }],
    [error(422, 'invalid_domain', { domain: 'bad host' }), { kind: 'alert', text: '“bad host” is not a valid host. Hosts only, no port or path, no wildcards.' }],
    [error(422, 'too_many_domains'), { kind: 'alert', text: 'An app can list at most 20 allowed addresses. Untick some, or remove one in app settings → install & domains, then allow again.' }],
    [error(422, 'domains_required'), { kind: 'alert', text: "Choose at least one address, or the widget can't send reports." }],
    [error(429, 'rate_limited'), { kind: 'alert', text: 'Too many attempts. Try again in a minute.' }],
    [error(500, 'server_error'), { kind: 'alert', text: "Couldn't allow the request. Try again." }],
    [new TypeError('network'), { kind: 'alert', text: "Couldn't allow the request. Try again." }]
  ])('maps the allow failure %#', (input, expected) => {
    expect(approveFailure(input)).toEqual(expected);
  });

  it.each([
    [error(403, 'owner_required'), { kind: 'member' }],
    [error(409, 'account_changed'), { kind: 'restart' }],
    [error(409, 'not_pending'), { kind: 'reload', notice: null }],
    [error(429, 'rate_limited'), { kind: 'alert', text: 'Too many attempts. Try again in a minute.' }],
    [error(500, 'server_error'), { kind: 'alert', text: "Couldn't deny the request. Try again." }]
  ])('maps the deny failure %#', (input, expected) => {
    expect(denyFailure(input)).toEqual(expected);
  });

  it.each([
    [error(404, 'not_found'), { kind: 'field', text: 'No request has that code. Check your terminal; if your agent showed a new code, enter that one.' }],
    [error(400, 'invalid_code'), { kind: 'field', text: 'No request has that code. Check your terminal; if your agent showed a new code, enter that one.' }],
    [error(403, 'owner_required'), { kind: 'member' }],
    [error(429, 'rate_limited'), { kind: 'alert', text: 'Too many attempts. Try again in a minute.' }],
    [error(500, 'server_error'), { kind: 'failed' }],
    [new TypeError('network'), { kind: 'failed' }]
  ])('maps the lookup failure %#', (input, expected) => {
    expect(lookupFailure(input)).toEqual(expected);
  });
});

describe('code typing', () => {
  it('uppercases, drops everything but letters and puts the hyphen after four', () => {
    expect(formatCodeInput('b')).toBe('B');
    expect(formatCodeInput('bcd')).toBe('BCD');
    expect(formatCodeInput('bcdf')).toBe('BCDF-');
    expect(formatCodeInput('bcdfg')).toBe('BCDF-G');
    expect(formatCodeInput('bcdf ghjk')).toBe('BCDF-GHJK');
    expect(formatCodeInput('bcdf-ghjk')).toBe('BCDF-GHJK');
    expect(formatCodeInput('BCDF–GHJK')).toBe('BCDF-GHJK');
    expect(formatCodeInput('bcdfghjkmnp')).toBe('BCDF-GHJK');
    expect(formatCodeInput('b1c2d')).toBe('BCD');
  });

  it('lets a backspace remove the hyphen and the fourth letter', () => {
    expect(formatCodeInput('BCDF', true)).toBe('BCDF');
    expect(formatCodeInput('BCDF-G', true)).toBe('BCDF-G');
  });

  it('keeps the caret after the same letter', () => {
    expect(caretAfter('BCDF-GHJK', 2)).toBe(2);
    expect(caretAfter('BCDF-GHJK', 4)).toBe(5);
    expect(caretAfter('BCDF-GHJK', 6)).toBe(7);
    expect(caretAfter('BCDF', 4)).toBe(4);
  });

  it('checks the code locally with the classic text', () => {
    expect(validateCodeInput('')).toBe("That doesn't look like a code. It has 8 letters, like BCDF-GHJK.");
    expect(validateCodeInput('BCDF-GH')).toBe("That doesn't look like a code. It has 8 letters, like BCDF-GHJK.");
    expect(validateCodeInput('AAAA-AAAA')).toBe("That doesn't look like a code. It has 8 letters, like BCDF-GHJK.");
    expect(validateCodeInput('bcdf ghjk')).toBeNull();
    expect(validateCodeInput('BCDF-GHJK')).toBeNull();
  });
});
