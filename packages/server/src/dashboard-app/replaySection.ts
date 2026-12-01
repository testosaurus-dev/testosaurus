import rrwebPlayer from 'rrweb-player';
import type { eventWithTime } from 'rrweb';

declare const __PLAYER_STYLES__: string;

const META_EVENT_TYPE = 4;
const FALLBACK_ASPECT_RATIO = 9 / 16;
const MAX_VIEWPORT_HEIGHT_SHARE = 0.6;

const PLAYER_THEME = [
  '#replay-container{overflow:hidden;max-width:100%;container-type:inline-size}',
  '.rr-player{float:none !important;background:var(--surface) !important;color:var(--text);outline:1px solid var(--line);outline-offset:-1px;border-radius:8px !important;box-shadow:none !important}',
  '.rr-player__frame{border-radius:8px 8px 0 0}',
  '.rr-controller{background:var(--surface) !important;color:var(--text);box-shadow:inset 0 1px 0 var(--line);border-radius:0 0 8px 8px !important}',
  '.rr-timeline{width:calc(100% - 24px) !important}',
  '.rr-timeline__time{width:auto !important;min-width:64px;color:var(--text-muted) !important;font-variant-numeric:tabular-nums}',
  '.rr-progress{background:var(--line) !important;border-top-color:var(--surface) !important;border-bottom-color:var(--surface) !important}',
  '.rr-progress__step{background:var(--primary) !important;opacity:.45}',
  '.rr-progress__handler{background:var(--primary) !important}',
  '.rr-controller__btns{flex-wrap:wrap;max-width:100%;row-gap:2px}',
  '@container (max-width: 300px){.rr-controller__btns button{width:26px !important;height:26px !important}.rr-controller .switch .label{margin:0 4px !important}}',
  '.rr-controller__btns button{color:var(--text) !important}',
  '.rr-controller__btns button svg{fill:currentColor}',
  '.rr-controller__btns button:active{background:var(--line) !important}',
  '.rr-controller__btns button.active{color:var(--primary-ink) !important;background:var(--primary) !important}',
  '.rr-controller .switch .label{color:var(--text-muted)}',
  '.rr-controller .switch label:before{background:var(--line) !important}',
  '.rr-controller .switch input[type=checkbox]:checked + label:before{background:var(--primary) !important}'
].join('\n');

interface PlayerSize {
  width: number;
  height: number;
}

interface ReplayPlayer {
  $set(props: PlayerSize): void;
  triggerResize(): void;
}

function injectPlayerStyles(shadowRoot: ShadowRoot): void {
  if (shadowRoot.getElementById('replay-player-styles')) return;
  const base = document.createElement('style');
  base.id = 'replay-player-styles';
  base.textContent = __PLAYER_STYLES__;
  const theme = document.createElement('style');
  theme.textContent = PLAYER_THEME;
  shadowRoot.append(base, theme);
}

function recordedAspectRatio(events: eventWithTime[]): number {
  const meta = events.find((event) => event.type === META_EVENT_TYPE) as { data?: { width?: unknown; height?: unknown } } | undefined;
  const width = Number(meta?.data?.width);
  const height = Number(meta?.data?.height);
  return width > 0 && height > 0 ? height / width : FALLBACK_ASPECT_RATIO;
}

function playerSize(container: HTMLElement, aspectRatio: number): PlayerSize {
  const width = container.clientWidth;
  return { width, height: Math.min(Math.round(width * aspectRatio), Math.round(window.innerHeight * MAX_VIEWPORT_HEIGHT_SHARE)) };
}

export function mountReplay(container: HTMLElement, events: unknown[], shadowRoot: ShadowRoot): void {
  injectPlayerStyles(shadowRoot);
  const replayEvents = events as eventWithTime[];
  const aspectRatio = recordedAspectRatio(replayEvents);
  let player: ReplayPlayer | null = null;
  let applied: PlayerSize = { width: 0, height: 0 };
  const sync = (): void => {
    if (!container.isConnected) {
      observer.disconnect();
      return;
    }
    if (document.fullscreenElement) return;
    const size = playerSize(container, aspectRatio);
    if (size.width <= 0 || (size.width === applied.width && size.height === applied.height)) return;
    applied = size;
    if (!player) {
      container.replaceChildren();
      player = new rrwebPlayer({ target: container, props: { events: replayEvents, ...size, showController: true, skipInactive: true } }) as unknown as ReplayPlayer;
      return;
    }
    player.$set(size);
    player.triggerResize();
  };
  const observer = new ResizeObserver(() => requestAnimationFrame(sync));
  observer.observe(container);
  sync();
}
