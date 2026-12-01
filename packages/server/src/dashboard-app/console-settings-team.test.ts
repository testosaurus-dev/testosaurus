// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown } from './console-test-kit';
import type { Fixture } from './console-test-kit';

const SEARCH = '?ui=console&view=settings&section=team&project=p1';

let current: ScreenTest | null = null;
let written: string[] = [];

beforeEach(() => {
  written = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { written.push(value); } }, configurable: true });
});

afterEach(async () => {
  await current?.destroy();
  current = null;
  await shutdown();
});

interface Seats {
  included: number;
  occupied: number;
  rateMicros: number | null;
  overageAllowed: boolean;
  overagePaused?: boolean;
  plan: string;
}

const PRO: Seats = { included: 5, occupied: 3, rateMicros: null, overageAllowed: false, plan: 'pro' };
const FREE: Seats = { included: 1, occupied: 1, rateMicros: null, overageAllowed: false, plan: 'free' };

function person(overrides: Record<string, unknown>): Record<string, unknown> {
  return { id: 'm', ownerId: 'u1', userId: 'u2', email: 'bob@example.com', role: 'member', status: 'active', invitedAt: '2026-10-10T10:00:00Z', acceptedAt: '2026-10-12T10:00:00Z', removedAt: null, ...overrides };
}

const BOB = person({ id: 'm1', email: 'bob@example.com' });
const SAM = person({ id: 'm2', userId: null, email: 'sam@example.com', status: 'invited', invitedAt: '2026-10-17T10:00:00Z', acceptedAt: null, inviteUrl: 'https://testosaurus.dev/dashboard/?invite=abc123' });

function members(fixture: Fixture, items: Array<Record<string, unknown>>, seats: Seats): void {
  fixture.responses['/api/members'] = { items, seats };
}

async function mount(options: Parameters<typeof mountScreenForTest>[1] = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-team')).teamScreen, { search: SEARCH, ...options });
  await settle();
  return current;
}

function modal(test: ScreenTest): HTMLElement {
  const found = test.root.querySelector<HTMLElement>('[aria-modal="true"]');
  if (!found) throw new Error('no modal is open');
  return found;
}

function buttonNamed(scope: ParentNode, label: string): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find((node) => node.querySelector('.ui-btn-label')?.textContent === label || node.textContent?.trim() === label);
  if (!found) throw new Error(`no button named ${label}`);
  return found;
}

function text(test: ScreenTest): string {
  return (test.ctx.screen.textContent ?? '').replace(/\s+/g, ' ');
}

function inviteRoute(fixture: Fixture, onInvite: (body: Record<string, unknown>) => void, reply?: { status: number; data: unknown }): void {
  fixture.route = ({ method, url, body }) => {
    if (method === 'POST' && url.pathname === '/api/members') {
      onInvite(body as Record<string, unknown>);
      if (reply) return reply;
      const email = (body as { email: string }).email;
      return {
        status: 201,
        data: { member: person({ id: 'm-new', userId: null, email, status: 'invited', acceptedAt: null, invitedAt: '2026-10-19T08:00:00Z' }), inviteToken: 'tok', inviteUrl: 'https://testosaurus.dev/dashboard/?invite=tok', emailSent: true }
      };
    }
    if (method === 'DELETE' && url.pathname.startsWith('/api/members/')) {
      const id = url.pathname.split('/').pop();
      const current = (fixture.responses['/api/members'] as { items: Array<Record<string, unknown>>; seats: Seats });
      fixture.responses['/api/members'] = { ...current, items: current.items.filter((item) => item.id !== id) };
      return { status: 200, data: { ok: true } };
    }
    return undefined;
  };
}

describe('the account pages at the console width', () => {
  it('drops the 880 px page width so agent access and team use the console 760 px', async () => {
    const { consoleAgentTeamStyles } = await import('./console-agent-team-styles');
    expect(consoleAgentTeamStyles).not.toMatch(/880px/);
    expect(consoleAgentTeamStyles).toMatch(/\.cx-page\.cxu-page \{ min-width: 0; \}/);
  });

  it('stacks the members and keys tables below a 600 px container so an address is not broken into fragments', async () => {
    const { consoleAgentTeamStyles } = await import('./console-agent-team-styles');
    expect(consoleAgentTeamStyles).toMatch(/\.cxu-page \.cxk-table-wrap \{ container-type: inline-size; \}/);
    expect(consoleAgentTeamStyles).toMatch(/@container \(max-width: 599px\) \{[^@]*\.cxu-page \.cxk-table td::before \{ content: attr\(data-label\)/);
    expect(consoleAgentTeamStyles).toMatch(/@container \(max-width: 599px\) \{[^@]*\.cxu-page \.cxk-table thead \{ position: absolute/);
    expect(consoleAgentTeamStyles).toMatch(/@container \(max-width: 599px\) \{[^@]*\.cxu-page \.cxk-table td \{ display: flex; flex-wrap: wrap;/);
    expect(consoleAgentTeamStyles).not.toMatch(/@media \(min-width: 641px\) and \(max-width: 800px\)/);
    expect(consoleAgentTeamStyles).not.toMatch(/\.cxk-table[^{]*\{[^}]*overflow-wrap: anywhere/);
  });
});

describe('team page for owners', () => {
  it('shows the intro, the seats meter, the members table and the pending invites', async () => {
    const fixture = createFixture();
    members(fixture, [BOB, SAM], PRO);
    const test = await mount({ fixture });
    expect(test.ctx.screen.querySelector('h1')?.textContent).toBe('›team');
    expect(test.ctx.screen.querySelector('.ui-page-scope')?.textContent).toBe('account · all apps');
    expect(text(test)).toContain('Invite teammates. Each member uses one seat.');
    const meter = test.ctx.screen.querySelector('[role="meter"]')!;
    expect(meter.getAttribute('aria-valuetext')).toBe('3 of 5');
    expect(meter.getAttribute('aria-valuenow')).toBe('3');
    expect(meter.getAttribute('aria-valuemax')).toBe('5');
    expect(test.ctx.screen.querySelector('.ui-meter-label')?.textContent).toBe('seats');
    expect(text(test)).not.toContain('Extra seats cost');
    const rows = Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('table tbody tr'));
    expect(rows.map((row) => row.querySelector('[data-col="email"]')?.textContent)).toEqual(['dev@example.com', 'bob@example.com']);
    expect(rows[0].querySelector('[data-col="role"]')?.textContent).toBe('owner');
    expect(rows[0].querySelector('button')).toBeNull();
    expect(rows[0].querySelector('[data-col="joined"]')?.textContent).toBe('');
    expect(rows[0].textContent).not.toContain('—');
    expect(rows[1].querySelector('[data-col="joined"]')?.textContent).toBe('Oct 12');
    expect(buttonNamed(rows[1], 'remove')).toBeTruthy();
    const pending = test.ctx.screen.querySelector<HTMLElement>('[data-invite="m2"]')!;
    expect(pending.textContent).toContain('sam@example.com · invited Oct 17');
    expect(pending.querySelector('.cxu-nowrap')?.textContent).toBe('invited Oct 17');
    expect(buttonNamed(pending, 'copy invite link')).toBeTruthy();
    expect(buttonNamed(pending, 'revoke')).toBeTruthy();
    expect(test.ctx.screen.querySelector('table')?.textContent).not.toContain('sam@example.com');
  });

  it('says what an extra seat costs only when the server allows it and gives a rate', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], { included: 2, occupied: 2, rateMicros: 5_000_000, overageAllowed: true, plan: 'pro' });
    const test = await mount({ fixture });
    expect(text(test)).toContain('Extra seats cost €5 a month each.');
    await test.destroy();
    const other = createFixture();
    members(other, [BOB], { included: 2, occupied: 2, rateMicros: 5_000_000, overageAllowed: false, plan: 'pro' });
    const second = await mount({ fixture: other });
    expect(text(second)).not.toContain('Extra seats cost');
  });

  it('says a paused extra seat needs credit when the server reports seat overage paused', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], { included: 2, occupied: 2, rateMicros: 5_000_000, overageAllowed: true, overagePaused: true, plan: 'pro' });
    const test = await mount({ fixture });
    expect(text(test)).toContain(
      'Extra seats cost €5 a month each. Your credit does not cover another one: add credit to keep accepting new members over your plan.'
    );
  });

  it('shows a count instead of a meter when seats are unlimited', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], { included: -1, occupied: 2, rateMicros: null, overageAllowed: false, plan: 'free' });
    const test = await mount({ fixture });
    expect(test.ctx.screen.querySelector('[role="meter"]')).toBeNull();
    expect(text(test)).toContain('2 seats in use');
    expect(test.ctx.screen.querySelector('#cxu-invite-email')).not.toBeNull();
    expect(text(test)).not.toContain('Free includes one seat');
  });

  it('removes a member after a confirmation with the exact copy', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    inviteRoute(fixture, () => undefined);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen.querySelector('tr[data-key="m1"]')!, 'remove').click();
    const dialog = modal(test);
    expect(dialog.querySelector('h2')?.textContent).toBe('Remove bob@example.com?');
    expect(dialog.textContent).toContain('They lose access to every app in this workspace at once.');
    expect(dialog.querySelector('.mdl-btn-danger')?.textContent).toBe('remove');
    (dialog.querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'DELETE').map((request) => request.url)).toEqual(['/api/members/m1']);
    expect(test.ctx.screen.querySelector('tr[data-key="m1"]')).toBeNull();
    expect(test.calls.toasts.map((toast) => toast.message)).toContain('bob@example.com removed');
  });

  it('copies the invite link and revokes a pending invite', async () => {
    const fixture = createFixture();
    members(fixture, [BOB, SAM], PRO);
    inviteRoute(fixture, () => undefined);
    const test = await mount({ fixture });
    const pending = test.ctx.screen.querySelector<HTMLElement>('[data-invite="m2"]')!;
    buttonNamed(pending, 'copy invite link').click();
    await settle();
    expect(written).toEqual(['https://testosaurus.dev/dashboard/?invite=abc123']);
    buttonNamed(pending, 'revoke').click();
    const dialog = modal(test);
    expect(dialog.querySelector('h2')?.textContent).toBe('Revoke the invite for sam@example.com?');
    expect(dialog.querySelector('.mdl-btn-danger')?.textContent).toBe('revoke invite');
    (dialog.querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(fixture.requests.filter((request) => request.method === 'DELETE').map((request) => request.url)).toEqual(['/api/members/m2']);
    expect(test.ctx.screen.querySelector('[data-invite="m2"]')).toBeNull();
  });

  it('keeps the modal open with a mapped message when removing fails', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    fixture.route = ({ method }) => (method === 'DELETE' ? { status: 500, data: { error: 'boom' } } : undefined);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen, 'remove').click();
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(modal(test).querySelector('.mdl-error')?.textContent).toBe("Couldn't remove this person. Try again.");
  });
});

describe('inviting', () => {
  it('rejects a bad address with the exact message and sends nothing', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    const invites: Array<Record<string, unknown>> = [];
    inviteRoute(fixture, (body) => invites.push(body));
    const test = await mount({ fixture });
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!;
    expect(test.ctx.screen.querySelector('label[for="cxu-invite-email"]')?.textContent).toBe('email');
    input.value = 'not-an-email';
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(test.ctx.screen.querySelector('#cxu-invite-email-error')?.textContent).toBe('Enter a valid email address, like you@example.com.');
    expect(invites).toEqual([]);
  });

  it('keeps focus in the field when the invite button is pressed, so the summary alert does not shift the button', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    const test = await mount({ fixture });
    const calm = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    buttonNamed(test.ctx.screen, 'invite').dispatchEvent(calm);
    expect(calm.defaultPrevented).toBe(false);
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!.value = 'nope';
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(test.ctx.screen.querySelector('.form-alert')?.textContent).toBe('Check 1 field: email.');
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    buttonNamed(test.ctx.screen, 'invite').dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });

  it('sends the invite after a rejected address was corrected', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    const invites: Array<Record<string, unknown>> = [];
    inviteRoute(fixture, (body) => invites.push(body));
    const test = await mount({ fixture });
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!;
    input.value = 'nope';
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(test.ctx.screen.querySelector('.form-alert')?.textContent).toBe('Check 1 field: email.');
    input.value = 'teammate@example.com';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(invites).toEqual([{ email: 'teammate@example.com' }]);
    expect(test.ctx.screen.querySelector('.form-alert')?.textContent).toBe('');
  });

  it('sends the invite once, adds the pending row, empties the field and toasts', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    const invites: Array<Record<string, unknown>> = [];
    inviteRoute(fixture, (body) => invites.push(body));
    const test = await mount({ fixture });
    const input = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!;
    input.value = 'teammate@example.com';
    const submit = buttonNamed(test.ctx.screen, 'invite');
    submit.click();
    submit.click();
    await settle();
    expect(invites).toEqual([{ email: 'teammate@example.com' }]);
    const pending = test.ctx.screen.querySelector<HTMLElement>('[data-invite="m-new"]')!;
    expect(pending.textContent).toContain('teammate@example.com · invited Oct 19');
    expect(buttonNamed(pending, 'copy invite link')).toBeTruthy();
    expect(input.value).toBe('');
    expect(test.calls.toasts.map((toast) => [toast.message, toast.tone])).toContainEqual(['invite sent to teammate@example.com', 'done']);
    expect(test.ctx.screen.querySelector('[role="meter"]')?.getAttribute('aria-valuetext')).toBe('4 of 5');
  });

  it('says the link is ready when the email could not be sent', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    inviteRoute(fixture, () => undefined, {
      status: 201,
      data: { member: person({ id: 'm-new', userId: null, email: 'teammate@example.com', status: 'invited', acceptedAt: null }), inviteToken: 'tok', inviteUrl: 'https://testosaurus.dev/dashboard/?invite=tok', emailSent: false }
    });
    const test = await mount({ fixture });
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!.value = 'teammate@example.com';
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(test.calls.toasts.map((toast) => toast.message)).toContain('invite link ready for teammate@example.com');
    const pending = test.ctx.screen.querySelector<HTMLElement>('[data-invite="m-new"]')!;
    buttonNamed(pending, 'copy invite link').click();
    await settle();
    expect(written).toEqual(['https://testosaurus.dev/dashboard/?invite=tok']);
  });

  it('shows the server explanation in the form alert when the invite is blocked', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], { ...PRO, occupied: 5 });
    const message = 'Your plan includes 5 seats and stops at the limit. Remove a member or enable seat overage billing to add more members.';
    inviteRoute(fixture, () => undefined, { status: 402, data: { error: message, rateMicros: null, rate: '', included: 5, occupied: 5 } });
    const test = await mount({ fixture });
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!.value = 'teammate@example.com';
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(test.ctx.screen.querySelector('.form-alert')?.textContent).toBe(message);
    expect(test.ctx.screen.querySelector('[data-invite="m-new"]')).toBeNull();
  });

  it('maps other failures to sentences with no raw codes', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    inviteRoute(fixture, () => undefined, { status: 400, data: { error: 'valid email required' } });
    const test = await mount({ fixture });
    test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!.value = 'teammate@example.com';
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    const alert = test.ctx.screen.querySelector('.form-alert')?.textContent ?? '';
    expect(alert).toBe('Valid email required.');
    expect(alert).not.toMatch(/\[|body\./);
  });
});

describe('team page on Free', () => {
  it('replaces the invite form with the Free copy and a link to plans when no seat can be bought', async () => {
    const fixture = createFixture();
    members(fixture, [], FREE);
    const test = await mount({ fixture });
    expect(text(test)).toContain('Free includes one seat. Teammates come with Pro or the beta.');
    expect(test.ctx.screen.querySelector('#cxu-invite-email')).toBeNull();
    const plans = Array.from(test.ctx.screen.querySelectorAll<HTMLAnchorElement>('a')).find((node) => node.textContent === 'see plans')!;
    expect(plans.getAttribute('href')).toContain('section=billing');
    expect(plans.hasAttribute('data-cx-nav')).toBe(true);
    expect(plans.className).toContain('ui-btn-primary');
    const rows = Array.from(test.ctx.screen.querySelectorAll('table tbody tr'));
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('[data-col="email"]')?.textContent).toBe('dev@example.com');
    expect(test.ctx.screen.querySelector('[role="meter"]')).toBeNull();
  });

  it('keeps the invite form when Free can buy seats', async () => {
    const fixture = createFixture();
    members(fixture, [], { ...FREE, overageAllowed: true, rateMicros: 4_000_000 });
    const test = await mount({ fixture });
    expect(text(test)).not.toContain('Free includes one seat');
    expect(test.ctx.screen.querySelector('#cxu-invite-email')).not.toBeNull();
    expect(text(test)).toContain('Extra seats cost €4 a month each.');
  });
});

describe('team page for members and failures', () => {
  it('shows members who manages the workspace and a way to leave, and loads nothing', async () => {
    const test = await mount({ member: true });
    expect(Array.from(test.ctx.screen.querySelectorAll('h2')).map((node) => node.textContent)).toEqual(['Team', 'Leave workspace']);
    expect(text(test)).toContain('owner@example.com manages this workspace.');
    expect(text(test)).toContain('You lose access to every app in this workspace.');
    expect(test.fixture.requests.some((request) => request.url === '/api/members')).toBe(false);
    expect(test.ctx.screen.querySelector('#cxu-invite-email')).toBeNull();
  });

  it('leaves the workspace after a confirmation and returns to the dashboard', async () => {
    const assigned: string[] = [];
    const fixture = createFixture();
    const test = await mount({ member: true, fixture });
    const original = Object.getOwnPropertyDescriptor(window.location, 'assign');
    Object.defineProperty(window.location, 'assign', { value: (href: string) => { assigned.push(href); }, configurable: true, writable: true });
    try {
      buttonNamed(test.ctx.screen, 'leave workspace').click();
      const dialog = modal(test);
      expect(dialog.querySelector('h2')?.textContent).toBe('Leave this workspace?');
      expect(dialog.querySelector('.mdl-btn-danger')?.textContent).toBe('leave workspace');
      (dialog.querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
      await settle();
      expect(fixture.requests.filter((request) => request.url === '/api/members/leave').map((request) => request.method)).toEqual(['POST']);
      expect(assigned).toEqual(['/dashboard/']);
    } finally {
      if (original) Object.defineProperty(window.location, 'assign', original);
      else Reflect.deleteProperty(window.location, 'assign');
    }
  });

  it('names the workspace owner generically when the address is unknown', async () => {
    const fixture = createFixture();
    fixture.access = { ...fixture.access, workspaceRole: 'member', ownerEmail: null };
    const test = await mount({ fixture });
    expect(text(test)).toContain('The workspace owner manages this workspace.');
  });

  it('hands an expired session to the shell', async () => {
    const fixture = createFixture();
    fixture.route = ({ url }) => (url.pathname === '/api/members' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const test = await mount({ fixture });
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });

  it('shows a retry block when the team does not load', async () => {
    const fixture = createFixture();
    fixture.failPaths = ['/api/members'];
    const test = await mount({ fixture });
    expect(test.ctx.screen.querySelector('.load-error')).not.toBeNull();
    expect(test.ctx.screen.querySelector('#cxu-invite-email')).toBeNull();
  });
});

describe('late responses and recovery', () => {
  const EXPIRED = person({ id: 'm3', userId: null, email: 'old@example.com', status: 'expired', invitedAt: '2026-09-01T10:00:00Z', acceptedAt: null });

  it('shows the invite link in the toast when the clipboard is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } }, configurable: true });
    const fixture = createFixture();
    members(fixture, [BOB, SAM], PRO);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen.querySelector('[data-invite="m2"]')!, 'copy invite link').click();
    await settle();
    const toast = test.calls.toasts.find((entry) => entry.tone === 'error');
    expect(toast?.message).toBe('Copy this invite link and send it yourself: https://testosaurus.dev/dashboard/?invite=abc123');
  });

  it('shows an expired invite with re-invite and sends one request even on a double click', async () => {
    const fixture = createFixture();
    members(fixture, [BOB, EXPIRED], PRO);
    const sent: Array<Record<string, unknown>> = [];
    inviteRoute(fixture, (body) => sent.push(body));
    const test = await mount({ fixture });
    const row = test.ctx.screen.querySelector<HTMLElement>('[data-invite="m3"]')!;
    expect(row.textContent).toContain('old@example.com · invite expired');
    expect(row.textContent).not.toContain('copy invite link');
    const again = buttonNamed(row, 're-invite');
    again.click();
    again.click();
    await settle();
    expect(sent).toEqual([{ email: 'old@example.com' }]);
    expect(test.ctx.screen.querySelector('[data-invite="m-new"]')?.textContent).toContain('old@example.com · invited');
  });

  it('shows pending invites with a copy button on Free when seats cannot be bought', async () => {
    const fixture = createFixture();
    members(fixture, [SAM, EXPIRED], FREE);
    const test = await mount({ fixture });
    expect(buttonNamed(test.ctx.screen.querySelector('[data-invite="m2"]')!, 'copy invite link')).toBeTruthy();
    expect(buttonNamed(test.ctx.screen.querySelector('[data-invite="m3"]')!, 're-invite')).toBeTruthy();
  });

  it('puts focus on the members heading after a removal and on the field after an invite', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    inviteRoute(fixture, () => undefined);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen.querySelector('tr[data-key="m1"]')!, 'remove').click();
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(test.root.activeElement?.closest('#cxu-team-members')).not.toBeNull();
    const field = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!;
    field.value = 'new@example.com';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    expect(test.ctx.screen.querySelector('[data-invite="m-new"]')).not.toBeNull();
    expect(test.root.activeElement).toBe(test.ctx.screen.querySelector('#cxu-invite-email'));
  });

  it('does not retry or request again when the screen is gone and the reload then fails', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    const test = await mount({ fixture });
    buttonNamed(test.ctx.screen.querySelector('tr[data-key="m1"]')!, 'remove').click();
    fixture.hold.push('/api/members');
    (modal(test).querySelector('.mdl-btn-danger') as HTMLButtonElement).click();
    await settle();
    expect(fixture.held.length).toBe(1);
    fixture.held[0].answer(200, { ok: true });
    await settle();
    expect(fixture.held.length).toBe(2);
    await test.destroy();
    const before = fixture.requests.length;
    fixture.held[1].answer(500, { error: 'boom' });
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 450));
    await settle();
    expect(fixture.requests.length).toBe(before);
  });

  it('applies no response after the screen is destroyed mid-invite', async () => {
    const fixture = createFixture();
    members(fixture, [BOB], PRO);
    inviteRoute(fixture, () => undefined);
    const test = await mount({ fixture });
    fixture.hold.push('/api/members');
    const field = test.ctx.screen.querySelector<HTMLInputElement>('#cxu-invite-email')!;
    field.value = 'new@example.com';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    buttonNamed(test.ctx.screen, 'invite').click();
    await settle();
    await test.destroy();
    fixture.held[0].release();
    await settle();
    expect(test.calls.toasts.map((toast) => toast.message)).toEqual([]);
  });
});
