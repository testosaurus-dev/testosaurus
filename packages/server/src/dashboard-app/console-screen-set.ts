import type { ConsoleScreen, ConsoleScreenSet } from './console-screen';
import { inboxScreen } from './console-inbox-view';
import { insightsScreen } from './console-insights-view';
import { overviewScreen } from './console-overview-view';
import { agentScreen } from './console-settings-agent';
import { alertsScreen } from './console-settings-alerts';
import { generalScreen } from './console-settings-general';
import { seams } from './lazy-seams';
import { loadChunk } from './load-chunk';
import { SKELETON_DELAY_MS, skeletonBlock } from './skeleton';

function lazyScreen(needsProject: boolean, load: () => Promise<ConsoleScreen | null>): ConsoleScreen {
  return {
    needsProject,
    mount: async (ctx) => {
      const skeleton = skeletonBlock('settings');
      const timer = window.setTimeout(() => ctx.screen.append(skeleton), SKELETON_DELAY_MS);
      let screen: ConsoleScreen | null;
      try {
        screen = await load();
      } finally {
        window.clearTimeout(timer);
        skeleton.remove();
      }
      if (ctx.signal.aborted || !ctx.isCurrent()) return undefined;
      return screen?.mount(ctx);
    }
  };
}

export const CONSOLE_SCREENS: ConsoleScreenSet = {
  inbox: inboxScreen,
  insights: insightsScreen,
  overview: overviewScreen,
  'settings:general': generalScreen,
  'settings:install': lazyScreen(true, async () => (await loadChunk(seams.install)).installScreen),
  'settings:widget': lazyScreen(true, async () => (await loadChunk(seams.widget)).widgetScreen),
  'settings:ai': lazyScreen(true, async () => (await loadChunk(seams.ai)).aiScreen),
  'settings:alerts': alertsScreen,
  'settings:data': lazyScreen(true, async () => (await loadChunk(seams.data)).dataScreen),
  'settings:agent': agentScreen,
  'settings:integrations': lazyScreen(false, async () => (await loadChunk(seams.integrations)).integrationsScreen),
  'settings:team': lazyScreen(false, async () => (await loadChunk(seams.team)).teamScreen),
  'settings:billing': lazyScreen(false, async () => (await loadChunk(seams.billing)).billingScreen),
  'settings:security': lazyScreen(false, async () => (await loadChunk(seams.security)).securityScreen),
  setup: lazyScreen(false, async () => (await loadChunk(seams.setup)).setupScreen)
};
