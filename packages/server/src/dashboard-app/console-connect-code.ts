import { normalizeUserCode, storeConnectCode } from './connect-state';
import { authHeading } from './console-canvas';
import { focusHeading } from './console-connect-code-states';
import { caretAfter, codeLetters, formatCodeInput, validateCodeInput } from './console-connect-logic';
import type { ConnectFlow } from './console-connect-flow';
import { consoleFailureText, guardedForm } from './console-form';
import { el } from './dom';
import { button, field } from './ui';

const LEDE = 'Type the code your terminal shows.';

export interface CodeFailure {
  field: string | null;
  alert: string | null;
}

export interface CodeEntryProps {
  flow: ConnectFlow;
  prefill: string;
  failure: CodeFailure | null;
  lookup(code: string): Promise<CodeFailure | null>;
  openDashboard(): void;
}

class CodeFailureError extends Error {
  constructor(readonly failure: CodeFailure) {
    super(failure.field ?? failure.alert ?? 'code');
  }
}

export function renderCodeEntry(props: CodeEntryProps): void {
  const { flow } = props;
  const code = field({
    id: 'cxn-code-input',
    label: 'code',
    name: 'code',
    autocomplete: 'one-time-code',
    placeholder: 'XXXX-XXXX',
    size: 'auth',
    value: formatCodeInput(props.prefill),
    validate: validateCodeInput
  });
  code.root.classList.add('cxn-code-field');
  code.root.querySelector('.field-error')?.setAttribute('role', 'alert');
  code.input.setAttribute('inputmode', 'text');
  code.input.setAttribute('autocapitalize', 'characters');
  code.input.setAttribute('spellcheck', 'false');

  const submit = button({ label: 'Continue', variant: 'primary', size: 'large', hint: '⏎', id: 'cxn-code-submit' });
  const guarded = guardedForm({
    fields: [code],
    submit,
    id: 'cxn-code-form',
    ariaLabel: 'Enter the code',
    successText: null,
    onAuthError: () => flow.host.restart(),
    onSubmit: async (values) => {
      const normalized = normalizeUserCode(values.code);
      if (normalized === null) throw new CodeFailureError({ field: validateCodeInput(values.code), alert: null });
      storeConnectCode(normalized);
      const failure = await props.lookup(normalized);
      if (failure) throw new CodeFailureError(failure);
    },
    summarize: () => '',
    fieldErrors: (error) => (error instanceof CodeFailureError && error.failure.field ? { code: error.failure.field } : null),
    failureText: (error) => (error instanceof CodeFailureError ? error.failure.alert ?? '' : consoleFailureText(error))
  });

  code.input.addEventListener('input', (event) => {
    const before = code.input.value;
    const caret = code.input.selectionStart ?? before.length;
    const deleting = (event as InputEvent).inputType?.startsWith('delete') ?? false;
    const next = formatCodeInput(before, deleting);
    if (next === before) return;
    code.input.value = next;
    const position = caretAfter(next, codeLetters(before.slice(0, caret)).length);
    code.input.setSelectionRange(position, position);
  });
  code.input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    guarded.submit();
  });

  const dashboard = button({ label: 'open the dashboard', variant: 'link', id: 'cxn-open-dashboard', onClick: props.openDashboard });
  flow.setTitle('Enter the code');
  flow.canvas.paper.replaceChildren(
    authHeading('enter the code'),
    el('p', { class: 'cxn-lede', text: LEDE }),
    guarded.root,
    el('div', { class: 'cxn-actions' }, [dashboard])
  );
  if (props.failure?.field) {
    code.setError(props.failure.field);
    code.input.focus();
  } else {
    if (props.failure?.alert) guarded.setAlert(props.failure.alert);
    focusHeading(flow.canvas.paper);
  }
}
