import { resolveWidgetTheme } from '../../../shared/src/widget-theme';
import type { WidgetTheme } from '@testosaurus/shared';
import { fetchAccountAccess } from './access-api';
import { consoleFailureText } from './console-form';
import { card, createLeaveGuard, scopeLabel, statusLine } from './console-kit';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { createWidgetControls } from './console-widget-controls';
import type { WidgetControls, WidgetPanelId } from './console-widget-controls';
import {
  DISCARDED_TEXT,
  RESET_TEXT,
  UPGRADE_NEEDED_TEXT,
  actionView,
  brandingAfterReset,
  cloneTheme,
  defaultTheme,
  draftState,
  saveBody,
  themeAfterSave
} from './console-widget-model';
import { reporterContactCard } from './console-settings-reporter-contact';
import { createPreviewPane } from './console-widget-preview-pane';
import { el } from './dom';
import { ApiError, AuthError } from './http';
import { fetchProjects, updateProjectWidgetTheme } from './projects-api';
import type { Project } from './projects-api';
import { createLoadController } from './skeleton';
import { button, buttonLink, pageHeader, tabs } from './ui';
import type { WidgetPreviewStage } from './widget-preview';

const PANELS: ReadonlyArray<{ id: WidgetPanelId; label: string }> = [
  { id: 'launcher', label: 'launcher' },
  { id: 'appearance', label: 'appearance' },
  { id: 'wording', label: 'wording' },
  { id: 'capture', label: 'capture' }
];

interface Loaded {
  app: Project;
  isFree: boolean;
  isOwner: boolean;
}

async function loadWidget(ctx: ConsoleScreenContext): Promise<Loaded> {
  const projects = await fetchProjects();
  const app = projects.items.find((item) => item.id === ctx.projectId);
  if (!app) throw new Error('App not found');
  let response = ctx.access();
  if (!response?.access) response = await fetchAccountAccess();
  if (!response.access) throw new Error('Plan unavailable');
  return { app, isFree: response.access.effectivePlan === 'free', isOwner: response.workspaceRole !== 'member' };
}

function failureOf(error: unknown): string {
  if (error instanceof ApiError && error.status === 403 && error.code === 'upgrade_required') return UPGRADE_NEEDED_TEXT;
  return consoleFailureText(error);
}

function mountEditor(ctx: ConsoleScreenContext, body: HTMLElement, header: HTMLElement, loaded: Loaded, onDestroy: (run: () => void) => void): void {
  const { app, isFree, isOwner } = loaded;
  const guard = createLeaveGuard(ctx.signal);
  let seeded: WidgetTheme = resolveWidgetTheme(app.widgetTheme);
  let draft: WidgetTheme = cloneTheme(seeded);
  let savedBranding = isFree || (app.showBranding ?? true);
  let showBranding = savedBranding;
  let saving = false;

  const pane = createPreviewPane({ theme: draft, showBranding, stage: 'compose' });
  const plansHref = ctx.href({ page: 'settings', section: 'billing' });

  const refresh = (stage?: WidgetPreviewStage): void => {
    if (stage) pane.setStage(stage);
    pane.update(draft, showBranding);
    controls.sync();
    syncActions();
  };

  const controls: WidgetControls = createWidgetControls({
    isFree,
    isOwner,
    plansHref,
    draft: () => draft,
    showBranding: () => showBranding,
    change: (patch, stage) => {
      draft = { ...draft, ...patch };
      status.clear();
      refresh(stage);
    },
    setBranding: (on) => {
      showBranding = on;
      status.clear();
      refresh();
    }
  });

  const panels = Object.fromEntries(PANELS.map((item) => [item.id, controls.panels[item.id]])) as Record<WidgetPanelId, HTMLElement>;
  const tabControl = tabs({
    kind: 'panels',
    label: 'widget editor',
    idPrefix: 'cxw',
    items: PANELS.map((item) => ({ id: item.id, label: item.label })),
    selected: 'launcher',
    panels,
    onSelect: (id) => {
      if (id === 'capture') pane.setStage('consent');
    }
  });

  const status = statusLine();
  const hint = el('p', { class: 'cxw-hint', role: 'status' });
  const draftBadge = el('p', { class: 'cxw-draft', role: 'status' });
  const save = button({ label: 'save', variant: 'primary', id: 'cxw-save', onClick: () => void persist() });
  const plans = isFree && isOwner ? buttonLink({ label: 'see plans ↗', href: plansHref, variant: 'primary' }) : null;
  if (plans) plans.id = 'cxw-plans';
  const basics = button({ label: 'save basics', variant: isOwner ? 'secondary' : 'primary', id: 'cxw-save-basics', onClick: () => void persist() });
  const discard = button({ label: 'discard changes', variant: 'ghost', id: 'cxw-discard', onClick: () => restore(false) });
  const reset = button({ label: 'reset to defaults', variant: 'ghost', id: 'cxw-reset', onClick: () => restore(true) });
  const actions = el('div', { class: 'cxw-actions' }, plans ? [save, plans, basics, discard, reset] : [save, basics, discard, reset]);

  const stateNow = () => draftState({ seeded, draft, savedBranding, showBranding, isFree });

  const syncActions = (): void => {
    const state = stateNow();
    const view = actionView(isFree, state);
    guard.setDirty('widget', state.dirty);
    section.dataset.dirty = String(state.dirty);
    draftBadge.textContent = state.dirty ? (isFree && state.proChanged ? 'unsaved changes · includes Pro preview' : 'unsaved changes') : '';
    hint.textContent = view.hint ?? '';
    const proMode = view.mode === 'free-pro';
    save.hidden = proMode;
    save.disabled = !view.canSave;
    if (plans) plans.hidden = !proMode;
    basics.hidden = !proMode;
    basics.disabled = !view.canSaveBasics;
    discard.hidden = !state.dirty;
  };

  const syncInputs = (): void => {
    controls.syncInputs();
  };

  const keepFocus = (focused: HTMLElement | null): void => {
    if (!focused) return;
    const usable = focused.isConnected && !focused.hidden && !(focused as HTMLButtonElement).disabled;
    (usable ? focused : tabControl.tabs.find((node) => node.getAttribute('aria-selected') === 'true'))?.focus();
  };

  const focusedInEditor = (): HTMLElement | null => {
    const scope = section.getRootNode() as Document | ShadowRoot;
    return scope.activeElement instanceof HTMLElement && section.contains(scope.activeElement) ? scope.activeElement : null;
  };

  const restore = (defaults: boolean): void => {
    const focused = focusedInEditor();
    draft = defaults ? defaultTheme() : cloneTheme(seeded);
    showBranding = brandingAfterReset(defaults, isOwner, savedBranding);
    syncInputs();
    refresh();
    status.info(defaults ? RESET_TEXT : DISCARDED_TEXT);
    keepFocus(focused);
  };

  const persist = async (): Promise<void> => {
    if (saving) return;
    const state = stateNow();
    const view = actionView(isFree, state);
    if (!view.canSave && !view.canSaveBasics) return;
    const request = saveBody(isFree, state, showBranding);
    saving = true;
    let succeeded = false;
    const focused = focusedInEditor();
    const fields = Array.from(section.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button'));
    const before = fields.map((node) => node.disabled);
    fields.forEach((node) => {
      node.disabled = true;
    });
    status.info('Saving…');
    try {
      const response = await updateProjectWidgetTheme(app.id, request.patch, request.branding);
      if (!ctx.isCurrent()) return;
      seeded = resolveWidgetTheme(response.widgetTheme);
      draft = themeAfterSave(isFree, seeded, draft);
      if (request.branding !== undefined) savedBranding = request.branding;
      app.widgetTheme = cloneTheme(seeded);
      app.showBranding = savedBranding;
      status.saved();
      succeeded = true;
    } catch (error) {
      if (!ctx.isCurrent()) return;
      if (error instanceof AuthError) {
        ctx.onAuthError();
        return;
      }
      status.error(failureOf(error));
    } finally {
      saving = false;
      fields.forEach((node, index) => {
        node.disabled = before[index];
      });
      if (ctx.isCurrent()) {
        if (succeeded) syncInputs();
        refresh();
        keepFocus(focused);
      }
    }
  };

  const children: Node[] = [];
  if (controls.proNote) children.push(controls.proNote);
  children.push(tabControl.root, ...PANELS.map((item) => panels[item.id]));
  const section = card({
    heading: 'Customise the widget',
    level: 2,
    id: 'cxw-editor',
    children,
    footer: [actions, hint, status.element]
  });
  section.querySelector('.cxk-card-head')?.append(draftBadge);

  const layout = el('div', { class: 'cxw-layout' }, [el('div', { class: 'cxw-main' }, [header, section, reporterContactCard(ctx, app, guard, isOwner)]), el('div', { class: 'cxw-aside' }, [pane.root])]);
  body.replaceChildren(layout);
  refresh();
  onDestroy(() => {
    guard.dispose();
    controls.destroy();
    pane.destroy();
  });
}

export const widgetScreen: ConsoleScreen | null = {
  needsProject: true,
  mount(ctx: ConsoleScreenContext): ConsoleScreenHandle {
    const root = el('div', { class: 'cx-page cxw-page' });
    const body = el('div', { class: 'cxw-body' });
    const header = pageHeader({ title: 'widget', scope: scopeLabel('app', ctx.appName) });
    root.append(header, body);
    ctx.screen.replaceChildren(root);

    let cleanup: (() => void) | null = null;
    const release = (): void => {
      cleanup?.();
      cleanup = null;
    };

    const controller = createLoadController<Loaded>({
      container: body,
      shape: 'settings',
      loadingLabel: 'Loading widget settings',
      failureText: "Couldn't load the widget settings.",
      onFailure: (error) => {
        if (error instanceof AuthError) ctx.onAuthError();
      },
      load: () => loadWidget(ctx),
      render: (loaded) => {
        if (!ctx.isCurrent()) return;
        release();
        const heading = header.querySelector('h1');
        const headingHadFocus = heading !== null && (heading.getRootNode() as ShadowRoot | Document).activeElement === heading;
        mountEditor(ctx, body, header, loaded, (run) => {
          cleanup = run;
        });
        if (headingHadFocus) heading.focus({ preventScroll: true });
      }
    });
    void controller.run();

    const dispose = (): void => {
      controller.dispose();
      release();
    };
    ctx.signal.addEventListener('abort', dispose, { once: true });
    return { destroy: dispose };
  }
};
