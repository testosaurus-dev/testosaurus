// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadControllerOptions } from './skeleton';

type SkeletonModule = typeof import('./skeleton');

let skeleton: SkeletonModule;
let container: HTMLElement;

interface Deferred {
  promise: Promise<string>;
  resolve: (value: string) => void;
  reject: (error: unknown) => void;
}

function deferred(): Deferred {
  let resolve: Deferred['resolve'] = () => {};
  let reject: Deferred['reject'] = () => {};
  const promise = new Promise<string>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

function setup(overrides: Partial<LoadControllerOptions<string>> = {}): {
  controller: ReturnType<SkeletonModule['createLoadController']>;
  loads: Deferred[];
  rendered: string[];
} {
  const loads: Deferred[] = [];
  const rendered: string[] = [];
  const controller = skeleton.createLoadController<string>({
    container,
    shape: 'inbox',
    loadingLabel: 'Loading issues…',
    failureText: 'Couldn’t load issues.',
    load: () => {
      const next = deferred();
      loads.push(next);
      return next.promise;
    },
    render: (data) => {
      container.replaceChildren(Object.assign(document.createElement('p'), { textContent: data }));
      rendered.push(data);
    },
    ...overrides
  });
  return { controller, loads, rendered };
}

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  skeleton = await import('./skeleton');
});

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('section');
  document.body.append(container);
});

afterEach(() => {
  vi.useRealTimers();
  container.remove();
});

describe('skeleton shapes', () => {
  it('draws six inbox rows with a rank stub, a meter stub, a two line title and a count stub', () => {
    const block = skeleton.skeletonBlock('inbox');
    const rows = block.querySelectorAll('.skel-row');
    expect(rows).toHaveLength(6);
    const row = rows[0];
    for (const part of ['.skel-rank', '.skel-meter', '.skel-count']) expect(row.querySelectorAll(part)).toHaveLength(1);
    const lines = Array.from(row.querySelectorAll<HTMLElement>('.skel-lines .skel-line'));
    expect(lines.map((line) => line.style.width)).toEqual(['70%', '40%']);
  });

  it('draws a title block, a meta line and three paragraph lines for the pane', () => {
    const block = skeleton.skeletonBlock('pane');
    expect(block.querySelectorAll('.skel-heading')).toHaveLength(1);
    expect(block.querySelectorAll('.skel-meta')).toHaveLength(1);
    expect(block.querySelectorAll('.skel-line')).toHaveLength(3);
  });

  it('draws label and field pairs for settings', () => {
    const block = skeleton.skeletonBlock('settings');
    const pairs = block.querySelectorAll('.skel-pair');
    expect(pairs.length).toBeGreaterThanOrEqual(3);
    for (const pair of Array.from(pairs)) {
      expect(pair.querySelectorAll('.skel-label')).toHaveLength(1);
      expect(pair.querySelectorAll('.skel-field')).toHaveLength(1);
    }
  });

  it('hides the shapes from assistive technology and lets the caller change the count', () => {
    expect(skeleton.skeletonBlock('pane').getAttribute('aria-hidden')).toBe('true');
    expect(skeleton.skeletonBlock('inbox', 3).querySelectorAll('.skel-row')).toHaveLength(3);
    expect(skeleton.skeletonBlock('settings', 2).querySelectorAll('.skel-pair')).toHaveLength(2);
  });
});

describe('skeleton timing', () => {
  it('never shows a skeleton when the data lands before 300 ms', async () => {
    const { controller, loads, rendered } = setup();
    void controller.run();
    await advance(299);
    expect(container.querySelector('.skel')).toBeNull();
    expect(container.hasAttribute('aria-busy')).toBe(false);
    loads[0].resolve('issues');
    await flush();
    expect(rendered).toEqual(['issues']);
    expect(container.querySelector('.skel')).toBeNull();
    expect(container.hasAttribute('aria-busy')).toBe(false);
    expect(controller.phase()).toBe('done');
  });

  it('shows the skeleton at 300 ms with aria-busy and a status the caller words', async () => {
    const { controller } = setup();
    void controller.run();
    await advance(300);
    expect(controller.phase()).toBe('skeleton');
    expect(container.querySelector('.skel-inbox')).not.toBeNull();
    expect(container.getAttribute('aria-busy')).toBe('true');
    const status = container.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent).toBe('Loading issues…');
    expect(status.classList.contains('sr-only')).toBe(true);
  });

  it('keeps the skeleton at least 400 ms, then renders the data and clears both', async () => {
    const { controller, loads, rendered } = setup();
    void controller.run();
    await advance(350);
    loads[0].resolve('issues');
    await flush();
    expect(rendered).toEqual([]);
    expect(container.querySelector('.skel')).not.toBeNull();
    await advance(349);
    expect(rendered).toEqual([]);
    await advance(1);
    expect(rendered).toEqual(['issues']);
    expect(container.hasAttribute('aria-busy')).toBe(false);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('.skel')).toBeNull();
    expect(controller.phase()).toBe('done');
  });

  it('renders at once when the skeleton has already been visible for 400 ms', async () => {
    const { loads, controller, rendered } = setup();
    void controller.run();
    await advance(1000);
    loads[0].resolve('issues');
    await flush();
    expect(rendered).toEqual(['issues']);
    expect(container.hasAttribute('aria-busy')).toBe(false);
    expect(controller.phase()).toBe('done');
  });

  it('stops the pulse after 10 seconds and leaves the blocks at full opacity', async () => {
    const { controller } = setup();
    void controller.run();
    await advance(300);
    const block = container.querySelector('.skel') as HTMLElement;
    await advance(9999);
    expect(block.classList.contains('skel-still')).toBe(false);
    await advance(1);
    expect(block.classList.contains('skel-still')).toBe(true);
    expect(container.getAttribute('aria-busy')).toBe('true');
    controller.dispose();
  });

  it('shows the shape the caller asks for', async () => {
    const { controller } = setup({ shape: 'settings', rows: 2 });
    void controller.run();
    await advance(300);
    expect(container.querySelectorAll('.skel-settings .skel-pair')).toHaveLength(2);
    controller.dispose();
  });
});

describe('load error', () => {
  it('replaces the content with an alert that names the failure, the countdown and a retry button', async () => {
    const { controller, loads } = setup();
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    expect(controller.phase()).toBe('error');
    const block = container.querySelector('.load-error') as HTMLElement;
    expect(block.getAttribute('role')).toBe('alert');
    expect(block.querySelector('.load-error-title')?.textContent).toBe('✗ Couldn’t load issues.');
    expect(block.querySelector('.load-error-mark')?.getAttribute('aria-hidden')).toBe('true');
    expect(block.querySelector('.load-error-detail')?.textContent).toBe('Check your connection. Retrying in 20 s.');
    const retry = block.querySelector('button') as HTMLButtonElement;
    expect(retry.textContent).toBe('retryR');
    expect(retry.getAttribute('aria-keyshortcuts')).toBe('r');
    expect(retry.querySelector('.load-error-hint')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.hasAttribute('aria-busy')).toBe(false);
    controller.dispose();
  });

  it('keeps the ticking countdown out of the alert announcement', async () => {
    const { controller, loads } = setup();
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    expect(container.querySelector('.load-error-detail')?.getAttribute('aria-live')).toBe('off');
    controller.dispose();
  });

  it('counts down once a second and retries by itself at zero', async () => {
    const { controller, loads } = setup();
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    await advance(1000);
    expect(container.querySelector('.load-error-detail')?.textContent).toBe('Check your connection. Retrying in 19 s.');
    await advance(18000);
    expect(container.querySelector('.load-error-detail')?.textContent).toBe('Check your connection. Retrying in 1 s.');
    expect(loads).toHaveLength(1);
    await advance(1000);
    expect(loads).toHaveLength(2);
    controller.dispose();
  });

  it('backs off 20, 40, 80 seconds and holds at 80', async () => {
    const { controller, loads } = setup();
    const waits: string[] = [];
    void controller.run();
    for (let attempt = 0; attempt < 4; attempt++) {
      loads[attempt].reject(new Error('offline'));
      await flush();
      waits.push(container.querySelector('.load-error-detail')!.textContent!);
      await advance(80_000);
    }
    expect(waits).toEqual([
      'Check your connection. Retrying in 20 s.',
      'Check your connection. Retrying in 40 s.',
      'Check your connection. Retrying in 80 s.',
      'Check your connection. Retrying in 80 s.'
    ]);
    expect(skeleton.RETRY_BACKOFF_SECONDS).toEqual([20, 40, 80]);
    controller.dispose();
  });

  it('retries on demand from the button and does not wait for the countdown', async () => {
    const { controller, loads } = setup();
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    (container.querySelector('.load-error-retry') as HTMLButtonElement).click();
    expect(loads).toHaveLength(2);
    expect(container.querySelector('.load-error-retry')?.getAttribute('aria-disabled')).toBe('true');
    expect(container.querySelector('.load-error-detail')?.textContent).toBe('Check your connection.');
    await advance(30_000);
    expect(loads).toHaveLength(2);
    controller.dispose();
  });

  it('renders the data after a retry succeeds and starts the backoff over', async () => {
    const { controller, loads, rendered } = setup();
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    await advance(20_000);
    loads[1].reject(new Error('offline'));
    await flush();
    expect(container.querySelector('.load-error-detail')?.textContent).toContain('Retrying in 40 s.');
    controller.retryNow();
    loads[2].resolve('issues');
    await flush();
    expect(rendered).toEqual(['issues']);
    expect(container.querySelector('.load-error')).toBeNull();
    controller.retryNow();
    loads[3].reject(new Error('offline'));
    await flush();
    expect(container.querySelector('.load-error-detail')?.textContent).toContain('Retrying in 20 s.');
    controller.dispose();
  });

  it('holds a failure behind the skeleton for 400 ms so it does not flash', async () => {
    const { controller, loads } = setup();
    void controller.run();
    await advance(350);
    loads[0].reject(new Error('offline'));
    await flush();
    expect(container.querySelector('.load-error')).toBeNull();
    await advance(350);
    expect(container.querySelector('.load-error')).not.toBeNull();
    expect(container.hasAttribute('aria-busy')).toBe(false);
    expect(container.querySelector('[role="status"]')).toBeNull();
    controller.dispose();
  });

  it('takes its words from the caller', async () => {
    const { controller, loads } = setup({
      failureText: 'Couldn’t load ISS-7BABE1.',
      hintText: 'Check the link.',
      retryingText: (seconds) => `Again in ${seconds}.`,
      retryLabel: 'retry now'
    });
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    expect(container.querySelector('.load-error-title')?.textContent).toBe('✗ Couldn’t load ISS-7BABE1.');
    expect(container.querySelector('.load-error-detail')?.textContent).toBe('Check the link. Again in 20.');
    expect(container.querySelector('.load-error-retry-label')?.textContent).toBe('retry now');
    controller.dispose();
  });

  it('tells the caller about each failure', async () => {
    const onFailure = vi.fn();
    const { controller, loads } = setup({ onFailure });
    const failure = new Error('offline');
    void controller.run();
    loads[0].reject(failure);
    await flush();
    expect(onFailure).toHaveBeenCalledWith(failure);
    controller.dispose();
  });
});

describe('load controller lifecycle', () => {
  it('ignores a load that finishes after a newer run began', async () => {
    const { controller, loads, rendered } = setup();
    void controller.run();
    void controller.run();
    loads[0].resolve('old');
    await flush();
    expect(rendered).toEqual([]);
    loads[1].resolve('new');
    await flush();
    expect(rendered).toEqual(['new']);
  });

  it('aborts the previous load and tells it with a signal', async () => {
    const signals: AbortSignal[] = [];
    const { controller } = setup({
      load: (signal) => {
        signals.push(signal);
        return new Promise<string>(() => {});
      }
    });
    void controller.run();
    void controller.run();
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    controller.dispose();
    expect(signals[1].aborted).toBe(true);
  });

  it('clears busy state, timers and late results on dispose', async () => {
    const { controller, loads, rendered } = setup();
    void controller.run();
    await advance(300);
    expect(container.getAttribute('aria-busy')).toBe('true');
    controller.dispose();
    expect(container.hasAttribute('aria-busy')).toBe(false);
    expect(container.querySelector('[role="status"]')).toBeNull();
    loads[0].resolve('late');
    await advance(1000);
    expect(rendered).toEqual([]);
    expect(controller.phase()).toBe('idle');
  });

  it('stops the countdown on dispose', async () => {
    const { controller, loads } = setup();
    void controller.run();
    loads[0].reject(new Error('offline'));
    await flush();
    controller.dispose();
    await advance(120_000);
    expect(loads).toHaveLength(1);
  });

  it('ignores retry while a load is already running', async () => {
    const { controller, loads } = setup();
    void controller.run();
    controller.retryNow();
    expect(loads).toHaveLength(1);
    controller.dispose();
  });
});

describe('skeleton styles', () => {
  let css: string;

  beforeAll(async () => {
    css = (await import('./skeleton-styles')).skeletonStyles;
  });

  it('pulses opacity from .6 to 1 on a duration derived from the motion tokens', () => {
    expect(css).toMatch(/@keyframes skel-pulse \{\s*from \{ opacity: \.6; \}\s*to \{ opacity: 1; \}\s*\}/);
    expect(css).toContain('animation: skel-pulse calc(var(--dur-caret) * 1.2)');
    expect(css).not.toMatch(/\d(ms|s)\b/);
  });

  it('stops the pulse under reduced motion, from the media query and from the in-app preference', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.skel-block \{ animation: none; opacity: 1; \}/);
    expect(css).toContain(':host([data-motion="reduced"]) .skel-block { animation: none; opacity: 1; }');
  });

  it('stops the pulse when the controller marks the skeleton still', () => {
    expect(css).toContain('.skel.skel-still .skel-block { animation: none; opacity: 1; }');
  });

  it('draws the blocks on the raised surface with the extra small radius', () => {
    expect(css).toMatch(/\.skel-block \{[^}]*background: var\(--raised\);[^}]*border-radius: var\(--r-xs\)/);
  });

  it('writes the failure mark in danger and everything else in text tokens', () => {
    expect(css).toMatch(/\.load-error-mark \{[^}]*color: var\(--danger\)/);
    expect(css).toMatch(/\.load-error-detail \{[^}]*color: var\(--text-muted\)/);
  });
});
