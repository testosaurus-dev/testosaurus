// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./styles', () => ({ adoptBaseStyles: async () => undefined }));

function visit(url: string): void {
  (window as unknown as { happyDOM: { setURL: (target: string) => void } }).happyDOM.setURL(url);
}

async function connectLineOfTerminalScript(): Promise<string> {
  vi.resetModules();
  document.querySelector('#root')?.replaceWith(Object.assign(document.createElement('div'), { id: 'root' }));
  const { AUTH_TERMINAL_SCRIPT } = await import('./console-canvas');
  return `${AUTH_TERMINAL_SCRIPT[1].glyph} ${AUTH_TERMINAL_SCRIPT[1].text}`;
}

beforeAll(() => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
});

beforeEach(() => {
  vi.resetModules();
  document.querySelector('#root')?.replaceWith(Object.assign(document.createElement('div'), { id: 'root' }));
});

describe('the production dashboard', () => {
  beforeEach(() => {
    visit('https://testosaurus.dev/dashboard/');
  });

  it('writes the support address of the host', async () => {
    const { supportAddress } = await import('./site-address');
    expect(supportAddress()).toBe('support@testosaurus.dev');
  });

  it('writes the connect line with the page origin', async () => {
    const { connectOneLiner } = await import('./settings-connect-agent');
    expect(connectOneLiner(window.location.origin)).toBe('Add Testosaurus to this app by following https://testosaurus.dev/docs/connect.md (read it with curl -fsSL).');
  });

  it('shows the host in the second line of the terminal script', async () => {
    expect(await connectLineOfTerminalScript()).toBe('● opening testosaurus.dev/connect in your browser');
  });
});

describe('a self-hosted dashboard', () => {
  beforeEach(() => {
    visit('https://feedback.example.org/dashboard/');
  });

  it('writes the support address of its own host without a port', async () => {
    visit('https://feedback.example.org:8443/dashboard/');
    const { supportAddress } = await import('./site-address');
    expect(supportAddress()).toBe('support@feedback.example.org');
  });

  it('writes the connect line with its own origin', async () => {
    const { connectOneLiner } = await import('./settings-connect-agent');
    expect(connectOneLiner(window.location.origin)).toBe('Add Testosaurus to this app by following https://feedback.example.org/docs/connect.md (read it with curl -fsSL).');
  });

  it('shows its own host in the second line of the terminal script', async () => {
    expect(await connectLineOfTerminalScript()).toBe('● opening feedback.example.org/connect in your browser');
  });
});
