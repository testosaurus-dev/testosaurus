import { vi } from 'vitest';
import type { AccountAccessResponse } from './access-api';
import type { Project } from './api';
import { createFixture, installFetch, narrowViewport, press as pressOn, settle, shutdown } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { consoleHref, inboxHrefOf, readConsoleLocation } from './console-routes';
import type { ConsoleTarget } from './console-routes';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle, ConsoleToastOptions, ConsoleToastTone } from './console-screen';
import type { StatusSnapshot } from './console-status';
import type { KeyBinding } from './keyboard';

export interface ScreenTestOptions {
  search?: string;
  fixture?: Fixture;
  member?: boolean;
  narrow?: boolean;
  width?: number;
  snapshot?: Partial<StatusSnapshot>;
  projectId?: string | null;
  appName?: string | null;
}

export interface ScreenCalls {
  go: Array<{ target: ConsoleTarget; replace: boolean }>;
  goHref: Array<{ href: string; replace: boolean }>;
  setParams: Array<{ patch: Record<string, string | null>; mode: 'push' | 'replace' }>;
  toasts: Array<{ message: string; tone?: ConsoleToastTone; options?: ConsoleToastOptions }>;
  immersive: boolean[];
  chrome: number;
  appsChanged: number;
  renamed: Array<{ id: string; name: string }>;
  created: number;
  authErrors: number;
  keySheets: number;
}

export interface ScreenTest {
  root: ShadowRoot;
  ctx: ConsoleScreenContext;
  handle: ConsoleScreenHandle | void;
  fixture: Fixture;
  calls: ScreenCalls;
  keys(): KeyBinding[];
  press(key: string, init?: KeyboardEventInit): KeyboardEvent;
  setSnapshot(patch: Partial<StatusSnapshot>): void;
  remount(): Promise<void>;
  destroy(): Promise<void>;
}

const DEFAULT_SEARCH = '?ui=console&view=inbox&project=p1';
const DEFAULT_WIDTH = 1280;
const NARROW_LIMIT = 640;

let mounted: ScreenTest | null = null;

function defaultSnapshot(): StatusSnapshot {
  return {
    ready: true,
    heartbeat: { state: 'live' },
    lastCheckAt: null,
    agent: { kind: 'none' },
    plan: { plan: 'free', used: 0, limit: 100, resetsOn: new Date(Date.UTC(2026, 10, 1)), href: '/dashboard/?view=settings&section=billing' },
    apps: { count: 1, limit: 1 },
    openIssues: 0
  };
}

export async function mountScreenForTest(load: () => Promise<ConsoleScreen | null>, options: ScreenTestOptions = {}): Promise<ScreenTest> {
  await mounted?.destroy();
  mounted = null;
  await shutdown();
  const fixture = options.fixture ?? createFixture();
  const width = options.width ?? DEFAULT_WIDTH;
  const narrow = options.narrow ?? width <= NARROW_LIMIT;
  if (options.member !== undefined) {
    fixture.access = { ...fixture.access, workspaceRole: options.member ? 'member' : 'owner', ownerEmail: options.member ? 'owner@example.com' : null };
  }
  document.getElementById('root')?.remove();
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState({}, '', `/dashboard/${options.search ?? DEFAULT_SEARCH}`);
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
  narrowViewport(narrow);
  vi.resetModules();
  installFetch(fixture);
  const state = await import('./state');
  const toasts = await import('./console-toast');
  const keyboard = await import('./keyboard');
  const dom = await import('./console-dom');
  const root = state.shadow;
  state.setProjectsCache(fixture.projects as unknown as Project[]);
  state.setActiveProject(options.projectId !== undefined ? options.projectId : 'p1');

  const shell = document.createElement('div');
  shell.className = 'cx-shell';
  root.replaceChildren(shell);
  toasts.mountConsoleToasts(root);

  const controllerOf = { current: new AbortController() };
  const calls: ScreenCalls = { go: [], goHref: [], setParams: [], toasts: [], immersive: [], chrome: 0, appsChanged: 0, renamed: [], created: 0, authErrors: 0, keySheets: 0 };
  let snapshot: StatusSnapshot = { ...defaultSnapshot(), ...options.snapshot };
  const listeners = new Set<(next: StatusSnapshot) => void>();
  const keymapController = new AbortController();
  const keymap = keyboard.createKeymap({
    root,
    signal: keymapController.signal,
    isLayerOpen: () => root.querySelector('[aria-modal="true"], [data-cx-layer]') !== null,
    onSequenceHint: (text) => {
      toasts.showConsoleToast(text);
    }
  });
  keymap.register([toasts.toastUndoBinding()]);
  const access = (): AccountAccessResponse | null => fixture.access as unknown as AccountAccessResponse;
  const isMember = (): boolean => access()?.workspaceRole === 'member';

  const buildContext = (screen: HTMLElement, frame: HTMLElement): ConsoleScreenContext => {
    const { signal } = controllerOf.current;
    const activeProject = (): string | null => state.getActiveProjectId();
    const live = (): boolean => !signal.aborted;
    return {
      screen,
      frame,
      location: readConsoleLocation(window.location.href),
      projectId: activeProject(),
      appName: options.appName !== undefined ? options.appName : state.getProjectsCache().find((item) => item.id === activeProject())?.name ?? null,
      narrow: dom.isNarrow(),
      signal,
      isCurrent: () => !signal.aborted,
      session: { id: fixture.userId, email: fixture.email },
      access,
      isMember,
      isOperator: () => access()?.operator === true,
      onAuthError: () => {
        calls.authErrors += 1;
      },
      go: (target, goOptions) => {
        if (!live()) return;
        calls.go.push({ target, replace: goOptions?.replace === true });
      },
      goHref: (href, goOptions) => {
        if (!live()) return;
        calls.goHref.push({ href, replace: goOptions?.replace === true });
      },
      href: (target) => consoleHref({ ...target, project: target.project !== undefined ? target.project : activeProject() }, window.location.href),
      inboxHref: (params, project) => inboxHrefOf(window.location.href, params, project !== undefined ? project : activeProject()),
      setParams: (patch, mode) => {
        if (!live()) return;
        const url = new URL(window.location.href);
        for (const [name, value] of Object.entries(patch)) {
          if (value === null) url.searchParams.delete(name);
          else url.searchParams.set(name, value);
        }
        if (mode === 'push') window.history.pushState({}, '', url.toString());
        else window.history.replaceState(window.history.state, '', url.toString());
        calls.setParams.push({ patch: { ...patch }, mode });
      },
      keys: {
        register: (bindings) => {
          if (!live()) return () => undefined;
          const unregister = keymap.register(bindings);
          const off = (): void => {
            signal.removeEventListener('abort', off);
            unregister();
          };
          signal.addEventListener('abort', off, { once: true });
          return off;
        },
        singleKeysEnabled: () => keymap.singleKeysEnabled(),
        openSheet: (opener) => {
          calls.keySheets += 1;
          keymap.openSheet(opener);
        }
      },
      status: {
        snapshot: () => snapshot,
        subscribe: (listener) => {
          if (!live()) return () => undefined;
          listeners.add(listener);
          const off = (): void => {
            signal.removeEventListener('abort', off);
            listeners.delete(listener);
          };
          signal.addEventListener('abort', off, { once: true });
          return off;
        },
        refresh: async () => undefined
      },
      toast: (message, tone, toastOptions) => {
        calls.toasts.push({ message, tone, options: toastOptions });
        return toasts.showConsoleToast(message, tone, toastOptions);
      },
      setImmersive: (on) => {
        if (!live()) return;
        calls.immersive.push(on);
        shell.toggleAttribute('data-immersive', on);
      },
      chromeChanged: () => {
        if (!live()) return;
        calls.chrome += 1;
      },
      openCreateApp: () => {
        calls.created += 1;
      },
      appRenamed: (id, name) => {
        calls.renamed.push({ id, name });
        const app = state.getProjectsCache().find((item) => item.id === id);
        if (app) app.name = name;
      },
      appsChanged: async () => {
        calls.appsChanged += 1;
      }
    };
  };

  let screenModule: ConsoleScreen | null = null;

  const mountInto = async (): Promise<void> => {
    controllerOf.current = new AbortController();
    const location = readConsoleLocation(window.location.href);
    const screen = document.createElement('div');
    screen.className = 'cx-screen';
    const frame = document.createElement('div');
    frame.className = location.page === 'inbox' ? 'cx-frame cx-workspace' : location.page === 'setup' ? 'cx-frame cx-takeover' : 'cx-frame';
    frame.append(screen);
    const main = document.createElement('main');
    main.id = 'view';
    main.className = 'cx-main';
    main.tabIndex = -1;
    main.append(frame);
    shell.replaceChildren(main);
    shell.removeAttribute('data-immersive');
    shell.toggleAttribute('data-takeover', location.page === 'setup');
    test.ctx = buildContext(screen, frame);
    test.handle = await screenModule!.mount(test.ctx);
    await settle();
  };

  const unmountScreen = (): void => {
    const handle = test.handle;
    test.handle = undefined;
    try {
      handle?.destroy?.();
    } finally {
      controllerOf.current.abort();
    }
    shell.replaceChildren();
  };

  const test: ScreenTest = {
    root,
    ctx: undefined as unknown as ConsoleScreenContext,
    handle: undefined,
    fixture,
    calls,
    keys: () => keymap.list(),
    press: (key, init = {}) => pressOn(root.activeElement ?? window, key, init),
    setSnapshot: (patch) => {
      snapshot = { ...snapshot, ...patch };
      for (const listener of Array.from(listeners)) listener(snapshot);
    },
    remount: async () => {
      unmountScreen();
      await mountInto();
    },
    destroy: async () => {
      if (mounted === test) mounted = null;
      unmountScreen();
      keymapController.abort();
      toasts.clearConsoleToasts(root);
      host.remove();
    }
  };

  screenModule = await load();
  if (screenModule === null) throw new Error('mountScreenForTest: the screen is null, so there is nothing to mount');
  await mountInto();
  mounted = test;
  return test;
}
