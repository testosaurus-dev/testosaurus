export interface VisiblePoll {
  signal: AbortSignal;
  intervalMs: number;
  run(): Promise<boolean>;
}

function tabHidden(): boolean {
  return document.visibilityState === 'hidden';
}

export function pollWhileVisible(options: VisiblePoll): void {
  const { signal, intervalMs, run } = options;
  let timer: number | undefined;
  let running = false;
  let finished = false;

  const stop = (): void => {
    finished = true;
    window.clearTimeout(timer);
    timer = undefined;
  };

  const schedule = (): void => {
    window.clearTimeout(timer);
    timer = undefined;
    if (finished || signal.aborted) return;
    timer = window.setTimeout(() => void tick(), intervalMs);
  };

  const tick = async (): Promise<void> => {
    timer = undefined;
    if (finished || signal.aborted || running) return;
    if (tabHidden()) {
      schedule();
      return;
    }
    running = true;
    try {
      if (await run()) finished = true;
    } catch {
      finished = false;
    } finally {
      running = false;
    }
    schedule();
  };

  const onVisibility = (): void => {
    if (finished || signal.aborted || running || tabHidden()) return;
    window.clearTimeout(timer);
    void tick();
  };

  if (signal.aborted) return;
  signal.addEventListener('abort', stop, { once: true });
  document.addEventListener('visibilitychange', onVisibility, { signal });
  void tick();
}
