// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const player = vi.hoisted(() => ({
  instances: [] as Array<{ options: { target: HTMLElement; props: Record<string, unknown> }; $set: ReturnType<typeof vi.fn>; triggerResize: ReturnType<typeof vi.fn> }>
}));

vi.mock('rrweb-player', () => ({
  default: vi.fn().mockImplementation(function (this: unknown, options: { target: HTMLElement; props: Record<string, unknown> }) {
    const instance = { options, $set: vi.fn(), triggerResize: vi.fn() };
    player.instances.push(instance);
    return instance;
  })
}));

vi.mock('rrweb-player/dist/style.css', () => ({}));

class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnect = vi.fn();
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.all.push(this);
  }
  observe(target: Element): void {
    this.observed.push(target);
  }
  unobserve(): void {}
  fire(): void {
    this.callback([], this as unknown as ResizeObserver);
    flushFrames();
  }
}

let frames: FrameRequestCallback[] = [];

function flushFrames(): void {
  const pending = frames;
  frames = [];
  pending.forEach((frame) => frame(0));
}

const meta = (width: number, height: number) => ({ type: 4, data: { href: 'https://x.test/', width, height }, timestamp: 1 });
const snapshot = { type: 2, data: {}, timestamp: 2 };

function setWidth(element: HTMLElement, width: number): void {
  Object.defineProperty(element, 'clientWidth', { configurable: true, get: () => width });
}

function mountTarget(): { container: HTMLElement; shadow: ShadowRoot } {
  const host = document.createElement('div');
  document.body.append(host);
  const shadow = host.attachShadow({ mode: 'open' });
  const container = document.createElement('div');
  container.id = 'replay-container';
  shadow.append(container);
  return { container, shadow };
}

describe('mountReplay', () => {
  let mountReplay: typeof import('./replaySection').mountReplay;

  beforeEach(async () => {
    player.instances.length = 0;
    FakeResizeObserver.all = [];
    frames = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
    vi.stubGlobal('__PLAYER_STYLES__', '.rr-player{float:left}');
    window.innerHeight = 1000;
    mountReplay = (await import('./replaySection')).mountReplay;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('waits until the container has a width before building the player', () => {
    const { container, shadow } = mountTarget();
    setWidth(container, 0);
    mountReplay(container, [meta(1280, 800), snapshot], shadow);
    expect(player.instances).toHaveLength(0);
    const observer = FakeResizeObserver.all[0];
    expect(observer.observed).toContain(container);
    observer.fire();
    expect(player.instances).toHaveLength(0);
    setWidth(container, 480);
    observer.fire();
    expect(player.instances).toHaveLength(1);
    const { target, props } = player.instances[0].options;
    expect(target).toBe(container);
    expect(props.width).toBe(480);
    expect(props.height).toBe(300);
    expect(props.events).toEqual([meta(1280, 800), snapshot]);
  });

  it('builds at once when the container is already visible and falls back to 16:9', () => {
    const { container, shadow } = mountTarget();
    setWidth(container, 480);
    mountReplay(container, [snapshot], shadow);
    expect(player.instances).toHaveLength(1);
    expect(player.instances[0].options.props.height).toBe(270);
  });

  it('caps the height near 60% of the viewport', () => {
    const { container, shadow } = mountTarget();
    window.innerHeight = 500;
    setWidth(container, 480);
    mountReplay(container, [meta(400, 1600), snapshot], shadow);
    expect(player.instances[0].options.props.height).toBe(300);
  });

  it('resizes the player with the container on the next frame', () => {
    const { container, shadow } = mountTarget();
    setWidth(container, 480);
    mountReplay(container, [meta(1280, 800), snapshot], shadow);
    const instance = player.instances[0];
    setWidth(container, 640);
    const observer = FakeResizeObserver.all[0] as unknown as { callback: ResizeObserverCallback };
    observer.callback([], observer as unknown as ResizeObserver);
    expect(instance.$set).not.toHaveBeenCalled();
    flushFrames();
    expect(instance.$set).toHaveBeenCalledWith({ width: 640, height: 400 });
    expect(instance.triggerResize).toHaveBeenCalledTimes(1);
    expect(instance.$set.mock.invocationCallOrder[0]).toBeLessThan(instance.triggerResize.mock.invocationCallOrder[0]);
    FakeResizeObserver.all[0].fire();
    expect(instance.$set).toHaveBeenCalledTimes(1);
  });

  it('disconnects the observer once the container is detached', () => {
    const { container, shadow } = mountTarget();
    setWidth(container, 480);
    mountReplay(container, [meta(1280, 800), snapshot], shadow);
    const observer = FakeResizeObserver.all[0];
    container.remove();
    setWidth(container, 0);
    observer.fire();
    expect(observer.disconnect).toHaveBeenCalled();
    expect(player.instances[0].$set).not.toHaveBeenCalled();
  });

  it('injects theme-aware player styles once', () => {
    const { container, shadow } = mountTarget();
    setWidth(container, 480);
    mountReplay(container, [snapshot], shadow);
    mountReplay(container, [snapshot], shadow);
    const styles = [...shadow.querySelectorAll('style')].map((style) => style.textContent ?? '').join('\n');
    expect(shadow.querySelectorAll('style')).toHaveLength(2);
    expect(styles).toContain('.switch');
    expect(styles).toContain('var(--primary)');
    expect(styles).toContain('var(--surface)');
    expect(styles).toContain('var(--primary-ink)');
    expect(styles).toMatch(/#replay-container\{[^}]*overflow:hidden/);
    expect(styles).toMatch(/\.rr-player\{[^}]*float:none/);
    expect(styles).not.toContain('#0a0a0a');
  });

  it('lets the control row wrap and shrink inside a narrow drawer', () => {
    const { container, shadow } = mountTarget();
    setWidth(container, 255);
    mountReplay(container, [snapshot], shadow);
    const styles = [...shadow.querySelectorAll('style')].map((style) => style.textContent ?? '').join('\n');
    expect(styles).toMatch(/#replay-container\{[^}]*container-type:inline-size/);
    expect(styles).toMatch(/\.rr-controller__btns\{[^}]*flex-wrap:wrap/);
    expect(styles).toMatch(/@container \(max-width: ?\d+px\)\{[^{]*\.rr-controller__btns button\{[^}]*width:26px/);
  });
});
