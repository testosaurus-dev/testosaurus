import { el } from './dom';
import { loadMilestones, milestoneStrip, milestonesDismissed, rememberMilestonesDone } from './console-milestones';
import type { Milestones } from './console-milestones';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { loadFixes, loadStats, loadTop, loadTrackers } from './console-overview-data';
import type { StatsData, TopData, TrackerRow } from './console-overview-data';
import { agentCard, sendCard, statsSection, topIssuesCard } from './console-overview-parts';
import { createSlot } from './console-overview-slot';
import type { Outcome, Slot } from './console-overview-slot';
import type { RecentFix } from './fixes-api';
import { createLoadController } from './skeleton';
import { pageHeader } from './ui';
import type { StatusSnapshot } from './console-status';
import type { AgentConnectionState } from './ui';

const SKELETON_ROWS = 4;

function agentConnected(agent: AgentConnectionState | null): boolean {
  return agent !== null && (agent.kind === 'active' || agent.kind === 'idle');
}

export const overviewScreen: ConsoleScreen = {
  needsProject: true,
  mount(ctx: ConsoleScreenContext) {
    const projectId = ctx.projectId;
    if (!projectId) return;
    let authReported = false;
    const onAuth = (): void => {
      if (authReported) return;
      authReported = true;
      ctx.onAuthError();
    };
    const base = { signal: ctx.signal, onAuth };
    const hasReports = (): boolean => {
      const milestones = milestonesSlot.data();
      return milestones === undefined || milestones === null || milestones.report === 'done';
    };

    const milestonesSlot: Slot<Milestones | null> = createSlot({
      ...base,
      heading: 'Setup',
      id: 'cxo-setup',
      failureText: 'Could not load the setup steps.',
      load: (signal) => (milestonesDismissed(projectId) ? Promise.resolve(null) : loadMilestones(projectId, ctx.status.snapshot().agent, { owner: !ctx.isMember(), signal })),
      show: (milestones) => {
        if (milestones === null) return null;
        const strip = milestoneStrip(milestones, {
          install: ctx.href({ page: 'settings', section: 'install' }),
          agent: ctx.href({ page: 'settings', section: 'agent' }),
          ai: ctx.href({ page: 'settings', section: 'ai' }),
          report: (id) => ctx.href({ page: 'inbox', id })
        });
        if (strip === null) rememberMilestonesDone(projectId);
        return strip;
      }
    });
    const statsSlot: Slot<StatsData> = createSlot({
      ...base,
      heading: 'Overview',
      id: 'cxo-stats',
      failureText: 'Could not load the numbers.',
      load: (signal) => loadStats(projectId, signal),
      show: (data) => statsSection(data, ctx)
    });
    const topSlot: Slot<TopData> = createSlot({
      ...base,
      heading: 'Top issues',
      id: 'cxo-top',
      className: 'cxo-top',
      failureText: 'Could not load the top issues.',
      load: (signal) => loadTop(projectId, signal),
      show: (data) => topIssuesCard(data, ctx, hasReports())
    });
    const fixesSlot: Slot<RecentFix[]> = createSlot({
      ...base,
      heading: 'Agent',
      id: 'cxo-agent',
      failureText: 'Could not load the agent activity.',
      load: () => loadFixes(projectId),
      show: (fixes) => agentCard(fixes, ctx)
    });
    const trackersSlot: Slot<TrackerRow[]> = createSlot({
      ...base,
      heading: 'Send issues to',
      id: 'cxo-send',
      failureText: 'Could not load the trackers.',
      load: () => loadTrackers(projectId),
      show: (rows) => sendCard(rows, ctx)
    });
    const slots = [milestonesSlot, statsSlot, topSlot, fixesSlot, trackersSlot];

    const columns = el('div', { class: 'cxo-columns' });
    const placeColumns = (): void => {
      columns.replaceChildren(...(agentConnected(ctx.status.snapshot().agent) ? [fixesSlot.host, trackersSlot.host] : [trackersSlot.host, fixesSlot.host]));
    };

    const body = el('div', { class: 'cxo-body' });
    ctx.screen.append(
      el('div', { class: 'cxo-page' }, [pageHeader({ title: 'overview', scope: ctx.appName ? ctx.appName.toLowerCase() : undefined }), body])
    );

    let ready = false;
    const controller = createLoadController<Array<Outcome<unknown>>>({
      container: body,
      shape: 'settings',
      rows: SKELETON_ROWS,
      loadingLabel: 'Loading overview',
      failureText: 'Could not load the overview.',
      load: async () => {
        const outcomes = await Promise.all(slots.map((slot) => slot.attempt() as Promise<Outcome<unknown>>));
        if (outcomes.some((outcome) => !outcome.ok && outcome.auth)) return new Promise<never>(() => undefined);
        return outcomes;
      },
      render: (outcomes) => {
        body.replaceChildren(milestonesSlot.host, statsSlot.host, topSlot.host, columns);
        placeColumns();
        slots.forEach((slot, index) => (slot as Slot<unknown>).paint(outcomes[index]));
        ready = true;
        syncStatus(ctx.status.snapshot());
      }
    });
    void controller.run();

    let lastOpen = ctx.status.snapshot().openIssues;
    let lastAgent = JSON.stringify(ctx.status.snapshot().agent);
    function syncStatus(snapshot: StatusSnapshot): void {
      if (!ready) return;
      if (snapshot.openIssues !== lastOpen) {
        lastOpen = snapshot.openIssues;
        for (const slot of [statsSlot, topSlot, fixesSlot]) void (slot as Slot<unknown>).reload(true);
      }
      const agent = JSON.stringify(snapshot.agent);
      if (agent !== lastAgent) {
        lastAgent = agent;
        placeColumns();
        void milestonesSlot.reload(true);
        topSlot.rerender();
        fixesSlot.rerender();
      }
    }
    ctx.status.subscribe(syncStatus);

    return {
      destroy: () => {
        controller.dispose();
        for (const slot of slots) slot.dispose();
      }
    };
  }
};
