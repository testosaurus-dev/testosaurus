const KEY = 'testosaurus:screenshot-consent';

export type ConsentState = 'pending' | 'granted' | 'denied';

let remembered: ConsentState | null = null;

export function getConsentState(): ConsentState {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'true') return 'granted';
    if (v === 'false') return 'denied';
  } catch {}
  return remembered ?? 'pending';
}

export function setConsent(value: boolean): void {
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
