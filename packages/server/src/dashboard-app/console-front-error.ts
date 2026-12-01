import { supportAddress } from './site-address';
import { shadow } from './state';

const FAILURE_CSS = `
[data-front-failure] { box-sizing: border-box; display: grid; align-content: center; justify-items: start; gap: 12px; min-height: 100dvh; margin: 0 auto; max-width: 560px; padding: 32px 16px; color-scheme: light dark; background: Canvas; color: CanvasText; font: 16px / 1.5 Inter, system-ui, sans-serif; overflow-wrap: anywhere; }
:host([data-theme="dark"]) [data-front-failure] { color-scheme: dark; }
:host([data-theme="light"]) [data-front-failure] { color-scheme: light; }
[data-front-failure] .front-failure-eyebrow { margin: 0; color: GrayText; font: 12px / 1.4 "JetBrains Mono", ui-monospace, monospace; text-transform: lowercase; }
[data-front-failure] h1 { margin: 0; font: 600 24px / 1.25 Inter, system-ui, sans-serif; }
[data-front-failure] p { margin: 0; }
[data-front-failure] a { color: LinkText; }
[data-front-failure] #front-retry { box-sizing: border-box; min-height: 44px; margin-top: 12px; padding: 0 20px; border: 1px solid ButtonBorder; border-radius: 6px; background: ButtonFace; color: ButtonText; font: 600 16px / 1.25 Inter, system-ui, sans-serif; cursor: pointer; }
[data-front-failure] #front-retry:focus-visible { outline: 2px solid CanvasText; outline-offset: 2px; }
`;

let failureSheet: CSSStyleSheet | null = null;

function failureSheets(): CSSStyleSheet[] {
  if (!failureSheet) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(FAILURE_CSS);
      failureSheet = sheet;
    } catch {
      return [];
    }
  }
  return [failureSheet];
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function hidden(text: string): HTMLSpanElement {
  const span = node('span', text);
  span.setAttribute('aria-hidden', 'true');
  return span;
}

export function showFrontDoorFailure(retry: () => void): void {
  const root = node('main');
  root.setAttribute('data-front-failure', '');
  const eyebrow = node('p', 'error');
  eyebrow.className = 'front-failure-eyebrow';
  const heading = node('h1');
  heading.append(hidden('› '), "couldn't open this page");
  const body = node('p', 'Something went wrong on our side while loading this page. Reload to try again. If it keeps happening, write to ');
  body.setAttribute('role', 'alert');
  const address = supportAddress();
  const support = node('a', address);
  support.href = `mailto:${address}`;
  body.append(support, '.');
  const reload = node('button', 'Reload');
  reload.id = 'front-retry';
  reload.type = 'button';
  reload.append(hidden(' ⏎'));
  reload.addEventListener('click', () => {
    const own = failureSheet;
    root.remove();
    shadow.adoptedStyleSheets = shadow.adoptedStyleSheets.filter((sheet) => sheet !== own);
    retry();
  }, { once: true });
  root.append(eyebrow, heading, body, reload);
  shadow.replaceChildren(root);
  shadow.adoptedStyleSheets = failureSheets();
  reload.focus();
}
