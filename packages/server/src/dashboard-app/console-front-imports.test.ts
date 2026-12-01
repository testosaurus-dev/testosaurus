// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

interface NodeFs {
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
}

interface NodePath {
  dirname(path: string): string;
  join(...parts: string[]): string;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const nodeFs = await vi.importActual<NodeFs>('node:fs');
const nodePath = await vi.importActual<NodePath>('node:path');
const nodeUrl = await vi.importActual<NodeUrl>('node:url');
const appDir = nodePath.dirname(nodeUrl.fileURLToPath(import.meta.url));
const ENTRY = 'main.ts';
const STATIC_IMPORT = /^(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s+)?'\.\/([\w-]+)';/gm;
const TEST_HELPER_NAME = /(?:test-kit|fixtures|test-data)\.ts$/;
const TEST_HELPER_SOURCE = /from 'vitest'/;

function source(name: string): string {
  return nodeFs.readFileSync(nodePath.join(appDir, name), 'utf8');
}

function appModules(): string[] {
  return nodeFs
    .readdirSync(appDir)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && name !== ENTRY && !TEST_HELPER_NAME.test(name) && !TEST_HELPER_SOURCE.test(source(name)))
    .sort();
}

function staticClosure(entry: string, known: ReadonlySet<string>): string[] {
  const order: string[] = [];
  const seen = new Set<string>([entry]);
  const visit = (name: string): void => {
    for (const match of source(name).matchAll(STATIC_IMPORT)) {
      const next = `${match[1]}.ts`;
      if (seen.has(next) || !known.has(next)) continue;
      seen.add(next);
      visit(next);
      order.push(next);
    }
  };
  visit(entry);
  return order;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.getElementById('root')?.remove();
});

describe('dashboard modules', () => {
  it('finds the entry closure and the modules outside it', () => {
    const modules = appModules();
    const closure = staticClosure(ENTRY, new Set(modules));
    expect(closure).toEqual(expect.arrayContaining(['state.ts', 'console-front.ts', 'console-front-error.ts', 'console-auth.ts', 'console-canvas.ts', 'lazy-seams.ts', 'load-chunk.ts']));
    expect(modules).not.toContain(ENTRY);
    expect(modules.filter((name) => TEST_HELPER_NAME.test(name))).toEqual([]);
  });

  it('keeps every lazy seam target and the dogfood module out of the static closure of main.ts', () => {
    const targets = [...source('lazy-seams.ts').matchAll(/import\('\.\/([\w-]+)'\)/g)].map((match) => `${match[1]}.ts`).sort();
    expect(targets).toEqual(['console-claim.ts', 'console-connect.ts', 'console-settings-ai.ts', 'console-settings-billing.ts', 'console-settings-data.ts', 'console-settings-install.ts', 'console-settings-integrations.ts', 'console-settings-security.ts', 'console-settings-team.ts', 'console-settings-widget.ts', 'console-setup.ts', 'console-shell.ts', 'replaySection.ts', 'views-beta.ts', 'views-coding-runs.ts', 'views-invite.ts', 'views-referrals.ts']);
    const closure = staticClosure(ENTRY, new Set(appModules()));
    expect(closure.filter((name) => targets.includes(name))).toEqual([]);
    expect(closure).not.toContain('console-report-problem.ts');
    expect(closure).not.toContain('console-screen-set.ts');
    expect(source(ENTRY)).not.toMatch(/^import\s[^;]*from\s+'\.\/(?:console-shell|console-connect|console-claim)'/m);
  });

  it('keeps every lazy seam target except the shell itself out of the static closure of the shell', () => {
    const targets = [...source('lazy-seams.ts').matchAll(/import\('\.\/([\w-]+)'\)/g)].map((match) => `${match[1]}.ts`).filter((name) => name !== 'console-shell.ts');
    const closure = staticClosure('console-shell.ts', new Set(appModules()));
    expect(closure.filter((name) => targets.includes(name))).toEqual([]);
  });

  it('do nothing when they are imported: no listeners, timers, animation frames, storage or requests', async () => {
    vi.resetModules();
    const host = document.createElement('div');
    host.id = 'root';
    document.body.append(host);
    const modules = appModules();
    const closure = staticClosure(ENTRY, new Set(modules));
    const rest = modules.filter((name) => !closure.includes(name));
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const spies = {
      'window.addEventListener': vi.spyOn(window, 'addEventListener'),
      'document.addEventListener': vi.spyOn(document, 'addEventListener'),
      setTimeout: vi.spyOn(globalThis, 'setTimeout'),
      setInterval: vi.spyOn(globalThis, 'setInterval'),
      requestAnimationFrame: vi.spyOn(globalThis, 'requestAnimationFrame'),
      'localStorage.getItem': vi.spyOn(localStorage, 'getItem'),
      'localStorage.setItem': vi.spyOn(localStorage, 'setItem'),
      'localStorage.removeItem': vi.spyOn(localStorage, 'removeItem'),
      'sessionStorage.getItem': vi.spyOn(sessionStorage, 'getItem'),
      'sessionStorage.setItem': vi.spyOn(sessionStorage, 'setItem'),
      'sessionStorage.removeItem': vi.spyOn(sessionStorage, 'removeItem'),
      fetch: fetchSpy
    };
    for (const name of [...closure, ...rest]) await import(`../dashboard-app/${name.slice(0, -3)}.ts`);
    const used = Object.entries(spies).filter(([, spy]) => spy.mock.calls.length > 0).map(([name]) => name);
    expect(used).toEqual([]);
    expect(host.shadowRoot?.childNodes.length ?? 0).toBe(0);
  });
});
