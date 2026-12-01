const KEY = 'testosaurus:active-consent';

export type ActiveConsentState = 'pending' | 'granted' | 'denied';

let remembered: ActiveConsentState | null = null;

export function getActiveConsent(): ActiveConsentState {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'true') return 'granted';
    if (v === 'false') return 'denied';
  } catch {}
  return remembered ?? 'pending';
}

export function setActiveConsent(value: boolean): void {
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
