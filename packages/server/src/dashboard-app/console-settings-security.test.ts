// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle } from './console-test-kit';
import type { Fixture, FixtureRequest } from './console-test-kit';
import type { DeviceSession } from './console-sessions';

const SEARCH = '?ui=console&view=settings&section=security';
const HOUR = 3_600_000;
const CHROME_LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const FIREFOX_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

let current: ScreenTest | null = null;
let describeDevice: typeof import('./console-sessions').describeDevice;
let deviceNote: typeof import('./console-sessions').deviceNote;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  ({ describeDevice, deviceNote } = await import('./console-sessions'));
});

afterEach(async () => {
  await current?.destroy();
  current = null;
});

function session(id: string, patch: Partial<DeviceSession> = {}): DeviceSession {
  return {
    id,
    current: false,
    userAgent: CHROME_LINUX,
    createdAt: '2026-10-01T12:00:00.000Z',
    lastRefreshedAt: new Date(Date.now() - 3 * HOUR).toISOString(),
    lastSeenAt: null,
    ...patch
  };
}

interface Setup {
  sessions?: DeviceSession[] | 'fail';
  replies?: Record<string, { status: number; data: unknown }>;
  fixture?: Fixture;
  onRequest?: (key: string) => void;
}

async function mount(setup: Setup = {}, options: { width?: number } = {}): Promise<ScreenTest> {
  const fixture = setup.fixture ?? createFixture();
  const items = setup.sessions ?? [session('s1', { current: true }), session('s2')];
  const state = { items: items === 'fail' ? [] : [...items] };
  fixture.route = (request: FixtureRequest) => {
    const key = `${request.method} ${request.url.pathname}`;
    setup.onRequest?.(key);
    const reply = setup.replies?.[key];
    if (reply) return reply;
    if (key === 'GET /api/account/sessions') return items === 'fail' ? { status: 500, data: { error: 'down' } } : { status: 200, data: { items: state.items } };
    if (request.method === 'DELETE' && request.url.pathname.startsWith('/api/account/sessions/')) {
      const id = decodeURIComponent(request.url.pathname.split('/').pop() ?? '');
      state.items = state.items.filter((item) => item.id !== id);
      return { status: 200, data: { ok: true } };
    }
    if (key === 'POST /api/auth/revoke-other-sessions') {
      state.items = state.items.filter((item) => item.current);
      return { status: 200, data: { status: true } };
    }
    if (key === 'POST /api/auth/change-email' || key === 'POST /api/auth/change-password') return { status: 200, data: { status: true } };
    if (key === 'GET /api/account/deletion') return { status: 200, data: { blocker: null, billing: { subscription: false, renewsAt: null, balanceMicros: 0 } } };
    return undefined;
  };
  current = await mountScreenForTest(async () => (await import('./console-settings-security')).securityScreen, { search: SEARCH, fixture, width: options.width });
  await settle();
  return current;
}

function fill(root: ParentNode, id: string, value: string): HTMLInputElement {
  const input = root.querySelector<HTMLInputElement>(`#${id}`)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return input;
}

function buttonNamed(root: ParentNode, name: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((item) => item.textContent?.replace(/\s+/g, ' ').trim().startsWith(name));
  if (!found) throw new Error(`no button "${name}"`);
  return found;
}

async function submit(root: ParentNode, name: string): Promise<void> {
  buttonNamed(root, name).click();
  await settle();
}

function requestsTo(test: ScreenTest, method: string, path: string): Array<{ body: unknown }> {
  return test.fixture.requests.filter((request) => request.method === method && request.url.split('?')[0] === path);
}

function fieldError(root: ParentNode, id: string): string {
  return root.querySelector(`#${id}-error`)?.textContent?.trim() ?? '';
}

describe('device descriptions', () => {
  it('names the browser and the system from the user agent', () => {
    expect(describeDevice(CHROME_LINUX)).toBe('Chrome on Linux');
    expect(describeDevice(FIREFOX_WINDOWS)).toBe('Firefox on Windows');
    expect(describeDevice(SAFARI_IPHONE)).toBe('Safari on iOS');
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15')).toBe('Safari on macOS');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0')).toBe('Edge on Windows');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0')).toBe('Opera on Windows');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36')).toBe('Chrome on Android');
  });

  it('falls back to words for unknown and missing agents', () => {
    expect(describeDevice(null)).toBe('unknown browser');
    expect(describeDevice('')).toBe('unknown browser');
    expect(describeDevice('curl/8.4.0')).toBe('unknown browser');
    expect(describeDevice('SomeBrowser/1.0 (Linux)')).toBe('Other browser on Linux');
    expect(describeDevice('Mozilla/5.0 Chrome/130.0 Safari/537.36')).toBe('Chrome');
  });

  it('writes day granularity for a session with no recorded request', () => {
    const now = Date.now();
    expect(deviceNote(session('a', { current: true }), now)).toBe('this device');
    expect(deviceNote(session('b', { lastRefreshedAt: new Date(now - 3 * HOUR).toISOString() }), now)).toBe('active in the last day');
    expect(deviceNote(session('c', { lastRefreshedAt: new Date(now - 30 * 1000).toISOString() }), now)).toBe('active in the last day');
    expect(deviceNote(session('d', { lastRefreshedAt: new Date(now - 25 * HOUR).toISOString(), createdAt: '2026-10-12T12:00:00.000Z' }), now)).toBe('signed in Oct 12');
  });

  it('writes the age of the last request when the server recorded one', () => {
    const now = Date.now();
    const seen = (ms: number) => session('s', { lastSeenAt: new Date(now - ms).toISOString(), lastRefreshedAt: new Date(now - 90 * HOUR).toISOString() });
    expect(deviceNote(seen(2 * HOUR + 5 * 60 * 1000), now)).toBe('active 2 h ago');
    expect(deviceNote(seen(12 * 60 * 1000), now)).toBe('active 12 min ago');
    expect(deviceNote(seen(30 * 1000), now)).toBe('active just now');
    expect(deviceNote(seen(-5000), now)).toBe('active just now');
    expect(deviceNote(seen(50 * HOUR), now)).toBe('active 2 d ago');
    expect(deviceNote(session('c', { current: true, lastSeenAt: new Date(now - 2 * HOUR).toISOString() }), now)).toBe('this device');
    expect(deviceNote(session('x', { lastSeenAt: 'garbage', createdAt: '2026-10-12T12:00:00.000Z', lastRefreshedAt: new Date(now - 72 * HOUR).toISOString() }), now)).toBe('signed in Oct 12');
  });
});

describe('the account & security page', () => {
  it('shows the four cards with every field labelled and no two fields sharing a name or label', async () => {
    const test = await mount();
    const page = test.root.querySelector('.cxu-sec')!;
    expect(page.classList.contains('cx-page')).toBe(true);
    expect(page.querySelector('h1')!.textContent).toContain('account & security');
    expect(page.querySelector('.ui-page-scope')!.textContent).toBe('you · dev@example.com');
    const address = page.querySelector<HTMLElement>('.ui-page-scope .cxu-sec-scope-address')!;
    expect(address.textContent).toBe('dev@example.com');
    expect(address.getAttribute('title')).toBe('dev@example.com');
    const { consoleIntegrationsSecurityStyles } = await import('./console-integrations-security-styles');
    expect(consoleIntegrationsSecurityStyles).toMatch(/\.cxu-sec \.cxu-sec-scope-address \{[^}]*text-overflow: ellipsis[^}]*text-transform: none/);
    const headings = Array.from(page.querySelectorAll('section.cxk-card > .cxk-card-head h2')).map((node) => node.textContent);
    expect(headings).toEqual(['Email', 'Password', 'Devices', 'Delete account']);
    expect(page.querySelector('.cxk-card-danger h2')!.textContent).toBe('Delete account');
    const inputs = Array.from(page.querySelectorAll<HTMLInputElement>('input'));
    const labels = inputs.map((input) => page.querySelector(`label[for="${input.id}"]`)?.textContent);
    expect(labels).toEqual(['new email', 'your password (to confirm)', 'current password', 'new password']);
    expect(new Set(inputs.map((input) => input.name)).size).toBe(inputs.length);
    expect(new Set(labels).size).toBe(labels.length);
    expect(page.querySelector('#cxu-sec-email .cxu-sec-address')!.textContent).toBe('dev@example.com');
    expect(page.querySelector('#cxu-sec-email-password')!.getAttribute('autocomplete')).toBe('current-password');
    expect(page.querySelector('#cxu-sec-new-password')!.getAttribute('autocomplete')).toBe('new-password');
    expect(page.textContent).not.toContain('change email or password');
    expect(page.textContent).toContain('at least 8 characters');
    expect(page.textContent).toContain("We'll send a link to the new address. Your sign-in email changes after you open it in this browser while you are signed in.");
    expect(page.textContent).toContain("Deletes your account, apps, reports and keys. This can't be undone.");
    expect(test.root.getElementById('account-panel')).toBeNull();
  });

  it('has no primary button: the page has no single main action', async () => {
    const test = await mount();
    expect(test.root.querySelectorAll('.cxu-sec .ui-btn-primary').length).toBe(0);
    expect(test.root.querySelectorAll('.cxu-sec .ui-btn-danger-solid').length).toBe(0);
  });

  it('keeps focus in the field when a submit button is pressed while an alert is shown, so a clearing alert cannot move the button under the pointer', async () => {
    const test = await mount();
    for (const name of ['change email', 'change password']) {
      const calm = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      buttonNamed(test.root, name).dispatchEvent(calm);
      expect(calm.defaultPrevented).toBe(false);
      await submit(test.root, name);
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      buttonNamed(test.root, name).dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
    }
  });

  it('asks for a valid email and the password before sending anything', async () => {
    const test = await mount();
    fill(test.root, 'cxu-sec-new-email', 'not-an-email');
    await submit(test.root, 'change email');
    expect(fieldError(test.root, 'cxu-sec-new-email')).toBe('Enter a valid email address, like you@example.com.');
    expect(fieldError(test.root, 'cxu-sec-email-password')).toBe('Enter your password to confirm.');
    expect(test.root.querySelector('.cxu-sec form .form-alert')!.textContent).toBe('Check 2 fields: new email and your password.');
    expect(test.root.activeElement?.id).toBe('cxu-sec-new-email');
    expect(requestsTo(test, 'POST', '/api/auth/change-email')).toHaveLength(0);
  });

  it('changes the email, tells the person to check the new address and clears the fields', async () => {
    const test = await mount();
    fill(test.root, 'cxu-sec-new-email', ' new@example.com ');
    fill(test.root, 'cxu-sec-email-password', 'secret-pass-1');
    await submit(test.root, 'change email');
    const sent = requestsTo(test, 'POST', '/api/auth/change-email');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({ newEmail: 'new@example.com', currentPassword: 'secret-pass-1', callbackURL: `${location.origin}/dashboard/` });
    const status = test.root.querySelector('#cxu-sec-email .form-status')!;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe('✓ Check new@example.com to confirm the change.');
    expect((test.root.querySelector('#cxu-sec-new-email') as HTMLInputElement).value).toBe('');
    expect((test.root.querySelector('#cxu-sec-email-password') as HTMLInputElement).value).toBe('');
  });

  it('sends a double submit once', async () => {
    const fixture = createFixture();
    fixture.hold = ['/api/auth/change-email'];
    const test = await mount({ fixture });
    fill(test.root, 'cxu-sec-new-email', 'new@example.com');
    fill(test.root, 'cxu-sec-email-password', 'secret-pass-1');
    const form = test.root.querySelector<HTMLFormElement>('#cxu-sec-email form')!;
    form.requestSubmit();
    form.requestSubmit();
    buttonNamed(test.root, 'change email').click();
    await settle();
    expect(requestsTo(test, 'POST', '/api/auth/change-email')).toHaveLength(1);
    fixture.held[0].answer(200, { status: true });
    await settle();
    expect(requestsTo(test, 'POST', '/api/auth/change-email')).toHaveLength(1);
    expect(test.root.querySelector('#cxu-sec-email .form-status')!.textContent).toContain('Check new@example.com');
  });

  it('puts a wrong password on the password field and keeps one alert', async () => {
    const test = await mount({ replies: { 'POST /api/auth/change-email': { status: 400, data: { code: 'INVALID_PASSWORD', message: 'Invalid password' } } } });
    fill(test.root, 'cxu-sec-new-email', 'new@example.com');
    fill(test.root, 'cxu-sec-email-password', 'wrong');
    await submit(test.root, 'change email');
    expect(fieldError(test.root, 'cxu-sec-email-password')).toBe('That password is incorrect.');
    expect(test.root.querySelector('#cxu-sec-email-password')!.getAttribute('aria-invalid')).toBe('true');
    expect(test.root.activeElement?.id).toBe('cxu-sec-email-password');
    const alert = test.root.querySelector('#cxu-sec-email .form-alert')!.textContent;
    expect(alert).not.toContain('That password is incorrect.');
    expect(alert).toBe('Check 1 field: your password.');
    expect(test.root.querySelector('#cxu-sec-email .form-status')!.textContent).toBe('');
  });

  it('turns too many attempts and server trouble into plain words', async () => {
    const limited = await mount({ replies: { 'POST /api/auth/change-email': { status: 429, data: { message: 'Too many requests' } } } });
    fill(limited.root, 'cxu-sec-new-email', 'new@example.com');
    fill(limited.root, 'cxu-sec-email-password', 'secret-pass-1');
    await submit(limited.root, 'change email');
    expect(limited.root.querySelector('#cxu-sec-email .form-alert')!.textContent).toBe('Too many attempts. Try again in a little while.');
    const down = await mount({ replies: { 'POST /api/auth/change-email': { status: 500, data: {} } } });
    fill(down.root, 'cxu-sec-new-email', 'new@example.com');
    fill(down.root, 'cxu-sec-email-password', 'secret-pass-1');
    await submit(down.root, 'change email');
    expect(down.root.querySelector('#cxu-sec-email .form-alert')!.textContent).toBe('Something went wrong on our side. Try again in a minute.');
    const raw = await mount({ replies: { 'POST /api/auth/change-email': { status: 400, data: { message: '[body.newEmail] Invalid email' } } } });
    fill(raw.root, 'cxu-sec-new-email', 'new@example.com');
    fill(raw.root, 'cxu-sec-email-password', 'secret-pass-1');
    await submit(raw.root, 'change email');
    expect(raw.root.querySelector('#cxu-sec-email .form-alert')!.textContent).toBe('Invalid email.');
  });

  it('checks the length of the new password', async () => {
    const test = await mount();
    fill(test.root, 'cxu-sec-current-password', 'old-pass-1234');
    fill(test.root, 'cxu-sec-new-password', 'short');
    await submit(test.root, 'change password');
    expect(fieldError(test.root, 'cxu-sec-new-password')).toBe('Use at least 8 characters.');
    fill(test.root, 'cxu-sec-new-password', 'x'.repeat(129));
    await submit(test.root, 'change password');
    expect(fieldError(test.root, 'cxu-sec-new-password')).toBe('Use at most 128 characters.');
    expect(requestsTo(test, 'POST', '/api/auth/change-password')).toHaveLength(0);
  });

  it('changes the password, says the other devices were signed out and reloads the devices', async () => {
    const test = await mount();
    const before = requestsTo(test, 'GET', '/api/account/sessions').length;
    fill(test.root, 'cxu-sec-current-password', 'old-pass-1234');
    fill(test.root, 'cxu-sec-new-password', 'new-pass-5678');
    await submit(test.root, 'change password');
    const sent = requestsTo(test, 'POST', '/api/auth/change-password');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({ currentPassword: 'old-pass-1234', newPassword: 'new-pass-5678', revokeOtherSessions: true });
    expect(test.root.querySelector('#cxu-sec-password .form-status')!.textContent).toBe('✓ Password changed. Your other devices were signed out.');
    expect((test.root.querySelector('#cxu-sec-current-password') as HTMLInputElement).value).toBe('');
    expect(requestsTo(test, 'GET', '/api/account/sessions').length).toBe(before + 1);
  });

  it('does not reload the devices after a password change when the screen is already gone', async () => {
    let test: ScreenTest | null = null;
    test = await mount({
      onRequest: (key) => {
        if (key === 'POST /api/auth/change-password') void test?.destroy();
      }
    });
    const before = requestsTo(test, 'GET', '/api/account/sessions').length;
    fill(test.root, 'cxu-sec-current-password', 'old-pass-1234');
    fill(test.root, 'cxu-sec-new-password', 'new-pass-5678');
    await submit(test.root, 'change password');
    expect(requestsTo(test, 'POST', '/api/auth/change-password')).toHaveLength(1);
    expect(requestsTo(test, 'GET', '/api/account/sessions').length).toBe(before);
  });

  it('puts a wrong current password on the current password field', async () => {
    const test = await mount({ replies: { 'POST /api/auth/change-password': { status: 400, data: { code: 'INVALID_PASSWORD', message: 'Invalid password' } } } });
    fill(test.root, 'cxu-sec-current-password', 'wrong-pass-1');
    fill(test.root, 'cxu-sec-new-password', 'new-pass-5678');
    await submit(test.root, 'change password');
    expect(fieldError(test.root, 'cxu-sec-current-password')).toBe('That password is incorrect.');
    expect(fieldError(test.root, 'cxu-sec-new-password')).toBe('');
    expect(test.root.querySelector('#cxu-sec-password .form-status')!.textContent).toBe('');
  });

  it('lists this device first, then the others in the server order, with hour-accurate notes where the server recorded a request', async () => {
    const test = await mount({
      sessions: [
        session('s2', { userAgent: FIREFOX_WINDOWS, lastSeenAt: new Date(Date.now() - 2 * HOUR - 60_000).toISOString() }),
        session('s1', { current: true }),
        session('s3', { userAgent: SAFARI_IPHONE, createdAt: '2026-10-12T12:00:00.000Z', lastRefreshedAt: new Date(Date.now() - 72 * HOUR).toISOString() }),
        session('s4', { userAgent: null })
      ]
    });
    const rows = Array.from(test.root.querySelectorAll('.cxu-sec-device')).map((row) => row.querySelector('.cxu-sec-device-name')!.textContent + ' ' + row.querySelector('.cxu-sec-device-note')!.textContent);
    expect(rows).toEqual([
      'Chrome on Linux · this device',
      'Firefox on Windows · active 2 h ago',
      'Safari on iOS · signed in Oct 12',
      'unknown browser · active in the last day'
    ]);
    const list = test.root.querySelector('.cxu-sec-device-list')!;
    expect(list.querySelectorAll('button')).toHaveLength(3);
    expect(list.querySelector('[data-session-id="s1"] button')).toBeNull();
    expect(test.root.querySelector('#cxu-sec-devices')!.textContent).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });

  it('signs a single device out without a confirmation, removes its row and says so', async () => {
    const test = await mount();
    const row = test.root.querySelector('[data-session-id="s2"]')!;
    const out = row.querySelector('button')!;
    expect(out.textContent).toContain('sign out');
    out.click();
    await settle();
    expect(requestsTo(test, 'DELETE', '/api/account/sessions/s2')).toHaveLength(1);
    expect(test.root.querySelector('[data-session-id="s2"]')).toBeNull();
    expect(test.root.querySelector('[data-session-id="s1"]')).not.toBeNull();
    expect(test.calls.toasts).toEqual([{ message: 'signed out that device', tone: 'done', options: undefined }]);
    expect(test.root.querySelector('[aria-modal="true"]')).toBeNull();
  });

  it('keeps the row and shows the failure when the sign out does not work', async () => {
    const test = await mount({ replies: { 'DELETE /api/account/sessions/s2': { status: 500, data: { error: 'boom' } } } });
    test.root.querySelector<HTMLButtonElement>('[data-session-id="s2"] button')!.click();
    await settle();
    expect(test.root.querySelector('[data-session-id="s2"]')).not.toBeNull();
    expect(test.root.querySelector('#cxu-sec-devices .cxk-status')!.textContent).toBe('✗ Something went wrong on our side. Try again in a minute.');
    expect(test.calls.toasts).toHaveLength(0);
  });

  it('treats an already gone device (404) as signed out: the row goes and the toast shows', async () => {
    const test = await mount({ replies: { 'DELETE /api/account/sessions/s2': { status: 404, data: { error: 'not found' } } } });
    test.root.querySelector<HTMLButtonElement>('[data-session-id="s2"] button')!.click();
    await settle();
    expect(test.root.querySelector('[data-session-id="s2"]')).toBeNull();
    expect(test.root.querySelector('[data-session-id="s1"]')).not.toBeNull();
    expect(test.calls.toasts).toEqual([{ message: 'signed out that device', tone: 'done', options: undefined }]);
  });

  it('keeps the row and shows the mapped message when the server refuses the current session (400)', async () => {
    const test = await mount({ replies: { 'DELETE /api/account/sessions/s2': { status: 400, data: { error: 'cannot revoke the current session' } } } });
    test.root.querySelector<HTMLButtonElement>('[data-session-id="s2"] button')!.click();
    await settle();
    expect(test.root.querySelector('[data-session-id="s2"]')).not.toBeNull();
    const status = test.root.querySelector('#cxu-sec-devices .cxk-status')!.textContent ?? '';
    expect(status).toMatch(/^✗ /);
    expect(status).not.toMatch(/400|\[body/);
    expect(test.calls.toasts).toHaveLength(0);
  });

  it('signs out everywhere else, reloads the list and says so', async () => {
    const test = await mount();
    await submit(test.root, 'sign out everywhere else');
    expect(requestsTo(test, 'POST', '/api/auth/revoke-other-sessions')).toHaveLength(1);
    expect(test.root.querySelector('#cxu-sec-devices .cxk-status')!.textContent).toBe('✓ Signed out of your other devices.');
    expect(test.root.querySelectorAll('.cxu-sec-device')).toHaveLength(1);
  });

  it('shows only sign out everywhere else with a muted line when the devices do not load', async () => {
    const test = await mount({ sessions: 'fail' });
    expect(test.root.querySelector('.cxu-sec-muted')!.textContent).toBe("Couldn't load your devices.");
    expect(test.root.querySelectorAll('.cxu-sec-device')).toHaveLength(0);
    expect(buttonNamed(test.root, 'sign out everywhere else')).toBeTruthy();
    await submit(test.root, 'sign out everywhere else');
    expect(requestsTo(test, 'POST', '/api/auth/revoke-other-sessions')).toHaveLength(1);
  });

  it('opens the delete account modal from the danger row and never the classic dialog', async () => {
    const test = await mount();
    const open = buttonNamed(test.root.querySelector('#cxu-sec-delete')!, 'delete account');
    expect(open.classList.contains('ui-btn-danger')).toBe(true);
    open.click();
    await settle();
    expect(test.root.querySelector('.mdl-overlay[role="dialog"] .mdl-title')!.textContent).toBe('Delete your account?');
    expect(test.root.getElementById('account-panel')).toBeNull();
    expect(test.root.getElementById('detail')).toBeNull();
  });

  it('sends an auth error to the shell and not to a message', async () => {
    const test = await mount({ replies: { 'POST /api/auth/change-password': { status: 401, data: { error: 'unauthorized' } } } });
    fill(test.root, 'cxu-sec-current-password', 'old-pass-1234');
    fill(test.root, 'cxu-sec-new-password', 'new-pass-5678');
    await submit(test.root, 'change password');
    expect(test.calls.authErrors).toBe(1);
  });

  it('shows the same page to a member', async () => {
    const test = await mount({}, {});
    await test.destroy();
    current = await mountScreenForTest(async () => (await import('./console-settings-security')).securityScreen, { search: SEARCH, member: true });
    await settle();
    expect(current.root.querySelectorAll('section.cxk-card')).toHaveLength(4);
  });
});
