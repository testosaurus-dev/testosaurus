import { appScreen, fieldsKey, modalFailure, pageDescription, reportFailure, trackDirty } from './console-app-settings-shared';
import { guardedForm } from './console-form';
import { card, statusLine, toggleRow } from './console-kit';
import type { LeaveGuard } from './console-kit';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { openModal } from './modal';
import { saveProjectNotifications } from './projects-api';
import type { Project } from './projects-api';
import { fetchWebhook, newSigningSecret, saveWebhook, testWebhook } from './console-webhook-api';
import type { WebhookDelivery, WebhookState } from './console-webhook-api';
import { button, codeBlock, field, setButtonLoading } from './ui';

const BAD_URL = 'Enter a full address that starts with https://.';
const SECRET_SET = 'signing secret · set';
const SECRET_NONE = 'signing secret · none yet: saving generates one';
const SECRET_ONCE = 'New signing secret. Copy it into your receiver now; it is not shown again.';
const REPLACE_TITLE = 'Replace the signing secret?';
const REPLACE_BODY = 'The old secret stops working immediately. Your receiver must use the new one.';
const NEEDS_URL = 'Save a webhook URL first.';
const TOGGLES_NEED_URL = 'Save a webhook URL below to turn these on.';
const TIMEOUT_SECONDS = 10;
const EVERY_COVERS_HIGH = 'Critical and high reports are already in your every-report emails.';

function isWebAddress(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function hostLineText(host: string | null | undefined): string {
  return host ? `webhook set for ${host}` : 'no webhook set';
}

function deliveryText(delivery: WebhookDelivery): { ok: boolean; text: string } {
  if (delivery.delivered) return { ok: true, text: `test delivered · ${delivery.status} in ${delivery.ms} ms` };
  if (delivery.status !== null && delivery.status >= 300 && delivery.status < 400) return { ok: false, text: 'test failed · redirected, not followed' };
  if (delivery.status !== null) return { ok: false, text: `test failed · ${[delivery.status, delivery.statusText].filter(Boolean).join(' ')}` };
  if (delivery.error === 'timeout') return { ok: false, text: `test failed · no answer in ${TIMEOUT_SECONDS} s` };
  return { ok: false, text: "test failed · couldn't connect" };
}

interface NotificationsCard {
  root: HTMLElement;
  setWebhook: (present: boolean) => void;
}

function notificationsCard(ctx: ConsoleScreenContext, app: Project, guard: LeaveGuard, hostLine: HTMLElement | null, webhookPresent: boolean): NotificationsCard {
  let notifyNew = app.notify_new;
  let notifyFailed = app.notify_failed_distill;
  const every = toggleRow({
    id: 'cxa-notify-every',
    label: 'Email me about every new report',
    checked: Boolean(app.notify_every_report),
    onChange: (checked) => describeHigh(checked)
  });
  const high = toggleRow({ id: 'cxa-notify-high', label: 'Email me about critical and high issues', checked: app.notify_high_severity });
  const everyHint = el('p', { class: 'cxk-toggle-hint', id: 'cxa-notify-high-hint', text: EVERY_COVERS_HIGH });
  const describeHigh = (on: boolean): void => {
    everyHint.hidden = !on;
    if (on) high.input.setAttribute('aria-describedby', everyHint.id);
    else high.input.removeAttribute('aria-describedby');
  };
  describeHigh(every.checked());
  const created = toggleRow({ id: 'cxa-notify-new', label: 'Send a webhook for new reports', checked: webhookPresent && notifyNew, disabled: !webhookPresent, onChange: (checked) => { notifyNew = checked; } });
  const failed = toggleRow({ id: 'cxa-notify-failed', label: 'Send a webhook when analysis fails', checked: webhookPresent && notifyFailed, disabled: !webhookPresent, onChange: (checked) => { notifyFailed = checked; } });
  const hint = el('p', { class: 'cxa-webhook-toggle-hint', id: 'cxa-notify-webhook-hint', text: TOGGLES_NEED_URL });
  const describe = (present: boolean): void => {
    hint.hidden = present;
    for (const input of [created.input, failed.input]) {
      if (present) input.removeAttribute('aria-describedby');
      else input.setAttribute('aria-describedby', hint.id);
    }
  };
  describe(webhookPresent);
  const form = guardedForm({
    fields: [],
    controls: [every.root, high.root, everyHint, created.root, failed.root, hint],
    submit: button({ label: 'save', variant: 'secondary', type: 'submit' }),
    ariaLabel: 'Notifications',
    onAuthError: ctx.onAuthError,
    onSubmit: async () => {
      const prefs = { notifyNew, notifyHighSeverity: high.checked(), notifyFailedDistill: notifyFailed, notifyEveryReport: every.checked() };
      await saveProjectNotifications(app.id, prefs);
      app.notify_new = prefs.notifyNew;
      app.notify_high_severity = prefs.notifyHighSeverity;
      app.notify_failed_distill = prefs.notifyFailedDistill;
      app.notify_every_report = prefs.notifyEveryReport;
      tracker.saved();
    }
  });
  const section = card({ heading: 'Notifications', level: 2, description: 'How you want to hear about new reports.', children: hostLine ? [form.root, hostLine] : [form.root] });
  const tracker = trackDirty(guard, section, 'notifications', () => JSON.stringify([every.checked(), high.checked(), notifyNew, notifyFailed]));
  const setWebhook = (present: boolean): void => {
    created.input.disabled = !present;
    failed.input.disabled = !present;
    created.set(present && notifyNew);
    failed.set(present && notifyFailed);
    describe(present);
  };
  return { root: section, setWebhook };
}

function webhookCard(ctx: ConsoleScreenContext, app: Project, guard: LeaveGuard, initial: WebhookState, hostLine: HTMLElement, onHost: (host: string | null) => void): HTMLElement {
  let saved: WebhookState = initial;
  const url = field({
    id: 'cxa-webhook-url',
    label: 'webhook URL',
    type: 'url',
    value: initial.url ?? '',
    placeholder: 'https://example.com/hooks/testosaurus',
    autocomplete: 'off',
    validate: (value) => (isWebAddress(value) ? null : BAD_URL)
  });
  const secretLine = el('p', { class: 'cxa-webhook-secret', role: 'status' });
  const reveal = el('div', { class: 'cxa-webhook-reveal' });
  const generate = button({ label: 'generate a new secret', variant: 'ghost', id: 'cxa-webhook-generate' });
  const sendTest = button({ label: 'send test', variant: 'secondary', id: 'cxa-webhook-test' });
  const testStatus = statusLine();
  testStatus.element.classList.add('cxa-webhook-test-status');

  const sync = (): void => {
    secretLine.textContent = saved.secretSet ? SECRET_SET : SECRET_NONE;
    generate.hidden = saved.url === null;
    if (saved.url === null) {
      sendTest.setAttribute('aria-disabled', 'true');
      sendTest.title = NEEDS_URL;
    } else {
      sendTest.removeAttribute('aria-disabled');
      sendTest.removeAttribute('title');
    }
  };

  const showSecret = (secret: string): HTMLElement => {
    const shown = codeBlock({ code: secret, ariaLabel: 'new signing secret', copyLabel: 'copy' });
    const text = shown.querySelector<HTMLElement>('.ui-code-scroll')!;
    text.id = 'cxa-webhook-new-secret';
    shown.classList.add('cxa-webhook-secret-code');
    reveal.replaceChildren(el('p', { class: 'cxa-webhook-secret-label', text: 'new signing secret' }), shown, el('p', { class: 'cxa-note', role: 'status', text: SECRET_ONCE }));
    return text;
  };

  const applySaved = (href: string): void => {
    saved = { url: href, host: new URL(href).host, secretSet: true };
    url.input.value = href;
    onHost(saved.host);
    sync();
  };

  const form = guardedForm({
    fields: [url],
    controls: [secretLine, reveal],
    submit: button({ label: 'save', variant: 'secondary', type: 'submit' }),
    secondary: [generate, sendTest],
    ariaLabel: 'Webhook',
    onAuthError: ctx.onAuthError,
    onSubmit: async (values) => {
      const typed = values['cxa-webhook-url'].trim();
      const answer = await saveWebhook(app.id, { url: typed });
      if (!ctx.isCurrent()) return;
      applySaved(new URL(typed).href);
      if (answer.secret) showSecret(answer.secret).focus();
      tracker.saved();
    }
  });

  generate.addEventListener('click', () => {
    if (saved.url === null) return;
    const target = saved.url;
    openModal({
      eyebrow: 'signing secret',
      title: REPLACE_TITLE,
      body: [el('p', { text: REPLACE_BODY })],
      opener: generate,
      labels: { close: 'Close', cancel: 'cancel', confirm: 'replace secret', actionFailed: 'Could not replace the signing secret.' },
      onClose: (reason) => {
        if (reason === 'confirm' && ctx.isCurrent()) reveal.querySelector<HTMLElement>('#cxa-webhook-new-secret')?.focus();
      },
      onConfirm: async () => {
        const secret = newSigningSecret();
        try {
          await saveWebhook(app.id, { url: target, secret });
        } catch (error) {
          const failure = modalFailure(ctx, error);
          if (failure) throw failure;
          return;
        }
        if (!ctx.isCurrent()) return;
        saved = { ...saved, secretSet: true };
        sync();
        showSecret(secret);
      }
    });
  });

  sendTest.addEventListener('click', () => {
    if (saved.url === null) return;
    testStatus.info('… sending test');
    setButtonLoading(sendTest, true);
    void testWebhook(app.id).then(
      (result) => {
        if (!ctx.isCurrent()) return;
        if (result.limited) {
          testStatus.error(`wait ${result.retryAfterSeconds} s before the next test`);
          return;
        }
        const shown = deliveryText(result.delivery);
        if (shown.ok) testStatus.info(`✓ ${shown.text}`);
        else testStatus.error(shown.text);
      },
      (error: unknown) => {
        if (ctx.isCurrent()) reportFailure(ctx, error, testStatus);
      }
    ).finally(() => setButtonLoading(sendTest, false));
  });

  sync();
  const section = card({ heading: 'Webhook', level: 2, description: 'Where we send the webhooks you turned on above.', children: [hostLine, form.root, testStatus.element] });
  const tracker = trackDirty(guard, section, 'webhook', () => fieldsKey([url.input]));
  return section;
}

export const alertsScreen: ConsoleScreen | null = appScreen<WebhookState | null>({
  className: 'cxa-alerts',
  title: 'alerts',
  loadingLabel: 'Loading alert settings',
  failureText: "Couldn't load this app's alerts.",
  load: (app, member) => (member ? Promise.resolve(null) : fetchWebhook(app.id)),
  render: ({ ctx, app, data, body, guard }) => {
    const hostLine = el('p', { class: 'cxa-webhook-line', role: 'status', text: hostLineText(data ? data.host : app.webhook_host) });
    const present = data ? Boolean(data.url) : Boolean(app.webhook_host);
    const notifications = notificationsCard(ctx, app, guard, data ? null : hostLine, present);
    body.append(pageDescription('Choose what reaches you when new reports arrive.'), notifications.root);
    if (data) body.append(webhookCard(ctx, app, guard, { url: data.url ?? null, host: data.host ?? null, secretSet: Boolean(data.secretSet) }, hostLine, (host) => {
      hostLine.textContent = hostLineText(host);
      notifications.setWebhook(host !== null);
    }));
  }
});
