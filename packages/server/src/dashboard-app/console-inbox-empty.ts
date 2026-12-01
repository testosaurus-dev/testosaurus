import { addedNote, blockedNotice } from './console-inbox-blocked';
import { el } from './dom';
import { activeFilters } from './console-inbox-query';
import type { InboxState } from './console-inbox-query';
import { milestoneStrip } from './console-milestones';
import type { Milestones } from './console-milestones';
import { createPixelTestoLane } from './pixel-testo';
import { button, buttonLink, emptyBlock } from './ui';

export type EmptyKind = 'no-reports' | 'no-open' | 'resolved' | 'text' | 'filters';

export interface EmptyLinks {
  install: string;
  agent: string;
  ai: string;
  report(id: string): string;
}

export interface EmptyActions {
  clearFilters(): void;
  clearText(): void;
  viewResolved(): void;
  viewAll(): void;
}

export interface EmptyOptions {
  kind: EmptyKind;
  state: InboxState;
  resolved: number;
  member: boolean;
  milestones: Milestones | null;
  links: EmptyLinks;
  actions: EmptyActions;
  signal: AbortSignal;
  projectId: string | null;
  appName: string | null;
  allowedHosts: string[] | null;
  onAllowed(hosts: string[]): void;
  onAuthError(): void;
}

export function emptyKindOf(state: InboxState, otherFilters: boolean): EmptyKind | null {
  if (otherFilters) return state.q && !activeFilters({ ...state, q: '' }).length ? 'text' : 'filters';
  if (state.status === 'open') return null;
  if (state.status === 'resolved') return 'resolved';
  if (state.status === 'all') return 'no-reports';
  return 'filters';
}

function testoArt(mode: 'walk' | 'blink', signal: AbortSignal): Node {
  const testo = createPixelTestoLane();
  if (mode === 'blink') testo.element.classList.add('cxi-testo-rest');
  const watch = (): void => {
    const watcher = new MutationObserver(() => {
      if (testo.element.isConnected) return;
      testo.destroy();
      watcher.disconnect();
    });
    watcher.observe(testo.element.getRootNode(), { childList: true, subtree: true });
    signal.addEventListener('abort', () => {
      testo.destroy();
      watcher.disconnect();
    }, { once: true });
  };
  queueMicrotask(() => {
    if (!testo.element.isConnected || signal.aborted) return;
    if (mode === 'walk') testo.walk();
    else testo.pulse();
    watch();
  });
  return testo.element;
}

function navLink(label: string, href: string): HTMLAnchorElement {
  const link = buttonLink({ label, href, variant: 'secondary' });
  link.setAttribute('data-cx-nav', '');
  return link;
}

function noReportsAction(options: EmptyOptions): HTMLElement {
  if (options.member) return buttonLink({ label: 'read the quickstart', href: '/docs/quickstart', external: true, variant: 'secondary' });
  return navLink('install the widget', options.links.install);
}

function blockedBlock(options: EmptyOptions): HTMLElement | null {
  const milestones = options.milestones;
  const rejection = options.member || options.projectId === null || milestones === null ? null : milestones.recentRejection;
  if (rejection === null) return null;
  const hosts = options.allowedHosts ?? milestones!.domains;
  if (options.allowedHosts !== null && options.allowedHosts.includes(rejection.host)) return el('div', { class: 'cxi-blocked' }, [addedNote()]);
  if (hosts.includes(rejection.host)) return null;
  return blockedNotice({
    projectId: options.projectId!,
    appName: options.appName,
    rejection,
    hosts,
    signal: options.signal,
    onAllowed: options.onAllowed,
    onAuthError: options.onAuthError
  });
}

function withoutActions(block: HTMLElement): HTMLElement {
  block.querySelector('.ui-empty-actions')?.remove();
  return block;
}

export function emptyState(options: EmptyOptions): HTMLElement {
  const things = options.state.display === 'reports' ? 'reports' : 'issues';
  const root = document.createElement('div');
  root.className = 'cxi-empty';
  switch (options.kind) {
    case 'no-reports': {
      const strip = !options.member && options.milestones ? milestoneStrip(options.milestones, options.links) : null;
      if (strip) root.append(strip);
      const blocked = blockedBlock(options);
      if (blocked) root.append(blocked);
      const block = emptyBlock({
        art: testoArt('walk', options.signal),
        eyebrow: 'inbox',
        heading: 'No reports yet',
        body: 'Reports land here a few seconds after a tester sends one. Send a test report from your app to see the whole loop.',
        action: noReportsAction(options)
      });
      root.append(strip?.querySelector('.cxk-milestone-action') ? withoutActions(block) : block);
      break;
    }
    case 'filters':
      root.append(emptyBlock({
        art: testoArt('walk', options.signal),
        heading: `No ${things} match these filters`,
        body: activeFilters(options.state).join(' · '),
        action: button({ label: 'clear filters', variant: 'secondary', onClick: options.actions.clearFilters })
      }));
      break;
    case 'text':
      root.append(emptyBlock({
        art: testoArt('walk', options.signal),
        heading: `No ${things} match “${options.state.q}”`,
        body: 'The filter searches titles, paths and report text.',
        action: button({ label: 'clear filter', variant: 'secondary', onClick: options.actions.clearText })
      }));
      break;
    case 'resolved':
      root.append(withoutActions(emptyBlock({
        art: testoArt('walk', options.signal),
        heading: 'Nothing resolved yet',
        body: 'Resolve an issue with R, or once its fix ships.',
        action: document.createElement('span')
      })));
      break;
    case 'no-open':
      root.append(emptyBlock({
        art: testoArt('blink', options.signal),
        heading: `No open ${things}`,
        body: options.resolved > 0 ? `${options.resolved} resolved so far.` : 'Everything else is dismissed.',
        action: button({ label: options.resolved > 0 ? 'view resolved' : 'view all', variant: 'secondary', onClick: options.resolved > 0 ? options.actions.viewResolved : options.actions.viewAll })
      }));
      break;
  }
  return root;
}
