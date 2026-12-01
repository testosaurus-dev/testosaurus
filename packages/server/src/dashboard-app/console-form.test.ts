// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, AuthError } from './http';

type FormModule = typeof import('./console-form');
type UiModule = typeof import('./ui');

let forms: FormModule;
let ui: UiModule;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  forms = await import('./console-form');
  ui = await import('./ui');
});

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '<div id="root"></div>';
});

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (error: unknown) => void } {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

function build(overrides: Partial<import('./console-form').GuardedFormOptions> = {}): { control: import('./console-form').GuardedForm; submit: HTMLButtonElement; name: import('./ui').FieldControl; onSubmit: ReturnType<typeof vi.fn>; onAuthError: ReturnType<typeof vi.fn> } {
  const name = ui.field({ id: 'name', label: 'Name', required: true, validate: (value) => (value.trim() === '' ? 'Enter a name' : null) });
  const submit = ui.button({ label: 'save', variant: 'primary', type: 'submit' });
  const onSubmit = vi.fn(async () => undefined);
  const onAuthError = vi.fn();
  const control = forms.guardedForm({ fields: [name], submit, onSubmit, onAuthError, ...overrides });
  document.body.append(control.root);
  return { control, submit, name, onSubmit, onAuthError };
}

describe('guardedForm structure', () => {
  it('inserts controls inside the form, after the fields and before the alert', () => {
    const select = document.createElement('select');
    select.name = 'kind';
    select.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    const toggle = document.createElement('div');
    toggle.className = 'toggle';
    const { control, submit } = build({ controls: [select, toggle] });
    const children = Array.from(control.root.children);
    expect(select.closest('form')).toBe(control.root);
    expect(children.indexOf(select)).toBeGreaterThan(children.indexOf(control.root.querySelector('.ui-field')!));
    expect(children.indexOf(toggle)).toBe(children.indexOf(select) + 1);
    expect(children.indexOf(toggle)).toBeLessThan(children.indexOf(control.alert));
    expect(submit.closest('form')).toBe(control.root);
    expect(submit.type).toBe('submit');
  });

  it('forces the submit button to type submit', () => {
    const plain = ui.button({ label: 'save' });
    expect(plain.type).toBe('button');
    forms.guardedForm({ fields: [], submit: plain, onSubmit: async () => undefined, onAuthError: () => undefined });
    expect(plain.getAttribute('type')).toBe('submit');
  });

  it('accepts a form with no fields and places secondary actions after the submit button', () => {
    const submit = ui.button({ label: 'save', type: 'submit', variant: 'primary' });
    const cancel = ui.button({ label: 'cancel' });
    const control = forms.guardedForm({ fields: [], submit, secondary: [cancel], onSubmit: async () => undefined, onAuthError: () => undefined, id: 'f', ariaLabel: 'Edit' });
    const kids = Array.from(control.root.children);
    expect(kids.indexOf(cancel)).toBe(kids.indexOf(submit) + 1);
    expect(control.root.id).toBe('f');
    expect(control.root.getAttribute('aria-label')).toBe('Edit');
  });
});

describe('guardedForm values', () => {
  it('merges values() over the field values at submit time', async () => {
    let chosen = 'a';
    const { control, name, onSubmit } = build({ values: () => ({ kind: chosen, enabled: 'true' }) });
    name.input.value = 'Pocket';
    chosen = 'b';
    control.submit();
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Pocket', kind: 'b', enabled: 'true' });
  });

  it('does not call onSubmit while a field is invalid and focuses it', async () => {
    const { control, name, onSubmit } = build();
    document.body.append(control.root);
    control.submit();
    await flush();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(name.input.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('guardedForm failure and busy handling', () => {
  it('shows the message of an Error thrown for an invalid control in the alert', async () => {
    const { control, name } = build({
      onSubmit: async () => {
        throw new Error('Pick a destination first.');
      }
    });
    name.input.value = 'x';
    control.submit();
    await flush();
    expect(control.alert.textContent).toBe('Pick a destination first.');
  });

  it('runs onSubmit once for two quick submits and ignores Enter in a field while busy', async () => {
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    const { control, name, submit } = build({ onSubmit });
    name.input.value = 'x';
    control.submit();
    control.submit();
    submit.click();
    name.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    control.root.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(control.busy()).toBe(true);
    expect(submit.getAttribute('aria-busy')).toBe('true');
    gate.resolve();
    await flush();
    expect(control.busy()).toBe(false);
    expect(submit.hasAttribute('aria-busy')).toBe(false);
    control.submit();
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('does not validate or alert on a submit that arrives while busy', async () => {
    const gate = deferred();
    const { control, name } = build({ onSubmit: () => gate.promise });
    name.input.value = 'x';
    control.submit();
    await flush();
    name.input.value = '';
    control.root.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await flush();
    expect(control.alert.textContent).toBe('');
    expect(name.input.hasAttribute('aria-invalid')).toBe(false);
    gate.resolve();
    await flush();
  });

  it('shows consoleFailureText for a rejection, clears loading and leaves no unhandled rejection', async () => {
    const seen: unknown[] = [];
    const listener = (event: Event): void => {
      seen.push(event);
    };
    window.addEventListener('unhandledrejection', listener);
    const { control, name, submit } = build({
      onSubmit: async () => {
        throw new ApiError(400, null, '[body.email] invalid email');
      }
    });
    name.input.value = 'x';
    control.submit();
    await flush();
    await new Promise((resolve) => setTimeout(resolve, 5));
    window.removeEventListener('unhandledrejection', listener);
    expect(control.alert.textContent).toBe('Invalid email.');
    expect(control.alert.getAttribute('role')).toBe('alert');
    expect(submit.hasAttribute('aria-busy')).toBe(false);
    expect(control.busy()).toBe(false);
    expect(seen).toEqual([]);
  });

  it('uses failureText when given', async () => {
    const { control, name } = build({
      failureText: () => 'Custom text',
      onSubmit: async () => {
        throw new Error('x');
      }
    });
    name.input.value = 'x';
    control.submit();
    await flush();
    expect(control.alert.textContent).toBe('Custom text');
  });

  it('routes an AuthError to onAuthError and sets nothing else', async () => {
    const { control, name, onAuthError } = build({
      onSubmit: async () => {
        throw new AuthError();
      }
    });
    name.input.value = 'x';
    control.submit();
    await flush();
    expect(onAuthError).toHaveBeenCalledTimes(1);
    expect(control.alert.textContent).toBe('');
    expect(control.status.textContent).toBe('');
    expect(control.busy()).toBe(false);
  });

  it('never rejects when onAuthError itself throws', async () => {
    const rejections = vi.fn();
    window.addEventListener('unhandledrejection', rejections);
    const { control, name } = build({
      onAuthError: () => {
        throw new Error('boom');
      },
      onSubmit: async () => {
        throw new AuthError();
      }
    });
    name.input.value = 'x';
    control.submit();
    await flush();
    await flush();
    window.removeEventListener('unhandledrejection', rejections);
    expect(rejections).not.toHaveBeenCalled();
    expect(control.alert.textContent).not.toBe('');
    expect(control.busy()).toBe(false);
  });

  it('sets field errors from fieldErrors, focuses the first and still sets the alert', async () => {
    const second = ui.field({ id: 'email', label: 'Email' });
    const first = ui.field({ id: 'name', label: 'Name' });
    const submit = ui.button({ label: 'save', type: 'submit' });
    const control = forms.guardedForm({
      fields: [first, second],
      submit,
      onSubmit: async () => {
        throw new ApiError(400, null, 'Check the form.');
      },
      onAuthError: () => undefined,
      fieldErrors: () => ({ email: 'Enter a valid email', name: 'Name is taken' })
    });
    document.body.append(control.root);
    control.submit();
    await flush();
    expect(first.input.getAttribute('aria-invalid')).toBe('true');
    expect(second.input.getAttribute('aria-invalid')).toBe('true');
    expect(second.error.textContent).toContain('Enter a valid email');
    expect(document.activeElement ?? null).toBe(first.input);
    expect(control.alert.textContent).toBe('Check the form.');
  });

  it('clears the previous alert and status on the next submit', async () => {
    let fail = true;
    const { control, name } = build({
      onSubmit: async () => {
        if (fail) throw new Error('Nope.');
      }
    });
    name.input.value = 'x';
    control.submit();
    await flush();
    expect(control.alert.textContent).toBe('Nope.');
    fail = false;
    control.submit();
    await flush();
    expect(control.alert.textContent).toBe('');
  });
});

describe('guardedForm success', () => {
  it('writes the saved text and clears it after two seconds', async () => {
    vi.useFakeTimers();
    const { control, name } = build();
    name.input.value = 'x';
    control.submit();
    await vi.advanceTimersByTimeAsync(0);
    expect(control.status.textContent).toBe('✓ saved');
    expect(forms.SAVED_TEXT).toBe('✓ saved');
    expect(forms.SAVED_MS).toBe(2000);
    await vi.advanceTimersByTimeAsync(1999);
    expect(control.status.textContent).toBe('✓ saved');
    await vi.advanceTimersByTimeAsync(2);
    expect(control.status.textContent).toBe('');
  });

  it('uses a custom success text and writes no status for null', async () => {
    vi.useFakeTimers();
    const custom = build({ successText: '✓ key created' });
    custom.name.input.value = 'x';
    custom.control.submit();
    await vi.advanceTimersByTimeAsync(0);
    expect(custom.control.status.textContent).toBe('✓ key created');
    const silent = build({ successText: null });
    silent.name.input.value = 'x';
    silent.control.submit();
    await vi.advanceTimersByTimeAsync(0);
    expect(silent.control.status.textContent).toBe('');
  });

  it('does not let an old clear timer wipe a newer status', async () => {
    vi.useFakeTimers();
    const { control, name } = build();
    name.input.value = 'x';
    control.submit();
    await vi.advanceTimersByTimeAsync(1500);
    control.submit();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(control.status.textContent).toBe('✓ saved');
    await vi.advanceTimersByTimeAsync(1100);
    expect(control.status.textContent).toBe('');
  });
});

describe('guardedForm button presses', () => {
  it('leaves a mouse press on the submit button alone while no error is shown', () => {
    const { submit } = build();
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    submit.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(false);
  });

  it('leaves a mouse press on a secondary button alone while no error is shown', () => {
    const remove = ui.button({ label: 'remove', variant: 'danger' });
    build({ secondary: [remove] });
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    remove.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(false);
  });

  it('keeps focus in the field on a mouse press while the form error is shown', async () => {
    const remove = ui.button({ label: 'remove', variant: 'danger' });
    const { control, submit, name } = build({ secondary: [remove], onSubmit: vi.fn(async () => { throw new Error('nope'); }) });
    name.input.value = 'Ada';
    control.submit();
    await flush();
    expect(control.alert.textContent).not.toBe('');
    for (const node of [submit, remove]) {
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      node.dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
    }
  });

  it('still submits on click after the press', async () => {
    const { submit, name, onSubmit } = build();
    name.input.value = 'Ada';
    submit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    submit.click();
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('consoleFailureText', () => {
  const server = 'Something went wrong on our side. Try again in a minute.';
  it.each([
    [new ApiError(500, null, 'boom'), server],
    [new ApiError(503, null, 'unavailable'), server],
    [new ApiError(400, null, '[body.email] invalid email'), 'Invalid email.'],
    [new ApiError(400, null, '[name] too long'), 'Too long.'],
    [new ApiError(409, null, 'Issue changed. Refresh and retry.'), 'Issue changed. Refresh and retry.'],
    [new ApiError(400, null, 'name is taken'), 'Name is taken.'],
    [new ApiError(404, null, ''), server],
    [new TypeError('Failed to fetch'), "Couldn't reach Testosaurus. Check your connection and try again."],
    [new Error('Pick a destination first.'), 'Pick a destination first.'],
    [new Error(''), server],
    ['nope', server],
    [null, server]
  ])('%#', (error, expected) => {
    expect(forms.consoleFailureText(error)).toBe(expected);
  });
});
