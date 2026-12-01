import { readBetaInviteToken } from './access-api';
import type { AuthFlow } from './console-auth-flow';
import { CONFIRMED_BODY, CONFIRMED_LABEL_NEXT, CONFIRMED_LABEL_SETUP } from './console-auth-inbox-text';
import { authHeading, stepStrip } from './console-canvas';
import { readConnectRequest } from './connect-state';
import { readDiscountInviteToken } from './offers';
import { el } from './dom';
import { getInviteToken } from './state';
import { button } from './ui';

const SETUP_VIEW = 'setup';
const INTERACTIVE = new Set(['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT']);

function nextScreenIsKnown(): boolean {
  return readConnectRequest() !== null || readBetaInviteToken() !== null || getInviteToken() !== null || readDiscountInviteToken() !== null;
}

function pointAtSetup(): void {
  const url = new URL(window.location.href);
  url.searchParams.set('view', SETUP_VIEW);
  window.history.replaceState(window.history.state, '', url.toString());
}

export function renderConfirmed(flow: AuthFlow, signal: AbortSignal): void {
  const { canvas } = flow;
  const known = nextScreenIsKnown();
  const approving = readConnectRequest() !== null;
  flow.setTitle('Confirmed');
  canvas.setNote(null);
  canvas.setSwitchLink(null);
  canvas.foot.replaceChildren(stepStrip([
    { label: '1 account', state: 'done' },
    { label: '2 confirm email', state: 'done' },
    approving ? { label: '3 approve agent', state: 'current' } : { label: '3 add your app', state: known ? 'todo' : 'current' }
  ]));
  const heading = authHeading('confirmed');
  const proceed = button({ label: known ? CONFIRMED_LABEL_NEXT : CONFIRMED_LABEL_SETUP, variant: 'primary', size: 'large', hint: '⏎', id: 'inbox-continue' });
  proceed.classList.add('cxv-primary');
  const go = (): void => {
    if (signal.aborted || !flow.isLive()) return;
    try {
      if (!known) pointAtSetup();
      flow.signedIn();
    } catch (error) {
      flow.fail(error);
    }
  };
  proceed.addEventListener('click', go);
  window.addEventListener('keydown', (event) => {
    if (signal.aborted || event.defaultPrevented || event.key !== 'Enter' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const origin = event.composedPath()[0];
    if (origin instanceof Element && INTERACTIVE.has(origin.tagName)) return;
    event.preventDefault();
    go();
  }, { signal });
  canvas.paper.replaceChildren(el('div', { class: 'cxv-screen' }, [heading, el('p', { class: 'cxv-body', text: CONFIRMED_BODY }), proceed]));
  heading.querySelector<HTMLElement>('h1')?.focus();
}
