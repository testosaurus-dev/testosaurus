import { AuthError, createProject, fetchProjects, signOut } from './api';
import type { AccountAccessResponse } from './access-api';
import { mountBalanceStrip } from './balance-strip';
import { isApplePlatform, isCompactTopbar, isNarrow, listen, watchMedia } from './console-dom';
import { SIGNED_OUT_PARAM, takeQueuedConsoleToast } from './console-front';
import { createAccountMenu, createAppSwitcher } from './console-menus';
import { createReportProblem } from './console-report-problem';
import { applyMotion, readMotion } from './console-motion';
import { appsFailedPage, consoleFailedShell, notFoundPage, projectRequiredPage } from './console-pages';
import {
  CONSOLE_VOCABULARY,
  SETTINGS_SECTIONS,
  TOP_VIEWS,
  canonicalHref,
  consoleHref,
  consoleHrefForRoute,
  documentTitle,
  inboxHrefOf,
  mountFor,
  readConsoleLocation,
  screenKeyOf,
  subNavOf,
  topViewOf,
  withProject
} from './console-routes';
import type { ConsoleLocation, ConsoleReveal, ConsoleSection, ConsoleTarget } from './console-routes';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { consoleScreenCss } from './console-screen-css';
import { CONSOLE_SCREENS } from './console-screen-set';
import { setupDeferred } from './console-setup-flow';
import { createSettingsNav, groupLabel } from './console-settings-nav';
import { keepCurrentInView } from './console-subnav-view';
import type { SettingsNav } from './console-settings-nav';
import { consoleStyles } from './console-styles';
import { consolePanelCss } from './console-panel-css';
import { createStatusController, defaultStatusSources, statusBarData, statusButton as createStatusButton, statusSheetBody } from './console-status';
import type { StatusHrefs, StatusSnapshot } from './console-status';
import { clearConsoleToasts, mountConsoleToasts, showConsoleToast, toastUndoBinding } from './console-toast';
import { buildTopbar } from './console-topbar';
import type { ChromeState } from './console-topbar';
import { announcer, el } from './dom';
import { createKeymap } from './keyboard';
import type { KeyBinding } from './keyboard';
import { keyboardStyles } from './keyboard-styles';
import { openSheet } from './console-sheet';
import type { SheetHandle } from './console-sheet';
import { openModal } from './modal';
import { clearReferralCode, readReferralCode } from './offers';
import { defaultInboxRoute, readDashboardRoute, setRouteChangeListener, setRouteVocabulary } from './navigation';
import type { DashboardRoute } from './navigation';
import { buildConsoleSearchTrigger, createSearchPalette, revealWhenRendered } from './search-palette';
import type { ConsoleAction, ConsoleGoTarget } from './search-palette';
import { recentKeyFor, recordRecent } from './search-palette-recent';
import { consolePaletteStyles } from './search-palette-styles';
import { connectOneLiner } from './settings-connect-agent';
import { adoptBaseStyles } from './styles';
import { SKELETON_DELAY_MS, loadErrorBlock, skeletonBlock } from './skeleton';
import { seams } from './lazy-seams';
import { StaleChunkError, loadChunk, staleChunkBlock } from './load-chunk';
import { statusBar } from './status-bar';
import type { StatusBar, StatusKeyHint } from './status-bar';
import { consoleStatusStyles } from './status-styles';
import { setAppearance } from './theme';
import { field, pageHeader } from './ui';
import {
  type View,
  addProject,
  clearInviteToken,
  getActiveProjectId,
  getGhOAuthResult,
  getInviteToken,
  getLinOAuthResult,
  getProjectsCache,
  getViewGen,
  guardNavigation,
  nextViewGen,
  resolveActiveProject,
  setActiveProject,
  setNavigationGuard,
  setProjectsCache,
  setSwitchView,
  shadow
} from './state';

export interface ConsoleHost {
  session: { id: string; email: string };
  signal: AbortSignal;
  isLive: () => boolean;
  onAuthError: () => void;
  restart: () => void;
  access: () => AccountAccessResponse | null;
  reloadAccess: () => Promise<void>;
  readOAuthResults: () => void;
}

interface RenderOptions {
  initial?: boolean;
  reveal?: ConsoleReveal | null;
}

interface ScreenMount {
  screen: HTMLElement;
  location: ConsoleLocation;
  narrow: boolean;
  isCurrent: () => boolean;
}

const ACTIVE_PROJECT_KEY = 'testosaurus.activeProject';
const FOCUS_WAIT_MS = 10_000;
const LOADING = '.spinner, .skel, [aria-busy="true"]';
const INBOX_FILTER_KEYS = ['q', 'status', 'category', 'severity', 'processing', 'url', 'from', 'to', 'display', 'sort', 'order', 'page', 'perPage', 'fix'];

let consoleSheet: CSSStyleSheet | null = null;

function consoleStylesheet(): CSSStyleSheet {
  if (!consoleSheet) {
    consoleSheet = new CSSStyleSheet();
    consoleSheet.replaceSync([consolePanelCss, consoleStyles, keyboardStyles, consoleStatusStyles, consolePaletteStyles, consoleScreenCss].join('\n'));
  }
  return consoleSheet;
}

function adoptConsoleSheet(): void {
  const sheet = consoleStylesheet();
  shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets.filter((item) => item !== sheet), sheet];
}

function releaseConsoleSheet(): void {
  const sheet = consoleSheet;
  if (sheet) shadow.adoptedStyleSheets = shadow.adoptedStyleSheets.filter((item) => item !== sheet);
}

function searchKey(href: string): string {
  const params = new URL(href).searchParams;
  params.delete('id');
  return Array.from(params.entries()).map(([name, value]) => `${name}=${value}`).sort().join('&');
}

function isThenable<T>(value: T | PromiseLike<T>): value is PromiseLike<T> {
  return typeof value === 'object' && value !== null && typeof (value as { then?: unknown }).then === 'function';
}

function runHook<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch (error) {
    console.error(error);
    return fallback;
  }
}

export async function mountConsoleApp(host: ConsoleHost): Promise<void> {
  const life = new AbortController();
  const { signal } = life;
  const originalTitle = document.title;
  let ready = false;
  let renderedHref = window.location.href;
  let renderedLocation = readConsoleLocation(renderedHref);
  let subnav: SettingsNav | null = null;
  let cancelFocus: (() => void) | null = null;
  let currentHandle: ConsoleScreenHandle | null = null;
  let screenController: AbortController | null = null;
  let screenMounted = false;
  const statusListeners = new Set<(snapshot: StatusSnapshot) => void>();
  let statusProject: string | null = null;
  let bar: StatusBar | null = null;
  let palette: ReturnType<typeof createSearchPalette> | null = null;

  const stopFocusWatch = (): void => {
    cancelFocus?.();
    cancelFocus = null;
  };

  const endScreen = (): void => {
    const handle = currentHandle;
    const controller = screenController;
    currentHandle = null;
    screenController = null;
    try {
      handle?.destroy?.();
    } catch (error) {
      console.error(error);
    } finally {
      controller?.abort();
    }
  };

  const disposers: Array<() => void> = [];
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    endScreen();
    life.abort();
    stopFocusWatch();
    palette?.close();
    bar?.destroy();
    for (const dispose of disposers) dispose();
    clearConsoleToasts(shadow);
  };

  const teardown = (): void => {
    nextViewGen();
    release();
    shadow.querySelectorAll('.cx-sheet-overlay').forEach((overlay) => overlay.remove());
    setRouteVocabulary(null);
    setRouteChangeListener(null);
    setNavigationGuard(null);
    releaseConsoleSheet();
    shadow.host.removeAttribute('data-ui');
    shadow.host.removeAttribute('data-motion');
    document.title = originalTitle;
  };
  host.signal.addEventListener('abort', teardown, { once: true });
  if (host.signal.aborted) {
    teardown();
    return;
  }

  const failToShell = (): void => {
    release();
    shadow.replaceChildren();
    shadow.append(consoleFailedShell(host.restart));
    announcer();
  };

  try {
    const recentKey = recentKeyFor(host.session.id);
    const isMember = (): boolean => host.access()?.workspaceRole === 'member';
    const activeAppName = (): string | null => getProjectsCache().find((item) => item.id === getActiveProjectId())?.name ?? null;
    const hrefs = (): StatusHrefs => ({
      agent: consoleHref({ page: 'settings', section: 'agent' }, window.location.href),
      billing: consoleHref({ page: 'settings', section: 'billing' }, window.location.href)
    });
    const sources = defaultStatusSources();
    const statusButton = createStatusButton();
    disposers.push(() => statusButton.destroy());
    const searchTrigger = buildConsoleSearchTrigger();
    const topbar = buildTopbar({ email: host.session.email, search: searchTrigger, statusButton: statusButton.element });
    const balance = el('div', { class: 'cx-balance', hidden: true });
    let frame: HTMLElement = el('div', { class: 'cx-frame' });
    const main = el('main', { id: 'view', class: 'cx-main' }, [balance, frame]);
    main.setAttribute('tabindex', '-1');
    const statusSlot = el('div', { class: 'cx-status-slot' });
    const shell = el('div', { class: 'cx-shell' }, [topbar.skip, topbar.header, main, statusSlot, topbar.tabbar]);
    disposers.push(() => shell.remove());

    const closeSheets = (): void => {
      for (const overlay of Array.from(shadow.querySelectorAll<HTMLElement>('.cx-sheet-overlay'))) overlay.querySelector<HTMLElement>('.cx-sheet-close')?.click();
    };

    const remember = (): void => {
      renderedHref = window.location.href;
      renderedLocation = readConsoleLocation(renderedHref);
    };

    const pageKeyHints = (): StatusKeyHint[] => {
      const search = { keys: isApplePlatform() ? '⌘ K' : 'ctrl K', label: 'search' };
      if (!keymap.singleKeysEnabled()) return [search];
      return [search, { keys: 'g i', label: 'inbox' }, { keys: '?', label: 'all keys' }];
    };

    const keyHintsFor = (): StatusKeyHint[] => runHook(() => currentHandle?.keyHints?.() ?? null, null) ?? pageKeyHints();

    const updateChrome = (location: ConsoleLocation): void => {
      if (signal.aborted) return;
      const snapshot = status.snapshot();
      const state: ChromeState = { location, href: window.location.href, appName: activeAppName(), openCount: snapshot.openIssues };
      const narrow = isNarrow();
      topbar.update(state);
      subnav?.update({ location, href: state.href, appName: state.appName, narrow });
      const leaf = runHook(() => currentHandle?.titleLeaf?.() ?? null, null);
      document.title = typeof leaf === 'string' ? `${leaf} · Testosaurus` : documentTitle(location, state.appName, { narrow });
      bar?.update(statusBarData(snapshot, hrefs(), keyHintsFor()));
    };

    const closeMenus = (): void => {
      switcher.close();
      account.close();
      bar?.closePopover();
    };

    const watchHeadingFocus = (screen: HTMLElement, baseline: Element | null): void => {
      stopFocusWatch();
      const movedOn = (): boolean => {
        if (shadow.querySelector('[aria-modal="true"]')) return true;
        const focus = shadow.activeElement;
        return focus !== null && focus !== baseline && focus !== main;
      };
      const settled = (): boolean => screen.getAttribute('aria-busy') !== 'true' && screen.querySelector(LOADING) === null;
      const attempt = (): boolean => {
        if (movedOn()) return true;
        const heading = screen.querySelector<HTMLElement>('h1') ?? screen.querySelector<HTMLElement>('h2');
        if (!heading || !settled()) return false;
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        heading.focus();
        return true;
      };
      if (attempt()) return;
      const observer = new MutationObserver(() => {
        if (attempt()) stop();
      });
      const timer = window.setTimeout(() => stop(), FOCUS_WAIT_MS);
      function stop(): void {
        observer.disconnect();
        window.clearTimeout(timer);
        if (cancelFocus === stop) cancelFocus = null;
      }
      cancelFocus = stop;
      observer.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
    };

    const goTargets = (): ConsoleGoTarget[] => {
      const app = activeAppName();
      const targets: ConsoleGoTarget[] = TOP_VIEWS.map((spec) => ({
        id: `go:${spec.page}`,
        label: spec.label,
        context: spec.page === 'settings' ? 'settings' : app ?? '',
        keywords: spec.keywords,
        run: () => go(spec.page === 'settings' ? { page: 'settings', section: null } : { page: spec.page })
      }));
      for (const spec of SETTINGS_SECTIONS) {
        targets.push({
          id: `go:settings:${spec.section}`,
          label: spec.label,
          context: groupLabel(spec.group, app),
          keywords: spec.keywords,
          run: () => go({ page: 'settings', section: spec.section })
        });
      }
      const access = host.access();
      if (access?.operator === true) {
        targets.push({ id: 'go:beta', label: 'operator: beta invitations', context: 'operator', keywords: ['beta', 'invitations', 'invites', 'operator', 'access'], run: () => go({ page: 'beta' }) });
      }
      if (access?.referralsEnabled === true) {
        targets.push({ id: 'go:referrals', label: 'invite friends', context: 'account', keywords: ['invite', 'friends', 'referral', 'referrals', 'share'], run: () => go({ page: 'referrals' }) });
      }
      return targets;
    };

    const recordPage = (location: ConsoleLocation, narrow: boolean): void => {
      let key: string | null = null;
      if (location.page === 'settings') {
        const section = subNavOf(location, { narrow });
        key = section ? `go:settings:${section}` : 'go:settings';
      } else if (topViewOf(location)) key = `go:${location.page}`;
      const entry = key ? goTargets().find((target) => target.id === key) : undefined;
      if (entry) recordRecent({ kind: 'page', key: entry.id, label: entry.label, context: entry.context }, undefined, recentKey);
    };

    const renameApp = (id: string, name: string): void => {
      const app = getProjectsCache().find((item) => item.id === id);
      if (app) app.name = name;
      updateChrome(renderedLocation);
    };

    const resolveActive = (): void => {
      let remembered = readConsoleLocation(window.location.href).project;
      if (!remembered) {
        try {
          remembered = localStorage.getItem(ACTIVE_PROJECT_KEY);
        } catch {
          remembered = null;
        }
      }
      if (remembered) setActiveProject(remembered);
      setActiveProject(resolveActiveProject(getProjectsCache()));
    };

    const reportProblem = createReportProblem({
      widget: () => host.access()?.feedbackWidget,
      email: () => host.session.email,
      signal,
      onFailure: () => {
        showConsoleToast('could not open the report form, try again', 'error');
        const active = shadow.activeElement;
        if (!active || active.closest('[hidden]')) shadow.getElementById('account-trigger')?.focus();
      }
    });

    const refreshAfterJoin = async (): Promise<void> => {
      const stale = (): boolean => signal.aborted || !host.isLive();
      await host.reloadAccess();
      reportProblem.retire();
      if (stale()) return;
      try {
        const fetched = await fetchProjects();
        if (stale()) return;
        setProjectsCache(fetched.items);
      } catch (error) {
        if (stale()) return;
        if (error instanceof AuthError) {
          host.onAuthError();
          return;
        }
      }
      clearInviteToken();
      resolveActive();
      go({ page: 'inbox' });
      void status.refresh();
    };

    const mountScreen = (view: View, screen: HTMLElement, isCurrent: () => boolean): void => {
      const onAuthError = host.onAuthError;
      const load = async (): Promise<void> => {
        switch (view) {
          case 'invite': {
            const content = el('div');
            const joinHeading = el('h1', { class: 'sr-only', text: 'Join workspace' });
            joinHeading.setAttribute('tabindex', '-1');
            screen.append(joinHeading, content);
            const { mountInvite } = await loadChunk(seams.invite);
            if (!isCurrent()) return;
            void mountInvite({ content, isCurrent, sessionEmail: host.session.email, onAuthError, onJoined: () => void refreshAfterJoin() });
            return;
          }
          case 'beta': {
            screen.classList.add('cxy-operator');
            const { mountBeta } = await loadChunk(seams.beta);
            if (isCurrent()) void mountBeta(screen, isCurrent, onAuthError);
            return;
          }
          case 'referrals': {
            const { mountReferrals } = await loadChunk(seams.referrals);
            if (isCurrent()) void mountReferrals(screen, isCurrent, onAuthError);
          }
        }
      };
      const skeleton = skeletonBlock('settings');
      const timer = window.setTimeout(() => {
        if (isCurrent()) screen.append(skeleton);
      }, SKELETON_DELAY_MS);
      load().finally(() => {
        window.clearTimeout(timer);
        skeleton.remove();
      }).catch((error: unknown) => {
        if (!isCurrent()) return;
        const stale = error instanceof StaleChunkError;
        if (!stale) console.error(error);
        const retry = (): void => guardNavigation(() => render(readConsoleLocation(window.location.href), { initial: true }));
        screen.replaceChildren(stale ? staleChunkBlock() : loadErrorBlock({ failureText: "Couldn't load this page." }, retry).element);
      });
    };

    const screenFor = (location: ConsoleLocation, narrow: boolean): ConsoleScreen | null => {
      const key = screenKeyOf(location, { narrow });
      return key ? CONSOLE_SCREENS[key] ?? null : null;
    };

    const syncItem = (href: string, replace: boolean): boolean => {
      const handle = currentHandle;
      if (!handle?.syncItem || searchKey(href) !== searchKey(renderedHref) || readConsoleLocation(href).id === renderedLocation.id) return false;
      if (replace) window.history.replaceState(window.history.state, '', href);
      else if (href !== window.location.href) window.history.pushState({}, '', href);
      remember();
      runHook(() => handle.syncItem?.(renderedLocation.id), undefined);
      updateChrome(renderedLocation);
      return true;
    };

    const setParams = (patch: Readonly<Record<string, string | null>>, mode: 'push' | 'replace'): void => {
      const url = new URL(window.location.href);
      for (const [name, value] of Object.entries(patch)) {
        if (value === null) url.searchParams.delete(name);
        else url.searchParams.set(name, value);
      }
      if (mode === 'push') window.history.pushState({}, '', url.toString());
      else window.history.replaceState(window.history.state, '', url.toString());
      remember();
      updateChrome(renderedLocation);
    };

    const screenContext = (controller: AbortController, parts: ScreenMount): ConsoleScreenContext => {
      const live = (): boolean => !controller.signal.aborted;
      return {
        screen: parts.screen,
        frame,
        location: parts.location,
        projectId: getActiveProjectId(),
        appName: activeAppName(),
        narrow: parts.narrow,
        signal: controller.signal,
        isCurrent: parts.isCurrent,
        session: host.session,
        access: host.access,
        isMember,
        isOperator: () => host.access()?.operator === true,
        onAuthError: host.onAuthError,
        go: (target, options) => {
          if (live()) go(target, { replace: options?.replace });
        },
        goHref: (href, options) => {
          if (live()) goHref(href, options);
        },
        href: (target) => consoleHref({ ...target, project: target.project !== undefined ? target.project : getActiveProjectId() }, window.location.href),
        inboxHref: (params, project) => inboxHrefOf(window.location.href, params, project !== undefined ? project : getActiveProjectId()),
        setParams: (patch, mode) => {
          if (live()) setParams(patch, mode);
        },
        keys: {
          register: (bindings) => {
            if (!live()) return () => undefined;
            const unregister = keymap.register(bindings);
            const off = (): void => {
              controller.signal.removeEventListener('abort', off);
              unregister();
            };
            controller.signal.addEventListener('abort', off, { once: true });
            return off;
          },
          singleKeysEnabled: () => keymap.singleKeysEnabled(),
          openSheet: (opener) => keymap.openSheet(opener)
        },
        status: {
          snapshot: () => status.snapshot(),
          subscribe: (listener) => {
            if (!live()) return () => undefined;
            statusListeners.add(listener);
            const off = (): void => {
              controller.signal.removeEventListener('abort', off);
              statusListeners.delete(listener);
            };
            controller.signal.addEventListener('abort', off, { once: true });
            return off;
          },
          refresh: () => status.refresh()
        },
        toast: showConsoleToast,
        setImmersive: (on) => {
          if (live()) shell.toggleAttribute('data-immersive', on);
        },
        chromeChanged: () => {
          if (live()) updateChrome(renderedLocation);
        },
        openCreateApp,
        appRenamed: renameApp,
        appsChanged
      };
    };

    const mountConsoleScreen = (consoleScreen: ConsoleScreen, parts: ScreenMount): void => {
      const controller = new AbortController();
      const follow = (): void => controller.abort();
      signal.addEventListener('abort', follow, { once: true });
      controller.signal.addEventListener('abort', () => signal.removeEventListener('abort', follow), { once: true });
      screenController = controller;
      const keep = (handle: ConsoleScreenHandle | undefined, late: boolean): void => {
        if (controller.signal.aborted || !parts.isCurrent()) {
          try {
            handle?.destroy?.();
          } catch (error) {
            console.error(error);
          }
          return;
        }
        currentHandle = handle ?? null;
        if (late) updateChrome(parts.location);
      };
      const fail = (error: unknown): void => {
        const stale = error instanceof StaleChunkError;
        if (!stale) console.error(error);
        controller.abort();
        if (screenController !== controller) return;
        screenController = null;
        currentHandle = null;
        const retry = (): void => guardNavigation(() => render(readConsoleLocation(window.location.href), { initial: true }));
        parts.screen.replaceChildren(stale ? staleChunkBlock() : loadErrorBlock({ failureText: "Couldn't load this page." }, retry).element);
      };
      try {
        const mounted = consoleScreen.mount(screenContext(controller, parts)) as ConsoleScreenHandle | undefined | PromiseLike<ConsoleScreenHandle | undefined>;
        if (isThenable(mounted)) void mounted.then((handle) => keep(handle, true), fail);
        else keep(mounted, false);
      } catch (error) {
        fail(error);
      }
    };

    const render = (location: ConsoleLocation, options: RenderOptions): void => {
      if (signal.aborted) return;
      stopFocusWatch();
      endScreen();
      shell.removeAttribute('data-immersive');
      shell.toggleAttribute('data-takeover', location.page === 'setup');
      const narrow = isNarrow();
      const consoleScreen = screenFor(location, narrow);
      if (consoleScreen && location.page !== 'inbox' && location.id) {
        const href = consoleHref({ page: 'inbox', project: location.project, id: location.id }, window.location.href);
        window.history.replaceState(window.history.state, '', href);
        render(readConsoleLocation(href), options);
        return;
      }
      screenMounted = consoleScreen !== null;
      if (options.initial) switcher.close();
      else {
        closeMenus();
        closeSheets();
      }
      const baseline = shadow.activeElement;
      setNavigationGuard(null);
      setActiveProject(location.project);
      if (getActiveProjectId() !== statusProject) {
        statusProject = getActiveProjectId();
        void status.refresh();
      }
      const gen = nextViewGen();
      const isCurrent = (): boolean => gen === getViewGen();
      const mount = mountFor(location, { narrow });

      const screen = el('div', { class: 'cx-screen' });
      let next: HTMLElement;
      subnav = null;
      if (mount.placeholder === 'settings-root') {
        subnav = createSettingsNav();
        next = el('div', { class: 'cx-frame cx-settings is-root' }, [pageHeader({ title: 'settings' }), subnav.element]);
      } else if (location.page === 'settings') {
        subnav = createSettingsNav();
        const body = el('div', { class: 'cx-settings-body' });
        if (narrow && location.section !== null) {
          const back = el('a', { class: 'cx-back', 'data-cx-nav': '', href: consoleHref({ page: 'settings', section: null }, window.location.href), text: '← settings' });
          body.append(back);
        }
        body.append(screen);
        next = el('div', { class: 'cx-frame cx-settings' }, [subnav.element, body]);
      } else if (location.page === 'inbox') {
        next = el('div', { class: 'cx-frame cx-workspace' }, [screen]);
      } else if (location.page === 'setup') {
        next = el('div', { class: 'cx-frame cx-takeover' }, [screen]);
      } else next = el('div', { class: 'cx-frame' }, [screen]);
      frame.replaceWith(next);
      frame = next;

      if (consoleScreen?.needsProject && !location.project && !location.id) {
        screen.append(projectRequiredPage({
          member: isMember(),
          ownerEmail: host.access()?.ownerEmail,
          setupHref: consoleHref({ page: 'setup', project: null }, window.location.href)
        }));
      } else if (consoleScreen) {
        mountConsoleScreen(consoleScreen, { screen, location, narrow, isCurrent });
      } else if (mount.placeholder === 'not-found') {
        screen.append(notFoundPage(location.rawView, consoleHref({ page: 'inbox' }, window.location.href)));
      } else if (mount.view) mountScreen(mount.view, screen, isCurrent);
      if (consoleScreen && !isCurrent()) return;

      updateChrome(location);
      if (subnav) keepCurrentInView(subnav.element);

      const reveal = options.reveal ?? null;
      if (reveal) revealWhenRendered(reveal);
      else if (!options.initial && !location.id) watchHeadingFocus(mount.placeholder === 'settings-root' ? frame : screen, baseline);

      recordPage(location, narrow);
      remember();
    };

    const go = (target: ConsoleTarget, options: { replace?: boolean; reveal?: ConsoleReveal | null } = {}): void => {
      if (!ready || signal.aborted) return;
      guardNavigation(() => {
        const href = consoleHref({ ...target, project: target.project !== undefined ? target.project : getActiveProjectId() }, window.location.href);
        if (syncItem(href, options.replace === true)) return;
        if (options.replace) window.history.replaceState(window.history.state, '', href);
        else if (href !== window.location.href) window.history.pushState({}, '', href);
        render(readConsoleLocation(window.location.href), { reveal: options.reveal });
      });
    };

    const goHref = (href: string, options: { replace?: boolean } = {}): void => {
      if (!ready || signal.aborted) return;
      const destination = new URL(href, window.location.href);
      if (destination.origin !== window.location.origin || destination.pathname !== window.location.pathname) return;
      const target = readConsoleLocation(destination.toString());
      if (target.page === 'not-found') return;
      guardNavigation(() => {
        const next = withProject(canonicalHref(destination.toString()), target.project ?? getActiveProjectId());
        if (syncItem(next, options.replace === true)) return;
        if (options.replace) window.history.replaceState(window.history.state, '', next);
        else if (next !== window.location.href) window.history.pushState({}, '', next);
        render(readConsoleLocation(window.location.href), {});
      });
    };

    const appsChanged = async (): Promise<void> => {
      const stale = (): boolean => signal.aborted || !host.isLive();
      try {
        const fetched = await fetchProjects();
        if (stale()) return;
        setProjectsCache(fetched.items);
      } catch (error) {
        if (stale()) return;
        if (error instanceof AuthError) host.onAuthError();
        return;
      }
      resolveActive();
      void status.refresh();
      const gone = renderedLocation.project !== null && !getProjectsCache().some((item) => item.id === renderedLocation.project);
      if (gone) go({ page: 'inbox', project: getActiveProjectId() }, { replace: true });
      else guardNavigation(() => render(readConsoleLocation(window.location.href), { initial: true }));
    };

    const goRoute = (route: DashboardRoute): void => {
      if (!ready || signal.aborted) return;
      guardNavigation(() => {
        const href = consoleHrefForRoute(route, window.location.href);
        if (href !== window.location.href) window.history.pushState({}, '', href);
        render(readConsoleLocation(window.location.href), {});
      });
    };

    const switchApp = (id: string): void => {
      if (id === getActiveProjectId()) return;
      guardNavigation(() => {
        setActiveProject(id);
        const current = readConsoleLocation(window.location.href);
        const page = current.page === 'not-found' ? 'inbox' : current.page;
        const url = new URL(consoleHref({ page, section: current.section, project: id, id: null }, window.location.href));
        for (const key of INBOX_FILTER_KEYS) url.searchParams.delete(key);
        window.history.pushState({}, '', url.toString());
        render(readConsoleLocation(window.location.href), {});
      });
    };

    const openCreateApp = (opener?: HTMLElement | null): void => {
      closeMenus();
      guardNavigation(() => {
        const name = field({ id: 'new-app-name', label: 'app name', hint: 'One app for each website or product.', autocomplete: 'off' });
        let created: { id: string } | null = null;
        openModal({
          eyebrow: 'new app',
          title: 'Create an app',
          size: 'form',
          body: [name.root],
          labels: { close: 'Close', cancel: 'cancel', confirm: 'create app', actionFailed: 'Could not create this app. Try again.' },
          opener: opener ?? topbar.switcherButton,
          onConfirm: async () => {
            const value = name.value().trim();
            if (!value) throw new Error('Enter an app name.');
            let result: { id: string; name: string };
            try {
              result = await createProject(value);
            } catch (error) {
              if (signal.aborted || !host.isLive()) return;
              if (error instanceof AuthError) {
                host.onAuthError();
                return;
              }
              throw error;
            }
            if (signal.aborted || !host.isLive()) return;
            addProject({ id: result.id, name: result.name, created_at: new Date().toISOString(), domains: undefined, turnstile_sitekey: undefined, turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true });
            setActiveProject(result.id);
            created = result;
          },
          onClose: (reason) => {
            if (reason !== 'confirm' || !created) return;
            void status.refresh();
            go({ page: 'settings', section: 'install', project: created.id });
          }
        });
      });
    };

    const logOut = (): void => {
      guardNavigation(() => {
        closeMenus();
        void signOut().then(() => {
          if (signal.aborted || !host.isLive()) return;
          window.history.replaceState(null, '', `/dashboard/?${SIGNED_OUT_PARAM}=1`);
          host.restart();
        }, () => {
          if (signal.aborted || !host.isLive()) return;
          showConsoleToast('could not log out, try again', 'error');
        });
      });
    };

    const visibleSearch = (): HTMLElement => {
      if (shell.hasAttribute('data-takeover')) return main;
      return isNarrow() ? topbar.mobileSearch : searchTrigger;
    };

    const openPalette = (opener?: HTMLElement | null): boolean => {
      if (!palette || !palette.canOpen()) return false;
      closeMenus();
      return palette.open(opener ?? visibleSearch());
    };

    const copyConnectLine = (): void => {
      const done = (): void => {
        showConsoleToast('copied the agent connect line', 'done');
      };
      const failed = (): void => {
        showConsoleToast("Couldn't copy. Open settings, agent access, to copy it.", 'error');
      };
      try {
        void navigator.clipboard.writeText(connectOneLiner(window.location.origin)).then(done, failed);
      } catch {
        failed();
      }
    };

    const switchTheme = (): void => {
      const dark = shadow.host.getAttribute('data-theme') === 'dark';
      setAppearance(shadow.host, dark ? 'light' : 'dark');
    };

    const actions = (): ConsoleAction[] => {
      const list: ConsoleAction[] = [];
      if (!isMember()) {
        list.push({ id: 'copy-connect', label: 'copy agent connect line', keywords: ['copy', 'agent', 'connect', 'claude', 'codex', 'line', 'prompt'], run: copyConnectLine });
        list.push({ id: 'new-app', label: 'new app', keywords: ['new', 'create', 'add', 'app', 'project'], run: () => openCreateApp(visibleSearch()) });
      }
      if (currentHandle?.exportList) {
        list.push({ id: 'export-reports', label: 'export reports', keywords: ['export', 'download', 'reports', 'ndjson'], hint: 'E', run: () => runHook(() => currentHandle?.exportList?.(), undefined) });
      }
      list.push(
        { id: 'switch-theme', label: 'switch theme', keywords: ['theme', 'dark', 'light', 'appearance', 'mode'], run: switchTheme },
        { id: 'log-out', label: 'log out', keywords: ['log', 'logout', 'sign', 'out'], run: logOut },
        { id: 'keyboard-shortcuts', label: 'keyboard shortcuts', keywords: ['keyboard', 'shortcuts', 'keys', 'hotkeys', 'help'], hint: '?', run: () => keymap.openSheet(visibleSearch()) }
      );
      if (reportProblem.available()) {
        list.push({ id: 'report-problem', label: 'report a problem', keywords: ['report', 'problem', 'bug', 'feedback', 'widget'], run: () => void reportProblem.open() });
      }
      return list;
    };

    const isLayerOpen = (): boolean =>
      shadow.querySelector('[aria-modal="true"]') !== null ||
      shadow.querySelector('[data-cx-layer]') !== null ||
      switcher.isOpen() ||
      account.isOpen() ||
      shadow.querySelector('.status-popover:not([hidden])') !== null;

    const keymap = createKeymap({
      root: shadow,
      signal,
      isLayerOpen,
      onSequenceHint: (text) => showConsoleToast(text),
      onSingleKeysChange: () => updateChrome(renderedLocation)
    });

    const goKey = (target: ConsoleTarget) => (): boolean => {
      go(target);
      return true;
    };
    const bindings: KeyBinding[] = [
      {
        id: 'palette',
        keys: ['mod+k'],
        group: 'everywhere',
        label: 'open the command palette',
        run: () => {
          if (palette?.isOpen()) {
            palette.close();
            return true;
          }
          return openPalette();
        }
      },
      {
        id: 'slash',
        keys: ['/'],
        group: 'everywhere',
        label: 'filter the inbox, or open the palette',
        run: () => {
          if (runHook(() => currentHandle?.focusFilter?.() ?? false, false)) return true;
          return openPalette();
        }
      },
      {
        id: 'help',
        keys: ['?'],
        group: 'everywhere',
        label: 'show keyboard shortcuts',
        run: () => {
          keymap.openSheet(shadow.activeElement instanceof HTMLElement ? shadow.activeElement : null);
          return true;
        }
      },
      {
        id: 'escape',
        keys: ['Escape'],
        group: 'everywhere',
        label: 'close the topmost layer',
        run: () => runHook(() => currentHandle?.onEscape?.() ?? false, false)
      },
      toastUndoBinding(),
      { id: 'go-inbox', keys: ['g', 'i'], group: 'goto', label: 'go to inbox', hint: 'inbox', run: goKey({ page: 'inbox' }) },
      { id: 'go-insights', keys: ['g', 'n'], group: 'goto', label: 'go to insights', hint: 'insights', run: goKey({ page: 'insights' }) },
      { id: 'go-overview', keys: ['g', 'o'], group: 'goto', label: 'go to overview', hint: 'overview', run: goKey({ page: 'overview' }) },
      { id: 'go-settings', keys: ['g', 's'], group: 'goto', label: 'go to settings', hint: 'settings', run: goKey({ page: 'settings', section: null }) },
      { id: 'go-agent', keys: ['g', 'a'], group: 'goto', label: 'go to agent access', run: goKey({ page: 'settings', section: 'agent' }) },
      { id: 'go-billing', keys: ['g', 'b'], group: 'goto', label: 'go to billing & usage', run: goKey({ page: 'settings', section: 'billing' }) }
    ];
    keymap.register(bindings);

    const switcher = createAppSwitcher({
      root: shadow,
      signal,
      button: topbar.switcherButton,
      menu: topbar.switcherMenu,
      wrap: topbar.switcher,
      apps: () => getProjectsCache(),
      activeId: getActiveProjectId,
      isMember,
      appLimit: () => status.snapshot().apps.limit,
      openCount: (projectId) => sources.openCount(projectId),
      plansHref: () => consoleHref({ page: 'settings', section: 'billing' }, window.location.href),
      beforeOpen: () => {
        account.close();
        bar?.closePopover();
      },
      onSwitch: switchApp,
      onCreate: () => openCreateApp(),
      onManage: () => go({ page: 'settings', section: 'general' })
    });

    const account = createAccountMenu({
      root: shadow,
      signal,
      trigger: topbar.accountTrigger,
      popover: topbar.accountMenu,
      wrap: topbar.account,
      email: host.session.email,
      isOperator: () => host.access()?.operator === true,
      referralsEnabled: () => host.access()?.referralsEnabled === true,
      securityHref: () => consoleHref({ page: 'settings', section: 'security' }, window.location.href),
      beforeOpen: () => {
        switcher.close();
        bar?.closePopover();
      },
      onShortcuts: () => keymap.openSheet(topbar.accountTrigger),
      onBeta: () => go({ page: 'beta' }),
      onOffers: () => go({ page: 'beta' }, { reveal: { heading: 'Discount links' } }),
      onReferrals: () => go({ page: 'referrals' }),
      onLogout: logOut,
      reportProblem: { available: reportProblem.available, open: () => void reportProblem.open() }
    });

    palette = createSearchPalette({
      goTargets,
      actions,
      suggestedIds: () => (isMember() ? ['go:inbox', 'go:insights', 'go:overview', 'go:settings:billing'] : ['go:inbox', 'go:settings:install', 'go:settings:agent', 'go:settings:billing', 'go:insights', 'go:overview']),
      openIssue: (id, projectId) => go({ page: 'inbox', project: projectId ?? getActiveProjectId(), id }),
      recentKey,
      searchAllText: (query) =>
        goRoute({
          ...readDashboardRoute(),
          view: 'submissions',
          project: getActiveProjectId(),
          section: null,
          id: null,
          inbox: { ...defaultInboxRoute(), q: query, display: 'reports', sort: 'created' }
        }),
      onAuthError: host.onAuthError
    });

    const onChange = (snapshot: StatusSnapshot): void => {
      if (signal.aborted) return;
      statusButton.update(snapshot);
      if (snapshot.ready) {
        const data = statusBarData(snapshot, hrefs(), keyHintsFor());
        if (bar) bar.update(data);
        else {
          bar = statusBar(data, { onOpenApps: (trigger) => switcher.open(trigger), onOpenKeys: (trigger) => keymap.openSheet(trigger) });
          statusSlot.replaceWith(bar.element);
        }
      }
      topbar.update({ location: renderedLocation, href: window.location.href, appName: activeAppName(), openCount: snapshot.openIssues });
      for (const listener of Array.from(statusListeners)) {
        try {
          listener(snapshot);
        } catch (error) {
          console.error(error);
        }
      }
    };

    const status = createStatusController({
      sources,
      projectId: getActiveProjectId,
      appCount: () => getProjectsCache().length,
      hrefs,
      onChange,
      onAuthError: host.onAuthError,
      signal,
      onPoll: (phase, ok) => {
        if (phase === 'start') {
          bar?.pollStarted();
          statusButton.pollStarted();
        } else {
          bar?.pollFinished(ok);
          statusButton.pollFinished(ok);
        }
      }
    });

    shadow.replaceChildren();
    shadow.host.setAttribute('data-ui', 'console');
    applyMotion(shadow.host, readMotion());
    adoptConsoleSheet();
    void adoptBaseStyles(shadow).then(() => {
      if (!signal.aborted) adoptConsoleSheet();
    });
    setRouteVocabulary(CONSOLE_VOCABULARY);
    shadow.append(shell);
    mountConsoleToasts(shadow);
    announcer();
    void mountBalanceStrip(balance);

    topbar.skip.addEventListener('click', (event) => {
      event.preventDefault();
      main.focus();
    });
    topbar.skip.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      main.focus();
    });
    searchTrigger.addEventListener('click', () => openPalette(searchTrigger));
    topbar.mobileSearch.addEventListener('click', () => openPalette(topbar.mobileSearch));
    statusButton.element.addEventListener('click', () => {
      closeMenus();
      let sheet: SheetHandle | null = null;
      const onOpenApps = (): void => {
        sheet?.close();
        switcher.open(statusButton.element);
      };
      sheet = openSheet({
        title: 'Status',
        id: 'status-sheet',
        variant: 'bottom',
        opener: statusButton.element,
        body: [statusSheetBody(status.snapshot(), hrefs(), { onOpenApps }, Date.now())]
      });
    });

    setSwitchView((view) => {
      const current = readDashboardRoute();
      const section = view === 'settings' || view === 'workspace' ? current.section : null;
      goRoute({ ...current, view, section, project: getActiveProjectId(), id: null });
    });
    setRouteChangeListener(() => {
      remember();
      updateChrome(renderedLocation);
    });

    listen<MouseEvent>(shadow, 'click', (event) => {
      const origin = event.target;
      const anchor = origin instanceof Element ? origin.closest<HTMLAnchorElement>('a[data-cx-nav]') : null;
      if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.pathname !== window.location.pathname) return;
      event.preventDefault();
      closeMenus();
      closeSheets();
      const target = readConsoleLocation(anchor.href);
      if (target.page === 'not-found') return;
      if (anchor.getAttribute('data-cx-nav') === 'exact') {
        goHref(anchor.href);
        return;
      }
      go({ page: target.page, section: target.section, project: target.project ?? undefined, id: target.id });
    }, signal);

    listen(window, 'popstate', () => {
      if (!ready || signal.aborted) return;
      const popped = window.location.href;
      let target = readConsoleLocation(popped);
      if (!target.project || !getProjectsCache().some((item) => item.id === target.project)) target = { ...target, project: resolveActiveProject(getProjectsCache()) };
      if (searchKey(popped) === searchKey(renderedHref)) {
        const handle = currentHandle;
        if (handle?.syncItem) {
          remember();
          runHook(() => handle.syncItem?.(renderedLocation.id), undefined);
          updateChrome(renderedLocation);
          return;
        }
        if (popped === renderedHref) {
          remember();
          updateChrome(renderedLocation);
          return;
        }
      }
      window.history.replaceState(window.history.state, '', renderedHref);
      queueMicrotask(() => {
        guardNavigation(() => {
          window.history.replaceState(window.history.state, '', withProject(canonicalHref(popped), target.project));
          render(target, {});
        });
      });
    }, signal);

    updateChrome(renderedLocation);

    let wasNarrow = isNarrow();
    const onWidthChange = (): void => {
      if (signal.aborted) return;
      searchTrigger.classList.toggle('is-icon', isCompactTopbar());
      const narrow = isNarrow();
      if (narrow === wasNarrow) return;
      wasNarrow = narrow;
      if (!ready) return;
      if (renderedLocation.page === 'setup') updateChrome(renderedLocation);
      else if (renderedLocation.page === 'settings' || screenMounted) guardNavigation(() => render(renderedLocation, { initial: true }));
      else updateChrome(renderedLocation);
    };
    searchTrigger.classList.toggle('is-icon', isCompactTopbar());
    watchMedia('(max-width: 640px)', onWidthChange, signal);
    watchMedia('(max-width: 1099px)', onWidthChange, signal);

    try {
      setProjectsCache((await fetchProjects()).items);
    } catch (error) {
      if (!host.isLive() || signal.aborted) return;
      if (error instanceof AuthError) {
        host.restart();
        return;
      }
      const next = el('div', { class: 'cx-frame' }, [el('div', { class: 'cx-screen' }, [appsFailedPage(host.restart)])]);
      frame.replaceWith(next);
      frame = next;
      return;
    }
    if (!host.isLive() || signal.aborted) return;

    resolveActive();
    host.readOAuthResults();

    let first: ConsoleLocation = { ...readConsoleLocation(window.location.href), project: getActiveProjectId() };
    const retarget = (page: ConsoleLocation['page'], section: ConsoleSection | null = null): void => {
      first = { ...first, page, section };
    };
    if (readReferralCode()) {
      clearReferralCode();
      retarget('referrals');
    }
    if (getInviteToken()) retarget('invite');
    else if (new URLSearchParams(window.location.search).get('billing')) retarget('settings', 'billing');
    else if (getGhOAuthResult() || getLinOAuthResult()) retarget('settings', 'integrations');
    else if (first.id) retarget('inbox');
    if (first.page === 'beta' && host.access()?.operator !== true) retarget('inbox');
    if (first.page === 'setup' && isMember()) retarget('inbox');
    if (getProjectsCache().length === 0 && !getInviteToken() && first.page === 'inbox' && !first.id && !isMember() && !setupDeferred()) retarget('setup');
    const firstHref = first.page === 'not-found'
      ? withProject(window.location.href, first.project)
      : consoleHref({ page: first.page, section: first.section, project: first.project, id: first.id }, window.location.href);
    window.history.replaceState(window.history.state, '', firstHref);
    ready = true;
    statusProject = getActiveProjectId();
    render(readConsoleLocation(window.location.href), { initial: true });

    const queued = takeQueuedConsoleToast();
    if (queued) showConsoleToast(queued.message, queued.tone);
    status.start();
  } catch (error) {
    if (!host.isLive() || signal.aborted) return;
    if (error instanceof AuthError) {
      host.onAuthError();
      return;
    }
    failToShell();
  }
}
