export const SETUP_POLL_MS = 3000;
const TICK_MS = 1000;

export function startPoll(signal: AbortSignal, intervalMs: number, run: () => Promise<void>): void {
  if (signal.aborted) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  const schedule = (): void => {
    if (signal.aborted) return;
    timer = setTimeout(() => void tick(), intervalMs);
  };

  const tick = async (): Promise<void> => {
    timer = undefined;
    if (signal.aborted || document.hidden || running) return;
    running = true;
    try {
      await run();
    } catch {
      return;
    } finally {
      running = false;
      schedule();
    }
  };

  const onVisible = (): void => {
    if (document.hidden || signal.aborted || running || timer !== undefined) return;
    void tick();
  };

  document.addEventListener('visibilitychange', onVisible);
  signal.addEventListener('abort', () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    document.removeEventListener('visibilitychange', onVisible);
  }, { once: true });
  void tick();
}

export function startTicker(signal: AbortSignal, onTick: () => void): void {
  if (signal.aborted) return;
  const handle = setInterval(() => {
    if (!document.hidden) onTick();
  }, TICK_MS);
  signal.addEventListener('abort', () => clearInterval(handle), { once: true });
}

export function elapsedText(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const seconds = String(total % 60).padStart(2, '0');
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
}
