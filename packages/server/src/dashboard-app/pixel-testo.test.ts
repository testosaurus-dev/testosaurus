// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PIXEL_TESTO_PATHS,
  PIXEL_TESTO_THINKING_BUBBLE_PATH,
  PIXEL_TESTO_TIMING,
  createPixelTesto,
  createPixelTestoLane,
  prefersReducedMotion,
  type PixelTestoFrame
} from './pixel-testo';

const EXPECTED_PIXELS: Record<PixelTestoFrame, number> = {
  idle: 422,
  'blink-1': 430,
  'blink-2': 426,
  'walk-1': 412,
  'walk-2': 400,
  'walk-3': 412,
  'walk-4': 400,
  thinking: 426
};

function cells(path: string): Set<string> {
  const result = new Set<string>();
  for (const run of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    const [x, y, width] = [Number(run[1]), Number(run[2]), Number(run[3])];
    for (let offset = 0; offset < width; offset++) result.add(`${x + offset},${y}`);
  }
  return result;
}

function rowsOf(set: Set<string>): number[] {
  return [...set].map((cell) => Number(cell.split(',')[1]));
}

function differingRows(a: Set<string>, b: Set<string>): number[] {
  const differing = [...a].filter((cell) => !b.has(cell)).concat([...b].filter((cell) => !a.has(cell)));
  return [...new Set(rowsOf(new Set(differing)))].sort((x, y) => x - y);
}

describe('pixel Testo frames (candidate A, Classic)', () => {
  it.each(Object.entries(EXPECTED_PIXELS))('draws %s from the grid with %i pixels and every pixel in rows 2 to 29', (frame, expected) => {
    const path = PIXEL_TESTO_PATHS[frame as PixelTestoFrame];
    const drawn = cells(path);
    expect(drawn.size).toBe(expected);
    const rows = rowsOf(drawn);
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...rows)).toBeLessThanOrEqual(29);
    expect(path.replace(/M\d+ \d+h\d+v1h-\d+z/g, '')).toBe('');
  });

  it('has exactly the eight frames of the spec', () => {
    expect(Object.keys(PIXEL_TESTO_PATHS)).toEqual(['idle', 'blink-1', 'blink-2', 'walk-1', 'walk-2', 'walk-3', 'walk-4', 'thinking']);
  });

  it('writes the same runs as the sprite sheet for the first rows of idle', () => {
    expect(PIXEL_TESTO_PATHS.idle.startsWith('M17 2h1v1h-1zM10 3h9v1h-9zM8 4h12v1h-12zM21 4h1v1h-1zM7 5h15v1h-15z')).toBe(true);
  });

  it('changes only the eye rows between idle and the two blink frames', () => {
    const idle = cells(PIXEL_TESTO_PATHS.idle);
    expect(differingRows(idle, cells(PIXEL_TESTO_PATHS['blink-1']))).toEqual([7, 8]);
    expect(differingRows(idle, cells(PIXEL_TESTO_PATHS['blink-2']))).toEqual([7, 8]);
  });

  it('keeps the thinking bubble out of the body path, as its own five pixels in the top-left corner', () => {
    const bubble = cells(PIXEL_TESTO_THINKING_BUBBLE_PATH);
    expect([...bubble].sort()).toEqual(['1,2', '1,3', '2,2', '2,3', '4,5']);
    const body = cells(PIXEL_TESTO_PATHS.thinking);
    expect([...bubble].some((cell) => body.has(cell))).toBe(false);
    expect(PIXEL_TESTO_THINKING_BUBBLE_PATH).toBe('M1 2h2v1h-2zM1 3h2v1h-2zM4 5h1v1h-1z');
  });
});

describe('pixel Testo element', () => {
  it('is an inline svg with no image request, crisp edges, current colour and aria-hidden', () => {
    const { element } = createPixelTesto();
    expect(element.tagName.toLowerCase()).toBe('svg');
    expect(element.getAttribute('aria-hidden')).toBe('true');
    expect(element.getAttribute('shape-rendering')).toBe('crispEdges');
    expect(element.getAttribute('fill')).toBe('currentColor');
    expect(element.getAttribute('focusable')).toBe('false');
    expect(element.getAttribute('viewBox')).toBe('0 0 32 32');
    expect(element.querySelectorAll('image, use, img, foreignObject')).toHaveLength(0);
    expect(element.querySelectorAll('path')).toHaveLength(1);
    expect(element.getAttribute('role')).toBeNull();
    expect(element.hasAttribute('tabindex')).toBe(false);
  });

  it.each([16, 32, 48] as const)('renders at %i px', (size) => {
    const { element } = createPixelTesto({ size });
    expect(element.getAttribute('width')).toBe(String(size));
    expect(element.getAttribute('height')).toBe(String(size));
    expect(element.classList.contains('agent-testo')).toBe(true);
    expect(element.classList.contains(`agent-testo-${size}`)).toBe(true);
  });

  it('defaults to 32 px and the idle frame', () => {
    const testo = createPixelTesto();
    expect(testo.element.getAttribute('width')).toBe('32');
    expect(testo.frame()).toBe('idle');
    expect(testo.element.querySelector('path')!.getAttribute('d')).toBe(PIXEL_TESTO_PATHS.idle);
  });
});

describe('pixel Testo motion', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const body = (testo: ReturnType<typeof createPixelTesto>): string => testo.element.querySelector('.agent-testo-body')!.getAttribute('d')!;

  it('beats idle 2.6 s, blink 70 + 110 + 70 ms, idle 1.8 s, then blinks again', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    expect(testo.frame()).toBe('idle');
    vi.advanceTimersByTime(2599);
    expect(testo.frame()).toBe('idle');
    vi.advanceTimersByTime(1);
    expect(testo.frame()).toBe('blink-1');
    expect(body(testo)).toBe(PIXEL_TESTO_PATHS['blink-1']);
    vi.advanceTimersByTime(PIXEL_TESTO_TIMING.blinkHalfShutMs);
    expect(testo.frame()).toBe('blink-2');
    vi.advanceTimersByTime(PIXEL_TESTO_TIMING.blinkClosedMs);
    expect(testo.frame()).toBe('blink-1');
    vi.advanceTimersByTime(PIXEL_TESTO_TIMING.blinkHalfShutMs);
    expect(testo.frame()).toBe('idle');
    vi.advanceTimersByTime(1799);
    expect(testo.frame()).toBe('idle');
    vi.advanceTimersByTime(1);
    expect(testo.frame()).toBe('blink-1');
  });

  it('loops for at most 5 seconds, then rests on idle with nothing left scheduled', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    vi.advanceTimersByTime(4999);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    vi.advanceTimersByTime(1);
    expect(testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(testo.frame()).toBe('idle');
  });

  it('does not extend the 5 second window when start is called again while looping', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    vi.advanceTimersByTime(3000);
    testo.start();
    vi.advanceTimersByTime(2000);
    expect(vi.getTimerCount()).toBe(0);
    expect(testo.frame()).toBe('idle');
  });

  it('starts a new 5 second window for the next poll', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    vi.advanceTimersByTime(5000);
    testo.start();
    vi.advanceTimersByTime(2600);
    expect(testo.frame()).toBe('blink-1');
  });

  it('stop rests on idle at once, even in the middle of a blink', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    vi.advanceTimersByTime(2650);
    expect(testo.frame()).toBe('blink-1');
    testo.stop();
    expect(testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('plays exactly one blink for a completed poll, then rests', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.pulse();
    expect(testo.frame()).toBe('blink-1');
    vi.advanceTimersByTime(70);
    expect(testo.frame()).toBe('blink-2');
    vi.advanceTimersByTime(110);
    expect(testo.frame()).toBe('blink-1');
    vi.advanceTimersByTime(70);
    expect(testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('turns a running loop into a single blink when the poll completes', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    vi.advanceTimersByTime(1000);
    testo.pulse();
    vi.advanceTimersByTime(250);
    expect(testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('walks at 150 ms a frame through the four walk frames, then stands after 7 seconds', () => {
    const lane = createPixelTestoLane({ reducedMotion: () => false });
    const walker = lane.element.querySelector('.agent-testo-walker')!;
    expect(walker.hasAttribute('data-walk')).toBe(false);
    lane.walk();
    expect(walker.getAttribute('data-walk')).toBe('crossing');
    const seen: PixelTestoFrame[] = [lane.frame()];
    for (let step = 0; step < 5; step++) {
      vi.advanceTimersByTime(PIXEL_TESTO_TIMING.walkFrameMs);
      seen.push(lane.frame());
    }
    expect(seen).toEqual(['walk-1', 'walk-2', 'walk-3', 'walk-4', 'walk-1', 'walk-2']);
    vi.advanceTimersByTime(PIXEL_TESTO_TIMING.laneCrossingMs - 750 - 1);
    expect(lane.frame()).not.toBe('idle');
    vi.advanceTimersByTime(1);
    expect(lane.frame()).toBe('idle');
    expect(walker.getAttribute('data-walk')).toBe('done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('restarts the crossing when walk is called again', () => {
    const lane = createPixelTestoLane({ reducedMotion: () => false });
    lane.walk();
    vi.advanceTimersByTime(7000);
    lane.walk();
    expect(lane.frame()).toBe('walk-1');
    expect(lane.element.querySelector('.agent-testo-walker')!.getAttribute('data-walk')).toBe('crossing');
  });

  it('shows the thinking frame with its bubble as a separate path, and removes it again', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.think(true);
    expect(testo.frame()).toBe('thinking');
    const bubble = testo.element.querySelector('path.testo-think')!;
    expect(bubble.getAttribute('d')).toBe(PIXEL_TESTO_THINKING_BUBBLE_PATH);
    expect(testo.element.querySelectorAll('path')).toHaveLength(2);
    testo.think(false);
    expect(testo.frame()).toBe('idle');
    expect(testo.element.querySelector('path.testo-think')).toBeNull();
  });

  it('cancels its timers on destroy', () => {
    const testo = createPixelTesto({ reducedMotion: () => false });
    testo.start();
    testo.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('pixel Testo under reduced motion', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('holds idle: no loop, no blink, no walk', () => {
    const testo = createPixelTesto({ reducedMotion: () => true });
    testo.start();
    testo.pulse();
    expect(testo.frame()).toBe('idle');
    const lane = createPixelTestoLane({ reducedMotion: () => true });
    lane.walk();
    expect(lane.frame()).toBe('idle');
    expect(lane.element.querySelector('.agent-testo-walker')!.hasAttribute('data-walk')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the thinking bubble on', () => {
    const testo = createPixelTesto({ reducedMotion: () => true });
    testo.think(true);
    expect(testo.frame()).toBe('thinking');
    expect(testo.element.querySelector('path.testo-think')).not.toBeNull();
  });

  it('stops a running walk when the preference turns on', () => {
    let reduced = false;
    const lane = createPixelTestoLane({ reducedMotion: () => reduced });
    lane.walk();
    vi.advanceTimersByTime(300);
    reduced = true;
    vi.advanceTimersByTime(150);
    expect(lane.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reads the in-app preference from the host element', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const testo = createPixelTesto();
    shadow.append(testo.element);
    expect(prefersReducedMotion(testo.element)).toBe(false);
    host.setAttribute('data-motion', 'reduced');
    expect(prefersReducedMotion(testo.element)).toBe(true);
    testo.start();
    expect(vi.getTimerCount()).toBe(0);
    host.remove();
  });

  it('reads the system preference', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(((query: string) => ({ matches: query.includes('prefers-reduced-motion'), media: query }) as MediaQueryList) as typeof window.matchMedia);
    const testo = createPixelTesto();
    expect(prefersReducedMotion(testo.element)).toBe(true);
    testo.start();
    testo.pulse();
    expect(testo.frame()).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('pixel Testo lane', () => {
  it('is a 48 px lane holding a 48 px walker', () => {
    const lane = createPixelTestoLane();
    expect(lane.element.className).toBe('agent-testo-lane');
    const svg = lane.element.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('48');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(lane.element.querySelector('.agent-testo-walker')!.contains(svg)).toBe(true);
  });
});
