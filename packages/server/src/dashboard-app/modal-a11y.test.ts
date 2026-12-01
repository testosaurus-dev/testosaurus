// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => ''
  } as unknown as Response;
}

function stubFetch(handler: (url: string, init?: RequestInit) => unknown): Array<{ url: string; method: string }> {
  const calls: Array<{ url: string; method: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, method: init?.method ?? 'GET' });
    return jsonResponse(handler(url, init));
  }) as typeof fetch;
  return calls;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

function shadow(): ShadowRoot {
  return (document.getElementById('root') as HTMLElement).shadowRoot!;
}

function pressKey(target: Element, key: string, shiftKey = false): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, composed: true }));
}

describe('confirm modal dialog semantics', () => {
  let dom: typeof import('./dom');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    stubFetch(() => ({ ok: true }));
    dom = await import('./dom');
  });

  it('opens as a labelled dialog and moves focus inside', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Delete app';
    shadow().append(trigger);
    trigger.focus();
    dom.showConfirmModal({ title: 'Delete app', message: 'This cannot be undone.', confirmLabel: 'Delete', onConfirm: () => {} });
    const overlay = shadow().querySelector('#detail') as HTMLElement;
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    expect(overlay.getAttribute('aria-labelledby')).toBe('confirm-title');
    expect(shadow().querySelector('#confirm-title')?.textContent).toBe('Delete app');
    expect(overlay.contains(shadow().activeElement)).toBe(true);
    overlay.remove();
    trigger.remove();
  });

  it('traps Tab and Shift+Tab inside the dialog', () => {
    dom.showConfirmModal({ title: 'Delete token', message: 'Gone for good.', confirmLabel: 'Delete', onConfirm: () => {} });
    const overlay = shadow().querySelector('#detail') as HTMLElement;
    const close = overlay.querySelector('.mdl-close') as HTMLButtonElement;
    const ok = overlay.querySelector('#confirm-ok') as HTMLButtonElement;
    ok.focus();
    pressKey(overlay, 'Tab');
    expect(shadow().activeElement).toBe(close);
    pressKey(close, 'Tab', true);
    expect(shadow().activeElement).toBe(ok);
    overlay.remove();
  });

  it('restores focus to the trigger on Escape', () => {
    const trigger = document.createElement('button');
    shadow().append(trigger);
    trigger.focus();
    dom.showConfirmModal({ title: 'Revoke key', message: 'Sure?', confirmLabel: 'Revoke', onConfirm: () => {} });
    pressKey(shadow().querySelector('#detail')!, 'Escape');
    expect(shadow().querySelector('#detail')).toBeNull();
    expect(shadow().activeElement).toBe(trigger);
    trigger.remove();
  });

  it('restores focus to the trigger on backdrop click', () => {
    const trigger = document.createElement('button');
    shadow().append(trigger);
    trigger.focus();
    dom.showConfirmModal({ title: 'Clear storage', message: 'Sure?', confirmLabel: 'Clear', onConfirm: () => {} });
    const overlay = shadow().querySelector('#detail') as HTMLElement;
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(shadow().querySelector('#detail')).toBeNull();
    expect(shadow().activeElement).toBe(trigger);
    trigger.remove();
  });

  it('restores focus to the trigger on Cancel', () => {
    const trigger = document.createElement('button');
    shadow().append(trigger);
    trigger.focus();
    dom.showConfirmModal({ title: 'Delete app', message: 'Sure?', confirmLabel: 'Delete', onConfirm: () => {} });
    (shadow().querySelector('#confirm-cancel') as HTMLButtonElement).click();
    expect(shadow().querySelector('#detail')).toBeNull();
    expect(shadow().activeElement).toBe(trigger);
    trigger.remove();
  });

  it('runs onConfirm, closes, and restores focus to the trigger', async () => {
    const trigger = document.createElement('button');
    shadow().append(trigger);
    trigger.focus();
    let confirmed = false;
    dom.showConfirmModal({ title: 'Delete app', message: 'Sure?', confirmLabel: 'Delete', onConfirm: async () => { confirmed = true; } });
    (shadow().querySelector('#confirm-ok') as HTMLButtonElement).click();
    await settle();
    expect(confirmed).toBe(true);
    expect(shadow().querySelector('#detail')).toBeNull();
    expect(shadow().activeElement).toBe(trigger);
    trigger.remove();
  });
});
