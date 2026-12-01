export type MotionPreference = 'system' | 'reduced';

export const MOTION_STORAGE_KEY = 'testosaurus.motion';

export function readMotion(storage?: Pick<Storage, 'getItem'> | null): MotionPreference {
  try {
    const source = storage === undefined ? localStorage : storage;
    return source?.getItem(MOTION_STORAGE_KEY) === 'reduced' ? 'reduced' : 'system';
  } catch {
    return 'system';
  }
}

export function saveMotion(value: MotionPreference, storage?: Pick<Storage, 'setItem' | 'removeItem'> | null): void {
  try {
    const target = storage === undefined ? localStorage : storage;
    if (!target) return;
    if (value === 'reduced') target.setItem(MOTION_STORAGE_KEY, 'reduced');
    else target.removeItem(MOTION_STORAGE_KEY);
  } catch {
    return;
  }
}

export function applyMotion(host: Element, value: MotionPreference): void {
  if (value === 'reduced') host.setAttribute('data-motion', 'reduced');
  else host.removeAttribute('data-motion');
}
