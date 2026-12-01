import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmitPayload } from '@testosaurus/shared';
import { loadHtml2canvas, loadRecord } from './vendor';
import { captureScreenshot } from './screenshot';
import { clearReplay, getReplayBlob, startReplay, stopReplay } from './replay';
import { submitFlow } from './submit-flow';
import type { Transport } from './transport';

vi.mock('./vendor', () => ({
  loadHtml2canvas: vi.fn(),
  loadRecord: vi.fn()
}));

const loadScreenshotLibrary = vi.mocked(loadHtml2canvas);
const loadReplayLibrary = vi.mocked(loadRecord);

function fakeCanvas(): HTMLCanvasElement {
  return { width: 10, height: 10, toDataURL: vi.fn(() => 'data:image/png;base64,abc') } as unknown as HTMLCanvasElement;
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void } {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function capturingTransport(): Transport & { payloads: SubmitPayload[] } {
  const payloads: SubmitPayload[] = [];
  return {
    payloads,
    submit: vi.fn(async (payload: SubmitPayload) => {
      payloads.push(payload);
      return { id: 'r1', ok: true as const };
    }),
    requestGrant: vi.fn(),
    uploadScreenshot: vi.fn().mockResolvedValue('shots/demo/a.png'),
    uploadReplay: vi.fn().mockResolvedValue('replays/demo/a.json'),
    getConfig: vi.fn()
  };
}

describe('screenshot library', () => {
  beforeEach(() => {
    loadScreenshotLibrary.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('is loaded for each capture and not before', async () => {
    expect(loadScreenshotLibrary).not.toHaveBeenCalled();
    const render = vi.fn().mockResolvedValue(fakeCanvas());
    loadScreenshotLibrary.mockResolvedValue(render as never);
    expect(await captureScreenshot()).toBe('data:image/png;base64,abc');
    expect(loadScreenshotLibrary).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('reports capture_failed and returns nothing when the library cannot be loaded', async () => {
    loadScreenshotLibrary.mockRejectedValue(new Error('could not load testosaurus-screenshot.js'));
    const onFailure = vi.fn();
    expect(await captureScreenshot(onFailure)).toBeNull();
    expect(onFailure).toHaveBeenCalledWith('capture_failed');
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('the report is sent without it'), expect.any(Error));
  });
});

describe('replay library', () => {
  beforeEach(() => {
    localStorage.clear();
    loadReplayLibrary.mockReset();
    clearReplay();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    stopReplay();
    vi.restoreAllMocks();
  });

  it('is not loaded without consent', async () => {
    await startReplay();
    await startReplay(false);
    expect(loadReplayLibrary).not.toHaveBeenCalled();
  });

  it('is loaded once and records once however often replay is started meanwhile', async () => {
    const library = deferred<never>();
    const record = vi.fn(() => vi.fn());
    loadReplayLibrary.mockReturnValue(library.promise);
    const first = startReplay(true);
    const second = startReplay(true);
    library.resolve(record as never);
    await Promise.all([first, second]);
    await startReplay(true);
    expect(loadReplayLibrary).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('never starts recording when replay is stopped while the library is still loading', async () => {
    const library = deferred<never>();
    const record = vi.fn(() => vi.fn());
    loadReplayLibrary.mockReturnValue(library.promise);
    const starting = startReplay(true);
    stopReplay();
    library.resolve(record as never);
    await starting;
    expect(record).not.toHaveBeenCalled();
  });

  it('starts the newest request when replay was stopped and started again while loading', async () => {
    const library = deferred<never>();
    const record = vi.fn(() => vi.fn());
    loadReplayLibrary.mockReturnValue(library.promise);
    const first = startReplay(true);
    stopReplay();
    const second = startReplay(true);
    library.resolve(record as never);
    await Promise.all([first, second]);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('records nothing, warns and tries again next time when the library cannot be loaded', async () => {
    loadReplayLibrary.mockRejectedValueOnce(new Error('could not load testosaurus-replay.js'));
    await expect(startReplay(true)).resolves.toBeUndefined();
    expect(getReplayBlob()).toBeNull();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('recording is off'), expect.any(Error));
    const record = vi.fn(() => vi.fn());
    loadReplayLibrary.mockResolvedValue(record as never);
    await startReplay(true);
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe('replay recorder start', () => {
  beforeEach(() => {
    localStorage.clear();
    loadReplayLibrary.mockReset();
    clearReplay();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    stopReplay();
    vi.restoreAllMocks();
  });

  it('warns instead of rejecting when the recorder throws on start', async () => {
    const record = vi.fn(() => {
      throw new Error('no MutationObserver');
    });
    loadReplayLibrary.mockResolvedValue(record as never);
    await expect(startReplay(true)).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('could not start'), expect.any(Error));
    expect(getReplayBlob()).toBeNull();
  });
});

describe('a report while the libraries are unavailable', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    localStorage.setItem('testosaurus:screenshot-consent', 'true');
    localStorage.setItem('testosaurus:replay-consent', 'true');
    loadScreenshotLibrary.mockReset().mockRejectedValue(new Error('could not load testosaurus-screenshot.js'));
    loadReplayLibrary.mockReset().mockRejectedValue(new Error('could not load testosaurus-replay.js'));
    clearReplay();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('still submits and says in its context that the screenshot is missing', async () => {
    await startReplay(true);
    const transport = capturingTransport();
    const result = await submitFlow({
      raw: 'checkout is broken',
      selectedTags: [],
      mode: 'passive',
      turnstile: { getToken: async () => 'tok', reset: () => {}, failed: false, lastError: null },
      transport
    });
    expect(result).toEqual({ ok: true });
    expect(transport.payloads).toHaveLength(1);
    expect(transport.payloads[0].context.screenshotStatus).toBe('capture_failed');
    expect(transport.payloads[0].context.screenshotRef).toBeUndefined();
    expect(transport.payloads[0].context.replayRef).toBeUndefined();
    expect(transport.uploadScreenshot).not.toHaveBeenCalled();
    expect(transport.uploadReplay).not.toHaveBeenCalled();
  });
});
