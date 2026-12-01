import { el } from './dom';

export interface MomentPoseArtwork {
  file: string;
  canvas: number;
  box: readonly [left: number, top: number, right: number, bottom: number];
}

export const MOMENT_POSES = {
  typing: { file: 'testo-typing.png', canvas: 1024, box: [82, 120, 845, 925] },
  keymaster: { file: 'testo-keymaster.png', canvas: 512, box: [66, 62, 439, 416] },
  'big-find': { file: 'testo-big-find.png', canvas: 512, box: [82, 36, 430, 475] },
  celebrate: { file: 'testo-celebrate.png', canvas: 512, box: [112, 77, 402, 438] },
  error: { file: 'testo-error.png', canvas: 512, box: [116, 105, 387, 413] },
  'book-concerned': { file: 'testo-book-concerned.png', canvas: 512, box: [69, 97, 467, 427] }
} as const satisfies Record<string, MomentPoseArtwork>;

export type MomentPose = keyof typeof MOMENT_POSES;

export const MOMENT_CROP_MARGIN = 0.04;

export interface MomentCrop {
  aspectRatio: string;
  imageWidthPercent: number;
  imageLeftPercent: number;
  imageTopPercent: number;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

export function momentCrop(pose: MomentPose): MomentCrop {
  const { canvas, box } = MOMENT_POSES[pose];
  const [left, top, right, bottom] = box;
  const marginX = (right - left) * MOMENT_CROP_MARGIN;
  const marginY = (bottom - top) * MOMENT_CROP_MARGIN;
  const cropLeft = Math.max(0, left - marginX);
  const cropTop = Math.max(0, top - marginY);
  const width = Math.min(canvas, right + marginX) - cropLeft;
  const height = Math.min(canvas, bottom + marginY) - cropTop;
  return {
    aspectRatio: `${round(width)} / ${round(height)}`,
    imageWidthPercent: round((canvas / width) * 100),
    imageLeftPercent: round((-cropLeft / width) * 100),
    imageTopPercent: round((-cropTop / height) * 100)
  };
}

export interface MomentCardOptions {
  pose: MomentPose;
  eyebrow: string;
  headline: string;
  body: string;
  actions?: Node[];
  headingLevel?: 2 | 3;
  dismissLabel?: string;
  announcement?: string;
  onDismiss?: () => void;
  signal?: boolean;
}

export interface MomentCard {
  element: HTMLElement;
  announcement: string;
  dismiss(): void;
}

let momentSequence = 0;

export function momentCard(options: MomentCardOptions): MomentCard {
  const crop = momentCrop(options.pose);
  const headlineId = `moment-headline-${++momentSequence}`;

  const image = el('img', {
    src: `/assets/testo/${MOMENT_POSES[options.pose].file}`,
    alt: '',
    decoding: 'async',
    style: `width:${crop.imageWidthPercent}%;left:${crop.imageLeftPercent}%;top:${crop.imageTopPercent}%`
  });
  const pose = el('div', { class: 'moment-pose', 'data-pose': options.pose, style: `aspect-ratio:${crop.aspectRatio}` }, [image]);

  const headline = el(options.headingLevel === 3 ? 'h3' : 'h2', { class: 'moment-headline', id: headlineId, text: options.headline });
  const copy = el('div', { class: 'moment-copy' }, [
    el('p', { class: 'moment-eyebrow', text: options.eyebrow }),
    headline,
    el('p', { class: 'moment-body', text: options.body })
  ]);
  if (options.actions?.length) {
    const actions = el('div', { class: 'moment-actions' });
    actions.append(...options.actions);
    copy.append(actions);
  }

  const dismissButton = el('button', { type: 'button', class: 'moment-dismiss', 'aria-label': options.dismissLabel ?? 'Dismiss', text: '×' });
  const element = el('section', { class: options.signal ? 'moment-card agent-moment' : 'moment-card', 'aria-labelledby': headlineId }, [pose, copy, dismissButton]);

  function dismiss(): void {
    element.remove();
    options.onDismiss?.();
  }
  dismissButton.addEventListener('click', dismiss);

  return { element, announcement: options.announcement ?? `${options.headline} ${options.body}`, dismiss };
}
