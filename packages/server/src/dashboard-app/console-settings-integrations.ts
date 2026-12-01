import { consoleFailureText, guardedForm, SAVED_TEXT } from './console-form';
import type { GuardedForm } from './console-form';
import { card, disclosure, scopeLabel } from './console-kit';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { el } from './dom';
import { ApiError, AuthError } from './http';
import {
  deleteLinearIntegration,
  fetchIntegrations,
  fetchLinearTeams,
  fetchProjectGithub,
  fetchProjectLinear,
  removeGithubIntegration,
  removeProjectGithub,
  removeProjectLinear,
  saveProjectGithub,
  setLinearTeam,
  updateProjectLinear
} from './integrations-api';
import type { IntegrationsState, MergeCheckFailure } from './integrations-api';
import { openModal } from './modal';
import { fetchProjects } from './projects-api';
import type { Project } from './projects-api';
import { createLoadController } from './skeleton';
import { takeGhOAuthResult, takeLinOAuthResult } from './state';
import { button, buttonLink, field, notice, pageHeader, setButtonLoading } from './ui';

const GITHUB_CONNECT = '/api/integrations/github/connect';
const GITHUB_CONNECT_CODING = '/api/integrations/github/connect?coding=1';
const LINEAR_CONNECT = '/api/integrations/linear/connect';
const REPOSITORY_SHAPE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const REPOSITORY_MESSAGE = 'Enter the repository as owner/repo.';
const TEAM_MESSAGE = 'Choose a team.';
const PUBLIC_NOT_SAVED = 'Not saved yet. Confirm below that this public repository is intended.';

const REPO_SCOPE = 'GitHub grants this permission on every repository your account can reach, public and private. Testosaurus only uses it on the repository you set for each app: to create and label issues and, for fixes, to open pull requests. Every connection needs it.';
const ORG_APPROVAL = 'If the repository belongs to a GitHub organization, an organization owner may need to approve the Testosaurus OAuth app before Testosaurus can see it.';
const WORKFLOW_SCOPE = 'GitHub grants this permission on the workflow files of every repository your account can reach. Testosaurus only uses it to add .github/workflows/testosaurus-fix.yml to the repository you set for an app. It is only requested if you connect so Testosaurus can open fixes.';

interface Team {
  id: string;
  name: string;
}

interface AppRoute {
  project: Project;
  github: { repo: string; labels: string[]; mergeCheck: MergeCheckFailure | null } | null;
  linear: string | null;
}

interface PageData {
  integrations: IntegrationsState;
  teams: Team[] | null;
  linearReconnect: boolean;
  apps: AppRoute[];
}

interface Env {
  ctx: ConsoleScreenContext;
  member: boolean;
  reload: () => void;
  focusAfterRender: string | null;
}

function oauthFailureText(tracker: string, error: string | undefined): string {
  const code = (error ?? '').trim().toLowerCase();
  if (code === 'denied' || code === 'access_denied') return `${tracker} access was denied, so nothing was connected.`;
  return `${tracker} couldn't finish connecting. Try again.`;
}

function scopeItem(scope: string, explanation: string): HTMLElement {
  return el('li', { class: 'cxu-int-scope' }, [el('code', { class: 'cxk-code', text: scope }), el('span', { text: ` ${explanation}` })]);
}

function grantedText(scopes: string[]): string {
  if (scopes.length === 0) return 'Granted permissions were not recorded for this connection. Reconnect to refresh them.';
  const list = `Granted permissions: ${scopes.join(', ')}.`;
  return scopes.includes('workflow') ? `${list} Testosaurus can add the fix workflow.` : list;
}

function hint(text: string): HTMLElement {
  return el('p', { class: 'cxu-int-hint', text });
}

function connectedLine(name: string): HTMLElement {
  return el('p', { class: 'cxu-int-connected', text: `✓ ${name} · connected` });
}

function withAuth(env: Env, work: () => Promise<void>): () => Promise<void> {
  return async () => {
    try {
      await work();
    } catch (error) {
      if (error instanceof AuthError) {
        env.ctx.onAuthError();
        return;
      }
      throw new Error(consoleFailureText(error));
    }
  };
}

function confirmDisconnect(env: Env, opener: HTMLElement, name: string, run: () => Promise<unknown>): void {
  openModal({
    eyebrow: 'disconnect',
    title: `Disconnect ${name}?`,
    tone: 'danger',
    opener,
    body: [el('p', { text: `Apps stop sending issues to ${name} until you connect again.` })],
    labels: { close: 'Close', cancel: 'cancel', confirm: 'disconnect', actionFailed: `Could not disconnect ${name}. Try again.` },
    onConfirm: withAuth(env, async () => {
      await run();
      env.ctx.toast(`${name} disconnected`, 'done');
      env.focusAfterRender = name === 'GitHub' ? '#cxu-int-github-connect' : '#cxu-int-linear-connect';
      env.reload();
    })
  });
}

function allowDisclosure(granted: string[] | null): HTMLDetailsElement {
  const children: Node[] = [];
  if (granted) children.push(el('p', { class: 'cxu-int-granted', text: grantedText(granted) }));
  children.push(el('ul', { class: 'cxu-int-scopes' }, [scopeItem('repo', REPO_SCOPE), scopeItem('workflow', WORKFLOW_SCOPE)]));
  return disclosure({ summary: 'what does this allow?', children });
}

function githubCard(env: Env, data: PageData): HTMLElement {
  const github = data.integrations.github;
  const children: Node[] = [];
  if (github === null) {
    const connect = buttonLink({ label: 'connect GitHub', href: GITHUB_CONNECT, variant: 'primary' });
    connect.id = 'cxu-int-github-connect';
    const coding = buttonLink({ label: 'connect with fix access', href: GITHUB_CONNECT_CODING, variant: 'secondary' });
    coding.id = 'cxu-int-github-coding';
    children.push(
      el('div', { class: 'cxu-int-connect' }, [connect, hint('Testosaurus can create and label issues in the repository you pick.')]),
      hint(ORG_APPROVAL),
      disclosure({
        summary: 'connect GitHub with fix access',
        tag: 'advanced',
        children: [hint('Adds permission to open pull requests and install a fix workflow. Only needed for Testosaurus-run fixes.'), coding]
      }),
      allowDisclosure(null)
    );
  } else {
    const actions = el('div', { class: 'cxu-int-actions' });
    if (!github.scopes.includes('workflow')) {
      const reconnect = buttonLink({ label: 'reconnect with fix access', href: GITHUB_CONNECT_CODING, variant: 'secondary' });
      reconnect.id = 'cxu-int-github-coding';
      actions.append(reconnect);
    }
    const disconnect = button({ label: 'disconnect', variant: 'danger', id: 'cxu-int-github-disconnect' });
    disconnect.addEventListener('click', () => confirmDisconnect(env, disconnect, 'GitHub', () => removeGithubIntegration()));
    actions.append(disconnect);
    children.push(connectedLine('GitHub'), hint(ORG_APPROVAL), actions, allowDisclosure(github.scopes));
  }
  return card({ heading: 'GitHub', level: 2, id: 'cxu-int-github', children });
}

function teamSelect(id: string, label: string, teams: Team[], selected: string): { root: HTMLElement; select: HTMLSelectElement } {
  const select = el('select', { id, class: 'cxu-int-select', name: id });
  select.append(el('option', { value: '', text: 'Choose a team' }));
  for (const team of teams) select.append(el('option', { value: team.id, text: team.name }));
  select.value = teams.some((team) => team.id === selected) ? selected : '';
  const labelNode = el('label', { class: 'ui-field-label', text: label });
  labelNode.setAttribute('for', id);
  const root = el('div', { class: 'ui-field cxu-int-select-field' }, [el('div', { class: 'ui-field-row' }, [labelNode]), el('div', { class: 'ui-field-control' }, [select])]);
  return { root, select };
}

function linearCard(env: Env, data: PageData): HTMLElement {
  const linear = data.integrations.linear;
  const children: Node[] = [];
  if (linear === null) {
    const connect = buttonLink({ label: 'connect Linear', href: LINEAR_CONNECT, variant: 'secondary' });
    connect.id = 'cxu-int-linear-connect';
    children.push(el('div', { class: 'cxu-int-connect' }, [connect, hint('Testosaurus can create issues in the team you pick.')]));
  } else {
    children.push(connectedLine('Linear'));
    if (data.linearReconnect) {
      children.push(el('p', { class: 'cxu-int-muted', text: "Linear needs to be reconnected. Your default team and each app's team stay as they are." }));
    } else if (data.teams === null) {
      children.push(el('p', { class: 'cxu-int-muted', text: "Couldn't load your Linear teams." }));
    } else {
      const picker = teamSelect('cxu-int-linear-team', 'default team', data.teams, linear.teamId);
      const form = guardedForm({
        fields: [],
        controls: [picker.root],
        values: () => ({ team: picker.select.value }),
        submit: button({ label: 'save', type: 'submit' }),
        onAuthError: env.ctx.onAuthError,
        onSubmit: async (values) => {
          if (values.team === '') throw new Error(TEAM_MESSAGE);
          await setLinearTeam(values.team);
        }
      });
      children.push(form.root);
    }
    const disconnect = button({ label: 'disconnect', variant: 'danger', id: 'cxu-int-linear-disconnect' });
    disconnect.addEventListener('click', () => confirmDisconnect(env, disconnect, 'Linear', () => deleteLinearIntegration()));
    const actions = el('div', { class: 'cxu-int-actions' });
    if (data.linearReconnect) {
      const reconnect = buttonLink({ label: 'reconnect Linear', href: LINEAR_CONNECT, variant: 'primary' });
      reconnect.id = 'cxu-int-linear-reconnect';
      actions.append(reconnect);
    }
    actions.append(disconnect);
    children.push(actions);
  }
  return card({ heading: 'Linear', level: 2, id: 'cxu-int-linear', children });
}

function destinationText(app: AppRoute, teams: Team[] | null): string {
  const parts: string[] = [];
  if (app.github && app.github.repo !== '') parts.push(`GitHub · ${app.github.repo}`);
  if (app.linear) parts.push(`Linear · ${teams?.find((team) => team.id === app.linear)?.name ?? 'team chosen'}`);
  return parts.length > 0 ? parts.join(' and ') : 'not set';
}

function githubEditor(env: Env, app: AppRoute, onChange: () => void): HTMLElement {
  const id = app.project.id;
  const repoId = `cxu-int-repo-${id}`;
  const labelsId = `cxu-int-labels-${id}`;
  const repo = field({
    id: repoId,
    label: 'repository',
    placeholder: 'owner/repo',
    autocomplete: 'off',
    value: app.github?.repo ?? '',
    validate: (value) => (REPOSITORY_SHAPE.test(value.trim()) ? null : REPOSITORY_MESSAGE)
  });
  const labels = field({ id: labelsId, label: 'labels', hint: 'comma-separated, optional', autocomplete: 'off', value: app.github?.labels.join(', ') ?? '' });
  repo.input.setAttribute('aria-label', `repository for ${app.project.name}`);
  labels.input.setAttribute('aria-label', `labels for ${app.project.name}`);
  const publicSlot = el('div', { class: 'cxu-int-public' });
  let pending: { repo: string; labels: string } | null = null;
  let form: GuardedForm;

  const hidePublic = (): void => {
    pending = null;
    publicSlot.replaceChildren();
  };
  const applySaved = async (savedRepo: string, savedLabels: string): Promise<void> => {
    let canonical = savedRepo;
    let mergeCheck: MergeCheckFailure | null = null;
    try {
      const stored = await fetchProjectGithub(id);
      if (stored.repo) canonical = stored.repo;
      mergeCheck = stored.mergeCheck ?? null;
    } catch (error) {
      if (error instanceof AuthError) {
        env.ctx.onAuthError();
        return;
      }
    }
    if (canonical !== savedRepo) repo.input.value = canonical;
    app.github = { repo: canonical, labels: savedLabels.split(',').map((item) => item.trim()).filter(Boolean), mergeCheck };
    remove.hidden = false;
    onChange();
  };

  const remove = button({ label: 'remove', variant: 'danger', id: `cxu-int-github-remove-${id}` });
  remove.hidden = !(app.github && app.github.repo !== '');
  remove.addEventListener('click', () => {
    if (remove.getAttribute('aria-busy') === 'true') return;
    setButtonLoading(remove, true);
    form.setAlert(null);
    form.setStatus(null);
    void (async () => {
      try {
        await removeProjectGithub(id);
        app.github = null;
        repo.input.value = '';
        labels.input.value = '';
        remove.hidden = true;
        hidePublic();
        onChange();
        form.setStatus(SAVED_TEXT);
      } catch (error) {
        if (error instanceof AuthError) env.ctx.onAuthError();
        else form.setAlert(consoleFailureText(error));
      } finally {
        setButtonLoading(remove, false);
      }
    })();
  });

  form = guardedForm({
    fields: [repo, labels],
    submit: button({ label: 'save', type: 'submit' }),
    secondary: [remove],
    onAuthError: env.ctx.onAuthError,
    onSubmit: async (values) => {
      hidePublic();
      const typed = { repo: values[repoId].trim(), labels: values[labelsId] };
      const saved = await saveProjectGithub(id, typed.repo, typed.labels);
      if (!saved.ok) {
        pending = typed;
        showPublic(saved.warning ?? `${typed.repo} is a public repository.`);
        throw new Error(PUBLIC_NOT_SAVED);
      }
      await applySaved(typed.repo, typed.labels);
    }
  });

  function showPublic(warning: string): void {
    const keep = button({ label: 'keep this public repository', variant: 'secondary', size: 'dense' });
    const other = button({ label: 'use a different repository', variant: 'secondary', size: 'dense' });
    keep.addEventListener('click', () => {
      const confirmed = pending;
      if (confirmed === null || keep.getAttribute('aria-busy') === 'true') return;
      setButtonLoading(keep, true);
      void (async () => {
        try {
          await saveProjectGithub(id, confirmed.repo, confirmed.labels, true);
          hidePublic();
          await applySaved(confirmed.repo, confirmed.labels);
          form.setAlert(null);
          form.setStatus(SAVED_TEXT);
        } catch (error) {
          setButtonLoading(keep, false);
          if (error instanceof AuthError) env.ctx.onAuthError();
          else form.setAlert(consoleFailureText(error));
        }
      })();
    });
    other.addEventListener('click', () => {
      hidePublic();
      form.setAlert(null);
      repo.input.value = '';
      repo.input.focus();
    });
    publicSlot.replaceChildren(notice({ message: warning, live: true, action: el('span', { class: 'cxu-int-public-actions' }, [keep, other]) }));
  }

  for (const item of [repo, labels]) item.input.addEventListener('input', hidePublic);
  return el('div', { class: 'cxu-int-editor' }, [form.root, publicSlot]);
}

function linearEditor(env: Env, app: AppRoute, teams: Team[], onChange: () => void): HTMLElement {
  const id = app.project.id;
  const picker = teamSelect(`cxu-int-team-${id}`, 'team', teams, app.linear ?? '');
  picker.select.setAttribute('aria-label', `team for ${app.project.name}`);
  let form: GuardedForm;
  const remove = button({ label: 'remove', variant: 'danger', id: `cxu-int-linear-remove-${id}` });
  remove.hidden = app.linear === null;
  remove.addEventListener('click', () => {
    if (remove.getAttribute('aria-busy') === 'true') return;
    setButtonLoading(remove, true);
    form.setAlert(null);
    form.setStatus(null);
    void (async () => {
      try {
        await removeProjectLinear(id);
        app.linear = null;
        picker.select.value = '';
        remove.hidden = true;
        onChange();
        form.setStatus(SAVED_TEXT);
      } catch (error) {
        if (error instanceof AuthError) env.ctx.onAuthError();
        else form.setAlert(consoleFailureText(error));
      } finally {
        setButtonLoading(remove, false);
      }
    })();
  });
  form = guardedForm({
    fields: [],
    controls: [picker.root],
    values: () => ({ team: picker.select.value }),
    submit: button({ label: 'save', type: 'submit' }),
    secondary: [remove],
    onAuthError: env.ctx.onAuthError,
    onSubmit: async (values) => {
      if (values.team === '') throw new Error(TEAM_MESSAGE);
      await updateProjectLinear(id, values.team);
      app.linear = values.team;
      remove.hidden = false;
      onChange();
    }
  });
  return el('div', { class: 'cxu-int-editor' }, [form.root]);
}

function trackersCard(data: PageData): HTMLElement {
  const line = (name: string, connected: boolean): HTMLElement => el('p', { class: 'cxu-int-tracker', text: `${name}: ${connected ? 'connected' : 'not connected'}` });
  return card({
    heading: 'Issue trackers',
    level: 2,
    id: 'cxu-int-trackers',
    children: [line('GitHub', data.integrations.github !== null), line('Linear', data.integrations.linear !== null)]
  });
}

function mergeCheckText(failure: MergeCheckFailure): string {
  const fixes = failure.fixes === 1 ? '1 fix' : `${failure.fixes} fixes`;
  const remedy = failure.error === 'github 403'
    ? 'If the repository belongs to a GitHub organization, an organization owner may need to approve the Testosaurus OAuth app.'
    : 'Check that the connected GitHub account can still open the repository.';
  return `Testosaurus can't check whether ${fixes} merged in ${failure.repo}: GitHub answered ${failure.error.replace(/^github /, '')}. ${remedy}`;
}

function routeRow(env: Env, data: PageData, app: AppRoute): HTMLElement {
  const nameId = `cxu-int-app-${app.project.id}`;
  const name = el('span', { class: 'cxu-int-app', id: nameId, text: app.project.name });
  const destination = el('span', { class: 'cxu-int-destination' });
  const line = el('p', { class: 'cxu-int-route-line' }, [name, el('span', { class: 'cxu-int-arrow', text: ' → ' }), destination]);
  if (app.project.archived) line.append(el('span', { class: 'cxu-int-archived', text: ' · archived' }));
  const update = (): void => {
    destination.textContent = destinationText(app, data.teams);
  };
  update();
  const row = el('div', { class: 'cxu-int-route', role: 'group', 'data-app-id': app.project.id }, [line]);
  row.setAttribute('aria-labelledby', nameId);
  if (env.member) return row;
  if (app.github?.mergeCheck) row.append(notice({ message: mergeCheckText(app.github.mergeCheck), live: false }));
  const github = data.integrations.github !== null;
  const linear = data.integrations.linear !== null && data.teams !== null;
  if (!github && data.integrations.linear === null) {
    row.append(el('p', { class: 'cxu-int-muted', text: 'Connect GitHub or Linear above first.' }));
    return row;
  }
  const editors: Node[] = [];
  if (github) editors.push(githubEditor(env, app, update));
  if (linear && data.teams) editors.push(linearEditor(env, app, data.teams, update));
  if (data.integrations.linear !== null && data.teams === null) {
    const text = data.linearReconnect ? "Reconnect Linear above to edit this app's team." : "Couldn't load your Linear teams.";
    editors.push(el('p', { class: 'cxu-int-muted', text }));
  }
  row.append(disclosure({ summary: 'edit', children: editors }));
  return row;
}

function routesCard(env: Env, data: PageData): HTMLElement {
  const ordered = [...data.apps.filter((app) => !app.project.archived), ...data.apps.filter((app) => app.project.archived)];
  const children: Node[] = ordered.length > 0
    ? ordered.map((app) => routeRow(env, data, app))
    : [el('p', { class: 'cxu-int-muted', text: 'Create an app to choose where its issues go.' })];
  return card({ heading: 'Send issues to', level: 2, id: 'cxu-int-routes', children });
}

async function loadData(): Promise<PageData> {
  const [integrations, projects] = await Promise.all([fetchIntegrations(), fetchProjects()]);
  let teams: Team[] | null = [];
  let linearReconnect = false;
  if (integrations.linear) {
    try {
      teams = (await fetchLinearTeams()).teams;
    } catch (error) {
      if (error instanceof AuthError) throw error;
      teams = null;
      linearReconnect = error instanceof ApiError && error.code === 'linear_reconnect';
    }
  }
  const quiet = async <T>(work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AuthError) throw error;
      return null;
    }
  };
  const apps = await Promise.all(projects.items.map(async (project): Promise<AppRoute> => {
    const [github, linear] = await Promise.all([
      integrations.github ? quiet(() => fetchProjectGithub(project.id)) : Promise.resolve(null),
      integrations.linear ? quiet(() => fetchProjectLinear(project.id)) : Promise.resolve(null)
    ]);
    return { project, github: github && github.repo ? { repo: github.repo, labels: github.labels ?? [], mergeCheck: github.mergeCheck ?? null } : null, linear: linear && linear.teamId ? linear.teamId : null };
  }));
  return { integrations, teams, linearReconnect, apps };
}

function mountIntegrations(ctx: ConsoleScreenContext): ConsoleScreenHandle {
  const member = ctx.isMember();
  const root = el('div', { class: 'cx-page cxu-int' });
  const body = el('div', { class: 'cxu-int-body' });
  root.append(
    pageHeader({ title: 'integrations', scope: scopeLabel('account', null) }),
    el('p', { class: 'cxu-int-intro', text: 'Connect GitHub or Linear to turn issues into tickets. Choose where each app sends issues below.' })
  );
  if (member) {
    const owner = ctx.access()?.ownerEmail;
    root.append(el('p', { class: 'cxu-int-managed', id: 'cxu-int-managed', text: owner ? `Integrations are managed by the workspace owner ${owner}.` : 'Integrations are managed by the workspace owner.' }));
  }

  const github = takeGhOAuthResult();
  const linear = takeLinOAuthResult();
  if (github?.connected) ctx.toast('GitHub connected', 'done');
  if (linear?.connected) ctx.toast('Linear connected', 'done');
  for (const [tracker, result] of [['GitHub', github], ['Linear', linear]] as const) {
    if (result && !result.connected) root.append(notice({ message: oauthFailureText(tracker, result.error), live: true }));
  }
  root.append(body);

  const env: Env = {
    ctx,
    member,
    focusAfterRender: null,
    reload: () => {
      if (ctx.isCurrent()) void controller.run();
    }
  };
  const controller = createLoadController<PageData>({
    container: body,
    shape: 'settings',
    loadingLabel: 'Loading integrations',
    failureText: "Couldn't load your integrations.",
    load: () => loadData(),
    onFailure: (error) => {
      if (error instanceof AuthError) ctx.onAuthError();
    },
    render: (data) => {
      const cards = member ? [trackersCard(data), routesCard(env, data)] : [githubCard(env, data), linearCard(env, data), routesCard(env, data)];
      body.replaceChildren(...cards);
      if (env.focusAfterRender !== null) {
        const target = body.querySelector<HTMLElement>(env.focusAfterRender);
        env.focusAfterRender = null;
        target?.focus();
      }
    }
  });

  ctx.screen.replaceChildren(root);
  void controller.run();
  return { destroy: () => controller.dispose() };
}

export const integrationsScreen: ConsoleScreen = {
  needsProject: false,
  mount: mountIntegrations
};
