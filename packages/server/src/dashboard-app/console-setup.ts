import { clearConnectRequest } from './connect-state';
import { buildCanvas } from './console-canvas';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { mountAgentPath } from './console-setup-agent';
import { reportTerminalText } from './console-setup-agent-state';
import { renderChoose } from './console-setup-choose';
import { deferSetup } from './console-setup-flow';
import type { FirstReportFacts, SetupHost, SetupPath } from './console-setup-flow';
import { mountManualPath } from './console-setup-manual';
import { orderedTime } from './console-setup-manual-model';
import { buildSetupMoment, rememberFirstReportSeen } from './console-setup-moment';
import { el } from './dom';
import type { Project } from './projects-api';
import { addProject, getProjectsCache, setActiveProject } from './state';

type Step = 'choose' | 'agent' | 'manual' | 'moment';

const TERMINAL_EYEBROW = 'live · this setup';
const CONTROL = 'a, button, input, select, textarea, summary, [role="button"]';
const LEAVES: Readonly<Record<Exclude<Step, 'manual'>, string>> = { choose: 'Set up', agent: 'Paste this into Claude Code', moment: 'First report' };

function plainClick(event: MouseEvent): boolean {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function controlFocused(ctx: ConsoleScreenContext): boolean {
  const root = ctx.screen.getRootNode();
  const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
  return active instanceof HTMLElement && active.matches(CONTROL);
}

function sentenceCase(text: string): string {
  return text === '' ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function mountSetup(ctx: ConsoleScreenContext): ConsoleScreenHandle {
  const startedAt = Date.now();
  const canvas = buildCanvas({ ink: 'live', art: 'typing' });
  canvas.element.classList.add('cxp-canvas');
  const announcer = el('p', { class: 'sr-only' });
  announcer.setAttribute('role', 'status');
  ctx.screen.replaceChildren(canvas.element, announcer);
  const terminal = canvas.terminal;
  terminal?.setTitle('setup', TERMINAL_EYEBROW);
  terminal?.append({ glyph: '●', text: 'setup started', time: new Date(startedAt).toISOString() });

  let step: Step = 'choose';
  let ready = false;
  let destroyed = false;
  let app: Project | null = null;
  let agentCollected = false;
  let path: AbortController | null = null;
  let stopChoose: (() => void) | null = null;
  let offEnter: (() => void) | null = null;
  let manualRoot: HTMLElement | null = null;
  const loggedReports = new Set<string>();

  const endPath = (): void => {
    path?.abort();
    path = null;
    stopChoose?.();
    stopChoose = null;
    offEnter?.();
    offEnter = null;
  };

  const begin = (next: Step): AbortController => {
    endPath();
    step = next;
    canvas.foot.replaceChildren();
    path = new AbortController();
    return path;
  };

  const settled = (focus: HTMLElement | null): void => {
    if (ready) ctx.chromeChanged();
    if (ready && focus) focus.focus({ preventScroll: true });
  };

  const goInbox = (extra: { id?: string } = {}): void => {
    ctx.go({ page: 'inbox', ...(app ? { project: app.id } : {}), ...extra });
  };

  const host: SetupHost = {
    ctx,
    canvas,
    startedAt,
    appCreated(project) {
      if (destroyed) return;
      app = project;
      if (!getProjectsCache().some((item) => item.id === project.id)) addProject(project);
      setActiveProject(project.id);
      terminal?.setTitle(`setup · ${project.name}`, TERMINAL_EYEBROW);
      void ctx.status.refresh().catch(() => undefined);
    },
    firstReport(facts) {
      if (destroyed) return;
      if (!loggedReports.has(facts.submissionId)) {
        loggedReports.add(facts.submissionId);
        terminal?.append({ glyph: '✓', text: reportTerminalText(facts), time: orderedTime(terminal, new Date().toISOString()) });
      }
      const slot = step === 'manual' ? (manualRoot?.querySelector<HTMLElement>('.cxq-analysis') ?? null) : null;
      showMoment(facts, slot && slot.childElementCount > 0 ? slot : null);
    },
    choosePath(next) {
      if (destroyed) return;
      if (next === 'agent') showAgent();
      else if (next === 'manual') showManual();
      else showChoose();
    },
    finishLater() {
      if (destroyed) return;
      deferSetup();
      goInbox();
    }
  };

  function showChoose(): void {
    begin('choose');
    const root = el('div', { class: 'cxp-step' });
    canvas.paper.replaceChildren(root);
    const view = renderChoose(root, {
      billingHref: ctx.href({ page: 'settings', section: 'billing' }),
      limit: () => {
        const apps = ctx.status.snapshot().apps;
        if (apps.limit === null || apps.limit <= 0 || apps.count < apps.limit) return null;
        const owned = getProjectsCache();
        return { limit: apps.limit, usable: owned.length === 0 || owned.some((item) => !item.archived) };
      },
      subscribe: (listener) => ctx.status.subscribe(() => listener()),
      onChoose: (choice: SetupPath) => host.choosePath(choice)
    });
    stopChoose = view.destroy;
    settled(view.heading);
  }

  function showAgent(): void {
    const controller = begin('agent');
    const root = el('div', {});
    canvas.paper.replaceChildren(root);
    const view = mountAgentPath(host, root, controller.signal, {
      keyCollected: () => {
        agentCollected = true;
      },
      reported: (facts, keep) => {
        loggedReports.add(facts.submissionId);
        showMoment(facts, keep);
      }
    });
    settled(view.heading);
  }

  function manualLeaf(): string {
    const heading = canvas.paper.querySelector<HTMLElement>('h1');
    if (!heading) return LEAVES.choose;
    const copy = heading.cloneNode(true) as HTMLElement;
    copy.querySelector('.cxc-prompt')?.remove();
    const text = (copy.textContent ?? '').trim();
    return text === '' ? LEAVES.choose : sentenceCase(text);
  }

  function showManual(): void {
    const controller = begin('manual');
    const root = el('div', { class: 'cxp-manual' });
    manualRoot = root;
    canvas.paper.replaceChildren(root);
    let leaf = '';
    const observer = new MutationObserver(() => {
      const next = manualLeaf();
      if (next === leaf) return;
      leaf = next;
      ctx.chromeChanged();
    });
    observer.observe(root, { childList: true, subtree: true });
    controller.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    mountManualPath(host, root, controller.signal);
    leaf = manualLeaf();
    settled(null);
  }

  function showMoment(facts: FirstReportFacts, keep: HTMLElement | null): void {
    begin('moment');
    const moment = buildSetupMoment({
      ctx,
      facts,
      appId: app?.id ?? null,
      appName: app?.name ?? null,
      agentCollected: () => agentCollected,
      openIt: () => goInbox({ id: facts.submissionId }),
      startAgentPath: () => showAgent(),
      dismiss: () => host.finishLater()
    });
    canvas.paper.replaceChildren(moment.element, ...(keep ? [keep] : []));
    announcer.textContent = moment.announcement;
    if (app) rememberFirstReportSeen(app.id);
    offEnter = ctx.keys.register([{ id: 'open-first-report', keys: ['Enter'], group: 'everywhere', label: 'open the first report', when: () => !controlFocused(ctx), run: () => { moment.primary(); return true; } }]);
    settled(moment.heading);
  }

  const later = el('a', { href: ctx.href({ page: 'inbox' }), text: 'finish later →' });
  later.addEventListener('click', (event) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    host.finishLater();
  });
  canvas.setSwitchLink(el('span', {}, [el('span', { text: 'you can come back to this · ' }), later]));

  const teardown = (): void => {
    if (destroyed) return;
    destroyed = true;
    endPath();
    clearConnectRequest();
    canvas.destroy();
  };
  ctx.signal.addEventListener('abort', teardown, { once: true });

  showChoose();
  ready = true;

  return {
    titleLeaf: () => (step === 'manual' ? manualLeaf() : LEAVES[step]),
    onEscape: () => false,
    destroy: teardown
  };
}

export const setupScreen: ConsoleScreen = {
  needsProject: false,
  mount(ctx) {
    if (ctx.isMember()) {
      ctx.go({ page: 'inbox' }, { replace: true });
      return;
    }
    return mountSetup(ctx);
  }
};
