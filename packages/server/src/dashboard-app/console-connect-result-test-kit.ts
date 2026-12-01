import { vi } from 'vitest';
import type { Mock } from 'vitest';
import type { ConnectClient } from './connect-state';
import type { Canvas } from './console-canvas';
import type { ConnectApp, ConnectFlow, ConnectResultState } from './console-connect-flow';
import { createFixture, installFetch, PROJECT } from './console-test-kit';
import type { Fixture, FixtureReply, FixtureRequest } from './console-test-kit';

export const REQUEST_ID = 'req-1';
export const NOW = '2026-10-20T12:00:00.000Z';
export const APP: ConnectApp = { id: 'p1', name: 'Pocket Recipes' };

export interface Rig {
  flow: ConnectFlow;
  canvas: Canvas;
  fixture: Fixture;
  shown: ConnectResultState[];
  restart: Mock<() => void>;
  fail: Mock<(error: unknown) => void>;
  enterCode: Mock<() => void>;
  titles: string[];
  render(state: ConnectResultState): void;
  stop(): void;
  heading(): HTMLElement | null;
  paper(): string;
  inkLines(): string[];
  button(label: string): HTMLButtonElement;
  buttons(): string[];
  requestsTo(fragment: string): number;
  root: ShadowRoot;
}

export interface RigOptions {
  route?: (request: FixtureRequest) => FixtureReply | undefined;
  follow?: boolean;
}

export function approvedState(overrides: Partial<Extract<ConnectResultState, { kind: 'approved' }>> = {}): ConnectResultState {
  return { kind: 'approved', requestId: REQUEST_ID, code: 'TVMTXRQH', client: 'claude-code' as ConnectClient, project: APP, approvedAt: NOW, expiresAt: null, domains: ['localhost'], approvedHere: true, ...overrides };
}

export function connectedState(overrides: Partial<Extract<ConnectResultState, { kind: 'connected' }>> = {}): ConnectResultState {
  return { kind: 'connected', requestId: REQUEST_ID, client: 'claude-code' as ConnectClient, project: APP, connectedAt: NOW, domains: ['localhost'], ...overrides };
}

export function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

export async function createRig(options: RigOptions = {}): Promise<Rig> {
  if (!document.getElementById('root')) document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  const { shadow } = await import('./state');
  const { buildCanvas } = await import('./console-canvas');
  const { renderConnectResult } = await import('./console-connect-result');
  const fixture = createFixture({ route: options.route });
  installFetch(fixture);
  shadow.replaceChildren();
  const canvas = buildCanvas({ ink: 'live', art: 'keymaster', terminalTitle: '~/your-app — claude' });
  shadow.append(canvas.element);
  let controller = new AbortController();
  const shown: ConnectResultState[] = [];
  const titles: string[] = [];
  const restart = vi.fn<() => void>();
  const fail = vi.fn<(error: unknown) => void>();
  const enterCode = vi.fn<() => void>();
  const host = {
    signal: controller.signal,
    isLive: () => true,
    fail: vi.fn(),
    restart,
    session: { id: 'u1', email: 'you@example.com' },
    access: null
  };
  const flow: ConnectFlow = {
    host,
    canvas,
    setTitle: (leaf) => void titles.push(leaf),
    showResult: (state) => {
      shown.push(state);
      if (options.follow) rig.render(state);
    },
    enterCode,
    isLive(this: ConnectFlow) {
      return this.host.isLive();
    },
    fail
  };
  const rig: Rig = {
    flow,
    canvas,
    fixture,
    shown,
    restart,
    fail,
    enterCode,
    titles,
    root: shadow,
    render(state) {
      controller.abort();
      controller = new AbortController();
      renderConnectResult(flow, state, controller.signal);
    },
    stop() {
      controller.abort();
    },
    heading: () => canvas.paper.querySelector<HTMLElement>('h1'),
    paper: () => canvas.paper.textContent ?? '',
    inkLines: () => Array.from(canvas.terminal!.element.querySelectorAll<HTMLElement>('.cxc-line')).map((node) => Array.from(node.children).map((child) => child.textContent).join(' ').trim()),
    button: (label) => {
      const found = Array.from(canvas.paper.querySelectorAll<HTMLButtonElement>('button')).find((node) => node.querySelector('.ui-btn-label')?.textContent === label);
      if (!found) throw new Error(`no button ${label}`);
      return found;
    },
    buttons: () => Array.from(canvas.paper.querySelectorAll<HTMLButtonElement>('button')).map((node) => node.querySelector('.ui-btn-label')?.textContent ?? ''),
    requestsTo: (fragment) => fixture.requests.filter((request) => request.url.includes(fragment)).length
  };
  return rig;
}

export function appFixtureProject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...PROJECT, id: APP.id, name: APP.name, ...overrides };
}
