import { fetchProjects } from './projects-api';
import type { Project } from './projects-api';
import { consoleFailureText } from './console-form';
import { createLeaveGuard, scopeLabel } from './console-kit';
import type { LeaveGuard, StatusLine } from './console-kit';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { el } from './dom';
import { AuthError } from './http';
import { createLoadController, loadErrorBlock } from './skeleton';
import { pageHeader } from './ui';

export interface AppPageOptions<T> {
  className: string;
  title: string;
  loadingLabel: string;
  failureText: string;
  load?: (app: Project, member: boolean) => Promise<T>;
  render: (page: AppPage<T>) => void;
}

export interface AppPage<T> {
  ctx: ConsoleScreenContext;
  app: Project;
  data: T;
  body: HTMLElement;
  guard: LeaveGuard;
  member: boolean;
}

export interface DirtyTracker {
  saved(): void;
}

const MISSING_APP_TEXT = "We couldn't find this app.";
const MISSING_APP_HINT = 'It may have been deleted. Pick another app from the switcher.';

export async function findApp(projectId: string | null): Promise<Project | null> {
  const { items } = await fetchProjects();
  return items.find((item) => item.id === projectId) ?? null;
}

export function appScreen<T = null>(options: AppPageOptions<T>): ConsoleScreen {
  return {
    needsProject: true,
    mount(ctx) {
      return mountAppPage(ctx, options);
    }
  };
}

function mountAppPage<T>(ctx: ConsoleScreenContext, options: AppPageOptions<T>): ConsoleScreenHandle {
  const root = el('div', { class: `cx-page cxa-page ${options.className}` });
  const body = el('div', { class: 'cxa-body' });
  root.append(pageHeader({ title: options.title, scope: scopeLabel('app', ctx.appName) }), body);
  ctx.screen.replaceChildren(root);
  const guard = createLeaveGuard(ctx.signal);

  interface Loaded {
    app: Project | null;
    data: T;
  }

  const controller = createLoadController<Loaded>({
    container: body,
    shape: 'settings',
    loadingLabel: options.loadingLabel,
    failureText: options.failureText,
    load: async () => {
      const app = await findApp(ctx.projectId);
      if (!app) return { app: null, data: null as T };
      return { app, data: options.load ? await options.load(app, ctx.isMember()) : (null as T) };
    },
    onFailure: (error) => {
      if (error instanceof AuthError) ctx.onAuthError();
    },
    render: ({ app, data }) => {
      if (!ctx.isCurrent()) return;
      body.replaceChildren();
      if (!app) {
        body.append(loadErrorBlock({ failureText: MISSING_APP_TEXT, hintText: MISSING_APP_HINT }, () => void controller.run()).element);
        return;
      }
      options.render({ ctx, app, data, body, guard, member: ctx.isMember() });
    }
  });
  void controller.run();
  return { destroy: () => controller.dispose() };
}

export function trackDirty(guard: LeaveGuard, card: HTMLElement, key: string, read: () => string): DirtyTracker {
  let baseline = read();
  card.dataset.dirty = 'false';
  const sync = (): void => {
    const dirty = read() !== baseline;
    card.dataset.dirty = String(dirty);
    guard.setDirty(key, dirty);
  };
  card.addEventListener('input', sync);
  card.addEventListener('change', sync);
  return {
    saved: () => {
      baseline = read();
      sync();
    }
  };
}

export function fieldsKey(inputs: ReadonlyArray<HTMLInputElement>): string {
  return JSON.stringify(inputs.map((input) => (input.type === 'checkbox' ? input.checked : input.value)));
}

export function pageDescription(textValue: string): HTMLParagraphElement {
  return el('p', { class: 'cxa-desc', text: textValue });
}

export function routeAuth(ctx: ConsoleScreenContext, error: unknown): boolean {
  if (!(error instanceof AuthError)) return false;
  ctx.onAuthError();
  return true;
}

export function reportFailure(ctx: ConsoleScreenContext, error: unknown, line?: StatusLine): void {
  if (error instanceof AuthError) {
    ctx.onAuthError();
    return;
  }
  const message = consoleFailureText(error);
  if (line) line.error(message);
  else ctx.toast(message, 'error');
}

export function modalFailure(ctx: ConsoleScreenContext, error: unknown): Error | null {
  if (error instanceof AuthError) {
    ctx.onAuthError();
    return null;
  }
  return new Error(consoleFailureText(error));
}
