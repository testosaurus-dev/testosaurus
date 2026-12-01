import { RESET_SPACING_MS } from '../auth-limits';
import { forgotPassword } from './auth-api';
import { lastResetRequest, noteResetRequest } from './console-auth-recovery-ledger';
import { bodyText, clockOf, emailField, guarded, linkLife, paintCard, startedEmail, stillOpen } from './console-auth-recovery-parts';
import type { AuthFlow, RecoveryState } from './console-auth-flow';
import { consoleFailureText, guardedForm } from './console-form';
import { ApiError } from './http';
import { el } from './dom';
import { button, setButtonDisabled, setButtonLabel, setButtonLoading } from './ui';

export type ResetSentState = Extract<RecoveryState, { kind: 'reset-sent' }>;
type ForgotState = Extract<RecoveryState, { kind: 'forgot' }>;

const BACK_LABEL = 'back to sign in';

const NETWORK_LIMIT_TEXT = 'Too many reset requests from this network. Try again later.';

interface LimitBody {
  code?: unknown;
  reason?: unknown;
  retryAfterSeconds?: unknown;
}

type LimitOutcome = { reason: 'spacing'; retryAfterSeconds: number } | { reason: 'daily' };

function limitOutcome(error: ApiError): LimitOutcome | null {
  const body = error.body as LimitBody | null | undefined;
  if (body?.code !== 'RESET_LIMIT') return null;
  if (body.reason === 'daily') return { reason: 'daily' };
  if (body.reason === 'spacing' && typeof body.retryAfterSeconds === 'number' && Number.isFinite(body.retryAfterSeconds) && body.retryAfterSeconds > 0) {
    return { reason: 'spacing', retryAfterSeconds: body.retryAfterSeconds };
  }
  return null;
}

export async function resetSentFor(email: string): Promise<ResetSentState> {
  const earlier = lastResetRequest(email);
  if (earlier !== null) return { kind: 'reset-sent', email, sentAt: earlier, nextAt: earlier + RESET_SPACING_MS, limit: 'spacing' };
  try {
    await forgotPassword(email);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 429) throw error;
    const limit = limitOutcome(error);
    if (!limit) throw new ApiError(429, null, NETWORK_LIMIT_TEXT);
    if (limit.reason === 'daily') return { kind: 'reset-sent', email, sentAt: null, nextAt: null, limit: 'daily' };
    const openAt = Date.now() + limit.retryAfterSeconds * 1000;
    return { kind: 'reset-sent', email, sentAt: openAt - RESET_SPACING_MS, nextAt: openAt, limit: 'spacing' };
  }
  const now = Date.now();
  noteResetRequest(email, now);
  return { kind: 'reset-sent', email, sentAt: now, nextAt: now + RESET_SPACING_MS, limit: null };
}

export function sendResetLink(flow: AuthFlow, signal: AbortSignal, email: string): Promise<void> {
  return resetSentFor(email).then((next) => {
    if (!stillOpen(flow, signal)) return;
    guarded(flow, () => {
      flow.remember({ email });
      flow.show(next);
    });
  });
}

export function backToSignIn(flow: AuthFlow, email: string): void {
  flow.show({ kind: 'sign-in', email, notice: null });
}

export function renderForgot(flow: AuthFlow, state: ForgotState, signal: AbortSignal): void {
  const emailInput = emailField('cxr-email', startedEmail(flow, state.email));
  const submit = button({ label: 'Send reset link', variant: 'primary', size: 'large', hint: '⏎', type: 'submit', id: 'cxr-submit' });
  const back = button({ label: BACK_LABEL, variant: 'link', id: 'cxr-back' });
  const control = guardedForm({
    fields: [emailInput],
    submit,
    secondary: [back],
    id: 'cxr-forgot',
    ariaLabel: 'Reset your password',
    successText: null,
    onAuthError: () => backToSignIn(flow, emailInput.value().trim()),
    onSubmit: ({ email }) => sendResetLink(flow, signal, email.trim())
  });
  back.addEventListener('click', () => guarded(flow, () => backToSignIn(flow, emailInput.value().trim())), { signal });
  const card = paintCard(flow, 'Reset your password', 'reset password', [
    bodyText("Enter your account email and we'll send a link to choose a new password."),
    control.root
  ]);
  control.root.classList.add('cxr-form');
  flow.canvas.setNote(state.notice, 'status');
  card.heading.focus();
}

function sentBody(state: ResetSentState): string {
  const address = state.email;
  if (state.limit === 'daily') return `If an account exists for ${address}, we've sent the most reset links we send to one address today. Try again tomorrow.`;
  if (state.limit === 'spacing') {
    const sent = state.sentAt === null ? '' : ` was sent at ${clockOf(state.sentAt)}`;
    return `If an account exists for ${address}, a reset link${sent || ' may already have been sent'}. Check your inbox and spam.`;
  }
  return `If an account exists for ${address}, a reset link is on its way. It works for ${linkLife()}.`;
}

export function renderResetSent(flow: AuthFlow, state: ResetSentState, signal: AbortSignal): void {
  const nodes: HTMLElement[] = [bodyText(sentBody(state), 'cxr-sent-body')];
  const alert = el('p', { class: 'cxr-alert', id: 'cxr-sent-alert' });
  alert.setAttribute('role', 'alert');
  const actions = el('div', { class: 'cxr-actions' });
  const back = button({ label: 'back to sign in', variant: 'secondary', id: 'cxr-back' });
  back.addEventListener('click', () => guarded(flow, () => backToSignIn(flow, state.email)), { signal });
  const nextAt = state.limit === 'daily' ? null : state.nextAt;

  if (nextAt !== null) {
    const status = el('p', { class: 'cxr-status', id: 'cxr-sent-status', text: `You can ask for another at ${clockOf(nextAt)}.` });
    status.setAttribute('role', 'status');
    nodes.push(status);
    const again = button({ label: `send again at ${clockOf(nextAt)}`, variant: 'secondary', id: 'cxr-again' });
    setButtonDisabled(again, true);
    let timer = 0;
    const unlock = (): void => {
      setButtonDisabled(again, false);
      setButtonLabel(again, 'send again');
    };
    const wait = nextAt - Date.now();
    if (wait <= 0) unlock();
    else timer = window.setTimeout(unlock, wait);
    signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
    again.addEventListener(
      'click',
      () => {
        alert.textContent = '';
        setButtonLoading(again, true);
        sendResetLink(flow, signal, state.email)
          .catch((error: unknown) => {
            if (!stillOpen(flow, signal)) return;
            alert.textContent = consoleFailureText(error);
          })
          .finally(() => setButtonLoading(again, false));
      },
      { signal }
    );
    actions.append(back, again);
  } else {
    actions.append(back);
  }
  nodes.push(alert, actions);
  const daily = state.limit === 'daily';
  const card = paintCard(flow, daily ? 'Try again tomorrow' : 'Check your inbox', daily ? 'try again tomorrow' : 'check your inbox', nodes);
  flow.canvas.setNote(null);
  card.heading.focus();
}
