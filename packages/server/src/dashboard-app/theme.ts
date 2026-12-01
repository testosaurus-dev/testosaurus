export type Appearance = 'system' | 'light' | 'dark';

const APPEARANCE_KEY = 'testosaurus.appearance';

export function readAppearance(storage?: Pick<Storage, 'getItem'>): Appearance {
  try {
    const value = (storage ?? localStorage).getItem(APPEARANCE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function saveAppearance(appearance: Appearance, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? localStorage).setItem(APPEARANCE_KEY, appearance);
  } catch {}
}

export function resolveAppearance(appearance: Appearance, prefersDark: boolean): 'light' | 'dark' {
  return appearance === 'system' ? prefersDark ? 'dark' : 'light' : appearance;
}

const hosts = new WeakMap<Element, (appearance: Appearance) => void>();

export function initializeAppearance(host: Element): void {
  if (hosts.has(host)) return;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let preference = readAppearance();
  const apply = (): void => {
    host.setAttribute('data-theme', resolveAppearance(preference, media.matches));
    host.setAttribute('data-appearance', preference);
    if (host.id === 'root') document.documentElement.setAttribute('data-theme', resolveAppearance(preference, media.matches));
  };
  hosts.set(host, (appearance) => {
    preference = appearance;
    saveAppearance(appearance);
    apply();
  });
  media.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === APPEARANCE_KEY) {
      preference = readAppearance();
      apply();
    }
  });
  apply();
}

export function setAppearance(host: Element, appearance: Appearance): void {
  initializeAppearance(host);
  hosts.get(host)!(appearance);
}
