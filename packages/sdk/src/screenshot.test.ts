import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html2canvas from 'html2canvas-pro';
import { SCREENSHOT_BYTE_BUDGET, captureScreenshot } from './screenshot';

vi.mock('html2canvas-pro', () => ({
  default: vi.fn()
}));

type RenderOptions = NonNullable<Parameters<typeof html2canvas>[1]>;

const render = vi.mocked(html2canvas);

function dataUrlOfBytes(bytes: number): string {
  return `data:image/png;base64,${'A'.repeat(Math.ceil((bytes * 4) / 3))}`;
}

function fakeCanvas(dataUrl: string, width = 1600, height = 1000): HTMLCanvasElement {
  return { width, height, toDataURL: vi.fn(() => dataUrl) } as unknown as HTMLCanvasElement;
}

function renderOptions(): RenderOptions {
  return render.mock.calls[0][1] as RenderOptions;
}

function clonedDocument(markup: string): Document {
  const clone = document.implementation.createHTMLDocument('clone');
  clone.body.innerHTML = markup;
  return clone;
}

describe('captureScreenshot', () => {
  beforeEach(() => {
    render.mockReset();
    window.innerWidth = 1280;
    window.innerHeight = 720;
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('captures the viewport of the document element with html2canvas-pro', async () => {
    render.mockResolvedValue(fakeCanvas('data:image/png;base64,abc'));
    expect(await captureScreenshot()).toBe('data:image/png;base64,abc');
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][0]).toBe(document.documentElement);
    expect(renderOptions()).toMatchObject({
      useCORS: true,
      logging: false,
      x: window.scrollX,
      y: window.scrollY,
      width: 1280,
      height: 720,
      windowWidth: document.documentElement.clientWidth,
      windowHeight: document.documentElement.clientHeight,
      scale: 1.5
    });
  });

  it('leaves out the widget and blocked elements', async () => {
    render.mockResolvedValue(fakeCanvas('data:image/png;base64,abc'));
    await captureScreenshot();
    const ignore = renderOptions().ignoreElements!;
    const element = (markup: string): Element => {
      const holder = document.createElement('div');
      holder.innerHTML = markup;
      return holder.firstElementChild!;
    };
    expect(ignore(element('<div id="testosaurus-root"></div>'))).toBe(true);
    expect(ignore(element('<section data-testosaurus-block></section>'))).toBe(true);
    expect(ignore(element('<div class="card rr-block"></div>'))).toBe(true);
    expect(ignore(element('<div class="card"></div>'))).toBe(false);
  });

  it('masks typed values, editable text and marked elements in the clone but keeps labels', async () => {
    render.mockResolvedValue(fakeCanvas('data:image/png;base64,abc'));
    await captureScreenshot();
    const clone = clonedDocument(`
      <input id="name" value="Jane Doe">
      <input id="card" type="tel" value="4242 4242">
      <input id="agree" type="checkbox" value="yes">
      <button id="pay">Pay now</button>
      <input id="submit" type="submit" value="Send">
      <textarea id="note">line one
two</textarea>
      <select id="plan"><option>Free</option><option selected>Business</option></select>
      <div id="editor" contenteditable="true"><p>typed <b>text</b></p></div>
      <div id="static" contenteditable="false">static copy</div>
      <span id="email" data-testosaurus-mask>jane@example.com</span>
      <span id="iban" class="rr-mask">DE89 3704</span>
      <h1 id="heading">Checkout</h1>
    `);
    renderOptions().onclone!(clone, clone.documentElement);
    const value = (id: string): string => (clone.getElementById(id) as HTMLInputElement).value;
    const text = (id: string): string => clone.getElementById(id)!.textContent ?? '';
    expect(value('name')).toBe('•••• •••');
    expect(value('card')).toBe('•••• ••••');
    expect(value('agree')).toBe('yes');
    expect(value('submit')).toBe('Send');
    expect(text('pay')).toBe('Pay now');
    expect(value('note')).toBe('•••• •••\n•••');
    const plan = clone.getElementById('plan') as HTMLSelectElement;
    expect(plan.options[plan.selectedIndex].text).toBe('••••••••');
    expect(text('editor')).toBe('••••• ••••');
    expect(text('static')).toBe('static copy');
    expect(text('email')).toBe('••••••••••••••••');
    expect(text('iban')).toBe('•••• ••••');
    expect(text('heading')).toBe('Checkout');
  });

  it('masks typed values and marked text inside open shadow roots of custom elements', async () => {
    render.mockResolvedValue(fakeCanvas('data:image/png;base64,abc'));
    await captureScreenshot();
    const clone = clonedDocument('<div id="card-field"></div><p id="outside">Card</p>');
    const shadow = clone.getElementById('card-field')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<label>Card</label><input id="card" value="4242 4242 4242 4242"><span id="name" data-testosaurus-mask>Jane Doe</span><div id="nested"></div>';
    const nested = shadow.getElementById('nested')!.attachShadow({ mode: 'open' });
    nested.innerHTML = '<textarea id="note">secret note</textarea><div id="editor" contenteditable="true">typed</div>';
    renderOptions().onclone!(clone, clone.documentElement);
    expect((shadow.getElementById('card') as HTMLInputElement).value).toBe('•••• •••• •••• ••••');
    expect(shadow.getElementById('name')!.textContent).toBe('•••• •••');
    expect(shadow.querySelector('label')!.textContent).toBe('Card');
    expect((nested.getElementById('note') as HTMLTextAreaElement).value).toBe('•••••• ••••');
    expect(nested.getElementById('editor')!.textContent).toBe('•••••');
    expect(clone.getElementById('outside')!.textContent).toBe('Card');
  });

  it('masks shadow text inside a marked element', async () => {
    render.mockResolvedValue(fakeCanvas('data:image/png;base64,abc'));
    await captureScreenshot();
    const clone = clonedDocument('<section data-testosaurus-mask><div id="badge"></div></section>');
    const shadow = clone.getElementById('badge')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<b>jane@example.com</b>';
    renderOptions().onclone!(clone, clone.documentElement);
    expect(shadow.textContent).toBe('••••••••••••••••');
  });

  it('redraws at half size until the PNG fits the upload budget', async () => {
    const original = fakeCanvas(dataUrlOfBytes(SCREENSHOT_BYTE_BUDGET * 3));
    render.mockResolvedValue(original);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    const small = dataUrlOfBytes(SCREENSHOT_BYTE_BUDGET - 1000);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) {
      return this.width <= 400 ? small : dataUrlOfBytes(SCREENSHOT_BYTE_BUDGET + 1);
    });
    expect(await captureScreenshot()).toBe(small);
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(drawImage.mock.calls[0]).toEqual([original, 0, 0, 800, 500]);
    expect(drawImage.mock.calls[1].slice(1)).toEqual([0, 0, 400, 250]);
  });

  it('reports too_large and warns after three half-size redraws', async () => {
    render.mockResolvedValue(fakeCanvas(dataUrlOfBytes(SCREENSHOT_BYTE_BUDGET * 100)));
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(dataUrlOfBytes(SCREENSHOT_BYTE_BUDGET + 1));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onFailure = vi.fn();
    expect(await captureScreenshot(onFailure)).toBeNull();
    expect(drawImage).toHaveBeenCalledTimes(3);
    expect(onFailure).toHaveBeenCalledWith('too_large');
    expect(warn).toHaveBeenCalled();
  });

  it('reports capture_failed and warns when html2canvas-pro throws', async () => {
    render.mockRejectedValue(new Error('unsupported color function'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onFailure = vi.fn();
    expect(await captureScreenshot(onFailure)).toBeNull();
    expect(onFailure).toHaveBeenCalledWith('capture_failed');
    expect(warn.mock.calls[0].join(' ')).toContain('unsupported color function');
  });
});
