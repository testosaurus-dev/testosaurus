import { backToSignIn, sendResetLink } from './console-auth-recovery-forgot';
import { bodyText, emailField, enterActivates, guarded, linkLife, paintCard, startedEmail } from './console-auth-recovery-parts';
import type { AuthFlow, RecoveryState } from './console-auth-flow';
import { guardedForm } from './console-form';
import { button } from './ui';

type ResetExpiredState = Extract<RecoveryState, { kind: 'reset-expired' }>;
type VerifyExpiredState = Extract<RecoveryState, { kind: 'verify-expired' }>;

export function renderResetExpired(flow: AuthFlow, state: ResetExpiredState, signal: AbortSignal): void {
  const emailInput = emailField('cxr-email', startedEmail(flow, state.email));
  const submit = button({ label: 'Send a new link', variant: 'primary', size: 'large', hint: '⏎', type: 'submit', id: 'cxr-submit' });
  const back = button({ label: 'back to sign in', variant: 'link', id: 'cxr-back' });
  const control = guardedForm({
    fields: [emailInput],
    submit,
    secondary: [back],
    id: 'cxr-reset-expired',
    ariaLabel: 'Send a new reset link',
    successText: null,
    onAuthError: () => backToSignIn(flow, emailInput.value().trim()),
    onSubmit: ({ email }) => sendResetLink(flow, signal, email.trim())
  });
  back.addEventListener('click', () => guarded(flow, () => backToSignIn(flow, emailInput.value().trim())), { signal });
  control.root.classList.add('cxr-form');
  const card = paintCard(flow, 'Link expired', 'link expired', [
    bodyText(`This reset link was already used or has expired. Links work for ${linkLife()} and only once.`),
    control.root
  ]);
  flow.canvas.setNote(null);
  card.heading.focus();
}

export function renderVerifyExpired(flow: AuthFlow, state: VerifyExpiredState, signal: AbortSignal): void {
  const emailInput = emailField('cxr-email', startedEmail(flow, state.email));
  const submit = button({ label: 'Send a new link', variant: 'primary', size: 'large', hint: '⏎', type: 'submit', id: 'cxr-submit' });
  const signIn = button({ label: 'sign in', variant: 'link', id: 'cxr-back' });
  const control = guardedForm({
    fields: [emailInput],
    submit,
    secondary: [signIn],
    id: 'cxr-verify-expired',
    ariaLabel: 'Send a new confirmation link',
    successText: null,
    onAuthError: () => backToSignIn(flow, emailInput.value().trim()),
    onSubmit: async ({ email }) => {
      const address = email.trim();
      guarded(flow, () => {
        flow.remember({ email: address });
        flow.show({ kind: 'check-inbox', email: address, send: true });
      });
    }
  });
  signIn.addEventListener('click', () => guarded(flow, () => backToSignIn(flow, emailInput.value().trim())), { signal });
  control.root.classList.add('cxr-form');
  const card = paintCard(flow, 'Link expired', 'link expired', [
    bodyText("That confirmation link expired or was already used. Enter your email and we'll send a fresh one. If you already confirmed, just sign in."),
    control.root
  ]);
  flow.canvas.setNote(null);
  card.heading.focus();
}

export function renderLinkDead(flow: AuthFlow, signal: AbortSignal): void {
  const back = button({ label: 'Back to sign in', variant: 'primary', size: 'large', hint: '⏎', id: 'cxr-back' });
  back.classList.add('cxr-solo');
  back.addEventListener('click', () => guarded(flow, () => backToSignIn(flow, flow.values().email)), { signal });
  const card = paintCard(flow, "Link didn't work", "link didn't work", [bodyText('This link expired or was already used.'), back]);
  flow.canvas.setNote(null);
  card.heading.focus();
  enterActivates(flow.canvas.paper, card.heading, back, signal);
}
