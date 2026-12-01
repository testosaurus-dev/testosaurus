import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const REGISTRY_KEY = Symbol.for('testosaurus.chunks');
const OWN_SRC = 'https://cdn.example.com/vendor/testosaurus.js?v=abc123def456';

interface ScriptStub {
  src: string;
  nonce: string;
}

async function loadModule(currentScript: ScriptStub | null) {
  vi.resetModules();
  Object.defineProperty(document, 'currentScript', { configurable: true, value: currentScript });
  const loader = await import('./chunk-loader');
  const registry = await import('./chunk-registry');
  Object.defineProperty(document, 'currentScript', { configurable: true, value: null });
  return { ...loader, ...registry };
}

function interceptScripts(): HTMLScriptElement[] {
  const scripts: HTMLScriptElement[] = [];
  vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
    scripts.push(node as unknown as HTMLScriptElement);
    return node;
  });
  return scripts;
}

describe('loadChunk', () => {
  beforeEach(() => {
    delete (globalThis as unknown as Record<symbol, unknown>)[REGISTRY_KEY];
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('loads the chunk from the folder of its own script with the version in the query', async () => {
    const scripts = interceptScripts();
    const { loadChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    void loadChunk('html2canvas', 'testosaurus-screenshot.js', '0123456789ab');
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe('https://cdn.example.com/vendor/testosaurus-screenshot.js?v=0123456789ab');
    expect(scripts[0].async).toBe(true);
  });

  it('copies the nonce of its own script so a nonce-based CSP admits the chunk', async () => {
    const scripts = interceptScripts();
    const { loadChunk } = await loadModule({ src: OWN_SRC, nonce: 'n0nce' });
    void loadChunk('html2canvas', 'testosaurus-screenshot.js', '0123456789ab');
    expect(scripts[0].nonce).toBe('n0nce');
  });

  it('falls back to the endpoint given to init when the script cannot tell where it came from', async () => {
    const scripts = interceptScripts();
    const { loadChunk, setChunkFallbackBase } = await loadModule(null);
    setChunkFallbackBase('https://feedback.example.org');
    void loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    expect(scripts[0].src).toBe('https://feedback.example.org/testosaurus-replay.js?v=0123456789ab');
  });

  it('keeps the hosted address for the default endpoint', async () => {
    const scripts = interceptScripts();
    const { loadChunk, setChunkFallbackBase } = await loadModule(null);
    setChunkFallbackBase('https://testosaurus.dev');
    void loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    expect(scripts[0].src).toBe('https://testosaurus.dev/testosaurus-replay.js?v=0123456789ab');
  });

  it('ignores a trailing slash on the endpoint', async () => {
    const scripts = interceptScripts();
    const { loadChunk, setChunkFallbackBase } = await loadModule(null);
    setChunkFallbackBase('https://feedback.example.org//');
    void loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    expect(scripts[0].src).toBe('https://feedback.example.org/testosaurus-replay.js?v=0123456789ab');
  });

  it('prefers the folder of its own script over the endpoint', async () => {
    const scripts = interceptScripts();
    const { loadChunk, setChunkFallbackBase } = await loadModule({ src: OWN_SRC, nonce: '' });
    setChunkFallbackBase('https://feedback.example.org');
    void loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    expect(scripts[0].src).toBe('https://cdn.example.com/vendor/testosaurus-replay.js?v=0123456789ab');
  });

  it('rejects without injecting a script when neither its own script nor an endpoint is known', async () => {
    const scripts = interceptScripts();
    const { loadChunk } = await loadModule(null);
    await expect(loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab')).rejects.toThrow('could not locate testosaurus-replay.js: call init first');
    expect(scripts).toHaveLength(0);
  });

  it('resolves with what the chunk registered once the script has loaded', async () => {
    const scripts = interceptScripts();
    const { loadChunk, registerChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    const pending = loadChunk<string>('rrweb', 'testosaurus-replay.js', '0123456789ab');
    registerChunk('rrweb', 'recorder');
    scripts[0].dispatchEvent(new Event('load'));
    expect(await pending).toBe('recorder');
  });

  it('removes the script element once it has settled', async () => {
    const scripts = interceptScripts();
    const { loadChunk, registerChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    const pending = loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    const remove = vi.spyOn(scripts[0], 'remove');
    registerChunk('rrweb', 'recorder');
    scripts[0].dispatchEvent(new Event('load'));
    await pending;
    expect(remove).toHaveBeenCalled();
  });

  it('shares one script between concurrent calls and does not load a chunk twice', async () => {
    const scripts = interceptScripts();
    const { loadChunk, registerChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    const first = loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    const second = loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    expect(scripts).toHaveLength(1);
    registerChunk('rrweb', 'recorder');
    scripts[0].dispatchEvent(new Event('load'));
    expect(await first).toBe('recorder');
    expect(await second).toBe('recorder');
    expect(await loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab')).toBe('recorder');
    expect(scripts).toHaveLength(1);
  });

  it('rejects when the script fails to load and tries again on the next call', async () => {
    const scripts = interceptScripts();
    const { loadChunk, registerChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    const failed = loadChunk('html2canvas', 'testosaurus-screenshot.js', '0123456789ab');
    scripts[0].dispatchEvent(new Event('error'));
    await expect(failed).rejects.toThrow('testosaurus-screenshot.js');
    const retried = loadChunk('html2canvas', 'testosaurus-screenshot.js', '0123456789ab');
    expect(scripts).toHaveLength(2);
    registerChunk('html2canvas', 'shooter');
    scripts[1].dispatchEvent(new Event('load'));
    expect(await retried).toBe('shooter');
  });

  it('rejects when the script loads but registers nothing', async () => {
    const scripts = interceptScripts();
    const { loadChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    const pending = loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    scripts[0].dispatchEvent(new Event('load'));
    await expect(pending).rejects.toThrow('did not register');
  });

  it('rejects when the script neither loads nor fails', async () => {
    vi.useFakeTimers();
    const scripts = interceptScripts();
    const { loadChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    const pending = loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    const assertion = expect(pending).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(scripts).toHaveLength(1);
  });

  it('rejects instead of throwing when the page forbids the script address', async () => {
    const scripts = interceptScripts();
    vi.stubGlobal('trustedTypes', {
      createPolicy: vi.fn(() => ({
        createHTML: (input: string) => input,
        createScriptURL: () => {
          throw new TypeError('Failed to execute createScriptURL');
        }
      }))
    });
    const { loadChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    await expect(loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab')).rejects.toThrow('createScriptURL');
    expect(scripts).toHaveLength(0);
  });

  it('passes the script address through the testosaurus trusted types policy', async () => {
    const scripts = interceptScripts();
    const createScriptURL = vi.fn((input: string) => input);
    const createPolicy = vi.fn(() => ({ createHTML: (input: string) => input, createScriptURL }));
    vi.stubGlobal('trustedTypes', { createPolicy });
    const { loadChunk } = await loadModule({ src: OWN_SRC, nonce: '' });
    void loadChunk('rrweb', 'testosaurus-replay.js', '0123456789ab');
    expect(createPolicy).toHaveBeenCalledWith('testosaurus', expect.objectContaining({ createScriptURL: expect.any(Function) }));
    expect(createScriptURL).toHaveBeenCalledWith('https://cdn.example.com/vendor/testosaurus-replay.js?v=0123456789ab');
    expect(scripts).toHaveLength(1);
  });
});
