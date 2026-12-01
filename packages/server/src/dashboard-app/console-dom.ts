export function listen<E extends Event = Event>(
  target: EventTarget,
  type: string,
  handler: (event: E) => void,
  signal: AbortSignal,
  capture = false
): void {
  if (signal.aborted) return;
  const listener = handler as EventListener;
  target.addEventListener(type, listener, capture);
  signal.addEventListener('abort', () => target.removeEventListener(type, listener, capture), { once: true });
}

export function isNarrow(): boolean {
  try {
    return window.matchMedia('(max-width: 640px)').matches;
  } catch {
    return false;
  }
}

export function isApplePlatform(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

export function isCompactTopbar(): boolean {
  try {
    return window.matchMedia('(max-width: 1099px)').matches;
  } catch {
    return false;
  }
}

export function watchMedia(query: string, onChange: () => void, signal: AbortSignal): void {
  try {
    listen(window.matchMedia(query), 'change', onChange, signal);
  } catch {
    return;
  }
}
