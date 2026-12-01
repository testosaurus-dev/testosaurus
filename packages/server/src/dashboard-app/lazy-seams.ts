export const seams = {
  shell: () => import('./console-shell'),
  connect: () => import('./console-connect'),
  claim: () => import('./console-claim'),
  setup: () => import('./console-setup'),
  replay: () => import('./replaySection'),
  widget: () => import('./console-settings-widget'),
  billing: () => import('./console-settings-billing'),
  ai: () => import('./console-settings-ai'),
  install: () => import('./console-settings-install'),
  data: () => import('./console-settings-data'),
  integrations: () => import('./console-settings-integrations'),
  security: () => import('./console-settings-security'),
  team: () => import('./console-settings-team'),
  invite: () => import('./views-invite'),
  beta: () => import('./views-beta'),
  referrals: () => import('./views-referrals'),
  codingRuns: () => import('./views-coding-runs')
};

export function prefetchShell(): void {
  seams.shell().catch(() => undefined);
}
