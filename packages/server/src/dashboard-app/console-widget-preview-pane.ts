import type { WidgetTheme } from '@testosaurus/shared';
import { previewCaption } from './console-widget-model';
import { el } from './dom';
import { segmented } from './ui';
import { mountWidgetPreview } from './widget-preview';
import type { WidgetPreview, WidgetPreviewStage } from './widget-preview';

export type PreviewDevice = 'desktop' | 'mobile';

export interface PreviewPane {
  root: HTMLElement;
  frame: HTMLElement;
  update(theme: WidgetTheme, showBranding: boolean): void;
  setStage(stage: WidgetPreviewStage): void;
  stage(): WidgetPreviewStage;
  device(): PreviewDevice;
  destroy(): void;
}

export interface PreviewPaneOptions {
  theme: WidgetTheme;
  showBranding: boolean;
  stage: WidgetPreviewStage;
}

export function createPreviewPane(options: PreviewPaneOptions): PreviewPane {
  let theme = options.theme;
  let showBranding = options.showBranding;
  let stage = options.stage;
  let device: PreviewDevice = 'desktop';

  const frame = el('div', { id: 'widget-preview', class: 'cxw-frame', 'data-device': device, 'data-stage': stage });
  let live: WidgetPreview | null = mountWidgetPreview(frame, { theme, showBranding, stage });
  const caption = el('p', { class: 'cxw-caption', text: previewCaption(theme) });

  const stages = segmented({
    label: 'preview stage',
    options: [
      { value: 'welcome', label: 'welcome' },
      { value: 'consent', label: 'consent' },
      { value: 'compose', label: 'compose' },
      { value: 'success', label: 'success' }
    ],
    value: stage,
    onChange: (value) => {
      stage = value as WidgetPreviewStage;
      paint();
    }
  });
  const sizes = segmented({
    label: 'preview size',
    options: [
      { value: 'desktop', label: 'desktop' },
      { value: 'mobile', label: 'mobile' }
    ],
    value: device,
    onChange: (value) => {
      device = value as PreviewDevice;
      paint();
    }
  });

  const body = el('div', { class: 'cxw-preview-body', id: 'cxw-preview-body' }, [
    stages.root,
    frame,
    caption,
    el('p', { class: 'cxw-note', text: 'Try it here. This preview never captures or sends data.' })
  ]);
  const toggle = el('button', { type: 'button', class: 'cxw-preview-toggle', 'aria-expanded': 'true', 'aria-controls': body.id }, [
    el('span', { class: 'cxw-chevron', 'aria-hidden': 'true', text: '▸' }),
    el('span', { text: 'preview' })
  ]);
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
  });
  const heading = el('h2', { class: 'cxw-preview-heading' }, [el('span', { class: 'cxw-preview-title', text: 'preview' }), toggle]);
  const root = el('section', { class: 'cxw-preview', 'aria-label': 'widget preview' }, [
    el('div', { class: 'cxw-preview-head' }, [heading, sizes.root]),
    body
  ]);

  const paint = (): void => {
    live?.update({ theme, showBranding, stage });
    frame.dataset.device = device;
    frame.dataset.stage = stage;
    stages.setValue(stage);
    caption.textContent = previewCaption(theme);
  };

  return {
    root,
    frame,
    update: (nextTheme, nextBranding) => {
      theme = nextTheme;
      showBranding = nextBranding;
      paint();
    },
    setStage: (next) => {
      stage = next;
      paint();
    },
    stage: () => stage,
    device: () => device,
    destroy: () => {
      live?.destroy();
      live = null;
    }
  };
}
