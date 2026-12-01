// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const page = readFileSync(join(fileURLToPath(import.meta.url), '..', '..', 'public', 'turnstile.html'), 'utf8');
const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join('\n');

interface RenderOptions {
  callback: (token: string) => void;
  'error-callback': () => void;
  'timeout-callback': () => void;
  'expired-callback': () => void;
}

function boot() {
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(
    'https://testosaurus.dev/turnstile.html?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1&parent=https%3A%2F%2Fapp.example.com'
  );
  document.body.innerHTML = '<div id="turnstile-slot"></div>';
  const render = vi.fn((_slot: HTMLElement, _options: RenderOptions) => 'widget-1');
  (window as unknown as { turnstile: unknown }).turnstile = { render, execute: vi.fn(), reset: vi.fn() };
  const posted: Array<{ data: Record<string, unknown>; target: string }> = [];
  vi.spyOn(window.parent, 'postMessage').mockImplementation(((data: Record<string, unknown>, target: string) => {
    posted.push({ data, target });
  }) as typeof window.postMessage);
  new Function(inline)();
  return { posted, options: render.mock.calls[0][1] };
}

describe('public/turnstile.html failure callbacks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('reports an unsolved challenge to the SDK instead of leaving the request hanging', () => {
    const { posted, options } = boot();
    options['timeout-callback']();
    expect(posted.at(-1)).toEqual({ data: { type: 'error', message: 'challenge timed out', gen: 0 }, target: 'https://app.example.com' });
  });

  it('reports an expired token to the SDK', () => {
    const { posted, options } = boot();
    options['expired-callback']();
    expect(posted.at(-1)).toEqual({ data: { type: 'error', message: 'token expired', gen: 0 }, target: 'https://app.example.com' });
  });

  it('keeps the error callback and the parent and cdata handling', () => {
    const { posted, options } = boot();
    options['error-callback']();
    expect(posted.at(-1)?.data).toEqual({ type: 'error', message: 'widget failed', gen: 0 });
    expect(options).toMatchObject({ cData: 'project-1', action: 'submit_feedback' });
    expect(posted.map((message) => message.target)).toEqual(['https://app.example.com', 'https://app.example.com']);
  });
});
