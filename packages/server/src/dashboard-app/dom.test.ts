// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Dom from './dom';

vi.mock('./styles', () => ({ adoptBaseStyles: async () => {} }));

describe('formatWhen', () => {
  let dom: typeof import('./dom');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    dom = await import('./dom');
  });

  it('omits the year for dates in the current year', () => {
    const now = new Date();
    const iso = new Date(now.getFullYear(), now.getMonth(), 15, 14, 30).toISOString();
    const text = dom.formatWhen(iso);
    expect(text).not.toContain(String(now.getFullYear()));
    expect(text).toContain('15');
  });

  it('includes the year for dates outside the current year', () => {
    const text = dom.formatWhen('2019-01-01T10:00:00.000Z');
    expect(text).toContain('2019');
  });
});

describe('formatDate', () => {
  let dom: typeof import('./dom');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    dom = await import('./dom');
  });

  it('is the day part of formatWhen for a date outside the current year', () => {
    const iso = '2019-01-01T10:00:00.000Z';
    expect(dom.formatWhen(iso).startsWith(dom.formatDate(iso) + ', ')).toBe(true);
  });

  it('writes a fixed date as month, day and year', () => {
    expect(dom.formatDate('2019-03-04T12:00:00.000Z')).toBe(new Date('2019-03-04T12:00:00.000Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }));
  });

  it('keeps the year on dates in the current year so expiries and renewals are unambiguous', () => {
    const iso = new Date(new Date().getFullYear(), 5, 15, 12).toISOString();
    expect(dom.formatDate(iso)).toContain(String(new Date().getFullYear()));
  });

  it('can read the date in UTC regardless of the local zone', () => {
    expect(dom.formatDate('2019-12-31T23:59:59.000Z', { utc: true })).toContain('Dec');
    expect(dom.formatDate('2019-12-31T23:59:59.000Z', { utc: true })).toContain('31');
    expect(dom.formatDate('2019-12-31T23:59:59.000Z', { utc: true })).toContain('2019');
  });

  it('can drop the year for compact labels', () => {
    const text = dom.formatDate('2019-12-31T23:59:59.000Z', { utc: true, short: true });
    expect(text).toContain('Dec');
    expect(text).not.toContain('2019');
  });

  it('names a period month in full', () => {
    expect(dom.formatMonth('2026-09')).toBe('September 2026');
    expect(dom.formatMonth('2027-01')).toBe('January 2027');
  });
});

describe('setStatus', () => {
  let dom: typeof import('./dom');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    dom = await import('./dom');
  });

  it('keeps progress messages out of the error colour', () => {
    const line = document.createElement('span');
    dom.setStatus(line, 'Redirecting to Stripe…', 'pending');
    expect(line.textContent).toBe('Redirecting to Stripe…');
    expect(line.classList.contains('error')).toBe(false);
    expect(line.classList.contains('success')).toBe(false);
    expect(line.classList.contains('muted')).toBe(true);
    expect(line.classList.contains('status-line')).toBe(true);
  });

  it('colours failures as errors and confirmations as success', () => {
    const line = document.createElement('span');
    dom.setStatus(line, 'Could not save.', 'error');
    expect(line.className).toBe('error status-line');
    dom.setStatus(line, 'Saved.', 'success');
    expect(line.className).toBe('success status-line');
    expect(line.classList.contains('error')).toBe(false);
  });

  it('ignores a missing element', () => {
    expect(() => dom.setStatus(null, 'Saved.', 'success')).not.toThrow();
  });

  it('only writes the line: it announces nothing to the page around it', () => {
    const card = document.createElement('section');
    const line = document.createElement('span');
    card.append(line);
    const events: string[] = [];
    const record = (event: Event): void => { events.push(event.type); };
    for (const type of ['status-success', 'settings-draft-change']) card.addEventListener(type, record);
    dom.setStatus(line, 'Saved.', 'success');
    dom.setStatus(line, 'Could not save.', 'error');
    dom.setStatus(line, 'Saving…', 'pending');
    expect(events).toEqual([]);
    expect(card.dataset.dirty).toBeUndefined();
  });

  it('resets the saved snapshot of a tracked form when a save is confirmed in it, and not before', async () => {
    const { trackSettingsForm } = await import('./settings-drafts');
    const { setSavedStatus } = await import('./settings-shared');
    const card = document.createElement('section');
    card.className = 'section-card';
    card.innerHTML = '<input id="name" value="a"><span class="status"></span>';
    trackSettingsForm(card);
    const input = card.querySelector('input')!;
    const status = card.querySelector<HTMLElement>('.status')!;
    input.value = 'b';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(card.dataset.dirty).toBe('true');
    dom.setStatus(status, 'Could not save.', 'error');
    expect(card.dataset.dirty).toBe('true');
    dom.setStatus(status, 'Saved.', 'success');
    expect(card.dataset.dirty).toBe('true');
    setSavedStatus(status, 'Saved.');
    expect(status.className).toBe('success status-line');
    expect(status.textContent).toBe('Saved.');
    expect(card.dataset.dirty).toBe('false');
    input.value = 'b';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(card.dataset.dirty).toBe('false');
  });

  it('ignores a missing element when a save is confirmed', async () => {
    const { setSavedStatus } = await import('./settings-shared');
    expect(() => setSavedStatus(null, 'Saved.')).not.toThrow();
  });
});

describe('showConfirmModal', () => {
  let dom: typeof import('./dom');

  function shadowRoot(): ShadowRoot {
    return document.getElementById('root')!.shadowRoot!;
  }

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    dom = await import('./dom');
  });

  beforeEach(() => {
    for (const host of Array.from(document.body.children)) if (host.id !== 'root') host.remove();
  });

  afterEach(() => {
    shadowRoot().querySelector('#detail')?.remove();
  });

  it('shows no Testo, the list of what is removed and the note', () => {
    dom.showConfirmModal({ title: 'Delete project', message: 'This removes:', details: ['every report', 'its tokens'], note: 'Archive instead.', confirmLabel: 'Delete', onConfirm: () => {} });
    const dialog = shadowRoot().querySelector('#detail')!;
    expect(dialog.querySelector('.mdl-art, img.testo')).toBeNull();
    expect(Array.from(dialog.querySelectorAll('li')).map((item) => item.textContent)).toEqual(['every report', 'its tokens']);
    expect(dialog.textContent).toContain('Archive instead.');
    expect(dialog.querySelector('#confirm-name')).toBeNull();
    expect((dialog.querySelector('#confirm-ok') as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps the confirm button disabled until the exact name is typed and focuses the field', () => {
    const onConfirm = vi.fn();
    dom.showConfirmModal({ title: 'Delete project', message: 'Sure?', typedName: 'Web app', confirmLabel: 'Delete project', onConfirm });
    const dialog = shadowRoot().querySelector('#detail')!;
    const input = dialog.querySelector('#confirm-name') as HTMLInputElement;
    const ok = dialog.querySelector('#confirm-ok') as HTMLButtonElement;
    expect(shadowRoot().activeElement).toBe(input);
    expect(ok.getAttribute('aria-disabled')).toBe('true');
    ok.click();
    expect(onConfirm).not.toHaveBeenCalled();
    input.value = 'web';
    input.dispatchEvent(new Event('input'));
    expect(ok.getAttribute('aria-disabled')).toBe('true');
    input.value = ' Web app ';
    input.dispatchEvent(new Event('input'));
    expect(ok.hasAttribute('aria-disabled')).toBe(false);
    ok.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows a refusal in the dialog and lets the owner try again', async () => {
    let attempts = 0;
    dom.showConfirmModal({ title: 'Delete', message: 'Sure?', confirmLabel: 'Delete', onConfirm: async () => { attempts += 1; throw new Error('A coding run is still running.'); } });
    const dialog = shadowRoot().querySelector('#detail')!;
    const ok = dialog.querySelector('#confirm-ok') as HTMLButtonElement;
    ok.click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(dialog.querySelector('#confirm-error')?.textContent).toBe('A coding run is still running.');
    expect(dialog.querySelector('#confirm-error')?.getAttribute('role')).toBe('alert');
    expect(ok.disabled).toBe(false);
    expect(shadowRoot().querySelector('#detail')).toBe(dialog);
    expect(attempts).toBe(1);
  });
});

describe('flashCopied', () => {
  it('says Copied, announces it politely and restores the label after 2 seconds', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.useFakeTimers();
    try {
      const { flashCopied, announcer, el } = await import('./dom');
      const button = el('button', { text: 'Copy key' });
      announcer();
      flashCopied(button);
      expect(button.textContent).toBe('Copied');
      const note = announcer();
      expect(note.getAttribute('role')).toBe('status');
      expect(note.getAttribute('aria-live')).toBe('polite');
      expect(note.textContent).toBe('Copied to clipboard');
      flashCopied(button);
      vi.advanceTimersByTime(1999);
      expect(button.textContent).toBe('Copied');
      vi.advanceTimersByTime(1);
      expect(button.textContent).toBe('Copy key');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('flashCopied timing', () => {
  it('keeps Copied for 2 seconds after the latest click and removes the inline min-width', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.useFakeTimers();
    try {
      const { flashCopied, el } = await import('./dom');
      const button = el('button', { text: 'Copy key' });
      Object.defineProperty(button, 'offsetWidth', { value: 90, configurable: true });
      flashCopied(button);
      expect(button.style.minWidth).toBe('90px');
      vi.advanceTimersByTime(1000);
      flashCopied(button);
      vi.advanceTimersByTime(1500);
      expect(button.textContent).toBe('Copied');
      vi.advanceTimersByTime(500);
      expect(button.textContent).toBe('Copy key');
      expect(button.style.minWidth).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('formatSignedEuros', () => {
  let dom: typeof import('./dom');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    dom = await import('./dom');
  });

  it('never shows a negative balance as zero', () => {
    expect(dom.formatSignedEuros(-1)).toBe('−€0.01');
    expect(dom.formatSignedEuros(-4_200_000)).toBe('−€4.20');
  });
});
