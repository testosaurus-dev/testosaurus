import { el } from './dom';
import { loadErrorBlock, skeletonBlock, SKELETON_DELAY_MS } from './skeleton';
import { kbd } from './ui';

export interface PaneSlots {
  header: HTMLElement;
  heading: HTMLHeadingElement;
  body: HTMLElement;
  footer: HTMLElement;
}

export interface PaneProvider {
  label(id: string): string;
  render(id: string, slots: PaneSlots, signal: AbortSignal): Promise<void> | void;
}

export interface SplitPaneOptions {
  layout: HTMLElement;
  position: (id: string) => { index: number; total: number } | null;
  onRequestClose: () => void;
  followDelayMs?: number;
}

export interface SplitPane {
  element: HTMLElement;
  open(id: string): void;
  follow(id: string): void;
  close(): void;
  isOpen(): boolean;
  currentId(): string | null;
  destroy(): void;
}

export const PANE_MIN_WIDTH = 1024;
export const PANE_FOLLOW_MS = 150;

export function createSplitPane(provider: PaneProvider, options: SplitPaneOptions): SplitPane {
  const { layout } = options;
  const followDelayMs = options.followDelayMs ?? PANE_FOLLOW_MS;
  const element = el('aside', { class: 'cx-pane', hidden: true });
  let id: string | null = null;
  let abort: AbortController | null = null;
  let followTimer: number | undefined;
  let skeletonTimer: number | undefined;

  const clearTimers = (): void => {
    window.clearTimeout(followTimer);
    window.clearTimeout(skeletonTimer);
    followTimer = undefined;
    skeletonTimer = undefined;
  };

  const stopRender = (): void => {
    window.clearTimeout(skeletonTimer);
    skeletonTimer = undefined;
    abort?.abort();
    abort = null;
  };

  const render = (target: string, moveFocus: boolean): void => {
    stopRender();
    const controller = new AbortController();
    abort = controller;
    const { signal } = controller;
    id = target;
    const label = provider.label(target);
    layout.dataset.paneOpen = 'true';
    element.hidden = false;
    element.setAttribute('aria-label', `Issue ${label}`);

    const place = options.position(target);
    const barChildren: HTMLElement[] = [el('span', { class: 'cx-pane-id', text: label })];
    if (place) barChildren.push(el('span', { class: 'cx-pane-pos', text: `${place.index + 1} of ${place.total}` }));
    const keys = el('span', { class: 'cx-pane-keys' }, [kbd('K'), kbd('J')]);
    keys.append(' move');
    barChildren.push(keys);
    const closeButton = el('button', { type: 'button', class: 'cx-pane-close', 'aria-keyshortcuts': 'Escape', 'aria-label': 'close' }, [kbd('esc')]);
    closeButton.append(' close');
    closeButton.addEventListener('click', () => options.onRequestClose());
    barChildren.push(closeButton);
    const header = el('div', { class: 'cx-pane-bar' }, barChildren);

    const heading = el('h2', { class: 'cx-pane-heading', text: label });
    heading.setAttribute('tabindex', '-1');
    const loading = el('div', { class: 'cx-pane-loading' });
    const body = el('div', { class: 'cx-pane-body', hidden: true });
    const footer = el('div', { class: 'cx-pane-footer' });
    element.replaceChildren(header, el('div', { class: 'cx-pane-scroll' }, [heading, loading, body]), footer);
    element.setAttribute('aria-busy', 'true');
    if (moveFocus) heading.focus();

    let settled = false;
    skeletonTimer = window.setTimeout(() => {
      skeletonTimer = undefined;
      if (!settled && !signal.aborted) loading.replaceChildren(skeletonBlock('pane'));
    }, SKELETON_DELAY_MS);

    const finish = (): void => {
      settled = true;
      window.clearTimeout(skeletonTimer);
      skeletonTimer = undefined;
      element.removeAttribute('aria-busy');
    };

    let result: Promise<void> | void;
    try {
      result = provider.render(target, { header, heading, body, footer }, signal);
    } catch (failure) {
      result = Promise.reject(failure);
    }
    Promise.resolve(result).then(
      () => {
        if (signal.aborted) return;
        finish();
        loading.replaceChildren();
        body.hidden = false;
      },
      () => {
        if (signal.aborted) return;
        finish();
        const block = loadErrorBlock({ failureText: `Couldn't load ${label}.` }, () => render(target, false));
        loading.replaceChildren(block.element);
      }
    );
  };

  const close = (): void => {
    clearTimers();
    stopRender();
    id = null;
    element.hidden = true;
    delete layout.dataset.paneOpen;
  };

  return {
    element,
    open: (target) => {
      window.clearTimeout(followTimer);
      render(target, true);
    },
    follow: (target) => {
      if (id === null) return;
      window.clearTimeout(followTimer);
      followTimer = window.setTimeout(() => {
        followTimer = undefined;
        render(target, false);
      }, followDelayMs);
    },
    close,
    isOpen: () => !element.hidden,
    currentId: () => id,
    destroy: () => {
      close();
      element.remove();
    }
  };
}
