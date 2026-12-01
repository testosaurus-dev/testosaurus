// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { PROJECT, createFixture, settle } from './console-test-kit';
import type { Fixture, FixtureReply, FixtureRequest } from './console-test-kit';

const SEARCH = '?ui=console&view=settings&section=integrations&project=p1';
const GITHUB = { maskedToken: 'gho_••••abcd', scopes: ['repo'] };
const LINEAR = { maskedToken: 'lin_••••wxyz', teamId: 't1' };
const TEAMS = [{ id: 't1', name: 'Core' }, { id: 't2', name: 'Web' }];

let current: ScreenTest | null = null;

beforeAll(() => {
  document.body.innerHTML = '<div id="root"></div>';
});

afterEach(async () => {
  await current?.destroy();
  current = null;
});

interface Setup {
  github?: typeof GITHUB | null;
  linear?: typeof LINEAR | null;
  projects?: Array<Record<string, unknown>>;
  repos?: Record<string, { repo: string; labels: string[]; mergeCheck?: { repo: string; error: string; fixes: number; lastCheckedAt?: string | null } | null }>;
  teamsOf?: Record<string, string>;
  teams?: 'fail' | 'reconnect' | typeof TEAMS;
  member?: boolean;
  canonical?: Record<string, string>;
  integrationsStatus?: number;
  replies?: Record<string, FixtureReply | ((request: FixtureRequest) => FixtureReply)>;
  oauth?: { gh?: { connected: boolean; error?: string }; lin?: { connected: boolean; error?: string } };
}

async function mount(setup: Setup = {}): Promise<ScreenTest> {
  const fixture: Fixture = createFixture();
  fixture.projects = setup.projects ?? [{ ...PROJECT }];
  const repos = { ...setup.repos };
  const teamsOf = { ...setup.teamsOf };
  let github = setup.github === undefined ? null : setup.github;
  const linear = setup.linear === undefined ? null : setup.linear;
  fixture.route = (request) => {
    const key = `${request.method} ${request.url.pathname}`;
    const custom = setup.replies?.[key];
    if (custom) return typeof custom === 'function' ? custom(request) : custom;
    if (key === 'GET /api/integrations') return setup.integrationsStatus ? { status: setup.integrationsStatus, data: { error: 'down' } } : { status: 200, data: { configured: github ? 'github' : linear ? 'linear' : null, github, linear } };
    if (key === 'GET /api/integrations/linear/teams') return setup.teams === 'fail' ? { status: 502, data: { error: 'linear down' } } : setup.teams === 'reconnect' ? { status: 409, data: { error: 'Linear needs to be reconnected.', code: 'linear_reconnect' } } : { status: 200, data: { teams: setup.teams ?? TEAMS } };
    const project = /^\/api\/projects\/([^/]+)\/(github|linear)$/.exec(request.url.pathname);
    if (project && request.method === 'GET') {
      return project[2] === 'github'
        ? { status: 200, data: repos[project[1]] ?? { repo: '', labels: [] } }
        : { status: 200, data: { teamId: teamsOf[project[1]] ?? '' } };
    }
    if (project && request.method === 'PUT') {
      if (project[2] === 'github') {
        const sent = request.body as { repo: string; labels: string[] };
        repos[project[1]] = { repo: setup.canonical?.[sent.repo] ?? sent.repo, labels: sent.labels };
      }
      return { status: 200, data: { ok: true } };
    }
    if (project && request.method === 'DELETE') return { status: 200, data: { ok: true } };
    if (request.method === 'PUT' && request.url.pathname === '/api/integrations/linear/team') return { status: 200, data: { ok: true } };
    if (request.method === 'DELETE' && request.url.pathname === '/api/integrations/github') github = null;
    if (request.method === 'DELETE' && request.url.pathname.startsWith('/api/integrations/')) return { status: 200, data: { ok: true } };
    return undefined;
  };
  current = await mountScreenForTest(async () => {
    const screen = (await import('./console-settings-integrations')).integrationsScreen;
    const state = await import('./state');
    if (setup.oauth?.gh) state.setGhOAuthResult(setup.oauth.gh);
    if (setup.oauth?.lin) state.setLinOAuthResult(setup.oauth.lin);
    return screen;
  }, { search: SEARCH, fixture, member: setup.member });
  await settle();
  return current;
}

function buttonNamed(root: ParentNode, name: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((item) => item.textContent?.replace(/\s+/g, ' ').trim().startsWith(name));
  if (!found) throw new Error(`no button "${name}"`);
  return found;
}

function fill(root: ParentNode, id: string, value: string): HTMLInputElement {
  const input = root.querySelector<HTMLInputElement>(`#${id}`)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return input;
}

function requestsTo(test: ScreenTest, method: string, path: string): Array<{ body: unknown }> {
  return test.fixture.requests.filter((request) => request.method === method && request.url.split('?')[0] === path);
}

function lines(test: ScreenTest): string[] {
  return Array.from(test.root.querySelectorAll('.cxu-int-route-line')).map((node) => node.textContent ?? '');
}

function rowOf(test: ScreenTest, id: string): HTMLElement {
  return test.root.querySelector<HTMLElement>(`[data-app-id="${id}"]`)!;
}

describe('the integrations page, nothing connected', () => {
  it('shows the intro, both trackers as not connected and the one primary', async () => {
    const test = await mount();
    const page = test.root.querySelector('.cxu-int')!;
    expect(page.classList.contains('cx-page')).toBe(true);
    expect(page.querySelector('h1')!.textContent).toContain('integrations');
    expect(page.querySelector('.ui-page-scope')!.textContent).toBe('account · all apps');
    expect(page.querySelector('.cxu-int-intro')!.textContent).toBe('Connect GitHub or Linear to turn issues into tickets. Choose where each app sends issues below.');
    const headings = Array.from(page.querySelectorAll('section.cxk-card > .cxk-card-head h2')).map((node) => node.textContent);
    expect(headings).toEqual(['GitHub', 'Linear', 'Send issues to']);
    const primaries = page.querySelectorAll('.ui-btn-primary');
    expect(primaries).toHaveLength(1);
    expect(primaries[0].textContent).toBe('connect GitHub');
    expect(primaries[0].tagName).toBe('A');
    expect(primaries[0].getAttribute('href')).toBe('/api/integrations/github/connect');
    expect(page.querySelector('#cxu-int-github')!.textContent).toContain('Testosaurus can create and label issues in the repository you pick.');
    expect(page.textContent).not.toContain('connected');
  });

  it('puts the fix connection under an advanced disclosure and lists the scopes in plain words', async () => {
    const test = await mount();
    const github = test.root.querySelector('#cxu-int-github')!;
    const disclosures = Array.from(github.querySelectorAll('details'));
    expect(disclosures).toHaveLength(2);
    expect(disclosures[0].querySelector('summary')!.textContent).toContain('connect GitHub with fix access');
    expect(disclosures[0].querySelector('.tag')!.textContent).toContain('advanced');
    expect(disclosures[0].textContent).toContain('Adds permission to open pull requests and install a fix workflow. Only needed for Testosaurus-run fixes.');
    const coding = disclosures[0].querySelector('a')!;
    expect(coding.getAttribute('href')).toBe('/api/integrations/github/connect?coding=1');
    expect(coding.classList.contains('ui-btn-primary')).toBe(false);
    expect(disclosures[1].querySelector('summary')!.textContent).toContain('what does this allow?');
    const scopes = Array.from(disclosures[1].querySelectorAll('.cxu-int-scope code')).map((node) => node.textContent);
    expect(scopes).toEqual(['repo', 'workflow']);
    expect(disclosures[1].textContent).toContain('GitHub grants this permission on every repository your account can reach');
  });

  it('offers Linear as a secondary connect with its hint', async () => {
    const test = await mount();
    const linear = test.root.querySelector('#cxu-int-linear')!;
    const connect = linear.querySelector('a')!;
    expect(connect.textContent).toBe('connect Linear');
    expect(connect.getAttribute('href')).toBe('/api/integrations/linear/connect');
    expect(connect.classList.contains('ui-btn-primary')).toBe(false);
    expect(linear.textContent).toContain('Testosaurus can create issues in the team you pick.');
  });

  it('reads each app as not set and sends the person up to connect first', async () => {
    const test = await mount();
    expect(lines(test)).toEqual(['Demo → not set']);
    expect(rowOf(test, 'p1').textContent).toContain('Connect GitHub or Linear above first.');
    expect(rowOf(test, 'p1').querySelector('details')).toBeNull();
  });

  it('says there is nothing to route yet when the account has no app', async () => {
    const test = await mount({ projects: [] });
    expect(test.root.querySelector('#cxu-int-routes')!.textContent).toContain('Create an app to choose where its issues go.');
  });

  it('never shows a token, project wording or a raw server message', async () => {
    const test = await mount({ github: GITHUB, linear: LINEAR });
    const text = test.root.querySelector('.cxu-int')!.textContent ?? '';
    expect(text).not.toContain('gho_');
    expect(text).not.toContain('lin_');
    expect(text).not.toMatch(/project/i);
    expect(text).not.toContain('Connections');
  });
});

describe('the integrations page, connected', () => {
  it('shows GitHub as connected in muted text with the granted scopes, no primary and a reconnect for fix access', async () => {
    const test = await mount({ github: GITHUB });
    const github = test.root.querySelector('#cxu-int-github')!;
    const line = github.querySelector('.cxu-int-connected')!;
    expect(line.textContent).toBe('✓ GitHub · connected');
    expect(test.root.querySelectorAll('.cxu-int .ui-btn-primary')).toHaveLength(0);
    expect(github.textContent).toContain('Granted permissions: repo.');
    const reconnect = github.querySelector('a')!;
    expect(reconnect.textContent).toBe('reconnect with fix access');
    expect(reconnect.getAttribute('href')).toBe('/api/integrations/github/connect?coding=1');
    expect(github.querySelector('a[href="/api/integrations/github/connect"]')).toBeNull();
    expect(buttonNamed(github, 'disconnect').classList.contains('ui-btn-danger')).toBe(true);
  });

  it('tells the founder an organization owner may need to approve Testosaurus', async () => {
    const line = 'If the repository belongs to a GitHub organization, an organization owner may need to approve the Testosaurus OAuth app before Testosaurus can see it.';
    for (const setup of [{}, { github: GITHUB }]) {
      const test = await mount(setup);
      const hints = Array.from(test.root.querySelectorAll('#cxu-int-github .cxu-int-hint')).filter((node) => node.textContent === line);
      expect(hints).toHaveLength(1);
      await test.destroy();
      current = null;
    }
  });

  it('offers no reconnect once the workflow permission is granted', async () => {
    const test = await mount({ github: { maskedToken: 'x', scopes: ['repo', 'workflow'] } });
    const github = test.root.querySelector('#cxu-int-github')!;
    expect(github.querySelector('a')).toBeNull();
    expect(github.textContent).toContain('Granted permissions: repo, workflow. Testosaurus can add the fix workflow.');
  });

  it('says when the granted permissions were not recorded', async () => {
    const test = await mount({ github: { maskedToken: 'x', scopes: [] } });
    expect(test.root.querySelector('#cxu-int-github')!.textContent).toContain('Granted permissions were not recorded for this connection. Reconnect to refresh them.');
  });

  it('disconnects GitHub only after the confirm modal and reloads', async () => {
    const test = await mount({ github: GITHUB });
    const open = buttonNamed(test.root.querySelector('#cxu-int-github')!, 'disconnect');
    open.click();
    await settle();
    const dialog = test.root.querySelector('.mdl-overlay')!;
    expect(dialog.querySelector('.mdl-eyebrow')!.textContent).toBe('disconnect');
    expect(dialog.querySelector('.mdl-title')!.textContent).toBe('Disconnect GitHub?');
    expect(dialog.textContent).toContain('Apps stop sending issues to GitHub until you connect again.');
    expect(requestsTo(test, 'DELETE', '/api/integrations/github')).toHaveLength(0);
    dialog.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
    expect(requestsTo(test, 'DELETE', '/api/integrations/github')).toHaveLength(0);
    open.click();
    await settle();
    const confirm = test.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!;
    expect(confirm.textContent).toBe('disconnect');
    const loads = requestsTo(test, 'GET', '/api/integrations').length;
    confirm.click();
    await settle();
    expect(requestsTo(test, 'DELETE', '/api/integrations/github')).toHaveLength(1);
    expect(test.calls.toasts.map((toast) => [toast.message, toast.tone])).toEqual([['GitHub disconnected', 'done']]);
    expect(requestsTo(test, 'GET', '/api/integrations').length).toBe(loads + 1);
    expect(test.root.querySelector('.mdl-overlay')).toBeNull();
    expect(test.root.activeElement?.id).toBe('cxu-int-github-connect');
  });

  it('does not reload after a disconnect when the screen is already gone', async () => {
    let test: ScreenTest | null = null;
    test = await mount({
      github: GITHUB,
      replies: {
        'DELETE /api/integrations/github': () => {
          void test?.destroy();
          return { status: 200, data: { ok: true } };
        }
      }
    });
    buttonNamed(test.root.querySelector('#cxu-int-github')!, 'disconnect').click();
    await settle();
    const loads = requestsTo(test, 'GET', '/api/integrations').length;
    test.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(requestsTo(test, 'DELETE', '/api/integrations/github')).toHaveLength(1);
    expect(requestsTo(test, 'GET', '/api/integrations').length).toBe(loads);
  });

  it('shows the failure inside the modal in plain words when the disconnect fails', async () => {
    const test = await mount({ github: GITHUB, replies: { 'DELETE /api/integrations/github': { status: 500, data: { error: 'x' } } } });
    buttonNamed(test.root.querySelector('#cxu-int-github')!, 'disconnect').click();
    await settle();
    test.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(test.root.querySelector('.mdl-error')!.textContent).toBe('Something went wrong on our side. Try again in a minute.');
    expect(test.root.querySelector('.mdl-overlay')).not.toBeNull();
  });

  it('shows Linear as connected with the account team select and saves the team', async () => {
    const test = await mount({ linear: LINEAR });
    const linear = test.root.querySelector('#cxu-int-linear')!;
    expect(linear.querySelector('.cxu-int-connected')!.textContent).toBe('✓ Linear · connected');
    const select = linear.querySelector<HTMLSelectElement>('#cxu-int-linear-team')!;
    expect(linear.querySelector('label[for="cxu-int-linear-team"]')!.textContent).toBe('default team');
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['Choose a team', 'Core', 'Web']);
    expect(select.value).toBe('t1');
    select.value = 't2';
    buttonNamed(linear, 'save').click();
    await settle();
    expect(requestsTo(test, 'PUT', '/api/integrations/linear/team')[0].body).toEqual({ teamId: 't2' });
    expect(linear.querySelector('.form-status')!.textContent).toBe('✓ saved');
  });

  it('refuses to save an empty team', async () => {
    const test = await mount({ linear: LINEAR });
    const linear = test.root.querySelector('#cxu-int-linear')!;
    linear.querySelector<HTMLSelectElement>('#cxu-int-linear-team')!.value = '';
    buttonNamed(linear, 'save').click();
    await settle();
    expect(requestsTo(test, 'PUT', '/api/integrations/linear/team')).toHaveLength(0);
    expect(linear.querySelector('.form-alert')!.textContent).toBe('Choose a team.');
  });

  it('says the teams did not load instead of showing an empty select', async () => {
    const test = await mount({ linear: LINEAR, teams: 'fail' });
    const linear = test.root.querySelector('#cxu-int-linear')!;
    expect(linear.querySelector('select')).toBeNull();
    expect(linear.textContent).toContain("Couldn't load your Linear teams.");
    expect(buttonNamed(linear, 'disconnect')).toBeTruthy();
  });

  it('offers reconnect Linear when the authorization is dead and keeps disconnect', async () => {
    const test = await mount({ linear: LINEAR, teams: 'reconnect' });
    const linear = test.root.querySelector('#cxu-int-linear')!;
    expect(linear.querySelector('select')).toBeNull();
    expect(linear.textContent).toContain("Linear needs to be reconnected. Your default team and each app's team stay as they are.");
    expect(linear.textContent).not.toContain("Couldn't load your Linear teams.");
    const reconnect = linear.querySelector<HTMLAnchorElement>('#cxu-int-linear-reconnect')!;
    expect(reconnect.textContent).toBe('reconnect Linear');
    expect(reconnect.getAttribute('href')).toBe('/api/integrations/linear/connect');
    expect(reconnect.classList.contains('ui-btn-primary')).toBe(true);
    const actions = Array.from(linear.querySelectorAll('.cxu-int-actions a, .cxu-int-actions button')).map((node) => node.textContent);
    expect(actions).toEqual(['reconnect Linear', 'disconnect']);
  });

  it('keeps the teams error for any other failure', async () => {
    const test = await mount({ linear: LINEAR, teams: 'fail' });
    const linear = test.root.querySelector('#cxu-int-linear')!;
    expect(linear.textContent).toContain("Couldn't load your Linear teams.");
    expect(linear.querySelector('#cxu-int-linear-reconnect')).toBeNull();
    expect(rowOf(test, 'p1').textContent).not.toContain('Reconnect Linear above');
  });

  it('disconnects Linear after the confirm modal', async () => {
    const test = await mount({ linear: LINEAR });
    buttonNamed(test.root.querySelector('#cxu-int-linear')!, 'disconnect').click();
    await settle();
    expect(test.root.querySelector('.mdl-title')!.textContent).toBe('Disconnect Linear?');
    test.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle();
    expect(requestsTo(test, 'DELETE', '/api/integrations/linear')).toHaveLength(1);
    expect(test.calls.toasts[0].message).toBe('Linear disconnected');
  });
});

describe('the OAuth result', () => {
  it('toasts a connection once and does not show it again after a remount', async () => {
    const test = await mount({ github: GITHUB, oauth: { gh: { connected: true } } });
    expect(test.calls.toasts.map((toast) => [toast.message, toast.tone])).toEqual([['GitHub connected', 'done']]);
    await test.remount();
    await settle();
    expect(test.calls.toasts).toHaveLength(1);
  });

  it('toasts Linear too', async () => {
    const test = await mount({ linear: LINEAR, oauth: { lin: { connected: true } } });
    expect(test.calls.toasts.map((toast) => toast.message)).toEqual(['Linear connected']);
  });

  it('shows a failure as a notice in plain words, never the raw error', async () => {
    const test = await mount({ oauth: { gh: { connected: false, error: 'redirect_uri_mismatch: the redirect_uri is not associated with this application' } } });
    const notices = Array.from(test.root.querySelectorAll('.cxu-int > .ui-notice'));
    expect(notices.map((node) => node.textContent)).toEqual(["GitHub couldn't finish connecting. Try again."]);
    expect(test.calls.toasts).toHaveLength(0);
  });

  it('explains a denied authorization', async () => {
    const test = await mount({ oauth: { lin: { connected: false, error: 'access_denied' } } });
    expect(test.root.querySelector('.cxu-int > .ui-notice')!.textContent).toBe('Linear access was denied, so nothing was connected.');
  });
});

describe('send issues to', () => {
  const apps = [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Shop' }, { ...PROJECT, id: 'p3', name: 'Old', archived: true }];

  it('reads each app with its destination and puts archived apps last', async () => {
    const test = await mount({
      github: GITHUB,
      linear: LINEAR,
      projects: [apps[2], apps[0], apps[1]],
      repos: { p1: { repo: 'you/demo', labels: ['bug'] } },
      teamsOf: { p2: 't2', p3: 't1' }
    });
    expect(lines(test)).toEqual(['Demo → GitHub · you/demo', 'Shop → Linear · Web', 'Old → Linear · Core · archived']);
  });

  it('joins a GitHub and a Linear destination', async () => {
    const test = await mount({ github: GITHUB, linear: LINEAR, repos: { p1: { repo: 'you/demo', labels: [] } }, teamsOf: { p1: 't1' } });
    expect(lines(test)).toEqual(['Demo → GitHub · you/demo and Linear · Core']);
  });

  it('keeps an app that failed to load as not set', async () => {
    const test = await mount({ github: GITHUB, replies: { 'GET /api/projects/p1/github': { status: 500, data: { error: 'x' } } } });
    expect(lines(test)).toEqual(['Demo → not set']);
  });

  it('points each app row at the reconnect instead of the teams error', async () => {
    const test = await mount({ github: GITHUB, linear: LINEAR, teams: 'reconnect', projects: [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Shop' }] });
    for (const id of ['p1', 'p2']) {
      const row = rowOf(test, id);
      expect(row.textContent).toContain("Reconnect Linear above to edit this app's team.");
      expect(row.textContent).not.toContain("Couldn't load your Linear teams.");
      expect(row.querySelector(`#cxu-int-repo-${id}`)).not.toBeNull();
      expect(row.querySelector('select')).toBeNull();
    }
  });

  it("shows the app's saved Linear team as its destination while reconnect is needed", async () => {
    const test = await mount({ linear: LINEAR, teams: 'reconnect', teamsOf: { p1: 't2' } });
    expect(lines(test)).toEqual(['Demo → Linear · team chosen']);
  });

  const ORG_SENTENCE = 'If the repository belongs to a GitHub organization, an organization owner may need to approve the Testosaurus OAuth app.';

  it("shows a merge-check failure under the app's GitHub destination", async () => {
    const test = await mount({ github: GITHUB, repos: { p1: { repo: 'acme/app', labels: [], mergeCheck: { repo: 'acme/app', error: 'github 403', fixes: 2 } } } });
    const row = rowOf(test, 'p1');
    const shown = row.querySelector('.ui-notice')!;
    expect(shown.textContent).toBe(`Testosaurus can't check whether 2 fixes merged in acme/app: GitHub answered 403. ${ORG_SENTENCE}`);
    const children = Array.from(row.children);
    expect(children.indexOf(shown.closest('.cxu-int-route > *')!)).toBeGreaterThan(children.indexOf(row.querySelector('.cxu-int-route-line')!));
    expect(children.indexOf(shown.closest('.cxu-int-route > *')!)).toBeLessThan(children.indexOf(row.querySelector('details')!));
  });

  it('says 1 fix and points a 404 at the repository access', async () => {
    const test = await mount({ github: GITHUB, repos: { p1: { repo: 'acme/app', labels: [], mergeCheck: { repo: 'acme/app', error: 'github 404', fixes: 1 } } } });
    expect(rowOf(test, 'p1').querySelector('.ui-notice')!.textContent).toBe("Testosaurus can't check whether 1 fix merged in acme/app: GitHub answered 404. Check that the connected GitHub account can still open the repository.");
  });

  it('shows no merge-check notice without a failure or for a member', async () => {
    const quiet = await mount({ github: GITHUB, repos: { p1: { repo: 'acme/app', labels: [], mergeCheck: null } } });
    expect(rowOf(quiet, 'p1').querySelector('.ui-notice')).toBeNull();
    await quiet.destroy();
    current = null;
    const member = await mount({ github: GITHUB, member: true, repos: { p1: { repo: 'acme/app', labels: [], mergeCheck: { repo: 'acme/app', error: 'github 403', fixes: 2 } } } });
    expect(rowOf(member, 'p1').querySelector('.ui-notice')).toBeNull();
    expect(rowOf(member, 'p1').textContent).not.toContain("can't check whether");
  });

  it('gives the edit form a repository and a labels field and saves them', async () => {
    const test = await mount({ github: GITHUB, repos: { p1: { repo: 'you/old', labels: ['bug', 'triage'] } } });
    const row = rowOf(test, 'p1');
    expect(row.querySelector('details > summary')!.textContent).toContain('edit');
    expect(row.querySelector('label[for="cxu-int-repo-p1"]')!.textContent).toBe('repository');
    expect(row.querySelector('label[for="cxu-int-labels-p1"]')!.textContent).toBe('labels');
    expect((row.querySelector('#cxu-int-repo-p1') as HTMLInputElement).placeholder).toBe('owner/repo');
    expect((row.querySelector('#cxu-int-repo-p1') as HTMLInputElement).value).toBe('you/old');
    expect((row.querySelector('#cxu-int-labels-p1') as HTMLInputElement).value).toBe('bug, triage');
    fill(row, 'cxu-int-repo-p1', 'you/new');
    fill(row, 'cxu-int-labels-p1', 'bug, , ui');
    buttonNamed(row, 'save').click();
    await settle();
    const saved = requestsTo(test, 'PUT', '/api/projects/p1/github');
    expect(saved).toHaveLength(1);
    expect(saved[0].body).toEqual({ repo: 'you/new', labels: ['bug', 'ui'] });
    expect(lines(test)).toEqual(['Demo → GitHub · you/new']);
    expect(row.querySelector('.form-status')!.textContent).toBe('✓ saved');
  });

  it('shows the repository as GitHub stored it after a save', async () => {
    const test = await mount({ github: GITHUB, canonical: { 'Me/Repo': 'me/repo' } });
    const row = rowOf(test, 'p1');
    fill(row, 'cxu-int-repo-p1', 'Me/Repo');
    buttonNamed(row, 'save').click();
    await settle();
    expect(lines(test)).toEqual(['Demo → GitHub · me/repo']);
    expect((row.querySelector('#cxu-int-repo-p1') as HTMLInputElement).value).toBe('me/repo');
  });

  it('gives every per-app field a name that includes the app', async () => {
    const test = await mount({
      github: GITHUB,
      linear: LINEAR,
      projects: [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Other' }]
    });
    const names = Array.from(test.root.querySelectorAll('.cxu-int-route input, .cxu-int-route select')).map((node) => node.getAttribute('aria-label'));
    expect(names).toContain('repository for Demo');
    expect(names).toContain('labels for Other');
    expect(names).toContain('team for Demo');
    expect(new Set(names).size).toBe(names.length);
  });

  it('keeps focus in the field when save is pressed while the form error is shown', async () => {
    const test = await mount({ github: GITHUB });
    const row = rowOf(test, 'p1');
    const calm = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    buttonNamed(row, 'save').dispatchEvent(calm);
    expect(calm.defaultPrevented).toBe(false);
    fill(row, 'cxu-int-repo-p1', 'not a repo');
    buttonNamed(row, 'save').click();
    await settle();
    expect(row.querySelector('.form-alert')!.textContent).not.toBe('');
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    buttonNamed(row, 'save').dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });

  it('checks the repository shape before sending', async () => {
    const test = await mount({ github: GITHUB });
    const row = rowOf(test, 'p1');
    fill(row, 'cxu-int-repo-p1', 'not a repo');
    buttonNamed(row, 'save').click();
    await settle();
    expect(row.querySelector('#cxu-int-repo-p1-error')!.textContent).toBe('Enter the repository as owner/repo.');
    expect(requestsTo(test, 'PUT', '/api/projects/p1/github')).toHaveLength(0);
  });

  it('never saves a public repository without the explicit keep', async () => {
    const test = await mount({
      github: GITHUB,
      replies: {
        'PUT /api/projects/p1/github': ({ body }) => (body as { confirmPublic?: boolean }).confirmPublic === true
          ? { status: 200, data: { ok: true } }
          : { status: 200, data: { ok: false, warning: 'you/open is a public repository. Reports raised there are visible to anyone.' } }
      }
    });
    const row = rowOf(test, 'p1');
    fill(row, 'cxu-int-repo-p1', 'you/open');
    fill(row, 'cxu-int-labels-p1', 'bug');
    buttonNamed(row, 'save').click();
    await settle();
    expect(requestsTo(test, 'PUT', '/api/projects/p1/github')).toHaveLength(1);
    expect(requestsTo(test, 'PUT', '/api/projects/p1/github')[0].body).toEqual({ repo: 'you/open', labels: ['bug'] });
    expect(lines(test)).toEqual(['Demo → not set']);
    const warning = row.querySelector('.cxu-int-public .ui-notice')!;
    expect(warning.textContent).toContain('you/open is a public repository. Reports raised there are visible to anyone.');
    expect(row.querySelector('.form-status')!.textContent).toBe('');
    expect(row.querySelector('.form-alert')!.textContent).toBe('Not saved yet. Confirm below that this public repository is intended.');
    buttonNamed(row, 'keep this public repository').click();
    await settle();
    const puts = requestsTo(test, 'PUT', '/api/projects/p1/github');
    expect(puts).toHaveLength(2);
    expect(puts[1].body).toEqual({ repo: 'you/open', labels: ['bug'], confirmPublic: true });
    expect(lines(test)).toEqual(['Demo → GitHub · you/open']);
    expect(row.querySelector('.cxu-int-public')!.children).toHaveLength(0);
    expect(row.querySelector('.form-status')!.textContent).toBe('✓ saved');
    expect(row.querySelector('.form-alert')!.textContent).toBe('');
  });

  it('clears the field and drops the warning when the person picks a different repository', async () => {
    const test = await mount({
      github: GITHUB,
      replies: { 'PUT /api/projects/p1/github': { status: 200, data: { ok: false, warning: 'you/open is a public repository.' } } }
    });
    const row = rowOf(test, 'p1');
    fill(row, 'cxu-int-repo-p1', 'you/open');
    buttonNamed(row, 'save').click();
    await settle();
    buttonNamed(row, 'use a different repository').click();
    expect((row.querySelector('#cxu-int-repo-p1') as HTMLInputElement).value).toBe('');
    expect(row.querySelector('.cxu-int-public')!.children).toHaveLength(0);
    expect(row.querySelector('.form-alert')!.textContent).toBe('');
    expect(test.root.activeElement?.id).toBe('cxu-int-repo-p1');
    expect(requestsTo(test, 'PUT', '/api/projects/p1/github')).toHaveLength(1);
    expect(lines(test)).toEqual(['Demo → not set']);
  });

  it('drops the warning when the repository is edited after it', async () => {
    const test = await mount({
      github: GITHUB,
      replies: { 'PUT /api/projects/p1/github': { status: 200, data: { ok: false, warning: 'you/open is a public repository.' } } }
    });
    const row = rowOf(test, 'p1');
    fill(row, 'cxu-int-repo-p1', 'you/open');
    buttonNamed(row, 'save').click();
    await settle();
    expect(row.querySelector('.cxu-int-public')!.children).toHaveLength(1);
    fill(row, 'cxu-int-repo-p1', 'you/closed');
    expect(row.querySelector('.cxu-int-public')!.children).toHaveLength(0);
  });

  it('shows the server reason in plain words when GitHub refuses the repository', async () => {
    const test = await mount({
      github: GITHUB,
      replies: { 'PUT /api/projects/p1/github': { status: 400, data: { error: 'connected GitHub account cannot access that repo' } } }
    });
    const row = rowOf(test, 'p1');
    fill(row, 'cxu-int-repo-p1', 'you/secret');
    buttonNamed(row, 'save').click();
    await settle();
    expect(row.querySelector('.form-alert')!.textContent).toBe('Connected GitHub account cannot access that repo.');
    expect(lines(test)).toEqual(['Demo → not set']);
  });

  it('removes the GitHub destination', async () => {
    const test = await mount({ github: GITHUB, repos: { p1: { repo: 'you/demo', labels: ['bug'] } } });
    const row = rowOf(test, 'p1');
    buttonNamed(row, 'remove').click();
    await settle();
    expect(requestsTo(test, 'DELETE', '/api/projects/p1/github')).toHaveLength(1);
    expect(lines(test)).toEqual(['Demo → not set']);
    expect((row.querySelector('#cxu-int-repo-p1') as HTMLInputElement).value).toBe('');
    expect(buttonNamed(row, 'remove').hidden).toBe(true);
  });

  it('hides remove while nothing is set', async () => {
    const test = await mount({ github: GITHUB });
    expect(buttonNamed(rowOf(test, 'p1'), 'remove').hidden).toBe(true);
  });

  it('edits the Linear team of an app', async () => {
    const test = await mount({ linear: LINEAR, teamsOf: { p1: 't1' } });
    const row = rowOf(test, 'p1');
    const select = row.querySelector<HTMLSelectElement>('#cxu-int-team-p1')!;
    expect(row.querySelector('label[for="cxu-int-team-p1"]')!.textContent).toBe('team');
    expect(select.value).toBe('t1');
    select.value = 't2';
    buttonNamed(row, 'save').click();
    await settle();
    expect(requestsTo(test, 'PUT', '/api/projects/p1/linear')[0].body).toEqual({ teamId: 't2' });
    expect(lines(test)).toEqual(['Demo → Linear · Web']);
    buttonNamed(row, 'remove').click();
    await settle();
    expect(requestsTo(test, 'DELETE', '/api/projects/p1/linear')).toHaveLength(1);
    expect(lines(test)).toEqual(['Demo → not set']);
  });

  it('offers only the editors of what is connected', async () => {
    const githubOnly = await mount({ github: GITHUB });
    expect(githubOnly.root.querySelector('#cxu-int-repo-p1')).not.toBeNull();
    expect(githubOnly.root.querySelector('#cxu-int-team-p1')).toBeNull();
    const linearOnly = await mount({ linear: LINEAR });
    expect(linearOnly.root.querySelector('#cxu-int-repo-p1')).toBeNull();
    expect(linearOnly.root.querySelector('#cxu-int-team-p1')).not.toBeNull();
  });

  it('keeps every field id and name unique across apps', async () => {
    const test = await mount({ github: GITHUB, linear: LINEAR, projects: apps });
    const inputs = Array.from(test.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.cxu-int input, .cxu-int select'));
    expect(new Set(inputs.map((input) => input.id)).size).toBe(inputs.length);
    expect(new Set(inputs.map((input) => input.name)).size).toBe(inputs.length);
    for (const input of inputs) expect(test.root.querySelector(`label[for="${input.id}"]`)).not.toBeNull();
  });
});

describe('members', () => {
  it('see the managed line and read-only rows, with no connect or edit controls', async () => {
    const test = await mount({ member: true, github: GITHUB, repos: { p1: { repo: 'you/demo', labels: [] } } });
    expect(test.root.querySelector('#cxu-int-managed')!.textContent).toBe('Integrations are managed by the workspace owner owner@example.com.');
    expect(lines(test)).toEqual(['Demo → GitHub · you/demo']);
    expect(test.root.querySelector('#cxu-int-github')).toBeNull();
    expect(test.root.querySelector('#cxu-int-linear')).toBeNull();
    expect(test.root.querySelector('.cxu-int a')).toBeNull();
    expect(test.root.querySelector('.cxu-int form')).toBeNull();
    expect(test.root.querySelector('.cxu-int button')).toBeNull();
    expect(test.root.querySelector('.cxu-int details')).toBeNull();
  });
});

describe('members and tracker state', () => {
  const states = (test: ScreenTest): string[] => Array.from(test.root.querySelectorAll('#cxu-int-trackers .cxu-int-tracker')).map((node) => node.textContent ?? '');

  it('see whether GitHub and Linear are connected, read-only', async () => {
    const test = await mount({ member: true, github: GITHUB, linear: null });
    expect(states(test)).toEqual(['GitHub: connected', 'Linear: not connected']);
    expect(test.root.querySelector('#cxu-int-trackers')!.querySelector('button, a, form, details')).toBeNull();
  });

  it('see both as not connected when nothing is connected', async () => {
    const test = await mount({ member: true });
    expect(states(test)).toEqual(['GitHub: not connected', 'Linear: not connected']);
  });

  it('see Linear connected', async () => {
    const test = await mount({ member: true, github: null, linear: LINEAR });
    expect(states(test)).toEqual(['GitHub: not connected', 'Linear: connected']);
  });

  it('do not appear on the owner page, whose cards show the state already', async () => {
    const test = await mount({ github: GITHUB });
    expect(test.root.querySelector('#cxu-int-trackers')).toBeNull();
  });
});

describe('loading', () => {
  it('shows a retry block when the integrations do not load', async () => {
    const test = await mount({ integrationsStatus: 500 });
    expect(test.root.querySelector('.load-error')!.textContent).toContain("Couldn't load your integrations.");
    expect(test.root.querySelector('.cxu-int-body')!.getAttribute('aria-busy')).toBeNull();
    expect(test.root.querySelector('section.cxk-card')).toBeNull();
  });

  it('hands a lost session to the shell', async () => {
    const test = await mount({ integrationsStatus: 401 });
    expect(test.calls.authErrors).toBe(1);
  });
});
