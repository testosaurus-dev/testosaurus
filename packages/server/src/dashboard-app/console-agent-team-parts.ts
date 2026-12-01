import { AuthError } from './http';
import { el } from './dom';
import { openModal } from './modal';
import { createLoadController } from './skeleton';
import type { LoadController } from './skeleton';
import type { ConsoleScreenContext } from './console-screen';

export interface ConfirmActionOptions {
  ctx: ConsoleScreenContext;
  opener: HTMLElement | null;
  eyebrow: string;
  title: string;
  body: string;
  confirm: string;
  failure: string;
  run: () => Promise<unknown>;
  then: () => void | Promise<void>;
}

export function confirmAction(options: ConfirmActionOptions): void {
  openModal({
    eyebrow: options.eyebrow,
    title: options.title,
    body: [el('p', { text: options.body })],
    tone: 'danger',
    opener: options.opener,
    labels: { close: 'Close', cancel: 'cancel', confirm: options.confirm, actionFailed: options.failure },
    onConfirm: async () => {
      try {
        await options.run();
      } catch (error) {
        if (error instanceof AuthError) {
          options.ctx.onAuthError();
          return;
        }
        throw new Error(options.failure);
      }
      await options.then();
    }
  });
}

export interface PageLoad {
  controller: LoadController;
  reload: () => Promise<void>;
}

export interface PageLoadOptions<T> {
  ctx: ConsoleScreenContext;
  container: HTMLElement;
  loadingLabel: string;
  failureText: string;
  load: () => Promise<T>;
  render: (data: T) => void;
  rows?: number;
}

export function pageLoad<T>(options: PageLoadOptions<T>): PageLoad {
  const { ctx } = options;
  const controller = createLoadController<T>({
    container: options.container,
    shape: 'settings',
    rows: options.rows,
    loadingLabel: options.loadingLabel,
    failureText: options.failureText,
    load: () => options.load(),
    render: (data) => {
      if (ctx.isCurrent()) options.render(data);
    },
    onFailure: (error) => {
      if (error instanceof AuthError) ctx.onAuthError();
    }
  });
  ctx.signal.addEventListener('abort', () => controller.dispose(), { once: true });
  const reload = async (): Promise<void> => {
    try {
      const data = await options.load();
      if (ctx.isCurrent()) options.render(data);
    } catch (error) {
      if (!ctx.isCurrent()) return;
      if (error instanceof AuthError) ctx.onAuthError();
      else void controller.run();
    }
  };
  return { controller, reload };
}

export function mutedLine(text: string, className = ''): HTMLParagraphElement {
  return el('p', { class: `cxu-muted ${className}`.trim(), text });
}

export function internalLink(href: string, label: string): HTMLAnchorElement {
  const link = el('a', { class: 'cxu-link', href, text: label });
  link.setAttribute('data-cx-nav', '');
  return link;
}

export function focusHeading(scope: ParentNode | null): void {
  const heading = scope?.querySelector<HTMLElement>('h2, h3');
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}
