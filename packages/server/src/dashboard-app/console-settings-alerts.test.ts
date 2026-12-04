// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let current: ScreenTest | null = null;

afterEach(async () => {
  await current?.destroy();
  current = null;
  await shutdown();
});

const SEARCH = '?ui=console&view=settings&section=alerts&project=p1';

async function mount(fixture: Fixture = createFixture(), options: { member?: boolean } = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-alerts')).alertsScreen, { search: SEARCH, fixture, ...options });
  return current;
}

function bodiesTo(fixture: Fixture, path: string, method: string): unknown[] {
  return fixture.requests.filter((request) => request.url === path && request.method === method).map((request) => request.body);
}

interface WebhookStub {
  secret?: string;
  test?: { status: number; data: unknown } | 'network';
}

function withWebhook(fixture: Fixture, state: { url: string | null; host: string | null; secretSet: boolean }, stub: WebhookStub = {}): Fixture {
  fixture.route = ({ method, url }) => {
    if (url.pathname === '/api/projects/p1/webhook' && method === 'GET') return { status: 200, data: state };
    if (url.pathname === '/api/projects/p1/webhook' && method === 'PATCH') return { status: 200, data: { ok: true, secret: stub.secret ?? null } };
    if (url.pathname === '/api/projects/p1/webhook/test' && method === 'POST') return stub.test === 'network' || stub.test === undefined ? { status: 500, data: { error: 'down' } } : stub.test;
    return undefined;
  };
  return fixture;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function toggle(test: ScreenTest, label: string): HTMLInputElement {
  const found = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-toggle')).find((row) => text(row.querySelector('label')) === label);
  if (!found) throw new Error(`no toggle ${label}`);
  return found.querySelector<HTMLInputElement>('input')!;
}

function save(test: ScreenTest, card: string): HTMLButtonElement {
  const section = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-card')).find((item) => text(item.querySelector('.cxk-card-heading')) === card)!;
  return Array.from(section.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === 'save')!;
}

describe('alerts screen', () => {
  it('renders the header, the notifications card and the webhook card without classic chrome', async () => {
    const test = await mount();
    const root = test.ctx.screen;
    expect(text(root.querySelector('h1'))).toContain('alerts');
    expect(root.querySelector('.cx-page.cxa-alerts')).not.toBeNull();
    expect(root.querySelector('.settings-tabs, .settings-heading, .section-card')).toBeNull();
    expect(Array.from(root.querySelectorAll('.cxk-card-heading')).map((node) => text(node))).toEqual(['Notifications', 'Webhook']);
    expect(Array.from(root.querySelectorAll('.cxk-toggle label')).map((node) => text(node))).toEqual([
      'Email me about every new report',
      'Email me about critical and high issues',
      'Send a webhook for new reports',
      'Send a webhook when analysis fails'
    ]);
    expect(root.querySelector('.ui-btn-primary')).toBeNull();
  });

  it('maps the three toggles to the three notification fields', async () => {
    const test = await mount(withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    expect(toggle(test, 'Email me about critical and high issues').checked).toBe(true);
    toggle(test, 'Send a webhook for new reports').click();
    toggle(test, 'Send a webhook when analysis fails').click();
    save(test, 'Notifications').click();
    await settle();
    expect(bodiesTo(test.fixture, '/api/projects/p1/notifications', 'PATCH')).toEqual([{ notifyNew: false, notifyHighSeverity: true, notifyFailedDistill: false, notifyEveryReport: false }]);
    expect(text(test.ctx.screen.querySelector('.cxk-card .form-status'))).toBe('✓ saved');
  });

  it('saves the every-report toggle with the other notification fields and dirties the card', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], notify_every_report: 1 }];
    const test = await mount(withWebhook(fixture, { url: null, host: null, secretSet: false }));
    expect(toggle(test, 'Email me about every new report').checked).toBe(true);
    toggle(test, 'Email me about every new report').click();
    expect(test.ctx.screen.querySelector('.cxk-card')!.getAttribute('data-dirty')).toBe('true');
    toggle(test, 'Email me about every new report').click();
    expect(test.ctx.screen.querySelector('.cxk-card')!.getAttribute('data-dirty')).not.toBe('true');
    toggle(test, 'Email me about every new report').click();
    save(test, 'Notifications').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1/notifications', 'PATCH')).toEqual([{ notifyNew: true, notifyHighSeverity: true, notifyFailedDistill: true, notifyEveryReport: false }]);
  });

  it('says critical and high reports are covered only while every-report is on', async () => {
    const test = await mount(withWebhook(createFixture(), { url: null, host: null, secretSet: false }));
    const hint = (): HTMLElement => test.ctx.screen.querySelector<HTMLElement>('#cxa-notify-high-hint')!;
    expect(hint().hidden).toBe(true);
    toggle(test, 'Email me about every new report').click();
    expect(hint().hidden).toBe(false);
    expect(text(hint())).toBe('Critical and high reports are already in your every-report emails.');
    expect(toggle(test, 'Email me about critical and high issues').getAttribute('aria-describedby')).toBe('cxa-notify-high-hint');
    toggle(test, 'Email me about every new report').click();
    expect(hint().hidden).toBe(true);
    expect(toggle(test, 'Email me about critical and high issues').hasAttribute('aria-describedby')).toBe(false);
  });

  it('reads the saved values from the app', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], notify_new: false, notify_high_severity: false, notify_failed_distill: true }];
    const test = await mount(withWebhook(fixture, { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    expect(toggle(test, 'Email me about critical and high issues').checked).toBe(false);
    expect(toggle(test, 'Send a webhook for new reports').checked).toBe(false);
    expect(toggle(test, 'Send a webhook when analysis fails').checked).toBe(true);
  });

  it('marks the notifications card dirty and opens the leave guard until it is saved', async () => {
    const test = await mount(withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    const state = await import('./state');
    toggle(test, 'Send a webhook for new reports').click();
    expect(test.ctx.screen.querySelector('.cxk-card')!.getAttribute('data-dirty')).toBe('true');
    let left = 0;
    state.guardNavigation(() => { left += 1; });
    expect(left).toBe(0);
    expect(text(test.root.querySelector('.mdl-title'))).toBe('Leave without saving?');
    test.root.querySelector<HTMLElement>('.mdl-overlay')!.remove();
    save(test, 'Notifications').click();
    await settle();
    state.guardNavigation(() => { left += 1; });
    expect(left).toBe(1);
  });

  it('uses reports, not feedback, in the page and card copy', async () => {
    const test = await mount();
    expect(text(test.ctx.screen.querySelector('.cxa-desc'))).toBe('Choose what reaches you when new reports arrive.');
    expect(text(test.ctx.screen.querySelector('.cxk-card-description'))).toBe('How you want to hear about new reports.');
    expect(text(test.ctx.screen).toLowerCase()).not.toContain('feedback');
  });

  it('shows the owner the saved URL in the field and a signing secret that is set, with no reveal control', async () => {
    const fixture = withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true });
    const test = await mount(fixture);
    const url = test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!;
    expect(url.type).toBe('url');
    expect(url.value).toBe('https://hooks.example.com/in');
    expect(text(test.ctx.screen.querySelector('label[for="cxa-webhook-url"]'))).toBe('webhook URL');
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-secret'))).toBe('signing secret · set');
    expect(test.ctx.screen.querySelector('#cxa-webhook-secret')).toBeNull();
    expect(test.ctx.screen.querySelector('input[type="password"]')).toBeNull();
    expect(test.ctx.screen.querySelector('.cxa-webhook-reveal input')).toBeNull();
    const labels = Array.from(test.ctx.screen.querySelectorAll('.cxk-card')[1].querySelectorAll('button')).map((node) => text(node));
    expect(labels).toEqual(['save', 'generate a new secret', 'send test']);
    expect(fixture.requests.filter((request) => request.method === 'GET' && request.url === '/api/projects/p1/webhook')).toHaveLength(1);
  });

  it('says there is no secret yet and hides generate and the test until a URL is saved', async () => {
    const test = await mount(withWebhook(createFixture(), { url: null, host: null, secretSet: false }));
    expect(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!.value).toBe('');
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-secret'))).toBe('signing secret · none yet: saving generates one');
    expect(test.ctx.screen.querySelector<HTMLElement>('#cxa-webhook-generate')!.hidden).toBe(true);
    expect(test.ctx.screen.querySelector('#cxa-webhook-test')!.getAttribute('aria-disabled')).toBe('true');
  });

  it('disables both webhook toggles, unticked, until a URL exists and keeps the stored choices', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false }, { secret: 'b'.repeat(64) });
    const test = await mount(fixture);
    const created = toggle(test, 'Send a webhook for new reports');
    const failed = toggle(test, 'Send a webhook when analysis fails');
    expect(created.disabled).toBe(true);
    expect(failed.disabled).toBe(true);
    expect(created.checked).toBe(false);
    expect(failed.checked).toBe(false);
    expect(toggle(test, 'Email me about critical and high issues').disabled).toBe(false);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'https://hooks.example.com/in');
    save(test, 'Webhook').click();
    await settle();
    expect(created.disabled).toBe(false);
    expect(failed.disabled).toBe(false);
    expect(created.checked).toBe(true);
    expect(failed.checked).toBe(true);
    save(test, 'Notifications').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1/notifications', 'PATCH')).toEqual([{ notifyNew: true, notifyHighSeverity: true, notifyFailedDistill: true, notifyEveryReport: false }]);
  });

  it('explains the disabled webhook toggles with one shared hint until a URL is saved', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false }, { secret: 'c'.repeat(64) });
    const test = await mount(fixture);
    const hint = test.ctx.screen.querySelector<HTMLElement>('#cxa-notify-webhook-hint')!;
    expect(text(hint)).toBe('Save a webhook URL below to turn these on.');
    expect(hint.hidden).toBe(false);
    expect(toggle(test, 'Send a webhook for new reports').getAttribute('aria-describedby')).toBe('cxa-notify-webhook-hint');
    expect(toggle(test, 'Send a webhook when analysis fails').getAttribute('aria-describedby')).toBe('cxa-notify-webhook-hint');
    expect(toggle(test, 'Email me about critical and high issues').hasAttribute('aria-describedby')).toBe(false);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'https://hooks.example.com/in');
    save(test, 'Webhook').click();
    await settle();
    expect(hint.hidden).toBe(true);
    expect(toggle(test, 'Send a webhook for new reports').hasAttribute('aria-describedby')).toBe(false);
    expect(toggle(test, 'Send a webhook when analysis fails').hasAttribute('aria-describedby')).toBe(false);
  });

  it('shows no hint and no description when a webhook is already set', async () => {
    const test = await mount(withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    expect(test.ctx.screen.querySelector<HTMLElement>('#cxa-notify-webhook-hint')!.hidden).toBe(true);
    expect(toggle(test, 'Send a webhook for new reports').hasAttribute('aria-describedby')).toBe(false);
  });

  it('copies exactly the generated secret from the copy button', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const secret = 'd'.repeat(64);
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false }, { secret });
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'https://hooks.example.com/in');
    save(test, 'Webhook').click();
    await settle();
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxa-webhook-reveal .ui-copy button')!.click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(secret);
  });

  it('does not overwrite stored webhook choices when notifications are saved with no URL', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false });
    fixture.projects = [{ ...fixture.projects[0], notify_new: true, notify_failed_distill: true }];
    const test = await mount(fixture);
    toggle(test, 'Email me about critical and high issues').click();
    save(test, 'Notifications').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1/notifications', 'PATCH')).toEqual([{ notifyNew: true, notifyHighSeverity: false, notifyFailedDistill: true, notifyEveryReport: false }]);
  });

  it('puts the webhook line in the webhook card for the owner and keeps it in notifications for members', async () => {
    const owner = await mount(withWebhook(createFixture(), { url: null, host: null, secretSet: false }));
    const cards = Array.from(owner.ctx.screen.querySelectorAll('.cxk-card'));
    expect(cards[0].querySelector('.cxa-webhook-line')).toBeNull();
    expect(text(cards[1].querySelector('.cxa-webhook-line'))).toBe('no webhook set');
    await owner.destroy();
    const member = await mount(createFixture(), { member: true });
    expect(member.ctx.screen.querySelector('.cxk-card .cxa-webhook-line')).not.toBeNull();
    expect(toggle(member, 'Send a webhook for new reports').disabled).toBe(true);
  });

  it('lays the settings forms out as compact buttons in a wrapping row', async () => {
    const { consoleAppSettingsStyles } = await import('./console-app-settings-styles');
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-alerts \.ui-form \{[^}]*flex-direction: row[^}]*flex-wrap: wrap/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-alerts \.ui-form > \.ui-btn \{[^}]*flex: none/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-webhook-reveal \.cxa-webhook-secret-code \.ui-code-scroll \{[^}]*white-space: pre-wrap[^}]*overflow-wrap: anywhere[^}]*user-select: all/);
  });

  it('does not send a test while no URL is saved', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false });
    const test = await mount(fixture);
    test.ctx.screen.querySelector<HTMLButtonElement>('#cxa-webhook-test')!.click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1/webhook/test', 'POST')).toHaveLength(0);
  });

  it('rejects a URL that is not http or https', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false });
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'ftp://example.com/hook');
    save(test, 'Webhook').click();
    await settle();
    expect(text(test.ctx.screen.querySelector('#cxa-webhook-url-error'))).toBe('Enter a full address that starts with https://.');
    expect(bodiesTo(fixture, '/api/projects/p1/webhook', 'PATCH')).toHaveLength(0);
  });

  it('saves only the URL, shows the generated secret once with copy, and hides it after a remount', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false }, { secret: 'a'.repeat(64) });
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, ' https://hooks.example.com/in ');
    save(test, 'Webhook').click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1/webhook', 'PATCH')).toEqual([{ url: 'https://hooks.example.com/in' }]);
    const shown = test.ctx.screen.querySelector<HTMLElement>('#cxa-webhook-new-secret')!;
    expect(shown.textContent).toBe('a'.repeat(64));
    expect(shown.getAttribute('aria-label')).toBe('new signing secret');
    expect(shown.closest('.cxa-webhook-secret-code')!.querySelector('.ui-copy')).not.toBeNull();
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-secret-label'))).toBe('new signing secret');
    expect((shown.getRootNode() as Document | ShadowRoot).activeElement).toBe(shown);
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-reveal'))).toContain('New signing secret. Copy it into your receiver now; it is not shown again.');
    expect(Array.from(test.ctx.screen.querySelectorAll('.cxa-webhook-reveal button')).map((node) => text(node))).toEqual(['copy']);
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-secret'))).toBe('signing secret · set');
    expect(test.ctx.screen.querySelector<HTMLElement>('#cxa-webhook-generate')!.hidden).toBe(false);
    expect(test.ctx.screen.querySelector('#cxa-webhook-test')!.hasAttribute('aria-disabled')).toBe(false);
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-line'))).toBe('webhook set for hooks.example.com');
    expect(text(test.ctx.screen.querySelectorAll('.cxk-card')[1].querySelector('.form-status'))).toBe('✓ saved');
    await test.destroy();
    const again = await mount(withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    expect(again.ctx.screen.querySelector('#cxa-webhook-new-secret')).toBeNull();
    expect(text(again.ctx.screen)).not.toContain('a'.repeat(64));
  });

  it('shows no secret after a save that kept the stored one', async () => {
    const fixture = withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true });
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'https://other.example.com/in');
    save(test, 'Webhook').click();
    await settle();
    expect(test.ctx.screen.querySelector('#cxa-webhook-new-secret')).toBeNull();
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-line'))).toBe('webhook set for other.example.com');
  });

  it('asks before replacing the secret, makes 64 hex characters in the browser and shows them once', async () => {
    const fixture = withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true });
    const test = await mount(fixture);
    test.ctx.screen.querySelector<HTMLButtonElement>('#cxa-webhook-generate')!.click();
    expect(text(test.root.querySelector('.mdl-title'))).toBe('Replace the signing secret?');
    expect(text(test.root.querySelector('.mdl-overlay'))).toContain('The old secret stops working immediately. Your receiver must use the new one.');
    expect(test.root.querySelector('.mdl-btn-danger')).toBeNull();
    expect(bodiesTo(fixture, '/api/projects/p1/webhook', 'PATCH')).toHaveLength(0);
    test.root.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    const bodies = bodiesTo(fixture, '/api/projects/p1/webhook', 'PATCH') as Array<{ url: string; secret: string }>;
    expect(bodies).toHaveLength(1);
    expect(bodies[0].url).toBe('https://hooks.example.com/in');
    expect(bodies[0].secret).toMatch(/^[0-9a-f]{64}$/);
    expect(test.ctx.screen.querySelector<HTMLElement>('#cxa-webhook-new-secret')!.textContent).toBe(bodies[0].secret);
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-reveal'))).toContain('it is not shown again');
  });

  it('keeps the stored secret when the replace question is cancelled', async () => {
    const fixture = withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true });
    const test = await mount(fixture);
    test.ctx.screen.querySelector<HTMLButtonElement>('#cxa-webhook-generate')!.click();
    test.root.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
    await settle();
    expect(bodiesTo(fixture, '/api/projects/p1/webhook', 'PATCH')).toHaveLength(0);
    expect(test.ctx.screen.querySelector('#cxa-webhook-new-secret')).toBeNull();
  });

  it('marks the webhook card dirty when the URL is edited', async () => {
    const test = await mount(withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    const section = test.ctx.screen.querySelectorAll('.cxk-card')[1];
    expect(section.getAttribute('data-dirty')).toBe('false');
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'https://hooks.example.com/other');
    expect(section.getAttribute('data-dirty')).toBe('true');
  });

  it('shows a mapped failure for a rejected webhook', async () => {
    const fixture = withWebhook(createFixture(), { url: null, host: null, secretSet: false });
    const base = fixture.route!;
    fixture.route = (request) => (request.method === 'PATCH' && request.url.pathname === '/api/projects/p1/webhook' ? { status: 400, data: { error: 'invalid url' } } : base(request));
    const test = await mount(fixture);
    type(test.ctx.screen.querySelector<HTMLInputElement>('#cxa-webhook-url')!, 'https://example.com/hook');
    save(test, 'Webhook').click();
    await settle();
    expect(text(test.ctx.screen.querySelectorAll('.form-alert')[1])).toBe('Invalid url.');
  });

  describe('send test', () => {
    async function run(reply: { status: number; data: unknown } | 'network'): Promise<ScreenTest> {
      const fixture = withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }, { test: reply });
      const test = await mount(fixture);
      test.ctx.screen.querySelector<HTMLButtonElement>('#cxa-webhook-test')!.click();
      await settle();
      return test;
    }

    function line(test: ScreenTest): string {
      return text(test.ctx.screen.querySelector('.cxa-webhook-test-status'));
    }

    it('says delivered with the status and time from the answer', async () => {
      const test = await run({ status: 200, data: { delivered: true, status: 200, statusText: 'OK', ms: 142, error: null } });
      expect(line(test)).toBe('✓ test delivered · 200 in 142 ms');
      expect(bodiesTo(test.fixture, '/api/projects/p1/webhook/test', 'POST')).toEqual([null]);
    });

    it('says failed with the status line the receiver answered', async () => {
      const test = await run({ status: 200, data: { delivered: false, status: 404, statusText: 'Not Found', ms: 30, error: null } });
      expect(line(test)).toBe('✗ test failed · 404 Not Found');
    });

    it('words a redirect answer as not followed', async () => {
      const test = await run({ status: 200, data: { delivered: false, status: 301, statusText: 'Moved Permanently', ms: 30, error: null } });
      expect(line(test)).toBe('✗ test failed · redirected, not followed');
    });

    it('leaves the status text out when the receiver sent none', async () => {
      const test = await run({ status: 200, data: { delivered: false, status: 503, statusText: null, ms: 30, error: null } });
      expect(line(test)).toBe('✗ test failed · 503');
    });

    it('says no answer after the 10 second timeout', async () => {
      const test = await run({ status: 200, data: { delivered: false, status: null, statusText: null, ms: null, error: 'timeout' } });
      expect(line(test)).toBe('✗ test failed · no answer in 10 s');
    });

    it('says it could not connect', async () => {
      const test = await run({ status: 200, data: { delivered: false, status: null, statusText: null, ms: null, error: 'network' } });
      expect(line(test)).toBe("✗ test failed · couldn't connect");
    });

    it('tells the owner how long to wait after a 429', async () => {
      const test = await run({ status: 429, data: { error: 'rate_limited', retryAfterSeconds: 412 } });
      expect(line(test)).toBe('✗ wait 412 s before the next test');
    });

    it('maps a server failure without raw text', async () => {
      const test = await run({ status: 500, data: { error: 'boom' } });
      expect(line(test)).toBe('✗ Something went wrong on our side. Try again in a minute.');
    });

    it('routes an auth error to the shell once', async () => {
      const test = await run({ status: 401, data: { error: 'unauthorized' } });
      expect(test.calls.authErrors).toBe(1);
    });

    it('clears the busy state when the test is done', async () => {
      const test = await run({ status: 200, data: { delivered: true, status: 200, statusText: 'OK', ms: 5, error: null } });
      expect(test.ctx.screen.querySelector('#cxa-webhook-test')!.getAttribute('aria-busy')).not.toBe('true');
    });
  });

  it('shows members the toggles and the indicator, with no webhook card or fields', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], webhook_host: 'hooks.example.com' }];
    const test = await mount(fixture, { member: true });
    expect(Array.from(test.ctx.screen.querySelectorAll('.cxk-card-heading')).map((node) => text(node))).toEqual(['Notifications']);
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-line'))).toBe('webhook set for hooks.example.com');
    expect(test.ctx.screen.querySelector('#cxa-webhook-url')).toBeNull();
    expect(test.ctx.screen.querySelector('.cxa-webhook-secret')).toBeNull();
    expect(fixture.requests.some((request) => request.url.endsWith('/webhook'))).toBe(false);
    toggle(test, 'Send a webhook for new reports').click();
    save(test, 'Notifications').click();
    await settle();
    expect(bodiesTo(test.fixture, '/api/projects/p1/notifications', 'PATCH')).toHaveLength(1);
  });

  it('tells a member there is no webhook when the app has none', async () => {
    const test = await mount(createFixture(), { member: true });
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-line'))).toBe('no webhook set');
  });

  it('shows the owner the host line from the saved webhook', async () => {
    const test = await mount(withWebhook(createFixture(), { url: 'https://hooks.example.com/in', host: 'hooks.example.com', secretSet: true }));
    expect(text(test.ctx.screen.querySelector('.cxa-webhook-line'))).toBe('webhook set for hooks.example.com');
    const none = await mount(withWebhook(createFixture(), { url: null, host: null, secretSet: false }));
    expect(text(none.ctx.screen.querySelector('.cxa-webhook-line'))).toBe('no webhook set');
  });
});
