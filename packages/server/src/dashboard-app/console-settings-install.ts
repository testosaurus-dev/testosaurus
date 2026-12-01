import { installSnippet } from '../../../shared/src/install-snippet';
import { appScreen, fieldsKey, modalFailure, pageDescription, reportFailure, trackDirty } from './console-app-settings-shared';
import { guardedForm, SAVED_MS, SAVED_TEXT } from './console-form';
import { agoText, shortDate } from './console-issue-model';
import { dataTable, disclosure, statusLine } from './console-kit';
import type { LeaveGuard, StatusLine } from './console-kit';
import type { GuardedForm } from './console-form';
import { actionMenu } from './console-menu';
import type { ActionItem } from './console-menu';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { AuthError } from './http';
import { fetchInstallStatus } from './console-install-status';
import type { InstallStatusResponse } from './console-install-status';
import { botProtectionReady, saveProjectDomains, snippets } from './installation';
import { createToken, deleteToken, listTokens, renameToken, setTokenMode } from './keys-api';
import type { AppToken } from './keys-api';
import { getSdkVersion } from './misc-api';
import { openModal } from './modal';
import type { Project } from './projects-api';
import { buildTurnstileCard } from './settings-project-installation';
import type { SettingsCtx } from './settings-shared';
import { button, buttonLink, codeBlock, copyButton, field, notice, pageSection, tag } from './ui';

const MEMBER_NOTE = 'Installation, allowed addresses, tokens and bot protection are managed by the workspace owner.';
const HOST_HINT = 'Reports are accepted only from these addresses. Enter hosts like app.example.com. localhost works on any port.';
const LOCALHOST_HINT = '127.0.0.1 is a different address from localhost. Add it if you open your app that way.';
const LAST_ADDRESS = 'An app needs at least one address.';

interface InstallData {
  tokens: AppToken[];
  version: { url: string } | null;
  status: InstallStatusResponse | null;
}

async function optional<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return null;
  }
}

function hostsOf(app: Project): string[] {
  return (app.domains ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
}

function modeWords(mode: AppToken['mode']): string {
  return mode === 'active' ? 'test session: one up-front consent covers screenshot and replay' : 'standard: testers opt in to each capture';
}

function mountInstall(ctx: ConsoleScreenContext, app: Project, data: InstallData, body: HTMLElement, guard: LeaveGuard, member: boolean): void {
  let tokens = data.tokens.filter((item) => item.revoked_at === null);
  let hosts = hostsOf(app);
  let allowedJustNow = false;

  const snippetBody = el('div', { class: 'cxa-install-snippet' });
  let cueWatch: ResizeObserver | null = null;
  ctx.signal.addEventListener('abort', () => cueWatch?.disconnect());

  const watchCue = (code: HTMLElement): void => {
    cueWatch?.disconnect();
    cueWatch = null;
    const scroller = code.querySelector<HTMLElement>('.ui-code-scroll');
    if (!scroller) return;
    const sync = (): void => {
      code.classList.toggle('cxa-code-more', scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft > 1);
    };
    scroller.addEventListener('scroll', sync, { signal: ctx.signal, passive: true });
    if (typeof ResizeObserver === 'function') {
      cueWatch = new ResizeObserver(sync);
      cueWatch.observe(scroller);
    }
    sync();
  };
  const statusBody = el('div', { class: 'cxa-install-feedback' });

  const renderSnippet = (): void => {
    const token = tokens[0];
    if (!token || !data.version) {
      snippetBody.replaceChildren(el('p', { class: 'cxa-note', text: !token ? 'Create an app token below to get your snippet.' : "The snippet isn't available right now. Reload the page to try again." }));
      return;
    }
    const sdkUrl = new URL(data.version.url, location.origin).href;
    const code = codeBlock({ code: installSnippet(location.origin, sdkUrl, token.token), ariaLabel: 'install snippet', copyLabel: 'copy snippet' });
    code.classList.add('cxa-code');
    watchCue(code);
    const links = el('p', { class: 'cxa-install-links' }, [buttonLink({ label: 'quickstart ↗', href: '/docs/quickstart', external: true })]);
    const others = snippets(token.token, data.version, app.domains);
    const prompt = codeBlock({ code: others.agent, ariaLabel: 'agent install prompt', copyLabel: 'copy prompt' });
    prompt.classList.add('cxa-prose');
    const extra: Node[] = [el('p', { class: 'cxa-note', text: 'Give this prompt to your coding agent to install the widget for you.' }), prompt];
    if (others.npm) {
      const npm = codeBlock({ code: others.npm, ariaLabel: 'npm install snippet', copyLabel: 'copy snippet' });
      npm.classList.add('cxa-code');
      extra.push(el('p', { class: 'cxa-note', text: 'Or install the package.' }), npm);
    }
    snippetBody.replaceChildren(code, links, disclosure({ summary: 'other ways', children: extra }));
  };

  const noop = (): void => undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let pending = 0;
  const flashTimers: number[] = [];
  const flash = (show: () => void, clear: () => void, slot: number): void => {
    window.clearTimeout(flashTimers[slot]);
    show();
    flashTimers[slot] = window.setTimeout(clear, SAVED_MS);
  };
  ctx.signal.addEventListener('abort', () => {
    for (const timer of flashTimers) window.clearTimeout(timer);
  });

  const serialize = <T,>(task: () => Promise<T>): Promise<T> => {
    pending += 1;
    syncRemove();
    const run = queue.then(task);
    queue = run.then(noop, noop);
    return run.finally(() => {
      pending -= 1;
      syncRemove();
    });
  };

  const allowHost = (host: string, line: StatusLine): Promise<void> => serialize(async () => {
    try {
      hosts = await saveProjectDomains(app.id, [...hosts, host].join(', '));
      if (!ctx.isCurrent()) return;
      app.domains = hosts.join(', ');
      allowedJustNow = true;
      renderHosts();
      renderStatus();
      statusBody.querySelector<HTMLElement>('.cxa-install-added')?.focus();
    } catch (error) {
      reportFailure(ctx, error, line);
    }
  });

  const renderStatus = (): void => {
    const line = statusLine();
    line.element.classList.add('cxa-install-status');
    const received = data.status?.firstReport ?? null;
    line.info(received ? `✓ first report received${app.first_submission_at ? ` ${shortDate(app.first_submission_at)}` : ''}` : '… waiting for the first report');
    const parts: Node[] = [line.element];
    const blocked = data.status?.recentRejection?.host ?? null;
    if (allowedJustNow) {
      const added = el('p', { class: 'cxa-install-added', role: 'status', text: 'Added. Send the report again.' });
      added.setAttribute('tabindex', '-1');
      parts.push(added);
    } else if (blocked && !member && !hosts.includes(blocked)) {
      const failure = statusLine();
      const allow = button({ label: `allow ${blocked}`, variant: 'secondary', size: 'dense' });
      allow.addEventListener('click', () => {
        if (allow.getAttribute('aria-disabled') === 'true') return;
        allow.setAttribute('aria-disabled', 'true');
        void allowHost(blocked, failure).finally(() => allow.removeAttribute('aria-disabled'));
      });
      const box = notice({ message: `We saw reports from ${blocked} in the last 24 hours. ${app.name} doesn't allow it yet.`, action: allow });
      box.classList.add('cxa-install-blocked');
      parts.push(box, failure.element);
    }
    statusBody.replaceChildren(...parts);
  };

  const hostStatus = statusLine();
  const hostHints = el('div', { class: 'cxa-install-hints' });
  const hostList = el('div', { class: 'cxa-install-list' });
  const hostField = field({
    id: 'cxa-host',
    label: 'address',
    placeholder: 'app.example.com',
    autocomplete: 'off',
    validate: (value) => (value.trim() === '' ? 'Enter an address like app.example.com.' : null)
  });
  const hostForm = (() => {
    const host = hostField;
    const form: GuardedForm = guardedForm({
      fields: [host],
      submit: button({ label: 'add', variant: 'secondary', type: 'submit' }),
      ariaLabel: 'Add an allowed address',
      successText: null,
      onAuthError: ctx.onAuthError,
      onSubmit: (values) => serialize(async () => {
        window.clearTimeout(flashTimers[0]);
        const typed = values['cxa-host'].trim();
        const before = hosts;
        const stored = await saveProjectDomains(app.id, [...before, typed].join(', '));
        if (!ctx.isCurrent()) return;
        hosts = stored;
        app.domains = stored.join(', ');
        const added = stored.filter((entry) => !before.includes(entry));
        if (added.length === 0) throw new Error('That address is already on the list.');
        host.input.value = '';
        tracker.saved();
        allowedJustNow = false;
        renderHosts();
        renderStatus();
        const typedSet = new Set(typed.split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean));
        const rewritten = added.filter((entry) => !typedSet.has(entry));
        if (rewritten.length > 0) form.setStatus(`Saved as ${rewritten.join(', ')} (we keep the host only).`);
        else flash(() => form.setStatus(SAVED_TEXT), () => form.setStatus(null), 0);
      })
    });
    const tracker = trackDirty(guard, form.root, 'address', () => fieldsKey([host.input]));
    return form;
  })();

  const hostsBody = el('div', { class: 'cxa-install-addresses' }, [hostHints, hostList, hostStatus.element, hostForm.root]);

  const removeHost = (target: string, line: StatusLine): Promise<void> => serialize(async () => {
    try {
      const index = hosts.indexOf(target);
      hosts = await saveProjectDomains(app.id, hosts.filter((entry) => entry !== target).join(', '));
      if (!ctx.isCurrent()) return;
      app.domains = hosts.join(', ');
      renderHosts();
      flash(() => line.info('✓ removed'), () => line.clear(), 1);
      const buttons = Array.from(hostList.querySelectorAll<HTMLButtonElement>('.cxa-install-host button'));
      if (hosts.length > 1 && buttons.length > 0) buttons[Math.min(index, buttons.length - 1)].focus();
      else hostField.input.focus();
    } catch (error) {
      reportFailure(ctx, error, line);
    }
  });

  function syncRemove(): void {
    const locked = pending > 0 || hosts.length <= 1;
    for (const remove of hostList.querySelectorAll<HTMLButtonElement>('.cxa-install-host button')) {
      if (locked) remove.setAttribute('aria-disabled', 'true');
      else remove.removeAttribute('aria-disabled');
    }
  }

  function renderHosts(): void {
    const list = el('ul', { class: 'cxa-install-hosts' });
    for (const entry of hosts) {
      const remove = button({ label: 'remove', variant: 'danger', size: 'dense' });
      if (hosts.length === 1) remove.title = LAST_ADDRESS;
      remove.addEventListener('click', () => {
        if (pending > 0 || hosts.length <= 1) return;
        void removeHost(entry, hostStatus);
      });
      list.append(el('li', { class: 'cxa-install-host' }, [el('span', { class: 'cxa-install-host-name', text: entry }), remove]));
    }
    const hints: Node[] = [el('p', { class: 'cxa-note', text: HOST_HINT })];
    if (hosts.includes('localhost')) hints.push(el('p', { class: 'cxa-note', text: LOCALHOST_HINT }));
    hostHints.replaceChildren(...hints);
    hostList.replaceChildren(hosts.length > 0 ? list : el('p', { class: 'cxa-note', text: 'No addresses yet.' }));
    syncRemove();
  }

  const snippetSection = pageSection({
    heading: 'Snippet',
    level: 2,
    description: 'Add this once to the page layout your whole app uses.',
    children: [snippetBody, statusBody]
  });
  renderSnippet();
  renderStatus();
  body.append(pageDescription('Put the widget in your app, and choose where reports may come from.'), snippetSection);

  if (member) {
    body.append(el('p', { class: 'cxa-note cxa-install-managed', text: MEMBER_NOTE }));
    return;
  }

  renderHosts();
  body.append(pageSection({ heading: 'Allowed addresses', level: 2, children: [hostsBody] }));
  body.append(tokensSection());
  body.append(botSection());

  function tokensSection(): HTMLElement {
    const tableHost = el('div', { class: 'cxa-install-table' });
    const created = el('div', { class: 'cxa-install-new-token' });
    const tokenStatus = statusLine();

    const focusMore = (id: string): void => {
      tableHost.querySelector<HTMLElement>(`[id="cxa-token-more-${id}"]`)?.focus();
    };

    const refresh = async (): Promise<void> => {
      try {
        tokens = (await listTokens(app.id)).items.filter((item) => item.revoked_at === null);
        if (!ctx.isCurrent()) return;
        renderTable();
        renderSnippet();
      } catch (error) {
        reportFailure(ctx, error, tokenStatus);
      }
    };

    const confirmRevoke = (token: AppToken): void => {
      const name = token.name || 'this token';
      openModal({
        eyebrow: 'revoke token',
        title: `Revoke ${name}?`,
        body: [el('p', { text: 'Pages that use this token stop sending reports at once.' })],
        tone: 'danger',
        labels: { close: 'Close', cancel: 'cancel', confirm: 'revoke token', actionFailed: 'Could not revoke the token.' },
        onClose: (reason) => {
          if (reason === 'confirm' && ctx.isCurrent()) newToken.focus();
        },
        onConfirm: async () => {
          try {
            await deleteToken(token.id);
          } catch (error) {
            const failure = modalFailure(ctx, error);
            if (failure) throw failure;
            return;
          }
          if (ctx.isCurrent()) await refresh();
        }
      });
    };

    const openRename = (token: AppToken, opener: HTMLElement | null): void => {
      const nameField = field({ id: 'cxa-token-name', label: 'token name', value: token.name, autocomplete: 'off' });
      const handle = openModal({
        eyebrow: 'rename',
        title: 'Rename app token',
        body: [nameField.root],
        size: 'form',
        opener,
        labels: { close: 'Close', cancel: 'cancel', confirm: 'save', actionFailed: 'Could not rename the token.' },
        onClose: (reason) => {
          if (reason === 'confirm' && ctx.isCurrent()) focusMore(token.id);
        },
        onConfirm: async () => {
          const name = nameField.value().trim();
          if (name === '') throw new Error('Give the token a name.');
          try {
            await renameToken(token.id, name);
          } catch (error) {
            const failure = modalFailure(ctx, error);
            if (failure) throw failure;
            return;
          }
          if (ctx.isCurrent()) await refresh();
        }
      });
      nameField.input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        handle.confirmButton.click();
      });
    };

    const changeMode = async (token: AppToken, mode: AppToken['mode']): Promise<void> => {
      if (token.mode === mode) return;
      try {
        await setTokenMode(token.id, mode);
        if (!ctx.isCurrent()) return;
        await refresh();
        focusMore(token.id);
      } catch (error) {
        reportFailure(ctx, error);
      }
    };

    const menuFor = (token: AppToken): HTMLElement => {
      const items = (): ActionItem[] => [
        { id: 'rename', label: 'rename…', run: () => openRename(token, tableHost.querySelector<HTMLElement>(`[id="cxa-token-more-${token.id}"]`)) },
        { id: 'standard', label: modeWords('passive'), tag: token.mode === 'passive' ? 'current' : undefined, run: () => void changeMode(token, 'passive') },
        { id: 'session', label: modeWords('active'), tag: token.mode === 'active' ? 'current' : undefined, run: () => void changeMode(token, 'active') }
      ];
      return actionMenu({ id: `cxa-token-more-${token.id}`, label: 'more', ariaLabel: `More for ${token.name || 'this token'}`, items, size: 'dense' }).root;
    };

    function renderTable(): void {
      const table = dataTable<AppToken>({
        label: 'App tokens',
        rows: tokens,
        rowKey: (token) => token.id,
        empty: 'No app tokens yet.',
        columns: [
          {
            key: 'name',
            label: 'name',
            cell: (token) => {
              const cell = el('span', { class: 'cxa-install-token-name', text: token.name || 'untitled', title: token.name });
              if (token.mode === 'active') cell.append(' ', tag('test session', ''));
              return cell;
            }
          },
          { key: 'created', label: 'created', cell: (token) => shortDate(token.created_at) },
          { key: 'used', label: 'last used', cell: (token) => (token.lastUsedAt ? agoText(token.lastUsedAt, Date.now()) : 'never') },
          {
            key: 'actions',
            label: 'actions',
            align: 'end',
            cell: (token) => {
              const revoke = button({ label: 'revoke', variant: 'danger', size: 'dense', onClick: () => confirmRevoke(token) });
              const copy = copyButton({ label: 'copy token', text: token.token, variant: 'secondary', size: 'dense' });
              return el('span', { class: 'cxa-install-token-actions' }, [copy.root, revoke, menuFor(token)]);
            }
          }
        ]
      });
      tableHost.replaceChildren(table);
    }

    const newToken = button({ label: 'new token', variant: 'secondary' });
    newToken.addEventListener('click', () => {
      if (newToken.getAttribute('aria-busy') === 'true') return;
      newToken.setAttribute('aria-busy', 'true');
      tokenStatus.clear();
      void createToken(app.id).then(
        async (minted) => {
          if (!ctx.isCurrent()) return;
          const shown = field({ id: 'cxa-new-token', label: 'new app token', readOnly: true, copyLabel: 'copy', value: minted.token });
          created.replaceChildren(shown.root);
          await refresh();
          shown.input.focus();
        },
        (error: unknown) => reportFailure(ctx, error, tokenStatus)
      ).finally(() => newToken.removeAttribute('aria-busy'));
    });

    renderTable();
    return pageSection({
      heading: 'App tokens',
      level: 2,
      description: 'Public: they go in your page and are safe to ship.',
      children: [tableHost, created, el('div', { class: 'cxa-install-token-footer' }, [newToken, tokenStatus.element])]
    });
  }

  function botSection(): HTMLElement {
    const line = el('p', { class: 'cxa-install-bot', text: '' });
    const paint = (): void => {
      line.textContent = botProtectionReady(app) ? 'on · Turnstile checks each report' : 'setting up · reports are accepted once it is ready';
    };
    paint();
    const advancedBody = el('div', { class: 'cxa-install-advanced' });
    const settings: SettingsCtx = {
      container: advancedBody,
      isCurrent: ctx.isCurrent,
      onAuthError: ctx.onAuthError,
      projectId: app.id,
      onProjectChanged: ctx.appRenamed,
      onDeleted: () => void ctx.appsChanged(),
      onGoIntegrations: () => ctx.go({ page: 'settings', section: 'integrations' }),
      installation: { show: () => undefined, dispose: () => undefined, updateTokens: () => undefined, updateProject: paint }
    };
    advancedBody.append(buildTurnstileCard(settings, app));
    advancedBody.addEventListener('settings-draft-change', () => guard.setDirty('turnstile', advancedBody.querySelector('[data-dirty="true"]') !== null));
    return pageSection({ heading: 'Bot protection', level: 2, children: [line, disclosure({ summary: 'advanced bot protection', children: [advancedBody] })] });
  }

}

export const installScreen: ConsoleScreen | null = appScreen<InstallData>({
  className: 'cxa-install',
  title: 'install & domains',
  loadingLabel: 'Loading install settings',
  failureText: "Couldn't load this app's install settings.",
  load: async (app) => {
    const [list, version, status] = await Promise.all([
      listTokens(app.id),
      optional(() => getSdkVersion()),
      optional(() => fetchInstallStatus(app.id))
    ]);
    return { tokens: list.items, version, status };
  },
  render: ({ ctx, app, data, body, guard, member }) => mountInstall(ctx, app, data, body, guard, member)
});
