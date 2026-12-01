// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const page = readFileSync(join(fileURLToPath(import.meta.url), '..', '..', 'public', 'turnstile.html'), 'utf8');
const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join('\n');

interface TurnstileApi {
  render: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
}

type Posted = Array<{ data: Record<string, unknown>; target: string }>;

function turnstileApi(): TurnstileApi {
  return { render: vi.fn(() => 'widget-1'), execute: vi.fn(), reset: vi.fn() };
}

function installApi(api: TurnstileApi): void {
  (window as unknown as { turnstile?: unknown }).turnstile = api;
}

function boot(api: TurnstileApi | null) {
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(
    'https://testosaurus.dev/turnstile?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1&parent=https%3A%2F%2Fapp.example.com'
  );
  document.body.innerHTML = '<div id="turnstile-slot"></div>';
  if (api) installApi(api);
  else delete (window as unknown as { turnstile?: unknown }).turnstile;
  const posted: Posted = [];
  vi.spyOn(window.parent, 'postMessage').mockImplementation(((data: Record<string, unknown>, target: string) => {
    posted.push({ data, target });
  }) as typeof window.postMessage);
  const listeners: Array<(event: MessageEvent) => void> = [];
  const originalAdd = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
    if (type === 'message') listeners.push(listener as (event: MessageEvent) => void);
    originalAdd(type, listener, options as AddEventListenerOptions);
  }) as typeof window.addEventListener);
  new Function(inline)();
  const send = (data: Record<string, unknown>): void => {
    for (const listener of listeners) listener(new MessageEvent('message', { data, source: window.parent }));
  };
  const detach = (): void => {
    for (const listener of listeners) window.removeEventListener('message', listener);
  };
  return { posted, send, detach };
}

describe('public/turnstile.html readiness', () => {
  let detach: (() => void) | null = null;

  afterEach(() => {
    detach?.();
    detach = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('executes a request that arrives once the widget is rendered', () => {
    const api = turnstileApi();
    const page = boot(api);
    detach = page.detach;
    page.send({ type: 'request-token', gen: 4 });
    expect(api.execute).toHaveBeenCalledTimes(1);
    expect(api.execute).toHaveBeenCalledWith('widget-1', { action: 'submit_feedback' });
  });

  it('holds a request that arrives before the Turnstile api is loaded and runs it after the widget rendered', () => {
    vi.useFakeTimers();
    const page = boot(null);
    detach = page.detach;
    expect(() => page.send({ type: 'request-token', gen: 7 })).not.toThrow();
    expect(page.posted).toEqual([]);
    const api = turnstileApi();
    installApi(api);
    vi.advanceTimersByTime(50);
    expect(api.render).toHaveBeenCalledTimes(1);
    expect(api.execute).toHaveBeenCalledTimes(1);
    expect(api.execute).toHaveBeenCalledWith('widget-1', { action: 'submit_feedback' });
    expect(page.posted.map((message) => message.data.type)).toEqual(['ready']);
  });

  it('answers a held request with the generation it was asked for', async () => {
    vi.useFakeTimers();
    const page = boot(null);
    detach = page.detach;
    page.send({ type: 'request-token', gen: 7 });
    const api = turnstileApi();
    api.execute.mockResolvedValue('tok-held');
    installApi(api);
    await vi.advanceTimersByTimeAsync(50);
    expect(page.posted.at(-1)).toEqual({ data: { type: 'token', token: 'tok-held', gen: 7 }, target: 'https://app.example.com' });
  });

  it('runs only the newest of several requests held before the widget rendered', () => {
    vi.useFakeTimers();
    const page = boot(null);
    detach = page.detach;
    page.send({ type: 'request-token', gen: 1 });
    page.send({ type: 'request-token', gen: 2 });
    installApi(turnstileApi());
    const api = (window as unknown as { turnstile: TurnstileApi }).turnstile;
    vi.advanceTimersByTime(50);
    expect(api.execute).toHaveBeenCalledTimes(1);
  });

  it('forgets a held request when the SDK resets before the widget rendered', () => {
    vi.useFakeTimers();
    const page = boot(null);
    detach = page.detach;
    page.send({ type: 'request-token', gen: 3 });
    expect(() => page.send({ type: 'reset' })).not.toThrow();
    const api = turnstileApi();
    installApi(api);
    vi.advanceTimersByTime(50);
    expect(api.execute).not.toHaveBeenCalled();
  });

  it('resets the rendered widget on request', () => {
    const api = turnstileApi();
    const page = boot(api);
    detach = page.detach;
    page.send({ type: 'reset' });
    expect(api.reset).toHaveBeenCalledWith('widget-1');
  });

  it('reports a failing execute to the SDK instead of leaving the request hanging', () => {
    const api = turnstileApi();
    api.execute.mockImplementation(() => {
      throw new Error('widget not found');
    });
    const page = boot(api);
    detach = page.detach;
    expect(() => page.send({ type: 'request-token', gen: 5 })).not.toThrow();
    expect(page.posted.at(-1)).toEqual({ data: { type: 'error', message: 'widget not found', gen: 5 }, target: 'https://app.example.com' });
  });

  it('survives a reset that the widget rejects', () => {
    const api = turnstileApi();
    api.reset.mockImplementation(() => {
      throw new Error('widget not found');
    });
    const page = boot(api);
    detach = page.detach;
    expect(() => page.send({ type: 'reset' })).not.toThrow();
  });
});
