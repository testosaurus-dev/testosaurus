const KEY = 'testosaurus:replay-consent';

export type ReplayConsentState = 'pending' | 'granted' | 'denied';

let remembered: ReplayConsentState | null = null;

export function getReplayConsent(): ReplayConsentState {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'true') return 'granted';
    if (v === 'false') return 'denied';
  } catch {}
  return remembered ?? 'pending';
}

export function setReplayConsent(value: boolean): void {
  remembered = value ? 'granted' : 'denied';
  try {
    localStorage.setItem(KEY, String(value));
    remembered = null;
  } catch {
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }
}
