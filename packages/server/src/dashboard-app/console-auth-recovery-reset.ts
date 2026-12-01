import { ApiError } from './http';
import { resetPassword } from './auth-api';
import { clearResetToken, readResetToken } from './console-auth-recovery-ledger';
import { PASSWORD_HINT, PASSWORD_LONG, PASSWORD_SHORT, newPasswordIssue } from './console-auth-fields';
import { guarded, paintCard, stillOpen } from './console-auth-recovery-parts';
import { backToSignIn } from './console-auth-recovery-forgot';
import type { AuthFlow } from './console-auth-flow';
import { consoleFailureText, guardedForm } from './console-form';
import { queueConsoleToast } from './console-front';
import { button, field } from './ui';

const OTHER_ACCOUNT_TEXT = 'Password updated, but this browser is signed in to a different account, so we did not sign you in. Sign out of that account first, then sign in with your new password.';
const CHANGED_TEXT = 'Password changed. Sign in with your new password.';
const SIGNED_IN_TOAST = "password changed · you're signed in";
const DEAD_TOKEN_CODES: ReadonlySet<string> = new Set(['INVALID_TOKEN', 'TOKEN_EXPIRED']);

function isDeadToken(error: unknown): boolean {
  return error instanceof ApiError && error.code !== null && DEAD_TOKEN_CODES.has(error.code);
}

export function renderReset(flow: AuthFlow, signal: AbortSignal): void {
  const token = readResetToken();
  if (token === null) {
    clearResetToken();
    flow.show({ kind: 'reset-expired', email: flow.values().email });
    return;
  }
  const password = field({
    id: 'cxr-password',
    label: 'new password',
    type: 'password',
    autocomplete: 'new-password',
    hint: PASSWORD_HINT,
    required: true,
    size: 'auth',
    validate: newPasswordIssue
  });
  const submit = button({ label: 'Save and sign in', variant: 'primary', size: 'large', hint: '⏎', type: 'submit', id: 'cxr-submit' });
  const back = button({ label: 'back to sign in', variant: 'link', id: 'cxr-back' });
  const control = guardedForm({
    fields: [password],
    submit,
    secondary: [back],
    id: 'cxr-reset',
    ariaLabel: 'Choose a new password',
    successText: null,
    failureText: consoleFailureText,
    fieldErrors: (error) => {
      if (!(error instanceof ApiError)) return null;
      if (error.code === 'PASSWORD_TOO_SHORT') return { [password.name]: PASSWORD_SHORT };
      if (error.code === 'PASSWORD_TOO_LONG') return { [password.name]: PASSWORD_LONG };
      return null;
    },
    onAuthError: () => backToSignIn(flow, flow.values().email),
    onSubmit: async (values) => {
      let outcome: Awaited<ReturnType<typeof resetPassword>>;
      try {
        outcome = await resetPassword(values[password.name], token);
      } catch (error) {
        if (!isDeadToken(error)) throw error;
        clearResetToken();
        if (!stillOpen(flow, signal)) return;
        guarded(flow, () => flow.show({ kind: 'reset-expired', email: flow.values().email }));
        return;
      }
      clearResetToken();
      if (!stillOpen(flow, signal)) return;
      guarded(flow, () => {
        if (outcome.signedIn) {
          queueConsoleToast(SIGNED_IN_TOAST, 'done');
          flow.signedIn();
        } else if (outcome.otherSession) {
          flow.show({ kind: 'sign-in', email: '', notice: { text: OTHER_ACCOUNT_TEXT, tone: 'status' } });
        } else {
          flow.show({ kind: 'sign-in', email: flow.values().email, notice: { text: CHANGED_TEXT, tone: 'status' } });
        }
      });
    }
  });
  back.addEventListener(
    'click',
    () =>
      guarded(flow, () => {
        clearResetToken();
        backToSignIn(flow, flow.values().email);
      }),
    { signal }
  );
  control.root.classList.add('cxr-form');
  paintCard(flow, 'Choose a new password', 'choose a new password', [control.root]);
  flow.canvas.setNote(null);
  password.input.focus();
}
