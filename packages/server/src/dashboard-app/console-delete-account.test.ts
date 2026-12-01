// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { Fixture, FixtureReply } from './console-test-kit';

type Module = typeof import('./console-delete-account');
type State = typeof import('./state');

let module: Module;
let state: State;
let host: ShadowRoot;
let fixture: Fixture;
let opener: HTMLButtonElement;
let authErrors: number;
let navigated: { href: string };

const FREE: import('./account-api').AccountDeletionBilling = { subscription: false, renewsAt: null, balanceMicros: 0 };

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  module = await import('./console-delete-account');
  state = await import('./state');
  host = state.shadow;
});

beforeEach(() => {
  fixture = createFixture();
  installFetch(fixture);
  authErrors = 0;
  navigated = { href: '', origin: window.location.origin, hostname: window.location.hostname } as { href: string };
  vi.stubGlobal('location', navigated);
  host.replaceChildren();
  opener = document.createElement('button');
  opener.textContent = 'delete account';
  host.append(opener);
  opener.focus();
});

afterEach(() => {
  vi.unstubAllGlobals();
  host.replaceChildren();
});

function preview(billing: Partial<typeof FREE> = {}, blocker: { code: string; error: string } | null = null): void {
  fixture.responses['/api/account/deletion'] = { blocker, billing: { ...FREE, ...billing } };
}

async function open(): Promise<HTMLElement> {
  module.openDeleteAccountModal({ opener, onAuthError: () => { authErrors += 1; } });
  await settle();
  return host.querySelector<HTMLElement>('.mdl-overlay')!;
}

function typeInto(root: ParentNode, selector: string, value: string): HTMLInputElement {
  const input = root.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return input;
}

function confirmOf(dialog: HTMLElement): HTMLButtonElement {
  return dialog.querySelector<HTMLButtonElement>('.mdl-btn-danger')!;
}

function deletions(): Array<{ body: unknown }> {
  return fixture.requests.filter((request) => request.method === 'POST' && request.url === '/api/account/delete');
}

function reply(status: number, data: unknown): void {
  fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/account/delete' ? ({ status, data } satisfies FixtureReply) : undefined);
}

describe('the delete account modal', () => {
  it('is a danger form modal with the ink Testo tile, the password field first and the named confirm', async () => {
    preview();
    const dialog = await open();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.querySelector('.mdl-eyebrow')!.textContent).toBe('delete account');
    expect(dialog.querySelector('.mdl-title')!.textContent).toBe('Delete your account?');
    expect(dialog.querySelector('.mdl')!.classList.contains('mdl-form')).toBe(true);
    expect(dialog.querySelector('.mdl')!.classList.contains('cxu-del')).toBe(true);
    const tile = dialog.querySelector('.mdl-art .cxu-del-tile')!;
    const image = tile.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/assets/testo/testo-error.png');
    expect(image.getAttribute('alt')).toBe('');
    expect(image.getAttribute('style')).toMatch(/width:\d/);
    expect(tile.querySelector('.cxu-del-pose')!.getAttribute('style')).toMatch(/aspect-ratio:/);
    expect(dialog.textContent).toContain('This permanently deletes your account, apps, reports and keys. Payment records are kept because accounting law requires them.');
    expect(confirmOf(dialog).textContent).toBe('delete my account');
    expect(dialog.querySelector('#cxu-del-password')!.getAttribute('type')).toBe('password');
    expect(dialog.querySelector('label[for="cxu-del-password"]')!.textContent).toBe('your password');
    expect(host.activeElement?.id).toBe('cxu-del-password');
    expect(dialog.querySelector('.mdl-field-label')!.textContent).toBe('type delete everything to confirm');
  });

  it('keeps the confirm blocked until the phrase matches and sends nothing while blocked', async () => {
    preview();
    const dialog = await open();
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    confirmOf(dialog).click();
    await settle();
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
    expect(dialog.querySelector('.mdl-reason')!.textContent).toBe('type the phrase to confirm');
    expect(deletions()).toHaveLength(0);
    typeInto(dialog, '.mdl-input', 'delete everythin');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
    typeInto(dialog, '.mdl-input', 'delete everything');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBeNull();
    expect(dialog.querySelector('.mdl-reason')!.textContent).toBe('');
  });

  it('deletes, sends the exact body and goes to the deleted page', async () => {
    preview();
    reply(200, { ok: true });
    const dialog = await open();
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    typeInto(dialog, '.mdl-input', 'delete everything');
    confirmOf(dialog).click();
    await settle();
    expect(deletions()).toHaveLength(1);
    expect(deletions()[0].body).toEqual({ password: 'secret-pass-1', phrase: 'delete everything', forfeitBalance: false });
    expect(navigated.href).toBe('/deleted');
  });

  it('submits from the password field with Enter once the phrase is typed', async () => {
    preview();
    reply(200, { ok: true });
    const dialog = await open();
    typeInto(dialog, '.mdl-input', 'delete everything');
    const password = typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    password.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    expect(deletions()).toHaveLength(1);
  });

  it('asks for the password before sending anything', async () => {
    preview();
    const dialog = await open();
    typeInto(dialog, '.mdl-input', 'delete everything');
    confirmOf(dialog).click();
    await settle();
    expect(dialog.querySelector('.mdl-error')!.textContent).toBe('Enter your password to confirm.');
    expect(host.activeElement?.id).toBe('cxu-del-password');
    expect(deletions()).toHaveLength(0);
    expect(navigated.href).toBe('');
  });

  it('shows a refused deletion in the modal and stays', async () => {
    preview();
    reply(400, { error: 'wrong password' });
    const dialog = await open();
    typeInto(dialog, '#cxu-del-password', 'nope');
    typeInto(dialog, '.mdl-input', 'delete everything');
    confirmOf(dialog).click();
    await settle();
    expect(dialog.querySelector('.mdl-error')!.textContent).toBe('That password is incorrect.');
    expect(host.querySelector('.mdl-overlay')).toBe(dialog);
    expect(navigated.href).toBe('');
  });

  it('turns an unknown server message into a sentence', async () => {
    preview();
    reply(409, { error: 'app "Shop" cannot be deleted yet: a run is active. retry in a few minutes', code: 'project_blocked' });
    const dialog = await open();
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    typeInto(dialog, '.mdl-input', 'delete everything');
    confirmOf(dialog).click();
    await settle();
    expect(dialog.querySelector('.mdl-error')!.textContent).toBe('App "Shop" cannot be deleted yet: a run is active. retry in a few minutes.');
  });

  it('lists the billing facts and makes a prepaid balance a required checkbox', async () => {
    preview({ subscription: true, renewsAt: '2026-11-20T00:00:00.000Z', balanceMicros: 12_500_000 });
    reply(200, { ok: true });
    const dialog = await open();
    const notes = Array.from(dialog.querySelectorAll('.cxu-del-note')).map((node) => node.textContent);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/^Your subscription is cancelled immediately\. The current period runs until .*2026.*, and there is no refund for it\.$/);
    expect(notes[1]).toBe('Your remaining €12.50 prepaid credit is forfeited. To ask for a refund instead, email support@localhost before deleting your account.');
    const box = dialog.querySelector<HTMLInputElement>('#cxu-del-forfeit')!;
    expect(dialog.querySelector('label[for="cxu-del-forfeit"]')!.textContent).toBe('I understand that my €12.50 prepaid credit is forfeited and will not be refunded.');
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    typeInto(dialog, '.mdl-input', 'delete everything');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
    expect(dialog.querySelector('.mdl-reason')!.textContent).toBe('tick the box to confirm');
    confirmOf(dialog).click();
    await settle();
    expect(deletions()).toHaveLength(0);
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBeNull();
    confirmOf(dialog).click();
    await settle();
    expect(deletions()[0].body).toEqual({ password: 'secret-pass-1', phrase: 'delete everything', forfeitBalance: true });
    expect(navigated.href).toBe('/deleted');
  });

  it('keeps the confirm blocked while the typed phrase is cleared again, even with the box ticked', async () => {
    preview({ balanceMicros: 3_000_000 });
    const dialog = await open();
    const box = dialog.querySelector<HTMLInputElement>('#cxu-del-forfeit')!;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(dialog.querySelector('.mdl-reason')!.textContent).toBe('type the phrase to confirm');
    typeInto(dialog, '.mdl-input', 'delete everything');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBeNull();
    typeInto(dialog, '.mdl-input', '');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
  });

  it('shows a blocker as an alert and keeps the confirm blocked after the phrase is typed', async () => {
    preview({}, { code: 'payment_in_flight', error: 'A payment is still being processed. Try again in a few minutes.' });
    const dialog = await open();
    const alert = dialog.querySelector('.cxu-del-blocker')!;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toBe('A payment is still being processed. Try again in a few minutes.');
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    typeInto(dialog, '.mdl-input', 'delete everything');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
    expect(dialog.querySelector('.mdl-reason')!.textContent).toBe("you can't delete this account yet");
    confirmOf(dialog).click();
    await settle();
    expect(deletions()).toHaveLength(0);
  });

  it('adds the forfeit checkbox when the server answers purchased_balance and sends it on the retry', async () => {
    preview();
    reply(409, { error: 'Your account still has €4.00 of purchased credit. To delete it anyway, confirm that you forfeit this credit.', code: 'purchased_balance' });
    const dialog = await open();
    expect(dialog.querySelector('#cxu-del-forfeit')).toBeNull();
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    typeInto(dialog, '.mdl-input', 'delete everything');
    confirmOf(dialog).click();
    await settle();
    expect(dialog.querySelector('.mdl-error')!.textContent).toContain('purchased credit');
    const box = dialog.querySelector<HTMLInputElement>('#cxu-del-forfeit')!;
    expect(dialog.querySelector('label[for="cxu-del-forfeit"]')!.textContent).toBe('I understand that my remaining prepaid credit is forfeited and will not be refunded.');
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
    reply(200, { ok: true });
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    confirmOf(dialog).click();
    await settle();
    expect(deletions()).toHaveLength(2);
    expect(deletions()[1].body).toMatchObject({ forfeitBalance: true });
    expect(navigated.href).toBe('/deleted');
  });

  it('hands a lost session to the shell', async () => {
    preview();
    reply(401, { error: 'unauthorized' });
    const dialog = await open();
    typeInto(dialog, '#cxu-del-password', 'secret-pass-1');
    typeInto(dialog, '.mdl-input', 'delete everything');
    confirmOf(dialog).click();
    await settle();
    expect(authErrors).toBe(1);
    expect(navigated.href).toBe('');
  });

  it('returns focus to the opener on Escape and on cancel', async () => {
    preview();
    const dialog = await open();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(host.querySelector('.mdl-overlay')).toBeNull();
    expect(host.activeElement).toBe(opener);
    const again = await open();
    again.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
    expect(host.querySelector('.mdl-overlay')).toBeNull();
    expect(host.activeElement).toBe(opener);
  });

  it('still opens when the billing preview cannot be loaded', async () => {
    fixture.failPaths.push('/api/account/deletion');
    const dialog = await open();
    expect(dialog.querySelector('.cxu-del-note')).toBeNull();
    expect(confirmOf(dialog).getAttribute('aria-disabled')).toBe('true');
  });
});
