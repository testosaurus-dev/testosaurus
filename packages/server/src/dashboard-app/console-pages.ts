import { el } from './dom';
import { createPixelTestoLane } from './pixel-testo';
import { loadErrorBlock } from './skeleton';
import { buttonLink, emptyBlock } from './ui';

export interface ProjectRequiredOptions {
  member: boolean;
  ownerEmail: string | null | undefined;
  setupHref: string;
}

export function projectRequiredPage(options: ProjectRequiredOptions): HTMLElement {
  if (options.member) {
    return emptyBlock({
      eyebrow: 'waiting for an app',
      heading: 'No app to show yet.',
      body: `${options.ownerEmail ?? 'The workspace owner'} has not created an app in this workspace. It appears here as soon as they do.`,
      action: buttonLink({ label: 'read the quickstart', href: '/docs/quickstart', external: true })
    });
  }
  const setup = buttonLink({ label: 'set up your app', href: options.setupHref, variant: 'primary' });
  setup.setAttribute('data-cx-nav', '');
  return emptyBlock({
    eyebrow: 'your first app',
    heading: 'Create your first app',
    body: 'Create an app, install the widget, and capture reports with the context you need to fix them.',
    action: setup
  });
}

export function notFoundPage(rawView: string | null, inboxHref: string): HTMLElement {
  const link = buttonLink({ label: 'go to the inbox', href: inboxHref, variant: 'secondary' });
  link.setAttribute('data-cx-nav', '');
  const testo = createPixelTestoLane();
  queueMicrotask(() => {
    if (!testo.element.isConnected) return;
    testo.walk();
    const watcher = new MutationObserver(() => {
      if (testo.element.isConnected) return;
      testo.destroy();
      watcher.disconnect();
    });
    watcher.observe(testo.element.getRootNode(), { childList: true, subtree: true });
  });
  return emptyBlock({
    art: testo.element,
    eyebrow: '404',
    heading: 'Page not found',
    body: `There's no ${rawView ?? 'such'} page.`,
    action: link
  });
}

export function appsFailedPage(onRetry: () => void): HTMLElement {
  return loadErrorBlock({ failureText: "Couldn't load your apps." }, onRetry).element;
}

export function consoleFailedShell(onRetry: () => void): HTMLElement {
  return el('div', { class: 'cx-shell cx-fallback' }, [loadErrorBlock({ failureText: "Couldn't load the console." }, onRetry).element]);
}
