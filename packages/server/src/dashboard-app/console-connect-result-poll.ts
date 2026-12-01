export interface PollerOptions {
  signal: AbortSignal;
  isLive: () => boolean;
  delay: () => number;
  tick: () => Promise<boolean>;
  fail: (error: unknown) => void;
}

export interface Poller {
  start(immediate: boolean): void;
  now(): Promise<void>;
  stop(): void;
}

export function createPoller(options: PollerOptions): Poller {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inflight: Promise<void> | null = null;
  let stopped = false;

  const alive = (): boolean => !stopped && !options.signal.aborted && options.isLive();

  const clear = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const stop = (): void => {
    stopped = true;
    clear();
    document.removeEventListener('visibilitychange', onVisible);
  };

  const execute = async (): Promise<void> => {
    try {
      if (await options.tick()) stop();
    } catch (error) {
      stop();
      options.fail(error);
    } finally {
      inflight = null;
    }
  };

  const run = (forced: boolean): Promise<void> => {
    if (inflight) return forced ? inflight : Promise.resolve();
    if (options.signal.aborted || !options.isLive() || (!forced && stopped)) return Promise.resolve();
    inflight = execute();
    return inflight;
  };

  const schedule = (): void => {
    clear();
    if (!alive()) {
      stop();
      return;
    }
    timer = setTimeout(() => void cycle(), options.delay());
  };

  const cycle = async (): Promise<void> => {
    timer = null;
    if (!alive()) {
      stop();
      return;
    }
    if (document.visibilityState === 'visible') await run(false);
    if (alive()) schedule();
  };

  function onVisible(): void {
    if (document.visibilityState !== 'visible' || timer === null) return;
    clear();
    void cycle();
  }

  options.signal.addEventListener('abort', stop, { once: true });

  return {
    start(immediate) {
      document.addEventListener('visibilitychange', onVisible);
      if (immediate) void cycle();
      else schedule();
    },
    async now() {
      await run(true);
    },
    stop
  };
}
