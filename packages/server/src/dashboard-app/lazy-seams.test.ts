// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConsoleScreen, ConsoleScreenKey } from './console-screen';

type Seams = typeof import('./lazy-seams');

const SEAM_NAMES = ['shell', 'connect', 'claim', 'setup', 'replay', 'widget', 'billing', 'ai', 'install', 'data', 'invite', 'beta', 'referrals', 'codingRuns', 'integrations', 'security', 'team'];

const LAZY_SCREENS: Array<{ key: ConsoleScreenKey; seam: string; real: (modules: Modules) => ConsoleScreen | null }> = [
  { key: 'setup', seam: 'setup', real: (modules) => modules.setup.setupScreen },
  { key: 'settings:widget', seam: 'widget', real: (modules) => modules.widget.widgetScreen },
  { key: 'settings:billing', seam: 'billing', real: (modules) => modules.billing.billingScreen },
  { key: 'settings:ai', seam: 'ai', real: (modules) => modules.ai.aiScreen },
  { key: 'settings:install', seam: 'install', real: (modules) => modules.install.installScreen },
  { key: 'settings:data', seam: 'data', real: (modules) => modules.data.dataScreen },
  { key: 'settings:integrations', seam: 'integrations', real: (modules) => modules.integrations.integrationsScreen },
  { key: 'settings:security', seam: 'security', real: (modules) => modules.security.securityScreen },
  { key: 'settings:team', seam: 'team', real: (modules) => modules.team.teamScreen }
];

interface Modules {
  setup: typeof import('./console-setup');
  widget: typeof import('./console-settings-widget');
  billing: typeof import('./console-settings-billing');
  ai: typeof import('./console-settings-ai');
  install: typeof import('./console-settings-install');
  data: typeof import('./console-settings-data');
  integrations: typeof import('./console-settings-integrations');
  security: typeof import('./console-settings-security');
  team: typeof import('./console-settings-team');
}

let lazy: Seams;
let modules: Modules;
let set: typeof import('./console-screen-set');

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  lazy = await import('./lazy-seams');
  set = await import('./console-screen-set');
  modules = {
    setup: await import('./console-setup'),
    widget: await import('./console-settings-widget'),
    billing: await import('./console-settings-billing'),
    ai: await import('./console-settings-ai'),
    install: await import('./console-settings-install'),
    data: await import('./console-settings-data'),
    integrations: await import('./console-settings-integrations'),
    security: await import('./console-settings-security'),
    team: await import('./console-settings-team')
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('lazy seams', () => {
  it('has exactly the seventeen loaders of the code-splitting plan', () => {
    expect(Object.keys(lazy.seams).sort()).toEqual([...SEAM_NAMES].sort());
    for (const load of Object.values(lazy.seams)) expect(typeof load).toBe('function');
  });

  it('loads the module each seam names', async () => {
    expect(await lazy.seams.shell()).toHaveProperty('mountConsoleApp');
    expect(await lazy.seams.connect()).toHaveProperty('mountConsoleConnect');
    expect(await lazy.seams.claim()).toHaveProperty('mountConsoleClaim');
    expect(await lazy.seams.setup()).toHaveProperty('setupScreen');
    expect(await lazy.seams.replay()).toHaveProperty('mountReplay');
    expect(await lazy.seams.widget()).toHaveProperty('widgetScreen');
    expect(await lazy.seams.billing()).toHaveProperty('billingScreen');
    expect(await lazy.seams.ai()).toHaveProperty('aiScreen');
    expect(await lazy.seams.install()).toHaveProperty('installScreen');
    expect(await lazy.seams.data()).toHaveProperty('dataScreen');
    expect(await lazy.seams.integrations()).toHaveProperty('integrationsScreen');
    expect(await lazy.seams.security()).toHaveProperty('securityScreen');
    expect(await lazy.seams.team()).toHaveProperty('teamScreen');
    expect(await lazy.seams.invite()).toHaveProperty('mountInvite');
    expect(await lazy.seams.beta()).toHaveProperty('mountBeta');
    expect(await lazy.seams.referrals()).toHaveProperty('mountReferrals');
    expect(await lazy.seams.codingRuns()).toHaveProperty('buildCodingPanel');
  });

  it('swallows a rejected shell load when it only warms the shell, so nothing is left unhandled', async () => {
    const rejected = vi.spyOn(lazy.seams, 'shell').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    expect(() => lazy.prefetchShell()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(rejected).toHaveBeenCalledTimes(1);
  });

  it('starts one shell load for each call', () => {
    const load = vi.spyOn(lazy.seams, 'shell').mockResolvedValue({} as Awaited<ReturnType<Seams['seams']['shell']>>);
    lazy.prefetchShell();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

function liveContext(signal: AbortSignal = new AbortController().signal, screen: HTMLElement = document.createElement('div')): Parameters<ConsoleScreen['mount']>[0] {
  return { signal, screen, isCurrent: () => !signal.aborted } as unknown as Parameters<ConsoleScreen['mount']>[0];
}

describe('lazy screens in the screen set', () => {
  it.each(LAZY_SCREENS)('$key keeps the real screen\'s needsProject without loading it', ({ key, real }) => {
    const wrapper = set.CONSOLE_SCREENS[key];
    const screen = real(modules);
    expect(wrapper).toBeTruthy();
    expect(screen).not.toBeNull();
    expect(wrapper!.needsProject).toBe(screen!.needsProject);
  });

  it.each(LAZY_SCREENS)('$key mounts the real screen once its chunk has loaded', async ({ key, real }) => {
    const screen = real(modules)!;
    const handle = { destroy: vi.fn() };
    const mount = vi.spyOn(screen, 'mount').mockReturnValue(handle);
    const ctx = liveContext();
    const mounted = await set.CONSOLE_SCREENS[key]!.mount(ctx);
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount).toHaveBeenCalledWith(ctx);
    expect(mounted).toBe(handle);
  });

  it('mounts nothing and does not throw when a real screen is null, as the map treats null today', async () => {
    const original = modules.billing.billingScreen;
    vi.spyOn(lazy.seams, 'billing').mockResolvedValue({ ...modules.billing, billingScreen: null });
    const ctx = liveContext();
    await expect(set.CONSOLE_SCREENS['settings:billing']!.mount(ctx)).resolves.toBeUndefined();
    expect(modules.billing.billingScreen).toBe(original);
  });

  it.each(LAZY_SCREENS)('$key does not mount the real screen when the person left while its chunk was loading', async ({ key, real }) => {
    const mount = vi.spyOn(real(modules)!, 'mount').mockReturnValue(undefined);
    const controller = new AbortController();
    const ctx = liveContext(controller.signal);
    const pending = set.CONSOLE_SCREENS[key]!.mount(ctx);
    controller.abort();
    await expect(pending).resolves.toBeUndefined();
    expect(mount).not.toHaveBeenCalled();
  });

  it('does not mount the real screen when its view is no longer current, even if the signal is live', async () => {
    const mount = vi.spyOn(modules.billing.billingScreen!, 'mount').mockReturnValue(undefined);
    const ctx = { signal: new AbortController().signal, screen: document.createElement('div'), isCurrent: () => false } as unknown as Parameters<ConsoleScreen['mount']>[0];
    await expect(set.CONSOLE_SCREENS['settings:billing']!.mount(ctx)).resolves.toBeUndefined();
    expect(mount).not.toHaveBeenCalled();
  });

  describe('while the chunk downloads', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function slowBilling(): { release: () => void } {
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.spyOn(lazy.seams, 'billing').mockImplementation(async () => {
        await gate;
        return modules.billing;
      });
      return { release };
    }

    it('shows a skeleton in the screen slot once the wait is noticeable, and removes it when the chunk has loaded', async () => {
      vi.useFakeTimers();
      const { release } = slowBilling();
      vi.spyOn(modules.billing.billingScreen!, 'mount').mockReturnValue(undefined);
      const screen = document.createElement('div');
      const pending = set.CONSOLE_SCREENS['settings:billing']!.mount(liveContext(undefined, screen));
      expect(screen.querySelector('.skel')).toBeNull();
      await vi.advanceTimersByTimeAsync(400);
      expect(screen.querySelector('.skel')).not.toBeNull();
      release();
      await pending;
      expect(screen.querySelector('.skel')).toBeNull();
    });

    it('never shows the skeleton when the chunk arrives quickly', async () => {
      vi.useFakeTimers();
      const { release } = slowBilling();
      vi.spyOn(modules.billing.billingScreen!, 'mount').mockReturnValue(undefined);
      const screen = document.createElement('div');
      const pending = set.CONSOLE_SCREENS['settings:billing']!.mount(liveContext(undefined, screen));
      release();
      await pending;
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.querySelector('.skel')).toBeNull();
    });

    it('removes the skeleton when the chunk fails to load', async () => {
      vi.useFakeTimers();
      vi.spyOn(lazy.seams, 'billing').mockImplementation(() => new Promise((_resolve, reject) => setTimeout(() => reject(new Error('down')), 600)));
      const screen = document.createElement('div');
      const pending = set.CONSOLE_SCREENS['settings:billing']!.mount(liveContext(undefined, screen));
      const outcome = expect(pending).rejects.toThrow('down');
      await vi.advanceTimersByTimeAsync(400);
      expect(screen.querySelector('.skel')).not.toBeNull();
      await vi.advanceTimersByTimeAsync(300);
      await outcome;
      expect(screen.querySelector('.skel')).toBeNull();
    });
  });

  it('keeps every other screen as the real object', () => {
    const lazyKeys = new Set(LAZY_SCREENS.map((item) => item.key));
    for (const [key, screen] of Object.entries(set.CONSOLE_SCREENS)) {
      if (lazyKeys.has(key as ConsoleScreenKey)) continue;
      expect(screen === null || typeof screen!.mount === 'function').toBe(true);
    }
  });
});
