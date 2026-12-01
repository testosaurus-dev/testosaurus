// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHROME_MAC, context, detailOf, issueOf, occurrence, submissionOf } from './console-issue-parts-fixtures';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { IssueData } from './console-issue-parts';

const PLAY_PATH = 'M170.65984 896l0-768 640 384zM644.66944 512l-388.66944-233.32864 0 466.65728z';
const PAUSE_PATH = 'M682.65984 128q53.00224 0 90.50112 37.49888t37.49888 90.50112l0 512q0 53.00224-37.49888';

const mounted = vi.hoisted(() => ({ calls: [] as Array<{ container: HTMLElement; events: unknown[]; root: ShadowRoot }> }));

vi.mock('./replaySection', () => ({
  mountReplay: vi.fn((container: HTMLElement, events: unknown[], root: ShadowRoot) => {
    mounted.calls.push({ container, events, root });
    container.innerHTML = [
      '<div class="rr-player"><div class="rr-player__frame"><iframe></iframe></div>',
      '<div class="rr-controller"><div class="rr-timeline"></div><div class="rr-controller__btns">',
      `<button class="svelte-x"><svg class="icon"><path d="${PLAY_PATH}"></path></svg></button>`,
      '<button class="svelte-x active">1x</button><button class="svelte-x">2x</button><button class="svelte-x">4x</button><button class="svelte-x">8x</button>',
      '<div class="switch"><input type="checkbox" id="skip"><label for="skip"></label><span class="label">skip inactive</span></div>',
      '<button class="svelte-x"><svg class="icon"></svg></button>',
      '</div></div></div>'
    ].join('');
  })
}));

type ReplayModule = typeof import('./console-replay');

let replay: ReplayModule;
let root: ShadowRoot;
let container: HTMLElement;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  replay = await import('./console-replay');
  root = (await import('./state')).shadow;
});

beforeEach(() => {
  mounted.calls = [];
  container = document.createElement('div');
  root.append(container);
});

afterEach(() => {
  root.replaceChildren();
});

function node(tagName: string, children: unknown[] = []): Record<string, unknown> {
  return { type: 2, tagName, attributes: {}, childNodes: children, id: 1 };
}

function snapshot(documentNode: Record<string, unknown>): Record<string, unknown> {
  return { type: 2, timestamp: 5, data: { node: documentNode, initialOffset: { left: 0, top: 0 } } };
}

function pageWithBase(): Record<string, unknown> {
  return {
    type: 0,
    childNodes: [
      node('html', [
        node('head', [node('meta'), node('base'), node('div', [node('BASE'), node('span')])]),
        node('body', [node('main', [node('base')])])
      ])
    ]
  };
}

function tagsOf(value: unknown, found: string[] = []): string[] {
  const entry = value as { tagName?: string; childNodes?: unknown[] };
  if (entry.tagName) found.push(entry.tagName.toLowerCase());
  for (const child of entry.childNodes ?? []) tagsOf(child, found);
  return found;
}

const button = (index: number): HTMLButtonElement => container.querySelectorAll<HTMLButtonElement>('.rr-controller__btns > button')[index];

describe('mountConsoleReplay base stripping', () => {
  it('removes every base node at any depth from full snapshots and leaves the input untouched', async () => {
    const meta = { type: 4, timestamp: 1, data: { href: 'https://x.test/', width: 390, height: 844 } };
    const full = snapshot(pageWithBase());
    const incremental = { type: 3, timestamp: 9, data: { source: 1 } };
    const input = [meta, full, incremental];
    const before = JSON.stringify(input);

    await replay.mountConsoleReplay(container, input, root);

    expect(mounted.calls).toHaveLength(1);
    const cleaned = mounted.calls[0].events;
    expect(cleaned).not.toBe(input);
    expect(cleaned).toHaveLength(3);
    const fullAfter = cleaned[1] as { data: { node: unknown; initialOffset: unknown } };
    expect(tagsOf(fullAfter.data.node)).toEqual(['html', 'head', 'meta', 'div', 'span', 'body', 'main']);
    expect(fullAfter.data.initialOffset).toEqual({ left: 0, top: 0 });
    expect(cleaned[0]).toEqual(meta);
    expect(cleaned[2]).toEqual(incremental);
    expect(JSON.stringify(input)).toBe(before);
    expect(tagsOf((full as { data: { node: unknown } }).data.node)).toContain('base');
    expect(mounted.calls[0].root).toBe(root);
    expect(mounted.calls[0].container).toBe(container);
  });

  it('keeps events without a snapshot node and tolerates odd shapes', async () => {
    const odd = [{ type: 2, data: null }, { type: 2, data: { node: 'x' } }, null, 5, { type: 3 }];
    await expect(replay.mountConsoleReplay(container, odd, root)).resolves.toBe(true);
    expect(mounted.calls[0].events).toEqual(odd);
  });
});

describe('mountConsoleReplay control names', () => {
  it('names the play button, speed buttons, skip switch, fullscreen button and iframe', async () => {
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    expect(button(0).getAttribute('aria-label')).toBe('Play');
    expect(button(1).getAttribute('aria-label')).toBe('Speed 1x');
    expect(button(2).getAttribute('aria-label')).toBe('Speed 2x');
    expect(button(3).getAttribute('aria-label')).toBe('Speed 4x');
    expect(button(4).getAttribute('aria-label')).toBe('Speed 8x');
    expect(button(5).getAttribute('aria-label')).toBe('Full screen');
    expect(container.querySelector('.switch input')!.getAttribute('aria-label')).toBe('Skip inactive periods');
    expect(container.querySelector('iframe')!.getAttribute('title')).toBe('Session replay of the page when the report was sent');
    expect(button(1).getAttribute('aria-pressed')).toBe('true');
    expect(button(2).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps Play and Pause in step with the player state', async () => {
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    expect(button(0).getAttribute('aria-label')).toBe('Play');
    button(0).querySelector('path')!.setAttribute('d', PAUSE_PATH);
    await settle();
    expect(button(0).getAttribute('aria-label')).toBe('Pause');
    button(0).querySelector('path')!.setAttribute('d', PLAY_PATH);
    await settle();
    expect(button(0).getAttribute('aria-label')).toBe('Play');
  });

  it('follows the speed buttons when another speed becomes active', async () => {
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    button(1).classList.remove('active');
    button(3).classList.add('active');
    await settle();
    expect(button(1).getAttribute('aria-pressed')).toBe('false');
    expect(button(3).getAttribute('aria-pressed')).toBe('true');
  });

  it('names controls that appear after the player is created later', async () => {
    const replaySection = await import('./replaySection');
    const impl = vi.mocked(replaySection.mountReplay).getMockImplementation()!;
    vi.mocked(replaySection.mountReplay).mockImplementationOnce(() => undefined);
    await replay.mountConsoleReplay(container, [], root);
    expect(container.querySelector('.rr-controller__btns')).toBeNull();
    impl(container, [], root);
    await settle();
    expect(button(0).getAttribute('aria-label')).toBe('Play');
  });
});

describe('pauseConsoleReplay', () => {
  it('pauses a playing player and keeps the player in place', async () => {
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    button(0).querySelector('path')!.setAttribute('d', PAUSE_PATH);
    await settle();
    const clicks = vi.fn();
    button(0).addEventListener('click', clicks);
    const before = container.childNodes.length;
    replay.pauseConsoleReplay(container);
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(container.childNodes).toHaveLength(before);
  });

  it('does nothing when the player is paused or missing', async () => {
    expect(() => replay.pauseConsoleReplay(container)).not.toThrow();
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    const clicks = vi.fn();
    button(0).addEventListener('click', clicks);
    replay.pauseConsoleReplay(container);
    expect(clicks).not.toHaveBeenCalled();
  });
});

describe('stopConsoleReplay', () => {
  it('pauses a playing player, empties the container and stops watching', async () => {
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    button(0).querySelector('path')!.setAttribute('d', PAUSE_PATH);
    await settle();
    const clicks = vi.fn();
    button(0).addEventListener('click', clicks);
    replay.stopConsoleReplay(container);
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(container.childNodes).toHaveLength(0);
  });

  it('does not click play when the player is paused', async () => {
    await replay.mountConsoleReplay(container, [], root);
    await settle();
    const clicks = vi.fn();
    button(0).addEventListener('click', clicks);
    replay.stopConsoleReplay(container);
    expect(clicks).not.toHaveBeenCalled();
    expect(container.childNodes).toHaveLength(0);
  });

  it('is safe on a container that never had a player', () => {
    expect(() => replay.stopConsoleReplay(container)).not.toThrow();
  });
});

describe('mountConsoleReplay loading the replay chunk', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves once the chunk has loaded, with the player mounted and its controls already named', async () => {
    await expect(replay.mountConsoleReplay(container, [], root)).resolves.toBe(true);
    expect(mounted.calls).toHaveLength(1);
    expect(button(0).getAttribute('aria-label')).toBe('Play');
    expect(button(5).getAttribute('aria-label')).toBe('Full screen');
  });

  it('keeps what the container shows until the chunk has loaded, then clears it for the player', async () => {
    container.append(Object.assign(document.createElement('p'), { textContent: 'Loading session replay…' }));
    const pending = replay.mountConsoleReplay(container, [], root);
    expect(container.textContent).toBe('Loading session replay…');
    await pending;
    expect(container.textContent).not.toContain('Loading session replay…');
  });

  it('mounts nothing when the container left the page while the chunk was loading', async () => {
    const pending = replay.mountConsoleReplay(container, [], root);
    container.remove();
    await expect(pending).resolves.toBe(false);
    expect(mounted.calls).toHaveLength(0);
    expect(container.childNodes).toHaveLength(0);
  });

  it('rejects with the stale chunk error when the chunk is gone, and mounts nothing', async () => {
    const lazy = await import('./lazy-seams');
    const chunk = await import('./load-chunk');
    sessionStorage.setItem(chunk.CHUNK_RELOAD_KEY, String(Date.now()));
    vi.spyOn(lazy.seams, 'replay').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module: x'));
    await expect(replay.mountConsoleReplay(container, [], root)).rejects.toBeInstanceOf(chunk.StaleChunkError);
    expect(mounted.calls).toHaveLength(0);
    sessionStorage.clear();
  });

  it('rejects with any other load error unchanged', async () => {
    const lazy = await import('./lazy-seams');
    const failure = new Error('boom');
    vi.spyOn(lazy.seams, 'replay').mockRejectedValue(failure);
    await expect(replay.mountConsoleReplay(container, [], root)).rejects.toBe(failure);
  });
});

describe('the replay tab when the replay chunk cannot be loaded', () => {
  let controller: AbortController;
  let reloads: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    controller = new AbortController();
    reloads = vi.fn();
    vi.spyOn(window.location, 'reload').mockImplementation(reloads as () => void);
    const fixture = createFixture();
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    installFetch(fixture);
    sessionStorage.clear();
  });

  afterEach(() => {
    controller.abort();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  async function openReplayTab(): Promise<HTMLElement> {
    const evidence = await import('./console-issue-evidence');
    const reports = [occurrence('r1', { context: context({ userAgent: CHROME_MAC, replayRef: 'p1' }), createdAt: '2026-10-16T14:02:09Z' })];
    const data: IssueData = { submission: submissionOf({ id: 'r1', issue: issueOf() }), detail: detailOf(reports, { issue: issueOf({ representativeSubmissionId: 'r1' }) }) };
    const mountedEvidence = evidence.mountEvidence({ data, root, signal: controller.signal, onAuthError: () => undefined });
    root.append(mountedEvidence.element);
    const tab = Array.from(mountedEvidence.element.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((candidate) => candidate.textContent?.startsWith('replay'));
    tab!.click();
    await settle();
    return mountedEvidence.element.querySelector<HTMLElement>('.cxe-replay')!;
  }

  it('shows the new-version block with Reload in the replay tab, and Reload asks the navigation guard', async () => {
    const lazy = await import('./lazy-seams');
    const chunk = await import('./load-chunk');
    sessionStorage.setItem(chunk.CHUNK_RELOAD_KEY, String(Date.now()));
    vi.spyOn(lazy.seams, 'replay').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module: x'));
    const host = await openReplayTab();
    expect(host.querySelector('.load-error')?.textContent).toContain('A new version is available.');
    expect(host.textContent).not.toContain("Couldn't load the session replay.");
    expect(mounted.calls).toHaveLength(0);
    expect(reloads).not.toHaveBeenCalled();
    const asked = vi.fn();
    const state = await import('./state');
    state.setNavigationGuard(asked);
    host.querySelector<HTMLButtonElement>('.load-error-retry')!.click();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(reloads).not.toHaveBeenCalled();
    state.setNavigationGuard(null);
  });

  it('reloads once when no reload has happened lately', async () => {
    const lazy = await import('./lazy-seams');
    vi.spyOn(lazy.seams, 'replay').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module: x'));
    await openReplayTab();
    expect(reloads).toHaveBeenCalledTimes(1);
  });

  it('keeps the plain failure line with its retry for any other error', async () => {
    const lazy = await import('./lazy-seams');
    vi.spyOn(lazy.seams, 'replay').mockRejectedValue(new Error('boom'));
    const host = await openReplayTab();
    expect(host.textContent).toContain("Couldn't load the session replay.");
    expect(host.querySelector('.load-error')).toBeNull();
    expect(reloads).not.toHaveBeenCalled();
  });
});
