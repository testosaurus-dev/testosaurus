import { fieldsKey, trackDirty } from './console-app-settings-shared';
import { guardedForm } from './console-form';
import { card, toggleRow } from './console-kit';
import type { LeaveGuard } from './console-kit';
import type { ConsoleScreenContext } from './console-screen';
import { ApiError, OWNER_ONLY_MESSAGE } from './http';
import { saveReporterContact } from './projects-api';
import type { Project } from './projects-api';
import { button, field } from './ui';

export const REPORTER_CONTACT_HEADING = 'Reporters can hear back';
export const PRIVACY_HELP =
  'Reporters see this link next to the email field. You decide how their address is used; say so in your privacy policy. Testosaurus sends the emails for you and erases the address 30 days after the fixed email, or sooner if they stop emails.';
const NEEDS_URL = 'Enter your privacy policy address to turn this on.';
const BAD_URL = 'Enter a full address that starts with https://.';

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function reporterContactCard(ctx: ConsoleScreenContext, app: Project, guard: LeaveGuard, isOwner: boolean): HTMLElement {
  const enabled = toggleRow({
    id: 'cxw-reporter-enabled',
    label: 'Let reporters ask for email updates',
    checked: Boolean(app.reporter_contact_enabled),
    disabled: !isOwner,
    onChange: (checked) => {
      fixed.input.disabled = !isOwner || !checked;
    }
  });
  const fixed = toggleRow({
    id: 'cxw-reporter-fixed',
    label: 'Email reporters when the issue is fixed',
    checked: app.reporter_fixed_notice === undefined ? true : Boolean(app.reporter_fixed_notice),
    disabled: !isOwner || !enabled.checked()
  });
  const privacy = field({
    id: 'cxw-reporter-privacy',
    name: 'cxw-reporter-privacy',
    label: 'Your privacy policy address',
    type: 'url',
    value: app.reporter_privacy_url ?? '',
    placeholder: 'https://example.com/privacy',
    autocomplete: 'off',
    hint: PRIVACY_HELP,
    readOnly: !isOwner,
    validate: (value) => {
      const trimmed = value.trim();
      if (trimmed === '') return enabled.checked() ? NEEDS_URL : null;
      return isHttps(trimmed) ? null : BAD_URL;
    }
  });

  if (!isOwner) {
    const section = card({
      heading: REPORTER_CONTACT_HEADING,
      level: 2,
      id: 'cxw-reporter-contact',
      description: OWNER_ONLY_MESSAGE,
      children: [enabled.root, privacy.root, fixed.root]
    });
    return section;
  }

  const form = guardedForm({
    fields: [privacy],
    controls: [enabled.root, fixed.root],
    submit: button({ label: 'save', variant: 'secondary', type: 'submit' }),
    ariaLabel: REPORTER_CONTACT_HEADING,
    onAuthError: ctx.onAuthError,
    fieldErrors: (error) => (error instanceof ApiError && error.status === 422 ? { 'cxw-reporter-privacy': error.message } : null),
    onSubmit: async () => {
      const typed = privacy.value().trim();
      const saved = await saveReporterContact(app.id, { enabled: enabled.checked(), privacyUrl: typed === '' ? null : typed, fixedNotice: fixed.checked() });
      app.reporter_contact_enabled = saved.enabled;
      app.reporter_privacy_url = saved.privacyUrl;
      app.reporter_fixed_notice = saved.fixedNotice;
      privacy.input.value = saved.privacyUrl ?? '';
      tracker.saved();
    }
  });
  const section = card({ heading: REPORTER_CONTACT_HEADING, level: 2, id: 'cxw-reporter-contact', children: [form.root] });
  const tracker = trackDirty(guard, section, 'reporter-contact', () => fieldsKey([enabled.input, fixed.input, privacy.input]));
  return section;
}
