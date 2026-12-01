// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./styles', () => ({ adoptBaseStyles: async () => {} }));

type Ui = typeof import('./ui');
let ui: Ui;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  ui = await import('./ui');
});

afterEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(node: Element): ShadowRoot {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  document.body.append(host);
  root.append(node);
  return root;
}

const required = (message: string) => (value: string): string | null => (value.trim() === '' ? message : null);

describe('field()', () => {
  it('wires the label to the input and gives every field an empty error slot', () => {
    const control = ui.field({ id: 'name', label: 'name' });
    expect(control.label.getAttribute('for')).toBe('name');
    expect(control.input.id).toBe('name');
    expect(control.label.textContent).toBe('name');
    expect(control.error.id).toBe('name-error');
    expect(control.error.classList.contains('field-error')).toBe(true);
    expect(control.error.childNodes).toHaveLength(0);
    expect(control.input.hasAttribute('aria-invalid')).toBe(false);
    expect(control.input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('puts the optional hint in the label row and references it from the input', () => {
    const control = ui.field({ id: 'password', label: 'password', hint: 'at least 8 characters' });
    const hint = control.root.querySelector('.ui-field-row .ui-field-hint')!;
    expect(hint.id).toBe('password-hint');
    expect(hint.textContent).toBe('at least 8 characters');
    expect(control.input.getAttribute('aria-describedby')).toBe('password-hint');
  });

  it('marks the field invalid, writes the message with an alert icon and describes the input by the hint then the error', () => {
    const control = ui.field({ id: 'name', label: 'name', hint: 'shown to teammates' });
    control.setError('Enter your name. Teammates you invite will see it.');
    expect(control.input.getAttribute('aria-invalid')).toBe('true');
    expect(control.input.getAttribute('aria-describedby')).toBe('name-hint name-error');
    expect(control.error.textContent).toBe('Enter your name. Teammates you invite will see it.');
    expect(control.error.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(control.isInvalid()).toBe(true);
  });

  it('describes an invalid field without a hint by the error alone, and drops the wiring when cleared', () => {
    const control = ui.field({ id: 'email', label: 'email' });
    control.setError('Enter a valid email.');
    expect(control.input.getAttribute('aria-describedby')).toBe('email-error');
    control.setError(null);
    expect(control.input.hasAttribute('aria-invalid')).toBe(false);
    expect(control.input.hasAttribute('aria-describedby')).toBe(false);
    expect(control.error.childNodes).toHaveLength(0);
  });

  it('does not make the error slot a live region, because the form alert carries the announcement', () => {
    const control = ui.field({ id: 'name', label: 'name' });
    expect(control.error.hasAttribute('role')).toBe(false);
    expect(control.error.hasAttribute('aria-live')).toBe(false);
  });

  it('runs its validator and keeps the message', () => {
    const control = ui.field({ id: 'name', label: 'name', validate: required('Enter your name.') });
    expect(control.validate()).toBe('Enter your name.');
    expect(control.error.textContent).toBe('Enter your name.');
    control.input.value = 'Maya';
    expect(control.validate()).toBeNull();
    expect(control.isInvalid()).toBe(false);
  });

  it('clears a shown error as soon as typing fixes it, and never adds one while typing', () => {
    const control = ui.field({ id: 'name', label: 'name', validate: required('Enter your name.') });
    control.input.value = '';
    control.input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(control.isInvalid()).toBe(false);
    control.validate();
    control.input.value = 'M';
    control.input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(control.isInvalid()).toBe(false);
  });

  it('swaps the right-hand hint for the checking text and restores it', () => {
    const control = ui.field({ id: 'slug', label: 'app address', hint: 'lowercase letters' });
    control.setChecking('checking…');
    expect(control.root.querySelector('.ui-field-hint')!.textContent).toBe('checking…');
    control.setChecking(null);
    expect(control.root.querySelector('.ui-field-hint')!.textContent).toBe('lowercase letters');
  });

  it('creates and removes the hint element when a field starts without one', () => {
    const control = ui.field({ id: 'slug', label: 'app address' });
    control.setChecking('checking…');
    expect(control.input.getAttribute('aria-describedby')).toBe('slug-hint');
    control.setChecking(null);
    expect(control.root.querySelector('.ui-field-hint')).toBeNull();
    expect(control.input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('carries type, name, autocomplete, placeholder, required and the starting value', () => {
    const control = ui.field({ id: 'email', label: 'email', type: 'email', name: 'email', autocomplete: 'email', placeholder: 'you@example.com', required: true, value: 'maya@example.com' });
    expect(control.input.getAttribute('type')).toBe('email');
    expect(control.input.getAttribute('name')).toBe('email');
    expect(control.input.getAttribute('autocomplete')).toBe('email');
    expect(control.input.getAttribute('placeholder')).toBe('you@example.com');
    expect(control.input.hasAttribute('required')).toBe(true);
    expect(control.value()).toBe('maya@example.com');
  });

  it('keeps the placeholder from being the only label', () => {
    const control = ui.field({ id: 'email', label: 'email', placeholder: 'you@example.com' });
    expect(control.root.querySelector('label[for="email"]')).not.toBeNull();
  });

  it('uses the auth size class only when asked', () => {
    expect(ui.field({ id: 'a', label: 'a', size: 'auth' }).root.classList.contains('ui-field-auth')).toBe(true);
    expect(ui.field({ id: 'b', label: 'b' }).root.classList.contains('ui-field-auth')).toBe(false);
  });

  it('renders a read-only field with a copy button named for its object', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const control = ui.field({ id: 'key', label: 'access key', value: 'ts_live_123', readOnly: true, copyLabel: 'copy key' });
    expect(control.input.hasAttribute('readonly')).toBe(true);
    expect(control.root.classList.contains('ui-field-readonly')).toBe(true);
    const copier = control.root.querySelector<HTMLButtonElement>('.ui-copy button')!;
    expect(copier.textContent).toBe('copy key');
    copier.click();
    await Promise.resolve();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ts_live_123');
  });

  it('omits the copy button on a read-only field without a copy label', () => {
    const control = ui.field({ id: 'key', label: 'access key', readOnly: true });
    expect(control.root.querySelector('.ui-copy')).toBeNull();
  });

  it('shows no password toggle on other fields', () => {
    expect(ui.field({ id: 'e', label: 'email', type: 'email' }).root.querySelector('.ui-field-toggle')).toBeNull();
  });

  it('adds a password show/hide toggle with aria-pressed and aria-controls that reveals the value', () => {
    const control = ui.field({ id: 'password', label: 'password', type: 'password' });
    const toggle = control.root.querySelector<HTMLButtonElement>('.ui-field-toggle')!;
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-controls')).toBe('password');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.textContent).toBe('show');
    expect(control.input.getAttribute('type')).toBe('password');
    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.textContent).toBe('hide');
    expect(control.input.getAttribute('type')).toBe('text');
    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(control.input.getAttribute('type')).toBe('password');
  });

  it('takes caller words for the password toggle', () => {
    const control = ui.field({ id: 'password', label: 'Passwort', type: 'password', showLabel: 'zeigen', hideLabel: 'verbergen' });
    const toggle = control.root.querySelector<HTMLButtonElement>('.ui-field-toggle')!;
    expect(toggle.textContent).toBe('zeigen');
    toggle.click();
    expect(toggle.textContent).toBe('verbergen');
  });

  it('forwards typing to onInput', () => {
    const onInput = vi.fn();
    const control = ui.field({ id: 'name', label: 'name', onInput });
    control.input.value = 'Maya';
    control.input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(onInput).toHaveBeenCalledWith('Maya');
  });
});

describe('fieldSummary()', () => {
  it('names one, two and three fields', () => {
    expect(ui.fieldSummary(['name'])).toBe('Check 1 field: name.');
    expect(ui.fieldSummary(['name', 'password'])).toBe('Check 2 fields: name and password.');
    expect(ui.fieldSummary(['name', 'email', 'password'])).toBe('Check 3 fields: name, email and password.');
  });
});

function signUpForm(onSubmit = vi.fn()) {
  const name = ui.field({ id: 'name', label: 'name', validate: required('Enter your name.') });
  const email = ui.field({ id: 'email', label: 'email', type: 'email', validate: required('Enter your email.') });
  const password = ui.field({ id: 'password', label: 'password', type: 'password', summaryName: 'password', validate: (value) => (value.length < 8 ? 'Use at least 8 characters.' : null) });
  const submit = ui.button({ label: 'Start free', type: 'submit', variant: 'primary' });
  const control = ui.form({ fields: [name, email, password], actions: [submit], onSubmit });
  const root = mount(control.root);
  return { name, email, password, control, root, onSubmit };
}

function submitForm(control: { root: HTMLFormElement }): void {
  control.root.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

describe('form()', () => {
  it('turns native validation off', () => {
    const { control } = signUpForm();
    expect(control.root.hasAttribute('novalidate')).toBe(true);
  });

  it('renders an empty role="alert" summary and a role="status" line from the start, above the actions', () => {
    const { control } = signUpForm();
    expect(control.alert.getAttribute('role')).toBe('alert');
    expect(control.alert.classList.contains('form-alert')).toBe(true);
    expect(control.alert.textContent).toBe('');
    expect(control.status.getAttribute('role')).toBe('status');
    const children = [...control.root.children];
    const submitButton = children.find((child) => child.tagName === 'BUTTON')!;
    expect(children.indexOf(control.alert)).toBeLessThan(children.indexOf(submitButton));
    expect(control.root.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });

  it('shows no error before the first submit, even after blur', () => {
    const { name } = signUpForm();
    name.input.focus();
    name.input.blur();
    expect(name.isInvalid()).toBe(false);
  });

  it('on a failed submit marks each bad field, writes the messages, summarises them in one alert and focuses the first', () => {
    const { control, name, email, password, onSubmit, root } = signUpForm();
    email.input.value = 'maya@example.com';
    submitForm(control);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(name.input.getAttribute('aria-invalid')).toBe('true');
    expect(email.input.hasAttribute('aria-invalid')).toBe(false);
    expect(password.input.getAttribute('aria-invalid')).toBe('true');
    expect(name.error.textContent).toBe('Enter your name.');
    expect(password.error.textContent).toBe('Use at least 8 characters.');
    expect(control.alert.textContent).toBe('Check 2 fields: name and password.');
    expect(root.activeElement).toBe(name.input);
    expect(control.root.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });

  it('focuses the first invalid field in form order, not the first one typed into', () => {
    const { control, name, email, password, root } = signUpForm();
    name.input.value = 'Maya';
    submitForm(control);
    expect(root.activeElement).toBe(email.input);
    expect(password.isInvalid()).toBe(true);
  });

  it('validates a field on blur once a submit has failed', () => {
    const { control, name } = signUpForm();
    submitForm(control);
    name.input.value = 'Maya';
    name.input.dispatchEvent(new Event('blur'));
    expect(name.isInvalid()).toBe(false);
    name.input.value = '';
    name.input.dispatchEvent(new Event('blur'));
    expect(name.isInvalid()).toBe(true);
  });

  it('clears the summary once the last invalid field is fixed on blur, without announcing a new one', () => {
    const { control, name, email, password } = signUpForm();
    submitForm(control);
    const summary = control.alert.textContent;
    name.input.value = 'Maya';
    name.input.dispatchEvent(new Event('blur'));
    expect(control.alert.textContent).toBe(summary);
    email.input.value = 'maya@example.com';
    email.input.dispatchEvent(new Event('blur'));
    password.input.value = 'correct horse';
    password.input.dispatchEvent(new Event('blur'));
    expect(control.alert.textContent).toBe('');
  });

  it('calls onSubmit with the values keyed by field name when every field passes, and clears the summary', () => {
    const { control, name, email, password, onSubmit } = signUpForm();
    submitForm(control);
    name.input.value = 'Maya';
    email.input.value = 'maya@example.com';
    password.input.value = 'correct horse';
    submitForm(control);
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Maya', email: 'maya@example.com', password: 'correct horse' });
    expect(control.alert.textContent).toBe('');
    expect(control.invalidFields()).toHaveLength(0);
  });

  it('prevents the native submit so the page never navigates', () => {
    const { control } = signUpForm();
    const event = new Event('submit', { bubbles: true, cancelable: true });
    control.root.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('writes a server error that is not about a field into the alert, and keeps it apart from validation', () => {
    const { control } = signUpForm();
    control.setAlert('Email or password is incorrect.');
    expect(control.alert.textContent).toBe('Email or password is incorrect.');
    control.setAlert(null);
    expect(control.alert.textContent).toBe('');
  });

  it('does not clear a server error when a blur passes, because only the validation summary is cleared by blur', () => {
    const { control, name } = signUpForm();
    submitForm(control);
    control.setAlert('Email or password is incorrect.');
    name.input.value = 'Maya';
    name.input.dispatchEvent(new Event('blur'));
    expect(control.alert.textContent).toBe('Email or password is incorrect.');
  });

  it('writes success lines into the role="status" element', () => {
    const { control } = signUpForm();
    control.setStatus('✓ saved');
    expect(control.status.textContent).toBe('✓ saved');
    expect(control.status.getAttribute('role')).toBe('status');
  });

  it('lets the caller map a server error onto a field and move focus to it', () => {
    const { control, email, root } = signUpForm();
    email.setError('That email already has an account.');
    control.focusFirstInvalid();
    expect(root.activeElement).toBe(email.input);
  });

  it('resets validation back to a clean first-submit state', () => {
    const { control, name } = signUpForm();
    submitForm(control);
    control.resetValidation();
    expect(control.invalidFields()).toHaveLength(0);
    expect(control.alert.textContent).toBe('');
    name.input.dispatchEvent(new Event('blur'));
    expect(name.isInvalid()).toBe(false);
  });

  it('takes caller copy for the summary', () => {
    const name = ui.field({ id: 'n', label: 'Name', validate: required('x') });
    const control = ui.form({ fields: [name], onSubmit: vi.fn(), summarize: (names) => `Fix: ${names.join(', ')}` });
    mount(control.root);
    submitForm(control);
    expect(control.alert.textContent).toBe('Fix: Name');
  });
});
