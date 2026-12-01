import type { IssueActions, IssueDetailHost, IssueNav, IssuePageOptions, IssueView } from './console-issue-detail';
import { createIssueViewController, focusQuietly } from './console-issue-view';
import type { FetchResult } from './console-issue-view';
import { el } from './dom';
import { serverSideHint } from './console-inbox-failure';
import { DEFAULT_LOAD_HINT, createLoadController } from './skeleton';
import type { LoadController } from './skeleton';
import { kbd } from './ui';

interface Bar {
  element: HTMLElement;
  sync(displayId: string): void;
}

function backButton(nav: IssueNav): HTMLButtonElement {
  const back = el('button', { type: 'button', class: 'cxs-back cxs-bar-button' });
  back.append(el('span', { 'aria-hidden': 'true', text: '←' }), ' inbox');
  back.addEventListener('click', () => nav.close());
  return back;
}

function hint(keys: HTMLElement[], words: string): HTMLElement {
  const node = el('span', { class: 'cxs-bar-hint' });
  node.append(...keys, ` ${words}`);
  return node;
}

function pagerButton(label: string, glyph: string, nav: IssueNav, step: 1 | -1): HTMLButtonElement {
  const node = el('button', { type: 'button', class: 'cxs-bar-button cxs-pager-button', 'aria-label': label });
  node.append(el('span', { 'aria-hidden': 'true', text: glyph }));
  node.addEventListener('click', () => nav.move(step));
  return node;
}

function buildBar(options: IssuePageOptions, nav: IssueNav): Bar {
  const phone = options.layout === 'phone';
  const id = el('span', { class: 'cxs-bar-id', text: options.label });
  const pos = el('span', { class: 'cxs-bar-pos' });
  const element = el('header', { class: 'cxs-bar', 'data-variant': phone ? 'phone' : 'page' });
  if (phone) {
    const center = el('div', { class: 'cxs-bar-center' }, [id]);
    const pager = el('div', { class: 'cxs-pager' }, [pagerButton('previous issue', '↑', nav, -1), pagerButton('next issue', '↓', nav, 1)]);
    element.append(backButton(nav), center, pager);
  } else {
    element.append(
      backButton(nav),
      id,
      el('span', { class: 'cxs-bar-keys' }, [hint([kbd('K'), kbd('J')], 'prev / next issue'), hint([kbd('esc')], 'back to inbox')])
    );
  }
  const sync = (displayId: string): void => {
    id.textContent = displayId;
    const place = nav.position();
    if (!place) {
      pos.remove();
      return;
    }
    const sort = phone ? '' : nav.sortLabel();
    pos.textContent = `${place.index + 1} of ${place.total}${sort ? ` · ${sort}` : ''}`;
    if (!pos.isConnected) id.after(pos);
  };
  sync(options.label);
  return { element, sync };
}

export function mountPage(target: HTMLElement, submissionId: string, host: IssueDetailHost, actions: IssueActions, nav: IssueNav, options: IssuePageOptions): IssueView {
  const heading = el('h2', { class: 'cxs-title', text: options.label });
  heading.setAttribute('tabindex', '-1');
  const content = el('div', { class: 'cxs-content' });
  const main = el('div', { class: 'cxs-col-main' }, [heading, content]);
  const side = options.layout === 'page' ? el('div', { class: 'cxs-col-side' }) : null;
  const footer = el('footer', { class: 'cxs-footer' });
  const bar = buildBar(options, nav);
  const body = el('div', { class: 'cxs-page-body' }, side ? [main, side] : [main]);
  const root = el('div', { class: 'cxs-page', 'data-layout': options.layout }, [bar.element, body, footer]);
  target.replaceChildren(root);

  let loader: LoadController | null = null;
  let lastFailure: unknown = null;
  const controller = createIssueViewController({
    layout: options.layout,
    submissionId,
    label: options.label,
    host,
    actions,
    regions: { heading, content, side, footer },
    signal: options.signal,
    close: () => nav.close(),
    onShown: () => bar.sync(controller.view.displayId()),
    onDestroy: () => {
      loader?.dispose();
      root.remove();
    }
  });
  if (options.signal.aborted) return controller.view;
  loader = createLoadController<FetchResult>({
    container: content,
    shape: 'pane',
    loadingLabel: `Loading ${options.label}…`,
    failureText: `Couldn't load ${options.label}.`,
    get hintText() {
      return serverSideHint(lastFailure) ?? DEFAULT_LOAD_HINT;
    },
    onFailure: (error) => {
      lastFailure = error;
      controller.markFailed();
    },
    load: () => controller.load(),
    render: (result) => controller.apply(result)
  });
  void loader.run();
  focusQuietly(heading);
  return controller.view;
}
