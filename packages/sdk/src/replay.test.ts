import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  MAX_EVENTS,
  REPLAY_BYTE_BUDGET,
  clearReplay,
  getLatestReplaySegmentBlob,
  getReplayBlob,
  getReplayEvents,
  startReplay,
  stopReplay,
  trimReplayToLatestSegment
} from './replay';

vi.mock('rrweb', () => ({
  record: vi.fn()
}));

const fakeRecord = vi.mocked((await import('rrweb')).record) as Mock;

type Emit = (event: unknown, isCheckout?: boolean) => void;

const meta = (n: number, href = 'https://x/') => ({ type: 4, data: { href, width: 1, height: 1 }, timestamp: n });
const full = (n: number, padding = '') => ({ type: 2, data: { node: { padding } }, timestamp: n });
const incremental = (n: number) => ({ type: 3, data: { source: 0 }, timestamp: n });

async function startWith(script: (emit: Emit) => void): Promise<void> {
  localStorage.setItem('testosaurus:replay-consent', 'true');
  fakeRecord.mockImplementation((opts: { emit: Emit }) => {
    script(opts.emit);
    return vi.fn();
  });
  await startReplay();
}

function checkout(emit: Emit, n: number, padding = ''): void {
  emit(meta(n), true);
  emit(full(n + 1, padding), true);
}

async function blobEvents(blob: Blob | null): Promise<Array<{ type: number; timestamp: number }>> {
  return JSON.parse(await blob!.text());
}

describe('replay', () => {
  beforeEach(() => {
    localStorage.clear();
    fakeRecord.mockReset();
    clearReplay();
  });

  it('does not start recording without consent', async () => {
    await startReplay();
    expect(fakeRecord).not.toHaveBeenCalled();
  });

  it('starts recording with mask, block and checkout options when consent is granted', async () => {
    localStorage.setItem('testosaurus:replay-consent', 'true');
    const stop = vi.fn();
    fakeRecord.mockReturnValue(stop as never);
    await startReplay();
    expect(fakeRecord).toHaveBeenCalledTimes(1);
    const opts = fakeRecord.mock.calls[0][0];
    expect(opts.maskAllInputs).toBe(true);
    expect(opts.maskInputOptions).toEqual({ password: true });
    expect(opts.maskTextSelector).toBe('[contenteditable]:not([contenteditable="false"]), [data-testosaurus-mask]');
    expect(opts.blockSelector).toBe('#testosaurus-root, [data-testosaurus-block], input[type="hidden"], select');
    expect(opts.checkoutEveryNms).toBe(60_000);
    expect(opts.checkoutEveryNth).toBe(MAX_EVENTS / 2);
  });

  it('buffers emitted events', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
      emit(incremental(3));
    });
    expect(getReplayEvents().map((event) => event.timestamp)).toEqual([1, 2, 3]);
  });

  it('keeps the earlier segment when a checkout emits Meta and FullSnapshot', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
      emit(incremental(3));
      checkout(emit, 10);
      emit(incremental(12));
    });
    expect(getReplayEvents().map((event) => event.timestamp)).toEqual([1, 2, 3, 10, 11, 12]);
  });

  it('keeps the previous and the current checkout segment', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
      emit(incremental(3));
      checkout(emit, 10);
      emit(incremental(12));
      checkout(emit, 20);
      emit(incremental(22));
    });
    expect(getReplayEvents().map((event) => event.timestamp)).toEqual([10, 11, 12, 20, 21, 22]);
    expect(getReplayEvents()[0].type).toBe(4);
    expect(getReplayEvents()[1].type).toBe(2);
  });

  it('drops the older segment above the byte budget', async () => {
    const padding = 'x'.repeat(Math.ceil(REPLAY_BYTE_BUDGET / 2));
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2, padding));
      checkout(emit, 10, padding);
    });
    expect(getReplayEvents().map((event) => event.timestamp)).toEqual([10, 11]);
  });

  it('trims at a segment boundary when the buffer passes MAX_EVENTS', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
      for (let i = 0; i < MAX_EVENTS / 2; i++) emit(incremental(100 + i));
      checkout(emit, 10_000);
      for (let i = 0; i < MAX_EVENTS / 2 + 100; i++) emit(incremental(20_000 + i));
    });
    const events = getReplayEvents();
    expect(events).toHaveLength(MAX_EVENTS / 2 + 102);
    expect(events[0].type).toBe(4);
    expect(events[1].type).toBe(2);
    expect(events[0].timestamp).toBe(10_000);
  });

  it('serializes all segments or only the latest one', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
      checkout(emit, 10);
      emit(incremental(12));
    });
    expect((await blobEvents(getReplayBlob())).map((event) => event.timestamp)).toEqual([1, 2, 10, 11, 12]);
    const latest = await blobEvents(getLatestReplaySegmentBlob());
    expect(latest.map((event) => event.timestamp)).toEqual([10, 11, 12]);
    expect(latest.slice(0, 2).map((event) => event.type)).toEqual([4, 2]);
  });

  it('trims the buffer to the latest segment on request', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
      checkout(emit, 10);
    });
    trimReplayToLatestSegment();
    expect(getReplayEvents().map((event) => event.timestamp)).toEqual([10, 11]);
    expect(getReplayEvents().map((event) => event.type)).toEqual([4, 2]);
  });

  it('redacts the page address recorded in Meta events', async () => {
    await startWith((emit) => {
      emit(meta(1, 'https://app.example.com/cb?token=abc123&tab=2#access_token=t0k3n'));
      emit(full(2));
      checkout(emit, 10);
    });
    const hrefs = getReplayEvents().filter((event) => event.type === 4).map((event) => (event.data as { href: string }).href);
    expect(hrefs).toEqual(['https://app.example.com/cb?token=redacted&tab=2', 'https://x/']);
  });

  it('starts every segment with Meta and FullSnapshot under real rrweb checkouts', async () => {
    const actual = await vi.importActual<typeof import('rrweb')>('rrweb');
    localStorage.setItem('testosaurus:replay-consent', 'true');
    fakeRecord.mockImplementation(actual.record as never);
    if (!window.DOMTokenList) vi.stubGlobal('DOMTokenList', class {});
    document.body.innerHTML = '<main><p>Checkout</p><input type="hidden" value="csrf-SECRET-123"></main>';
    await startReplay();
    actual.record.takeFullSnapshot(true);
    actual.record.takeFullSnapshot(true);
    const types = getReplayEvents().map((event) => event.type);
    stopReplay();
    expect(types.filter((type) => type === 4)).toHaveLength(2);
    expect(types.slice(0, 2)).toEqual([4, 2]);
    expect(types.slice(types.lastIndexOf(4), types.lastIndexOf(4) + 2)).toEqual([4, 2]);
    expect(JSON.stringify(getReplayEvents())).not.toContain('csrf-SECRET-123');
    trimReplayToLatestSegment();
    expect(getReplayEvents().map((event) => event.type).slice(0, 2)).toEqual([4, 2]);
  });

  it('records a select as a blocked box instead of the first option', async () => {
    const actual = await vi.importActual<typeof import('rrweb')>('rrweb');
    localStorage.setItem('testosaurus:replay-consent', 'true');
    fakeRecord.mockImplementation(actual.record as never);
    if (!window.DOMTokenList) vi.stubGlobal('DOMTokenList', class {});
    document.body.innerHTML =
      '<main><label for="plan">Plan</label><select id="plan"><option value="a">Starter</option><option value="b" selected>Enterprise</option></select></main>';
    await startReplay();
    actual.record.takeFullSnapshot(true);
    const recorded = JSON.stringify(getReplayEvents());
    stopReplay();
    expect(recorded).toContain('"tagName":"select"');
    expect(recorded).not.toContain('"tagName":"option"');
    expect(recorded).toContain('rr_width');
  });

  it('stops recording on stopReplay', async () => {
    localStorage.setItem('testosaurus:replay-consent', 'true');
    const stop = vi.fn();
    fakeRecord.mockReturnValue(stop as never);
    await startReplay();
    stopReplay();
    expect(stop).toHaveBeenCalled();
    await startReplay();
    expect(fakeRecord).toHaveBeenCalledTimes(2);
  });

  it('clearReplay empties the buffer', async () => {
    await startWith((emit) => {
      emit(meta(1));
      emit(full(2));
    });
    clearReplay();
    expect(getReplayEvents()).toHaveLength(0);
    expect(getReplayBlob()).toBeNull();
    expect(getLatestReplaySegmentBlob()).toBeNull();
  });
});
