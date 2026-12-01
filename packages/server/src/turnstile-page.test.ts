// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const page = readFileSync(join(fileURLToPath(import.meta.url), '..', '..', 'public', 'turnstile.html'), 'utf8');
const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join('\n');

interface RenderOptions {
  sitekey: string;
  action: string;
  cData?: string;
  callback: (token: string) => void;
}

function boot(search: string, referrer: string) {
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(`https://testosaurus.dev/turnstile.html${search}`);
  Object.defineProperty(document, 'referrer', { configurable: true, get: () => referrer });
  document.body.innerHTML = '<div id="turnstile-slot"></div>';
  const render = vi.fn((_slot: HTMLElement, _options: RenderOptions) => 'widget-1');
  (window as unknown as { turnstile: unknown }).turnstile = { render, execute: vi.fn(), reset: vi.fn() };
  const posted: Array<{ data: unknown; target: string }> = [];
  vi.spyOn(window.parent, 'postMessage').mockImplementation(((data: unknown, target: string) => { posted.push({ data, target }); }) as typeof window.postMessage);
  new Function(inline)();
  const options = render.mock.calls[0]?.[1];
  return { render, posted, options };
}

describe('public/turnstile.html', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('posts tokens only to the parent origin passed by the SDK', () => {
    const { posted, options } = boot('?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1&parent=https%3A%2F%2Fapp.example.com', 'https://elsewhere.example/page');
    options!.callback('token-1');
    expect(posted.map((message) => message.target)).toEqual(['https://app.example.com', 'https://app.example.com']);
    expect(posted[1].data).toMatchObject({ type: 'token', token: 'token-1' });
  });

  it('falls back to the referrer origin when no parent is passed', () => {
    const { posted, options } = boot('?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1', 'https://shop.example.org/checkout?step=2');
    options!.callback('token-2');
    expect(posted.map((message) => message.target)).toEqual(['https://shop.example.org', 'https://shop.example.org']);
  });

  it('falls back to any origin for cached bundles without a parent or referrer', () => {
    const { posted, options } = boot('?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1', '');
    options!.callback('token-3');
    expect(posted.map((message) => message.target)).toEqual(['*', '*']);
  });

  it('ignores a parent value that is not an http origin', () => {
    const { posted } = boot('?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1&parent=javascript%3Aalert(1)', 'https://shop.example.org/');
    expect(posted[0].target).toBe('https://shop.example.org');
  });

  it('renders with the cdata passed by the SDK', () => {
    const { options } = boot('?sitekey=0x4AAAAAAAPLATFORMINVIS0&cdata=project-1&parent=https%3A%2F%2Fapp.example.com', '');
    expect(options).toMatchObject({ sitekey: '0x4AAAAAAAPLATFORMINVIS0', action: 'submit_feedback', cData: 'project-1' });
  });

  it('renders nothing and posts nothing without cdata', () => {
    const { render, posted } = boot('?sitekey=0x4AAAAAAAPLATFORMINVIS0&parent=https%3A%2F%2Fapp.example.com', '');
    expect(render).not.toHaveBeenCalled();
    expect(posted).toEqual([]);
  });

  it('renders nothing without a sitekey', () => {
    const { render, posted } = boot('?cdata=project-1', '');
    expect(render).not.toHaveBeenCalled();
    expect(posted).toEqual([]);
  });
});
