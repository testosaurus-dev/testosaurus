import type { WidgetTheme } from '@testosaurus/shared';
import { buildWidgetMarkup } from '../../../sdk/src/widget-views';

export type WidgetPreviewStage = 'launcher' | 'welcome' | 'consent' | 'compose' | 'success';

export interface WidgetPreviewState {
  theme: WidgetTheme;
  showBranding: boolean;
  stage: WidgetPreviewStage;
}

export interface WidgetPreview {
  update: (state: WidgetPreviewState) => void;
  destroy: () => void;
}

const PREVIEW_STYLES = `
:host { display: block; width: 100%; height: 100%; position: relative; container-type: size; overflow: hidden; }
#root { position: absolute; max-height: calc(100cqh - 8px); gap: 10px; }
#root.br { right: 12px; bottom: 0; } #root.bl { left: 12px; bottom: 0; }
#root.launcher-dino:has(> div:not([hidden])) { padding-bottom: 0; }
#root.launcher-dino #fab { position: relative; bottom: 0; }
#panel { width: min(360px, calc(100cqw - 24px)); max-width: calc(100cqw - 24px); max-height: calc(100cqh - var(--tsto-clearance)); }
#welcome, #consent, #replay-consent { max-width: calc(100cqw - 24px); }
#root.consent-prompts { max-height: calc(100cqh - 8px); overflow-y: auto; }
#root.consent-prompts #panel { max-height: calc(100cqh - var(--tsto-clearance) - 210px); flex-shrink: 0; }
#consent, #replay-consent { width: min(360px, calc(100cqw - 24px)); flex-shrink: 0; }
@container (max-width: 480px) {
  #root.launcher-dino { min-width: 112px; }
  #root.launcher-dino #fab { width: 112px; height: 88px; }
  #root.launcher-dino #fab-body, #root.launcher-dino #fab-hands { width: 112px; }
  #root.launcher-dino #fab-hit { left: 11px; width: 64px; height: 52px; }
  #panel { padding-inline: 18px; border-radius: 16px; }
  #header .icon-btn { width: 40px; height: 40px; }
  #raw { font-size: 16px; min-height: 100px; }
  .tag { min-height: 36px; }
}
`;

export function mountWidgetPreview(container: HTMLElement, initial: WidgetPreviewState): WidgetPreview {
  const host = document.createElement('div');
  host.style.cssText = 'display:block;position:relative;width:100%;height:100%;';
  const root = host.attachShadow({ mode: 'open' });
  container.append(host);
  let destroyed = false;
  const render = (state: WidgetPreviewState): void => {
    if (destroyed) return;
    root.innerHTML = buildWidgetMarkup({ position: state.theme.position, theme: state.theme, mode: 'passive', showBranding: state.showBranding, activeConsentState: 'denied', showWelcome: true }) + `<style>${PREVIEW_STYLES}</style>`;
    const find = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
    const panel = find<HTMLElement>('#panel');
    const fab = find<HTMLButtonElement>('#fab');
    const raw = find<HTMLTextAreaElement>('#raw');
    const welcome = find<HTMLElement>('#welcome');
    const consentScreen = find<HTMLElement>('#consent-screen');
    const form = find<HTMLElement>('#panel-form');
    const status = find<HTMLElement>('#status');
    const submit = find<HTMLButtonElement>('#submit');
    const prompts = Array.from(root.querySelectorAll<HTMLElement>('#consent, #replay-consent'));
    const inline = root.querySelector<HTMLElement>('#consent-inline');
    let screenshot = false;
    let replay = false;
    let consentDone = state.stage === 'compose' || state.stage === 'success';
    const syncCapture = (): void => {
      const label = root.querySelector<HTMLElement>('#capture-state');
      if (label) label.textContent = `Screenshot ${screenshot ? 'on' : 'off'} · Replay ${replay ? 'on' : 'off'}`;
      const screenshotToggle = root.querySelector<HTMLInputElement>('[data-consent-toggle="screenshot"]');
      const replayToggle = root.querySelector<HTMLInputElement>('[data-consent-toggle="video"]');
      if (screenshotToggle) screenshotToggle.checked = screenshot;
      if (replayToggle) replayToggle.checked = replay;
    };
    const showForm = (): void => {
      consentScreen.hidden = true;
      form.hidden = false;
      prompts.forEach((prompt) => {
        prompt.hidden = true;
      });
      find<HTMLElement>('#root').classList.remove('consent-prompts');
      if (inline) inline.hidden = false;
      raw.focus();
    };
    const openPanel = (): void => {
      panel.hidden = false;
      welcome.hidden = true;
      fab.classList.add('open');
      fab.setAttribute('aria-expanded', 'true');
    };
    const askConsent = (): void => {
      if (state.theme.consentStyle === 'wizard') {
        consentScreen.hidden = false;
        form.hidden = true;
        consentScreen.querySelector<HTMLButtonElement>('button')?.focus();
      } else if (state.theme.consentStyle === 'prompts') {
        prompts.forEach((prompt) => {
          prompt.hidden = false;
        });
        find<HTMLElement>('#root').classList.add('consent-prompts');
        prompts[0]?.querySelector<HTMLButtonElement>('button')?.focus();
      } else showForm();
    };
    const closePanel = (): void => {
      panel.hidden = true;
      prompts.forEach((prompt) => {
        prompt.hidden = true;
      });
      fab.classList.remove('open');
      fab.setAttribute('aria-expanded', 'false');
      fab.focus();
    };
    welcome.hidden = state.stage !== 'welcome';
    fab.classList.toggle('attention', state.stage === 'welcome');
    consentScreen.hidden = state.stage !== 'consent' || state.theme.consentStyle !== 'wizard';
    form.hidden = !consentScreen.hidden;
    if (inline) inline.hidden = false;
    if (state.stage !== 'launcher' && state.stage !== 'welcome') openPanel();
    if (state.stage === 'consent' && state.theme.consentStyle === 'prompts') {
      prompts.forEach((prompt) => {
        prompt.hidden = false;
      });
      find<HTMLElement>('#root').classList.add('consent-prompts');
    }
    if (state.stage === 'success') {
      status.textContent = 'Thanks — report sent. Preview only.';
      find<HTMLElement>('#testo-result').classList.add('visible');
    }
    syncCapture();
    const openFromLauncher = (): void => {
      openPanel();
      if (consentDone) showForm();
      else askConsent();
    };
    fab.addEventListener('focus', () => fab.classList.remove('peek'));
    fab.addEventListener('click', () => {
      fab.classList.remove('peek');
      if (panel.hidden) openFromLauncher();
      else closePanel();
    });
    find<HTMLButtonElement>('#close-panel').addEventListener('click', closePanel);
    find<HTMLButtonElement>('#pin').addEventListener('click', (event) => {
      const pin = event.currentTarget as HTMLElement;
      const pinned = pin.getAttribute('aria-pressed') !== 'true';
      pin.setAttribute('aria-pressed', String(pinned));
      pin.classList.toggle('active', pinned);
    });
    root.querySelectorAll<HTMLElement>('[data-welcome-choice]').forEach((choice) => choice.addEventListener('click', () => {
      welcome.hidden = true;
      fab.classList.remove('attention');
      if (choice.dataset.welcomeChoice === 'yes') openFromLauncher();
      else fab.classList.add('peek');
    }));
    consentScreen.querySelectorAll<HTMLButtonElement>('button').forEach((button) => button.addEventListener('click', () => {
      screenshot = button.id !== 'consent-skip';
      replay = button.id === 'consent-accept';
      consentDone = true;
      syncCapture();
      showForm();
    }));
    prompts.forEach((prompt) => prompt.querySelectorAll<HTMLButtonElement>('button').forEach((button) => button.addEventListener('click', () => {
      if (prompt.id === 'consent') screenshot = button.dataset.choice === 'yes';
      else replay = button.dataset.replayChoice === 'yes';
      syncCapture();
      prompt.hidden = true;
      const next = prompts.find((item) => !item.hidden);
      if (next) next.querySelector<HTMLButtonElement>('button')?.focus();
      else {
        consentDone = true;
        showForm();
      }
    })));
    root.querySelector<HTMLButtonElement>('#capture-settings')?.addEventListener('click', askConsent);
    root.querySelectorAll<HTMLInputElement>('[data-consent-toggle]').forEach((toggle) => toggle.addEventListener('change', () => {
      if (toggle.dataset.consentToggle === 'screenshot') screenshot = toggle.checked;
      else replay = toggle.checked;
      syncCapture();
    }));
    root.querySelectorAll<HTMLButtonElement>('.tag').forEach((tag) => tag.addEventListener('click', () => {
      const pressed = tag.getAttribute('aria-pressed') !== 'true';
      tag.setAttribute('aria-pressed', String(pressed));
      tag.classList.toggle('active', pressed);
    }));
    raw.addEventListener('input', () => {
      submit.disabled = raw.value.trim().length === 0;
    });
    submit.addEventListener('click', () => {
      status.textContent = 'Preview only — no report was sent.';
      find<HTMLElement>('#testo-result').classList.add('visible');
    });
    host.onkeydown = (event) => {
      if (event.key === 'Escape' && !panel.hidden) {
        event.stopPropagation();
        closePanel();
      }
    };
    root.querySelector<HTMLAnchorElement>('#branding')?.addEventListener('click', (event) => event.preventDefault());
  };
  render(initial);
  return {
    update: render,
    destroy: () => {
      destroyed = true;
      host.remove();
    }
  };
}
