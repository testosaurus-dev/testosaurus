import { expect, vi } from 'vitest';
import { bootConsole, createFixture, settle, text } from './console-test-kit';
import type { BootOptions, Fixture, FixtureReply, FixtureRequest, Harness } from './console-test-kit';

export type Answer = FixtureReply | ((request: FixtureRequest) => FixtureReply | undefined);

export function routes(table: Record<string, Answer>): NonNullable<Fixture['route']> {
  return (request) => {
    const answer = table[`${request.method} ${request.url.pathname}`];
    if (answer === undefined) return undefined;
    return typeof answer === 'function' ? answer(request) : answer;
  };
}

export function signedOutFixture(table: Record<string, Answer> = {}, overrides: Partial<Fixture> = {}): Fixture {
  return createFixture({ signedIn: false, route: routes(table), ...overrides });
}

export function bootAuth(search = '?ui=console', fixture: Fixture = signedOutFixture(), options: BootOptions = {}): Promise<Harness> {
  return bootConsole(search, fixture, options);
}

export function canvasOf(harness: Harness): HTMLElement {
  return harness.root.querySelector<HTMLElement>('.cxc-canvas')!;
}

export function heading(harness: Harness): string {
  return text(harness.root.querySelector('.cxc-paper h1'));
}

export function eyebrow(harness: Harness): string {
  return text(harness.root.querySelector('.cxc-paper .cxc-eyebrow'));
}

export function statusNote(harness: Harness): string {
  return text(harness.root.querySelector('.cxc-note[role="status"]'));
}

export function alertNote(harness: Harness): string {
  return text(harness.root.querySelector('.cxc-note[role="alert"]'));
}

export function formAlert(harness: Harness): string {
  return text(harness.root.querySelector('.form-alert'));
}

export function fieldError(harness: Harness, id: string): string {
  return text(harness.root.getElementById(`${id}-error`));
}

export function input(harness: Harness, id: string): HTMLInputElement {
  return harness.root.getElementById(id) as HTMLInputElement;
}

export function fill(harness: Harness, id: string, value: string): void {
  const node = input(harness, id);
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
}

export function submitButton(harness: Harness): HTMLButtonElement {
  return harness.root.getElementById('auth-submit') as HTMLButtonElement;
}

export async function submit(harness: Harness): Promise<void> {
  submitButton(harness).click();
  await settle();
}

export function switchLink(harness: Harness): HTMLAnchorElement {
  return harness.root.querySelector<HTMLAnchorElement>('.cxc-switch a')!;
}

export function focusedId(harness: Harness): string {
  const active = harness.root.activeElement;
  return active ? active.id || active.tagName.toLowerCase() : '';
}

export function visibleText(harness: Harness): string {
  return text(canvasOf(harness));
}

export function reply(status: number, data: unknown): FixtureReply {
  return { status, data };
}

export function mockRecovery(calls: { states: unknown[]; signals: AbortSignal[]; markers: unknown[]; flows: unknown[] }, entry: unknown = null): void {
  vi.doMock('./console-auth-recovery', () => ({
    takeRecoveryEntry: (marker: unknown) => {
      calls.markers.push(marker);
      return entry;
    },
    renderRecovery: (flow: unknown, state: unknown, signal: AbortSignal) => {
      calls.flows.push(flow);
      calls.states.push(state);
      calls.signals.push(signal);
    }
  }));
}

export interface InboxCalls {
  states: unknown[];
  signals: AbortSignal[];
  flows?: unknown[];
}

export function mockInbox(calls: InboxCalls): void {
  vi.doMock('./console-auth-inbox', () => ({
    renderInbox: (flow: unknown, state: unknown, signal: AbortSignal) => {
      calls.flows?.push(flow);
      calls.states.push(state);
      calls.signals.push(signal);
    }
  }));
}

export function unmockAuth(): void {
  vi.doUnmock('./console-auth-recovery');
  vi.doUnmock('./console-auth-inbox');
  vi.doUnmock('./console-beta-lines');
  vi.doUnmock('./console-canvas');
  vi.doUnmock('../plans');
}

export function expectFailurePage(harness: Harness): void {
  const page = harness.root.querySelector<HTMLElement>('[data-front-failure]');
  expect(page).not.toBeNull();
  expect(page!.querySelectorAll('h1')).toHaveLength(1);
  expect(page!.querySelector('[role="alert"]')?.textContent).toContain('support@localhost');
  expect(harness.root.getElementById('front-retry')).not.toBeNull();
  expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
  expect(harness.root.getElementById('auth-screen')).toBeNull();
  expect(harness.root.getElementById('claim-logout')).toBeNull();
}
