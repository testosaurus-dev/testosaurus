import { card, disclosure, keyValueRows, scopeLabel } from './console-kit';
import { guardedForm } from './console-form';
import { KEY_KINDS, keysTable } from './console-agent-team-keys';
import { confirmAction, focusHeading, internalLink, mutedLine, pageLoad } from './console-agent-team-parts';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { el } from './dom';
import { AuthError } from './http';
import { fetchManagementKeys, mintBootstrapToken, mintManagementKey, revokeManagementKey } from './keys-api';
import type { ManagementKey, ManagementKeyScope, MintedManagementKey } from './keys-api';
import { fetchProjects } from './projects-api';
import { operatorOriginsCard } from './console-operator-origins';
import { buildAgentPrompt, connectOneLiner, pluginInstallBlock } from './settings-connect-agent';
import { button, codeBlock, copyButton, field, pageHeader } from './ui';

const INTRO = 'Your coding agent reads issues and records fixes with an access key. App tokens are different: they go in your page.';
const KIND_ID = 'cxu-key-kind';

function connectLine(): { node: HTMLElement; copy: () => Promise<boolean> } {
  const copier = copyButton({ label: 'copy line', hint: 'C', text: connectOneLiner(window.location.origin), variant: 'secondary', size: 'dense' });
  const pre = el('pre', { class: 'ui-code-scroll cxu-agent-line' }, [el('code', { text: connectOneLiner(window.location.origin) })]);
  pre.setAttribute('tabindex', '0');
  pre.setAttribute('role', 'group');
  pre.setAttribute('aria-label', 'agent connect line');
  const code = el('div', { class: 'ui-code cxu-agent-code' }, [pre, copier.root]);
  return { node: el('div', { class: 'cxu-agent-connect' }, [code, pluginInstallBlock('cxu-muted')]), copy: copier.copy };
}

function setupPromptForm(ctx: ConsoleScreenContext): HTMLElement {
  const intent = field({
    id: 'cxu-agent-intent',
    label: 'what should your agent do? (optional)',
    hint: 'Without it the agent gets a triage key: it reads issues and records fixes. With it the agent gets a full-access key and can change settings.'
  });
  const generate = button({ label: 'generate prompt', variant: 'secondary', type: 'submit' });
  const result = el('div', { class: 'cxu-agent-prompt' });
  const form = guardedForm({
    fields: [intent],
    submit: generate,
    successText: null,
    onAuthError: () => ctx.onAuthError(),
    onSubmit: async (values) => {
      const text = (values['cxu-agent-intent'] ?? '').trim();
      const wanted = text === '' ? null : text;
      const minted = await mintBootstrapToken(wanted);
      if (!ctx.isCurrent()) return;
      const prompt = codeBlock({ code: buildAgentPrompt(window.location.origin, minted.token, wanted), ariaLabel: 'one-time setup prompt', copyLabel: 'copy prompt' });
      prompt.classList.add('cxu-prose');
      result.replaceChildren(
        prompt,
        mutedLine('Shown once. Generate a new prompt if you lose it.')
      );
    },
    ariaLabel: 'generate a one-time setup prompt'
  });
  return el('div', { class: 'cxu-agent-setup' }, [
    el('p', { class: 'cxu-agent-setup-title', text: 'one-time setup prompt' }),
    mutedLine("Single-use, expires in 30 minutes. Don't share it."),
    form.root,
    result
  ]);
}

function connectCard(ctx: ConsoleScreenContext): { card: HTMLElement; copy: () => Promise<boolean> } {
  const line = connectLine();
  const other = disclosure({ summary: 'other ways', children: [setupPromptForm(ctx)] });
  const reference = el('a', { class: 'cxu-link', href: '/docs/agent-skill.md', text: 'agent skill reference ↗' });
  reference.setAttribute('target', '_blank');
  reference.setAttribute('rel', 'noopener');
  const section = card({
    heading: 'Connect a coding agent',
    level: 2,
    id: 'cxu-agent-connect',
    children: [line.node, mutedLine("Paste it into Claude Code in your app's folder. You approve the request in this browser."), other, el('p', { class: 'cxu-muted' }, [reference])]
  });
  return { card: section, copy: line.copy };
}

function newKeyForm(ctx: ConsoleScreenContext, once: HTMLElement, reload: () => Promise<void>): HTMLElement {
  const name = field({
    id: 'cxu-key-name',
    label: 'key name',
    validate: (value) => (value.trim() === '' ? 'Enter a name for the key.' : null)
  });
  const kind = el('select', { id: KIND_ID, class: 'cxu-select' }, KEY_KINDS.map((item) => el('option', { value: item.scope, text: item.label })));
  kind.value = KEY_KINDS[0].scope;
  const hint = el('p', { id: `${KIND_ID}-hint`, class: 'cxu-muted cxu-key-kind-hint', text: KEY_KINDS[0].hint });
  kind.setAttribute('aria-describedby', hint.id);
  const label = el('label', { class: 'cxu-kind-label', text: 'kind' });
  label.setAttribute('for', KIND_ID);
  kind.addEventListener('change', () => {
    hint.textContent = KEY_KINDS.find((item) => item.scope === kind.value)?.hint ?? '';
  });
  const create = button({ label: 'create key', variant: 'secondary', type: 'submit' });
  const form = guardedForm({
    fields: [name],
    controls: [el('div', { class: 'cxu-kind' }, [label, kind, hint])],
    values: () => ({ kind: kind.value }),
    submit: create,
    successText: null,
    onAuthError: () => ctx.onAuthError(),
    ariaLabel: 'create an access key',
    onSubmit: async (values) => {
      const minted = await mintManagementKey(values['cxu-key-name'].trim(), values.kind as ManagementKeyScope);
      if (!ctx.isCurrent()) return;
      name.input.value = '';
      once.replaceChildren(shownOnce(minted));
      await reload();
    }
  });
  return el('div', { class: 'cxu-agent-new' }, [el('h3', { class: 'cxu-agent-new-title', text: 'New key' }), form.root]);
}

function shownOnce(minted: MintedManagementKey): HTMLElement {
  const copier = copyButton({ label: 'copy key', text: minted.key, size: 'dense' });
  return el('div', { class: 'cxu-agent-once', role: 'group', 'aria-label': 'new access key' }, [
    el('div', { class: 'cxu-agent-once-row' }, [el('code', { class: 'cxu-agent-once-key', text: minted.key }), copier.root]),
    el('p', { class: 'cxu-agent-once-note', role: 'status', text: "Copy it now. You won't see it again." })
  ]);
}

function kindExplainer(): HTMLElement {
  return disclosure({
    summary: 'what can each key do?',
    children: [keyValueRows(KEY_KINDS.map((kind) => [kind.label, kind.hint] as const))]
  });
}

function keysCard(ctx: ConsoleScreenContext): HTMLElement {
  const body = el('div', { class: 'cxu-agent-keys' });
  const once = el('div', { class: 'cxu-agent-once-slot' });
  const revokeKey = (key: ManagementKey, opener: HTMLButtonElement): void => {
    confirmAction({
      ctx,
      opener,
      eyebrow: 'revoke key',
      title: `Revoke ${key.name || 'untitled key'}?`,
      body: 'Your agent loses access at once.',
      confirm: 'revoke key',
      failure: "Couldn't revoke this key. Try again.",
      run: () => revokeManagementKey(key.id),
      then: async () => {
        await load.reload();
        if (ctx.isCurrent()) focusHeading(body.parentElement);
        void ctx.status.refresh();
      }
    });
  };
  const load = pageLoad<{ keys: ManagementKey[]; appNames: string[] }>({
    ctx,
    container: body,
    loadingLabel: 'Loading access keys',
    failureText: "Couldn't load your access keys.",
    rows: 2,
    load: async () => {
      const [keys, apps] = await Promise.all([fetchManagementKeys(), fetchProjects().catch((error: unknown) => {
        if (error instanceof AuthError) throw error;
        return null;
      })]);
      return { keys: keys.items, appNames: apps ? apps.items.map((app) => app.name) : [] };
    },
    render: ({ keys, appNames }) => body.replaceChildren(keysTable({ keys, appNames, nowMs: Date.now(), onRevoke: revokeKey }))
  });
  void load.controller.run();
  return card({
    heading: 'Access keys',
    level: 2,
    id: 'cxu-agent-keys',
    children: [body, once, newKeyForm(ctx, once, load.reload), kindExplainer()]
  });
}

function memberView(ownerEmail: string | null): HTMLElement {
  const owner = ownerEmail ? `Your workspace owner ${ownerEmail} manages agent access.` : 'The workspace owner manages agent access.';
  return card({ heading: 'Agent access', level: 2, id: 'cxu-agent-managed', children: [mutedLine(owner)] });
}

export const agentScreen: ConsoleScreen = {
  needsProject: false,
  mount(ctx): ConsoleScreenHandle {
    const root = el('div', { class: 'cx-page cxu-page cxu-agent' }, [pageHeader({ title: 'agent access', scope: scopeLabel('account', null) })]);
    ctx.screen.replaceChildren(root);
    if (ctx.isMember()) {
      root.append(memberView(ctx.access()?.ownerEmail ?? null));
      return {};
    }
    const connect = connectCard(ctx);
    const installLink = internalLink(ctx.href({ page: 'settings', section: 'install' }), 'install & domains');
    const tokens = el('p', { class: 'cxu-muted' });
    tokens.append("App tokens for your page live in each app's ", installLink, '.');
    root.append(mutedLine(INTRO, 'cxu-agent-intro'), connect.card, keysCard(ctx), tokens);
    if (ctx.isOperator()) root.append(operatorOriginsCard(ctx));
    ctx.keys.register([{ id: 'copy-connect-line', keys: ['c'], group: 'everywhere', label: 'copy the agent connect line', run: () => { void connect.copy(); return true; } }]);
    return {
      keyHints: () => (ctx.keys.singleKeysEnabled() ? [{ keys: 'c', label: 'copy line' }, { keys: 'g i', label: 'inbox' }, { keys: '?', label: 'all keys' }] : null)
    };
  }
};
