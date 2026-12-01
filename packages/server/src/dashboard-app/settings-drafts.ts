interface SettingsDraft {
  reset: () => void;
}

const drafts = new WeakMap<HTMLElement, SettingsDraft>();

export function markSettingsDirty(card: HTMLElement, dirty: boolean): void {
  card.dataset.dirty = String(dirty);
  card.dispatchEvent(new CustomEvent('settings-draft-change', { bubbles: true }));
}

export function trackSettingsForm(card: HTMLElement): void {
  const values = (): string => JSON.stringify(Array.from(card.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select,textarea')).map((input) => [input.id, input.value, 'checked' in input ? input.checked : false]));
  let saved = values();
  drafts.set(card, { reset: () => { saved = values(); } });
  const update = (): void => markSettingsDirty(card, values() !== saved);
  card.addEventListener('input', update);
  card.addEventListener('change', update);
}

export function markSettingsSaved(status: HTMLElement): void {
  const card = status.closest<HTMLElement>('[data-dirty],.section-card');
  if (!card) return;
  drafts.get(card)?.reset();
  markSettingsDirty(card, false);
}
