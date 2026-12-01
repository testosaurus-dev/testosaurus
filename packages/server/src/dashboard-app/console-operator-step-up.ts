import { ApiError, AuthError } from './http';
import { openModal } from './modal';
import { field } from './ui';
import { el } from './dom';
import { consoleFailureText } from './console-form';
import { postJson } from './access-api';

export type StepUpOutcome = 'verified' | 'cancelled' | 'signed-out';

const REQUIRED_CODE = 'operator_step_up_required';
const UNAVAILABLE_CODE = 'operator_step_up_unavailable';
const DIALOG_ID = 'cx-step-up';
const FIELD_ID = 'cx-step-up-code';
const CODE_PATTERN = /^\d{6}$/;
const INTRO = 'Operator tools need a code from your authenticator app. One code keeps them open in this browser session for 12 hours.';
const FORMAT_TEXT = 'Enter the 6-digit code from your authenticator app.';
const INVALID_TEXT = 'That code did not work. Wait for the next code and try again.';
const UNAVAILABLE_TEXT = 'Operator codes are not set up on this server.';

let pending: Promise<StepUpOutcome> | null = null;

export function isStepUpRequired(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 403 && error.code === REQUIRED_CODE;
}

function stepUpFailure(error: unknown): string {
  if (error instanceof ApiError && error.status === 429) return error.message;
  if (error instanceof ApiError && error.status === 403 && error.code === UNAVAILABLE_CODE) return UNAVAILABLE_TEXT;
  return consoleFailureText(error);
}

function openStepUpDialog(): Promise<StepUpOutcome> {
  return new Promise((resolve) => {
    let outcome: StepUpOutcome = 'verified';
    const code = field({ id: FIELD_ID, label: 'authenticator code', autocomplete: 'one-time-code' });
    code.input.setAttribute('inputmode', 'numeric');
    code.input.setAttribute('spellcheck', 'false');
    const dialog = openModal({
      eyebrow: 'operator',
      title: 'Enter your authenticator code',
      body: [el('p', { text: INTRO }), code.root],
      size: 'form',
      tone: 'neutral',
      overlayId: DIALOG_ID,
      idPrefix: DIALOG_ID,
      labels: { close: 'Close', cancel: 'cancel', confirm: 'verify', actionFailed: "Couldn't check the code. Try again." },
      onConfirm: async () => {
        const value = code.input.value.replace(/\s+/g, '');
        if (!CODE_PATTERN.test(value)) throw new Error(FORMAT_TEXT);
        try {
          await postJson('/api/operator/step-up', { code: value });
        } catch (error) {
          if (error instanceof AuthError) {
            outcome = 'signed-out';
            return;
          }
          if (error instanceof ApiError && error.status === 400) {
            code.input.value = '';
            code.input.focus();
            throw new Error(INVALID_TEXT);
          }
          throw new Error(stepUpFailure(error));
        }
      },
      onClose: (reason) => resolve(reason === 'confirm' ? outcome : 'cancelled')
    });
    code.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      dialog.confirmButton.click();
    });
  });
}

export function promptOperatorStepUp(): Promise<StepUpOutcome> {
  if (pending) return pending;
  const opened = openStepUpDialog().finally(() => {
    pending = null;
  });
  pending = opened;
  return opened;
}

export async function withOperatorStepUp<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isStepUpRequired(error)) throw error;
    const outcome = await promptOperatorStepUp();
    if (outcome === 'verified') return run();
    if (outcome === 'signed-out') throw new AuthError();
    throw error;
  }
}

export function operatorPost<T>(path: string, body: unknown): Promise<T> {
  return withOperatorStepUp(() => postJson<T>(path, body));
}
