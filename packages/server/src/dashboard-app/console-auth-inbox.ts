import { RESEND_COOLDOWN_SECONDS, VERIFICATION_MAILS_PER_ADDRESS_PER_DAY } from '../auth-limits';
import { sendVerificationEmail, verificationCallbackUrl } from './access-api';
import { ApiError } from './http';
import type { AuthFlow, InboxState } from './console-auth-flow';
import { renderConfirmed } from './console-auth-inbox-confirmed';
import { noteSend, readSends } from './console-auth-inbox-ledger';
import { runCountdown, watchSession } from './console-auth-inbox-poll';
import {
  acceptedLimitStatus, connectNote, countdownLabel, DIFFERENT_LABEL, limitNote, limitStatus, LIVE_LINE, OPEN_NEWEST, POLL_NOTE, requestedBody, RESEND_LABEL,
  resentStatus, sentBody, SWITCH_LABEL, SWITCH_LEAD
} from './console-auth-inbox-text';
import { authHeading, stepStrip } from './console-canvas';
import { consoleFailureText } from './console-form';
import { clockTime } from './console-issue-model';
import { agentName, readConnectRequest } from './connect-state';
import { el } from './dom';
import { createPixelTesto, prefersReducedMotion } from './pixel-testo';
import { shadow } from './state';
import { button, setButtonLabel, setButtonLoading } from './ui';

const LIMIT_CODE = 'VERIFICATION_LIMIT';
const TOO_MANY_REQUESTS = 429;
const TESTO_SIZE = 32;

type CheckInbox = Extract<InboxState, { kind: 'check-inbox' }>;

function switchLink(flow: AuthFlow, email: string): HTMLElement {
  const link = el('a', { text: SWITCH_LABEL });
  link.setAttribute('href', '/dashboard/');
  link.addEventListener('click', (event) => {
    event.preventDefault();
    flow.show({ kind: 'sign-in', email, notice: null });
  });
  const wrapper = el('span');
  wrapper.append(SWITCH_LEAD, link);
  return wrapper;
}

function liveLine(signal: AbortSignal): HTMLElement {
  const line = el('div', { class: 'cxv-live' });
  line.setAttribute('role', 'status');
  const testo = createPixelTesto({ size: TESTO_SIZE, reducedMotion: () => prefersReducedMotion(line) || shadow.host.getAttribute('data-motion') === 'reduced' });
  testo.think(true);
  signal.addEventListener('abort', () => testo.destroy(), { once: true });
  const mark = el('span', { class: 'cxv-testo' });
  mark.append(testo.element);
  line.append(mark, el('span', { class: 'cxv-wait', text: LIVE_LINE }), el('span', { class: 'cxv-rate', text: POLL_NOTE }));
  return line;
}

function replaceWith(node: HTMLElement, parts: Array<Node | string>): void {
  node.replaceChildren(...parts.map((part) => (typeof part === 'string' ? document.createTextNode(part) : part)));
}

function renderCheckInbox(flow: AuthFlow, state: CheckInbox, signal: AbortSignal): void {
  const { canvas } = flow;
  const email = state.email;
  const live = (): boolean => !signal.aborted && flow.isLive();
  flow.setTitle('Check your inbox');
  canvas.setNote(null);
  canvas.setSwitchLink(switchLink(flow, email));
  canvas.foot.replaceChildren(stepStrip([
    { label: '1 account', state: 'done' },
    { label: '2 confirm email', state: 'current' },
    { label: readConnectRequest() ? '3 approve agent' : '3 add your app', state: 'todo' }
  ]));

  const heading = authHeading('check your inbox', 'one more step');
  const body = el('p', { class: 'cxv-body' });
  const status = el('p', { class: 'cxv-status' });
  status.setAttribute('role', 'status');
  const alert = el('p', { class: 'cxv-alert' });
  alert.setAttribute('role', 'alert');
  const resend = button({ label: RESEND_LABEL, variant: 'secondary', id: 'inbox-resend' });
  const different = button({ label: DIFFERENT_LABEL, variant: 'link', id: 'inbox-different' });
  const actions = el('div', { class: 'cxv-actions' }, [resend, different]);
  const limit = el('p', { class: 'cxv-limit', text: limitNote() });
  const parts: HTMLElement[] = [heading, body, liveLine(signal)];
  const connect = readConnectRequest();
  if (connect) parts.push(el('p', { class: 'cxv-connect', text: connectNote(agentName(connect.agent)) }));
  parts.push(status, alert, actions, limit);

  let inFlight = false;

  const coolDownUntil = (until: number): void => {
    runCountdown({
      signal,
      until,
      paint: (seconds) => {
        resend.setAttribute('aria-disabled', 'true');
        setButtonLabel(resend, countdownLabel(seconds));
      },
      done: () => {
        resend.removeAttribute('aria-disabled');
        setButtonLabel(resend, RESEND_LABEL);
      }
    });
  };

  const showLimit = (text: string = limitStatus(email)): void => {
    if (shadow.activeElement === resend) different.focus();
    resend.remove();
    alert.textContent = '';
    status.textContent = text;
  };

  const request = async (entry: boolean): Promise<void> => {
    if (inFlight) return;
    inFlight = true;
    setButtonLoading(resend, true);
    status.textContent = '';
    alert.textContent = '';
    try {
      try {
        await sendVerificationEmail(email, verificationCallbackUrl());
      } catch (error) {
        if (!live()) return;
        if (error instanceof ApiError && error.status === TOO_MANY_REQUESTS && error.code === LIMIT_CODE) {
          showLimit();
          return;
        }
        if (error instanceof ApiError || error instanceof TypeError) {
          alert.textContent = consoleFailureText(error);
          return;
        }
        throw error;
      }
      if (!live()) return;
      const ledger = noteSend(email, true);
      if (entry) replaceWith(body, requestedBody(email));
      const stamp = clockTime(new Date().toISOString());
      if (ledger.count >= VERIFICATION_MAILS_PER_ADDRESS_PER_DAY) {
        showLimit(entry ? limitStatus(email) : acceptedLimitStatus(email, stamp));
        return;
      }
      if (!entry) status.textContent = resentStatus(email, stamp);
      coolDownUntil(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
    } catch (error) {
      if (live()) flow.fail(error);
    } finally {
      inFlight = false;
      setButtonLoading(resend, false);
    }
  };

  resend.addEventListener('click', () => {
    void request(false);
  });
  different.addEventListener('click', () => {
    flow.remember({ email: '' });
    flow.show({ kind: 'sign-up', email: '' });
  });

  const ledger = state.send ? readSends(email) : readSends(email).count === 0 ? noteSend(email, false) : readSends(email);
  replaceWith(body, state.send ? [OPEN_NEWEST] : sentBody(email));
  canvas.paper.replaceChildren(el('div', { class: 'cxv-screen' }, parts));
  heading.querySelector<HTMLElement>('h1')?.focus();

  watchSession({
    signal,
    isLive: () => flow.isLive(),
    onSession: (user) => {
      if (user.email.toLowerCase() === email.toLowerCase()) flow.show({ kind: 'confirmed' });
      else flow.signedIn();
    },
    onError: (error) => flow.fail(error)
  });

  if (ledger.count >= VERIFICATION_MAILS_PER_ADDRESS_PER_DAY) {
    showLimit();
    return;
  }
  const resumeAt = ledger.resentAt === null ? null : ledger.resentAt + RESEND_COOLDOWN_SECONDS * 1000;
  if (state.send) {
    void request(true).catch((error: unknown) => flow.fail(error));
    return;
  }
  if (resumeAt !== null && resumeAt > Date.now()) coolDownUntil(resumeAt);
}

export function renderInbox(flow: AuthFlow, state: InboxState, signal: AbortSignal): void {
  try {
    if (state.kind === 'confirmed') renderConfirmed(flow, signal);
    else renderCheckInbox(flow, state, signal);
  } catch (error) {
    flow.fail(error);
  }
}
