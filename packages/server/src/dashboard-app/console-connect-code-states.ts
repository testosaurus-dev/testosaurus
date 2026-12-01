import { authHeading } from './console-canvas';
import { el } from './dom';
import { skeletonBlock } from './skeleton';
import { button, setButtonLoading } from './ui';

const LOADING_LABEL = 'Checking the code…';
const FAILURE_TEXT = "Couldn't load this request. Check your connection, then try again.";

export function focusHeading(paper: HTMLElement): void {
  paper.querySelector<HTMLElement>('h1')?.focus();
}

export function renderLoading(paper: HTMLElement): void {
  const status = el('span', { class: 'sr-only', text: LOADING_LABEL });
  status.setAttribute('role', 'status');
  const block = el('div', { class: 'cxn-loading' }, [skeletonBlock('settings', 3), status]);
  block.setAttribute('aria-busy', 'true');
  paper.replaceChildren(block);
}

export interface LoadErrorProps {
  paper: HTMLElement;
  retry(): Promise<void>;
  openDashboard(): void;
}

export function renderLoadError(props: LoadErrorProps): void {
  const text = el('p', { class: 'cxn-lede', id: 'cxn-load-error', text: FAILURE_TEXT });
  text.setAttribute('role', 'alert');
  const retry = button({
    label: 'Try again',
    variant: 'primary',
    size: 'large',
    id: 'cxn-retry',
    onClick: () => {
      setButtonLoading(retry, true);
      void props.retry().finally(() => setButtonLoading(retry, false));
    }
  });
  const dashboard = button({ label: 'open the dashboard', variant: 'link', id: 'cxn-open-dashboard', onClick: props.openDashboard });
  props.paper.replaceChildren(
    authHeading("couldn't load this request"),
    text,
    el('div', { class: 'cxn-actions' }, [retry, dashboard])
  );
  focusHeading(props.paper);
}
