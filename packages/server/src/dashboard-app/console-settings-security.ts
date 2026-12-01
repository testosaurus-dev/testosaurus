import { changeEmail, changePassword, revokeOtherSessions } from './account-api';
import { consoleFailureText, guardedForm } from './console-form';
import { card, scopeLabel, statusLine } from './console-kit';
import { openDeleteAccountModal } from './console-delete-account';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { deviceNote, describeDevice, fetchSessions, revokeSession } from './console-sessions';
import type { DeviceSession } from './console-sessions';
import { el } from './dom';
import { ApiError, AuthError } from './http';
import { createLoadController } from './skeleton';
import { button, field, fieldSummary, pageHeader, setButtonLoading } from './ui';

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_STATUS = /^http \d+$/i;
const SERVER_TEXT = 'Something went wrong on our side. Try again in a minute.';
const RATE_TEXT = 'Too many attempts. Try again in a little while.';
const WRONG_PASSWORD = 'That password is incorrect.';
const TOO_SHORT = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
const TOO_LONG = `Use at most ${MAX_PASSWORD_LENGTH} characters.`;

const EMAIL_ID = 'cxu-sec-new-email';
const EMAIL_PASSWORD_ID = 'cxu-sec-email-password';
const CURRENT_PASSWORD_ID = 'cxu-sec-current-password';
const NEW_PASSWORD_ID = 'cxu-sec-new-password';

function codeOf(error: unknown): string | null {
  return error instanceof ApiError ? error.code : null;
}

function plainFailure(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return RATE_TEXT;
    if (GENERIC_STATUS.test(error.message)) return SERVER_TEXT;
  }
  return consoleFailureText(error);
}

function failureText(error: unknown, wrongPasswordField: string): string {
  const code = codeOf(error);
  if (code === 'INVALID_PASSWORD') return fieldSummary([wrongPasswordField]);
  if (code === 'PASSWORD_TOO_SHORT' || code === 'PASSWORD_TOO_LONG') return fieldSummary(['new password']);
  return plainFailure(error);
}

function lengthMessage(value: string): string | null {
  if (value.length < MIN_PASSWORD_LENGTH) return TOO_SHORT;
  if (value.length > MAX_PASSWORD_LENGTH) return TOO_LONG;
  return null;
}

function mountSecurity(ctx: ConsoleScreenContext): ConsoleScreenHandle {
  const root = el('div', { class: 'cx-page cxu-sec' });
  const devicesBody = el('div', { class: 'cxu-sec-devices' });
  const devicesStatus = statusLine();
  let everywhereBusy = false;

  const newEmail = field({
    id: EMAIL_ID,
    label: 'new email',
    type: 'email',
    autocomplete: 'email',
    validate: (value) => (EMAIL_SHAPE.test(value.trim()) ? null : 'Enter a valid email address, like you@example.com.')
  });
  const emailPassword = field({
    id: EMAIL_PASSWORD_ID,
    label: 'your password (to confirm)',
    type: 'password',
    autocomplete: 'current-password',
    summaryName: 'your password',
    validate: (value) => (value === '' ? 'Enter your password to confirm.' : null)
  });
  const emailForm = guardedForm({
    fields: [newEmail, emailPassword],
    submit: button({ label: 'change email', type: 'submit' }),
    successText: null,
    onAuthError: ctx.onAuthError,
    failureText: (error) => failureText(error, 'your password'),
    fieldErrors: (error) => (codeOf(error) === 'INVALID_PASSWORD' ? { [EMAIL_PASSWORD_ID]: WRONG_PASSWORD } : null),
    onSubmit: async (values) => {
      const address = values[EMAIL_ID].trim();
      await changeEmail(address, values[EMAIL_PASSWORD_ID], `${location.origin}/dashboard/`);
      newEmail.input.value = '';
      emailPassword.input.value = '';
      emailForm.setStatus(`✓ Check ${address} to confirm the change.`);
    }
  });

  const currentPassword = field({
    id: CURRENT_PASSWORD_ID,
    label: 'current password',
    type: 'password',
    autocomplete: 'current-password',
    validate: (value) => (value === '' ? 'Enter your current password.' : null)
  });
  const newPassword = field({
    id: NEW_PASSWORD_ID,
    label: 'new password',
    type: 'password',
    autocomplete: 'new-password',
    hint: `at least ${MIN_PASSWORD_LENGTH} characters`,
    validate: lengthMessage
  });

  const devices = createLoadController<DeviceSession[] | null>({
    container: devicesBody,
    shape: 'settings',
    rows: 2,
    loadingLabel: 'Loading your devices',
    failureText: "Couldn't load your devices.",
    load: async () => {
      try {
        return (await fetchSessions()).items;
      } catch (error) {
        if (error instanceof AuthError) throw error;
        return null;
      }
    },
    onFailure: (error) => {
      if (error instanceof AuthError) ctx.onAuthError();
    },
    render: (items) => renderDevices(items)
  });

  const passwordForm = guardedForm({
    fields: [currentPassword, newPassword],
    submit: button({ label: 'change password', type: 'submit' }),
    successText: null,
    onAuthError: ctx.onAuthError,
    failureText: (error) => failureText(error, 'current password'),
    fieldErrors: (error): Record<string, string> | null => {
      const code = codeOf(error);
      if (code === 'INVALID_PASSWORD') return { [CURRENT_PASSWORD_ID]: WRONG_PASSWORD };
      if (code === 'PASSWORD_TOO_SHORT') return { [NEW_PASSWORD_ID]: TOO_SHORT };
      if (code === 'PASSWORD_TOO_LONG') return { [NEW_PASSWORD_ID]: TOO_LONG };
      return null;
    },
    onSubmit: async (values) => {
      await changePassword(values[CURRENT_PASSWORD_ID], values[NEW_PASSWORD_ID]);
      currentPassword.input.value = '';
      newPassword.input.value = '';
      passwordForm.setStatus('✓ Password changed. Your other devices were signed out.');
      if (ctx.isCurrent()) void devices.run();
    }
  });

  function removeRow(row: HTMLElement): void {
    const list = row.parentElement;
    const next = (row.nextElementSibling ?? row.previousElementSibling)?.querySelector<HTMLElement>('button');
    row.remove();
    (next ?? everywhereButton).focus();
    if (list && list.children.length === 0) list.remove();
  }

  async function signOutDevice(session: DeviceSession, row: HTMLElement, trigger: HTMLButtonElement): Promise<void> {
    if (trigger.getAttribute('aria-busy') === 'true') return;
    setButtonLoading(trigger, true);
    devicesStatus.clear();
    try {
      await revokeSession(session.id);
    } catch (error) {
      setButtonLoading(trigger, false);
      if (error instanceof AuthError) {
        ctx.onAuthError();
        return;
      }
      if (!(error instanceof ApiError && error.status === 404)) {
        devicesStatus.error(plainFailure(error));
        return;
      }
    }
    if (!ctx.isCurrent()) return;
    removeRow(row);
    ctx.toast('signed out that device', 'done');
  }

  function deviceRow(session: DeviceSession, nowMs: number): HTMLElement {
    const name = describeDevice(session.userAgent);
    const row = el('li', { class: 'cxu-sec-device', 'data-session-id': session.id }, [
      el('span', { class: 'cxu-sec-device-name', text: name }),
      el('span', { class: 'cxu-sec-device-note', text: `· ${deviceNote(session, nowMs)}` })
    ]);
    if (!session.current) {
      const out = button({ label: 'sign out', variant: 'danger', size: 'dense', ariaLabel: `sign out ${name}` });
      out.addEventListener('click', () => void signOutDevice(session, row, out));
      row.append(out);
    }
    return row;
  }

  function renderDevices(items: DeviceSession[] | null): void {
    if (items === null) {
      devicesBody.replaceChildren(el('p', { class: 'cxu-sec-muted', text: "Couldn't load your devices." }));
      return;
    }
    const nowMs = Date.now();
    const ordered = [...items.filter((item) => item.current), ...items.filter((item) => !item.current)];
    const list = el('ul', { class: 'cxu-sec-device-list' }, ordered.map((item) => deviceRow(item, nowMs)));
    devicesBody.replaceChildren(...(ordered.length > 0 ? [list] : []));
  }

  const everywhereButton = button({ label: 'sign out everywhere else', variant: 'secondary' });
  everywhereButton.addEventListener('click', () => {
    if (everywhereBusy) return;
    everywhereBusy = true;
    setButtonLoading(everywhereButton, true);
    devicesStatus.clear();
    void (async () => {
      try {
        await revokeOtherSessions();
        if (!ctx.isCurrent()) return;
        devicesStatus.info('✓ Signed out of your other devices.');
        await devices.run();
      } catch (error) {
        if (error instanceof AuthError) ctx.onAuthError();
        else devicesStatus.error(plainFailure(error));
      } finally {
        everywhereBusy = false;
        setButtonLoading(everywhereButton, false);
      }
    })();
  });

  const deleteButton = button({ label: 'delete account', variant: 'danger' });
  deleteButton.addEventListener('click', () => openDeleteAccountModal({ opener: deleteButton, onAuthError: ctx.onAuthError }));

  const header = pageHeader({ title: 'account & security', scope: scopeLabel('you', null) });
  header.querySelector('.ui-page-scope')?.append(' · ', el('span', { class: 'cxu-sec-scope-address', title: ctx.session.email, text: ctx.session.email }));
  root.append(
    header,
    card({
      heading: 'Email',
      level: 2,
      id: 'cxu-sec-email',
      description: "We'll send a link to the new address. Your sign-in email changes after you open it in this browser while you are signed in.",
      children: [el('p', { class: 'cxu-sec-address', text: ctx.session.email }), emailForm.root]
    }),
    card({ heading: 'Password', level: 2, id: 'cxu-sec-password', children: [passwordForm.root] }),
    card({
      heading: 'Devices',
      level: 2,
      id: 'cxu-sec-devices',
      description: 'Signing out everywhere else ends every session except this one, for example after using a shared computer.',
      children: [devicesBody],
      footer: [everywhereButton, devicesStatus.element]
    }),
    card({
      heading: 'Delete account',
      level: 2,
      id: 'cxu-sec-delete',
      tone: 'danger',
      description: "Deletes your account, apps, reports and keys. This can't be undone.",
      footer: [deleteButton]
    })
  );
  ctx.screen.replaceChildren(root);
  void devices.run();

  return {
    destroy: () => devices.dispose()
  };
}

export const securityScreen: ConsoleScreen = {
  needsProject: false,
  mount: mountSecurity
};
