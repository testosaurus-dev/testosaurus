import { ApiError, AuthError } from './http';
import { form, setButtonLoading } from './ui';
import type { FieldControl, FormControl } from './ui';

export const SAVED_TEXT = '✓ saved';
export const SAVED_MS = 2000;

const SERVER_TEXT = 'Something went wrong on our side. Try again in a minute.';
const NETWORK_TEXT = "Couldn't reach Testosaurus. Check your connection and try again.";
const VALIDATOR_PREFIX = /^\[[^\]]*\]\s*/;
const SERVER_ERROR_STATUS = 500;

export interface GuardedFormOptions {
  fields: FieldControl[];
  controls?: Node[];
  values?: () => Record<string, string>;
  submit: HTMLButtonElement;
  secondary?: HTMLElement[];
  onSubmit: (values: Record<string, string>) => Promise<void>;
  onAuthError: () => void;
  successText?: string | null;
  failureText?: (error: unknown) => string;
  fieldErrors?: (error: unknown) => Record<string, string> | null;
  summarize?: (names: string[]) => string;
  id?: string;
  ariaLabel?: string;
}

export interface GuardedForm extends FormControl {
  busy(): boolean;
  submit(): void;
}

function sentence(message: string): string {
  const text = message.replace(VALIDATOR_PREFIX, '').trim();
  if (text === '') return '';
  const cased = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(cased) ? cased : `${cased}.`;
}

export function consoleFailureText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status >= SERVER_ERROR_STATUS) return SERVER_TEXT;
    return sentence(error.message) || SERVER_TEXT;
  }
  if (error instanceof TypeError) return NETWORK_TEXT;
  if (error instanceof Error && error.message) return error.message;
  return SERVER_TEXT;
}

export function guardedForm(options: GuardedFormOptions): GuardedForm {
  options.submit.setAttribute('type', 'submit');
  const successText = options.successText === undefined ? SAVED_TEXT : options.successText;
  const failureText = options.failureText ?? consoleFailureText;
  let inFlight = false;
  let statusTimer = 0;

  const wrapped = async (fieldValues: Record<string, string>): Promise<void> => {
    if (inFlight) return;
    inFlight = true;
    window.clearTimeout(statusTimer);
    setButtonLoading(options.submit, true);
    control.setAlert(null);
    control.setStatus(null);
    try {
      await options.onSubmit({ ...fieldValues, ...(options.values?.() ?? {}) });
      if (successText !== null) {
        control.setStatus(successText);
        statusTimer = window.setTimeout(() => control.setStatus(null), SAVED_MS);
      }
    } catch (error) {
      if (error instanceof AuthError) {
        try {
          options.onAuthError();
        } catch {
          control.setAlert(failureText(error));
        }
      } else {
        const named = options.fieldErrors?.(error) ?? null;
        if (named) {
          const hit = options.fields.filter((item) => item.name in named);
          for (const item of hit) item.setError(named[item.name]);
          hit[0]?.input.focus();
        }
        control.setAlert(failureText(error));
      }
    } finally {
      inFlight = false;
      setButtonLoading(options.submit, false);
    }
  };

  const base = form({
    fields: options.fields,
    actions: [options.submit, ...(options.secondary ?? [])],
    onSubmit: wrapped,
    summarize: options.summarize,
    id: options.id,
    ariaLabel: options.ariaLabel
  });
  const control: FormControl = base;
  const keepFieldFocus = (node: HTMLElement): void => {
    node.addEventListener('mousedown', (event) => {
      if (base.alert.textContent) event.preventDefault();
    });
  };
  keepFieldFocus(options.submit);
  for (const node of options.secondary ?? []) keepFieldFocus(node);
  for (const node of options.controls ?? []) base.root.insertBefore(node, base.alert);
  base.root.addEventListener('submit', (event) => {
    if (!inFlight) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  return {
    ...base,
    busy: () => inFlight,
    submit: () => {
      if (inFlight) return;
      base.root.requestSubmit(options.submit);
    }
  };
}
