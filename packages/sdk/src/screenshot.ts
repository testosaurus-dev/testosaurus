import type { ScreenshotStatus } from '@testosaurus/shared';
import { loadHtml2canvas } from './vendor';

export type ScreenshotFailure = Extract<ScreenshotStatus, 'capture_failed' | 'too_large'>;

export const SCREENSHOT_BYTE_BUDGET = 1_900_000;

const MAX_HALF_SIZE_REDRAWS = 3;
const MAX_SCALE = 1.5;
const MASK_CHARACTER = '•';
const UNMASKED_INPUT_TYPES = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
const MASKED_TEXT_SELECTOR = '[contenteditable]:not([contenteditable="false"]), [data-testosaurus-mask], .rr-mask';

function isExcludedFromScreenshot(element: Element): boolean {
  return element.id === 'testosaurus-root' || element.hasAttribute('data-testosaurus-block') || element.classList.contains('rr-block');
}

function mask(value: string): string {
  return value.replace(/\S/g, MASK_CHARACTER);
}

function maskTextNodes(node: Node): void {
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) child.nodeValue = mask(child.nodeValue ?? '');
    else maskTextNodes(child);
  });
  const shadowRoot = (node as Partial<Element>).shadowRoot;
  if (shadowRoot) maskTextNodes(shadowRoot);
}

function maskRoot(root: Document | ShadowRoot): void {
  root.querySelectorAll('input').forEach((input) => {
    if (!UNMASKED_INPUT_TYPES.has(input.type.toLowerCase())) input.value = mask(input.value);
  });
  root.querySelectorAll('textarea').forEach((textarea) => {
    textarea.value = mask(textarea.value);
  });
  root.querySelectorAll('select').forEach((select) => {
    Array.from(select.options).forEach((option) => {
      option.text = mask(option.text);
    });
  });
  root.querySelectorAll(MASKED_TEXT_SELECTOR).forEach(maskTextNodes);
  root.querySelectorAll('*').forEach((element) => {
    if (element.shadowRoot) maskRoot(element.shadowRoot);
  });
}

function maskClonedDocument(clone: Document): void {
  maskRoot(clone);
}

function pngBytes(dataUrl: string): number {
  return Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);
}

function redrawAtHalfSize(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const smaller = document.createElement('canvas');
  smaller.width = Math.max(1, Math.round(canvas.width / 2));
  smaller.height = Math.max(1, Math.round(canvas.height / 2));
  const context = smaller.getContext('2d');
  if (!context) return null;
  context.drawImage(canvas, 0, 0, smaller.width, smaller.height);
  return smaller;
}

function encodeWithinBudget(canvas: HTMLCanvasElement): string | null {
  let current = canvas;
  for (let redraws = 0; ; redraws++) {
    const dataUrl = current.toDataURL('image/png');
    if (pngBytes(dataUrl) <= SCREENSHOT_BYTE_BUDGET) return dataUrl;
    const smaller = redraws < MAX_HALF_SIZE_REDRAWS ? redrawAtHalfSize(current) : null;
    if (!smaller) return null;
    current = smaller;
  }
}

export async function captureScreenshot(onFailure: (status: ScreenshotFailure) => void = () => {}): Promise<string | null> {
  let canvas: HTMLCanvasElement;
  try {
    const html2canvas = await loadHtml2canvas();
    canvas = await html2canvas(document.documentElement, {
      useCORS: true,
      logging: false,
      x: window.scrollX,
      y: window.scrollY,
      width: window.innerWidth,
      height: window.innerHeight,
      windowWidth: document.documentElement.clientWidth,
      windowHeight: document.documentElement.clientHeight,
      scale: Math.min(window.devicePixelRatio || 1, MAX_SCALE),
      ignoreElements: isExcludedFromScreenshot,
      onclone: maskClonedDocument
    });
  } catch (error) {
    console.warn('[testosaurus] Screenshot capture failed; the report is sent without it.', error);
    onFailure('capture_failed');
    return null;
  }
  const dataUrl = encodeWithinBudget(canvas);
  if (!dataUrl) {
    console.warn('[testosaurus] Screenshot is larger than the upload limit even at reduced size; the report is sent without it.');
    onFailure('too_large');
  }
  return dataUrl;
}
