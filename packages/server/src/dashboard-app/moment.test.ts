// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';

interface NodeFs {
  readFileSync(path: URL): Uint8Array;
}

interface NodeUrl {
  URL: typeof URL;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const { URL: NodeURL } = await vi.importActual<NodeUrl>('node:url');

const POSES = ['typing', 'keymaster', 'big-find', 'celebrate', 'error', 'book-concerned'] as const;

let module: typeof import('./moment');

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  module = await import('./moment');
});

const base = { pose: 'big-find' as const, eyebrow: 'first report', headline: 'First report in.', body: 'Testo sorted it: 1 critical bug, “Saving a recipe fails with a server error”.' };

function button(label: string): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  return node;
}

describe('momentCard structure', () => {
  it('is a region labelled by its headline, which is an h2 by default', () => {
    const { element } = module.momentCard(base);
    expect(element.tagName).toBe('SECTION');
    const heading = element.querySelector('h2')!;
    expect(heading.textContent).toBe('First report in.');
    expect(element.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.id).not.toBe('');
  });

  it('adds agent-moment only when signal is true', () => {
    expect(module.momentCard(base).element.classList.contains('agent-moment')).toBe(false);
    expect(module.momentCard({ ...base, signal: false }).element.classList.contains('agent-moment')).toBe(false);
    expect(module.momentCard({ ...base, signal: true }).element.classList.contains('agent-moment')).toBe(true);
  });

  it('can use an h3 when the page already has an h2 above it', () => {
    const { element } = module.momentCard({ ...base, headingLevel: 3 });
    expect(element.querySelector('h2')).toBeNull();
    expect(element.querySelector('h3')!.textContent).toBe('First report in.');
  });

  it('gives every card its own heading id', () => {
    const first = module.momentCard(base).element.getAttribute('aria-labelledby');
    const second = module.momentCard(base).element.getAttribute('aria-labelledby');
    expect(first).not.toBe(second);
  });

  it('holds the eyebrow, headline and body as given', () => {
    const { element } = module.momentCard(base);
    expect(element.querySelector('.moment-eyebrow')!.textContent).toBe('first report');
    expect(element.querySelector('.moment-headline')!.textContent).toBe(base.headline);
    expect(element.querySelector('.moment-body')!.textContent).toBe(base.body);
  });

  it('puts the actions the caller built after the copy, in order, without wrapping them again', () => {
    const primary = button('Open it');
    const secondary = button('Let Claude Code fix it');
    const { element } = module.momentCard({ ...base, actions: [primary, secondary] });
    const actions = element.querySelector('.moment-actions')!;
    expect([...actions.children]).toEqual([primary, secondary]);
  });

  it('renders no actions row when there are none', () => {
    expect(module.momentCard(base).element.querySelector('.moment-actions')).toBeNull();
  });
});

describe('momentCard artwork', () => {
  it('uses a decorative img from /assets/testo/ for the chosen pose', () => {
    const { element } = module.momentCard(base);
    const image = element.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/assets/testo/testo-big-find.png');
    expect(image.getAttribute('alt')).toBe('');
    expect(element.querySelector('.moment-pose')!.getAttribute('data-pose')).toBe('big-find');
  });

  it.each(POSES)('maps the %s pose to its png', (pose) => {
    const { element } = module.momentCard({ ...base, pose });
    expect(element.querySelector('img')!.getAttribute('src')).toBe(`/assets/testo/testo-${pose}.png`);
  });

  it('offers exactly the six poses of the spec', () => {
    expect(Object.keys(module.MOMENT_POSES).sort()).toEqual([...POSES].sort());
  });

  it('crops to the bounding box plus 4 percent on each side, clamped to the canvas', () => {
    for (const pose of Object.keys(module.MOMENT_POSES) as Array<keyof typeof module.MOMENT_POSES>) {
      const { canvas, box } = module.MOMENT_POSES[pose];
      const crop = module.momentCrop(pose);
      const [aspectWidth, aspectHeight] = crop.aspectRatio.split(' / ').map(Number);
      const left = (-crop.imageLeftPercent * aspectWidth) / 100;
      const top = (-crop.imageTopPercent * aspectHeight) / 100;
      const [boxLeft, boxTop, boxRight, boxBottom] = box;
      const marginX = (boxRight - boxLeft) * 0.04;
      const marginY = (boxBottom - boxTop) * 0.04;
      expect(Math.abs(crop.imageWidthPercent / 100 - canvas / aspectWidth), pose).toBeLessThan(0.001);
      expect(boxLeft - left, pose).toBeGreaterThanOrEqual(Math.min(marginX, boxLeft) - 0.01);
      expect(boxTop - top, pose).toBeGreaterThanOrEqual(Math.min(marginY, boxTop) - 0.01);
      expect(left + aspectWidth - boxRight, pose).toBeGreaterThanOrEqual(Math.min(marginX, canvas - boxRight) - 0.01);
      expect(top + aspectHeight - boxBottom, pose).toBeGreaterThanOrEqual(Math.min(marginY, canvas - boxBottom) - 0.01);
      expect(left, pose).toBeGreaterThanOrEqual(-0.01);
      expect(top, pose).toBeGreaterThanOrEqual(-0.01);
      expect(left + aspectWidth, pose).toBeLessThanOrEqual(canvas + 0.01);
      expect(top + aspectHeight, pose).toBeLessThanOrEqual(canvas + 0.01);
    }
  });

  it('crops the figure to a box well under the canvas, since the art fills only 43 to 56 percent of it', () => {
    for (const pose of Object.keys(module.MOMENT_POSES) as Array<keyof typeof module.MOMENT_POSES>) {
      expect(module.momentCrop(pose).imageWidthPercent, pose).toBeGreaterThan(110);
    }
  });

  it('writes the crop onto the wrapper and the img', () => {
    const { element } = module.momentCard({ ...base, pose: 'error' });
    const crop = module.momentCrop('error');
    expect(element.querySelector('.moment-pose')!.getAttribute('style')).toBe(`aspect-ratio:${crop.aspectRatio}`);
    expect(element.querySelector('img')!.getAttribute('style')).toBe(`width:${crop.imageWidthPercent}%;left:${crop.imageLeftPercent}%;top:${crop.imageTopPercent}%`);
  });

  it('points at artwork that ships, at the canvas size the crop assumes', () => {
    for (const { file, canvas } of Object.values(module.MOMENT_POSES)) {
      const png = fs.readFileSync(new NodeURL(`../../public/assets/testo/${file}`, import.meta.url));
      const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
      expect(String.fromCharCode(...png.subarray(1, 4)), file).toBe('PNG');
      expect([header.getUint32(16), header.getUint32(20)], file).toEqual([canvas, canvas]);
    }
  });
});

describe('momentCard dismiss', () => {
  it('has a real button named Dismiss that shows ×', () => {
    const { element } = module.momentCard(base);
    const dismiss = element.querySelector<HTMLButtonElement>('.moment-dismiss')!;
    expect(dismiss.tagName).toBe('BUTTON');
    expect(dismiss.type).toBe('button');
    expect(dismiss.getAttribute('aria-label')).toBe('Dismiss');
    expect(dismiss.textContent).toBe('×');
  });

  it('takes the label from the caller', () => {
    const { element } = module.momentCard({ ...base, dismissLabel: 'Dismiss first report card' });
    expect(element.querySelector('.moment-dismiss')!.getAttribute('aria-label')).toBe('Dismiss first report card');
  });

  it('removes the card and tells the caller, who owns the focus afterwards', () => {
    const onDismiss = vi.fn();
    const card = module.momentCard({ ...base, onDismiss });
    document.body.append(card.element);
    card.element.querySelector<HTMLButtonElement>('.moment-dismiss')!.click();
    expect(card.element.isConnected).toBe(false);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('can be dismissed from code', () => {
    const onDismiss = vi.fn();
    const card = module.momentCard({ ...base, onDismiss });
    document.body.append(card.element);
    card.dismiss();
    expect(card.element.isConnected).toBe(false);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('puts the dismiss button last in the tab order, after the actions', () => {
    const { element } = module.momentCard({ ...base, actions: [button('Open it')] });
    const focusable = [...element.querySelectorAll('button')].map((node) => node.textContent);
    expect(focusable).toEqual(['Open it', '×']);
  });
});

describe('momentCard announcement', () => {
  it('gives the caller one line to send to the polite region', () => {
    const card = module.momentCard(base);
    expect(card.announcement).toBe(`${base.headline} ${base.body}`);
    expect(card.announcement).not.toContain('\n');
  });

  it('lets the caller word the announcement', () => {
    expect(module.momentCard({ ...base, announcement: 'First report received.' }).announcement).toBe('First report received.');
  });

  it('never announces by itself: no live region inside the card and none created in the page', () => {
    const { element } = module.momentCard(base);
    document.body.append(element);
    expect(element.querySelectorAll('[aria-live], [role="status"], [role="alert"]')).toHaveLength(0);
    expect(document.querySelector('[aria-live]')).toBeNull();
    element.remove();
  });
});
