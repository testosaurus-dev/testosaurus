import { vi } from 'vitest';
import type { ConnectPendingLookup, ConnectProjectOption } from './connect-api';
import type { ConnectFlow, ConnectResultState } from './console-connect-flow';
import { bootConsole, createFixture } from './console-test-kit';
import type { BootOptions, Fixture, FixtureReply, Harness } from './console-test-kit';

export interface ResultCall {
  flow: ConnectFlow;
  state: ConnectResultState;
  signal: AbortSignal;
}

export type Answer = FixtureReply | ((body: Record<string, unknown>) => FixtureReply);

export interface ConnectRoutes {
  lookup: Answer;
  approve: Answer;
  deny: Answer;
}

export interface ConnectKit {
  harness: Harness;
  fixture: Fixture;
  results: ResultCall[];
  routes: ConnectRoutes;
  bodies(path: string): Array<Record<string, unknown>>;
}

export interface ConnectKitOptions {
  search?: string;
  lookup?: Answer;
  approve?: Answer;
  deny?: Answer;
  fixture?: Partial<Fixture>;
  existing?: Fixture;
  boot?: BootOptions;
  prepare?: () => void;
}

export const NOW = Date.parse('2026-10-20T12:00:00.000Z');

export function ok(data: unknown): FixtureReply {
  return { status: 200, data };
}

export function fail(status: number, data: unknown): FixtureReply {
  return { status, data };
}

export function pending(over: Partial<ConnectPendingLookup> = {}): ConnectPendingLookup {
  return {
    status: 'pending',
    code: 'BCDF-GHJK',
    client: 'claude-code',
    deviceName: 'dev-laptop',
    app: { name: 'my-app', framework: 'next-app', domains: ['localhost', 'app.example.com'] },
    createdAt: new Date(Date.now() - 2 * 60_000).toISOString(),
    expiresAt: new Date(Date.now() + 13 * 60_000).toISOString(),
    requester: { country: 'RO', city: 'Bucharest' },
    viewer: { country: 'RO', city: 'Bucharest' },
    plan: { label: 'Free', projectLimit: 1, projectCount: 0 },
    projects: [],
    canCreate: true,
    suggested: { create: 'my-app' },
    ...over
  };
}

export const SHOP: ConnectProjectOption = { id: 'p-shop', name: 'shop', domains: ['shop.example.com'], match: null };

export const APPROVED = { status: 'approved', requestId: 'r1', project: { id: 'p1', name: 'my-app', created: true }, domains: ['localhost', 'app.example.com'] };

function answer(route: Answer, body: Record<string, unknown>): FixtureReply {
  return typeof route === 'function' ? route(body) : route;
}

export async function bootConnect(options: ConnectKitOptions = {}): Promise<ConnectKit> {
  const fixture = options.existing ?? createFixture(options.fixture);
  const results: ResultCall[] = [];
  const routes: ConnectRoutes = {
    lookup: options.lookup ?? ok(pending()),
    approve: options.approve ?? ok(APPROVED),
    deny: options.deny ?? ok({ status: 'denied' })
  };
  fixture.route = ({ method, url, body }) => {
    if (method !== 'POST') return undefined;
    const record = (body ?? {}) as Record<string, unknown>;
    if (url.pathname === '/api/connect/lookup') return answer(routes.lookup, record);
    if (url.pathname === '/api/connect/approve') return answer(routes.approve, record);
    if (url.pathname === '/api/connect/deny') return answer(routes.deny, record);
    return undefined;
  };
  const harness = await bootConsole(options.search ?? '?ui=console&connect=BCDFGHJK&agent=claude-code', fixture, {
    ...options.boot,
    prepare: async () => {
      vi.doMock('./console-connect-result', () => ({
        renderConnectResult: (flow: ConnectFlow, state: ConnectResultState, signal: AbortSignal) => {
          results.push({ flow, state, signal });
        }
      }));
      options.prepare?.();
      await options.boot?.prepare?.();
    }
  });
  return {
    harness,
    fixture,
    results,
    routes,
    bodies: (path) => fixture.requests.filter((request) => request.url === path && request.method === 'POST').map((request) => (request.body ?? {}) as Record<string, unknown>)
  };
}

export function q<T extends HTMLElement = HTMLElement>(kit: ConnectKit, selector: string): T {
  const node = kit.harness.root.querySelector<T>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
}

export function qa<T extends HTMLElement = HTMLElement>(kit: ConnectKit, selector: string): T[] {
  return Array.from(kit.harness.root.querySelectorAll<T>(selector));
}

export function has(kit: ConnectKit, selector: string): boolean {
  return kit.harness.root.querySelector(selector) !== null;
}

export function typeInto(input: HTMLInputElement, value: string, inputType = 'insertText'): void {
  input.value = value;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType }));
}

export function setChecked(box: HTMLInputElement, checked: boolean): void {
  box.checked = checked;
  box.dispatchEvent(new Event('change', { bubbles: true }));
}

export function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

export function armEnter(): void {
  const now = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => now() + 5000);
}
