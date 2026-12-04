// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootConsole, createFixture, settle, shutdown, text } from './console-test-kit';
import type { Fixture, Harness } from './console-test-kit';

const KEY = 'pk_test-dashboard-widget';

const OWNER_ACCESS = { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'owner', ownerEmail: null };
const OPERATOR_ACCESS = { ...OWNER_ACCESS, operator: true, referralsEnabled: true };

function withWidget(access: Record<string, unknown>): Fixture {
  return createFixture({ access: { ...access, feedbackWidget: { apiKey: KEY } } });
}

interface FakeSdk {
  init: ReturnType<typeof vi.fn>;
  open: ReturnType<typeof vi.fn>;
}

function installFakeSdk(open: () => boolean = () => true): FakeSdk {
  const sdk: FakeSdk = {
    init: vi.fn(async () => {
      const host = document.createElement('testosaurus-widget');
      host.id = 'testosaurus-root';
      document.body.append(host);
    }),
    open: vi.fn(open)
  };
  (window as unknown as { Testosaurus: unknown }).Testosaurus = sdk;
  return sdk;
}

let reload: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
});

afterEach(async () => {
  await shutdown();
  delete (window as unknown as { Testosaurus?: unknown }).Testosaurus;
  document.getElementById('testosaurus-root')?.remove();
  document.getElementById('testosaurus-sdk')?.remove();
  reload.mockRestore();
  vi.useRealTimers();
});

function byId<T extends HTMLElement = HTMLElement>(harness: Harness, id: string): T {
  return harness.root.getElementById(id) as T;
}

function accountLabels(harness: Harness): string[] {
  byId(harness, 'account-trigger').click();
  return Array.from(byId(harness, 'account-menu').querySelectorAll('a, button')).filter((node) => !node.closest('.ui-segmented')).map((node) => text(node));
}

function openPalette(harness: Harness): HTMLInputElement {
  byId(harness, 'global-search').click();
  return byId<HTMLInputElement>(harness, 'search-palette-input');
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function paletteOptions(harness: Harness): string[] {
  return Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).map((node) => text(node));
}

function noSdkTraces(): void {
  expect(document.getElementById('testosaurus-sdk')).toBeNull();
  expect(document.getElementById('testosaurus-root')).toBeNull();
  expect((window as unknown as { Testosaurus?: unknown }).Testosaurus).toBeUndefined();
}

describe('console shell: report a problem', () => {
  it('lists the entry after docs in the owner account menu', async () => {
    installFakeSdk();
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    expect(accountLabels(harness)).toEqual(['account & security', 'keyboard shortcuts?', 'docs ↗ (opens in a new tab)', 'report a problem', 'log out']);
  });

  it('lists the entry before the operator entries', async () => {
    installFakeSdk();
    const harness = await bootConsole('?ui=console', withWidget(OPERATOR_ACCESS));
    expect(accountLabels(harness)).toEqual([
      'account & security',
      'keyboard shortcuts?',
      'docs ↗ (opens in a new tab)',
      'report a problem',
      'operator: beta invitations',
      'operator: offers',
      'invite friends',
      'log out'
    ]);
  });

  for (const [name, fixture] of [
    ['the default fixture', (): Fixture => createFixture()],
    ['the operator fixture', (): Fixture => createFixture({ access: OPERATOR_ACCESS })]
  ] as const) {
    it(`shows nothing and loads nothing without the field (${name})`, async () => {
      const harness = await bootConsole('?ui=console', fixture());
      noSdkTraces();
      expect(accountLabels(harness)).not.toContain('report a problem');
      noSdkTraces();
      byId(harness, 'account-trigger').click();
      const input = openPalette(harness);
      type(input, 'report');
      await settle(2);
      expect(paletteOptions(harness).some((label) => label.includes('report a problem'))).toBe(false);
      noSdkTraces();
    });
  }

  it('lists the palette action only with the field, and running it opens the widget', async () => {
    const sdk = installFakeSdk();
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    const input = openPalette(harness);
    type(input, 'report');
    await settle(2);
    const option = Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes('report a problem'));
    expect(option).toBeTruthy();
    (option as HTMLElement).click();
    await settle();
    expect(harness.root.getElementById('search-palette')).toBeNull();
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.open).toHaveBeenCalledTimes(1);
  });

  it('opens the widget from the account menu without adding a script', async () => {
    const sdk = installFakeSdk();
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-report-problem').click();
    await settle();
    expect(byId(harness, 'account-menu').hidden).toBe(true);
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledWith({ apiKey: KEY, endpoint: window.location.origin, showWelcome: false, reporterEmail: 'dev@example.com' });
    expect(sdk.open).toHaveBeenCalledTimes(1);
    expect(document.getElementById('testosaurus-sdk')).toBeNull();
  });

  it('shows an error toast when the widget does not open', async () => {
    installFakeSdk(() => false);
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-report-problem').click();
    await settle();
    expect(text(harness.root.querySelector('#cx-toasts .cx-toast-text'))).toBe('could not open the report form, try again');
  });

  it('hides the host and reloads once when logging out after an open', async () => {
    installFakeSdk();
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-report-problem').click();
    await settle();
    expect(reload).not.toHaveBeenCalled();
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-logout').click();
    await settle();
    expect(document.getElementById('testosaurus-root')?.style.display).toBe('none');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when logging out without having opened the widget', async () => {
    installFakeSdk();
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-logout').click();
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('hides the host and reloads once when joining a workspace after an open', async () => {
    const fixture = createFixture({
      access: { ...OPERATOR_ACCESS, feedbackWidget: { apiKey: KEY } },
      responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } }
    });
    installFakeSdk();
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-report-problem').click();
    await settle();
    expect(reload).not.toHaveBeenCalled();
    fixture.access = { ...OWNER_ACCESS, workspaceRole: 'member', ownerEmail: 'owner@example.com', feedbackWidget: null };
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Join the workspace')!.click();
    await settle();
    expect(document.getElementById('testosaurus-root')?.style.display).toBe('none');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(accountLabels(harness)).not.toContain('report a problem');
  });

  it('does not reload when joining a workspace without having opened the widget', async () => {
    const fixture = createFixture({
      access: { ...OPERATOR_ACCESS, feedbackWidget: { apiKey: KEY } },
      responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } }
    });
    installFakeSdk();
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    fixture.access = { ...OWNER_ACCESS, workspaceRole: 'member', ownerEmail: 'owner@example.com', feedbackWidget: null };
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Join the workspace')!.click();
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads exactly once when joining a workspace after an open even if the access stays unchanged', async () => {
    const fixture = createFixture({
      access: { ...OPERATOR_ACCESS, feedbackWidget: { apiKey: KEY } },
      responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } }
    });
    installFakeSdk();
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-report-problem').click();
    await settle();
    expect(reload).not.toHaveBeenCalled();
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Join the workspace')!.click();
    await settle();
    expect(document.getElementById('testosaurus-root')?.style.display).toBe('none');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when joining a workspace with unchanged access and no prior open', async () => {
    const fixture = createFixture({
      access: { ...OPERATOR_ACCESS, feedbackWidget: { apiKey: KEY } },
      responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } }
    });
    installFakeSdk();
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Join the workspace')!.click();
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('moves focus back to the account button when the widget does not open', async () => {
    installFakeSdk(() => false);
    const harness = await bootConsole('?ui=console', withWidget(OWNER_ACCESS));
    const trigger = byId(harness, 'account-trigger');
    trigger.click();
    byId(harness, 'account-report-problem').focus();
    byId(harness, 'account-report-problem').click();
    await settle();
    expect(harness.root.activeElement).toBe(trigger);
  });
});
