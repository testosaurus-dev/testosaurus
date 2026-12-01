import { ApiError, AuthError } from './http';
import { agentName } from './connect-state';
import type { ConnectFlow, ConnectResultState } from './console-connect-flow';
import { recalledApproval, syncInk } from './console-connect-result-ink';
import type { InkEntry } from './console-connect-result-ink';
import { appLabel, firstReportOf, isoTime, POLL_FAST_MS, reportInkText, reportPaperText, sentenceAgent } from './console-connect-result-model';
import type { FirstReport } from './console-connect-result-model';
import { createPoller } from './console-connect-result-poll';
import { createBin, heartbeat, liveElapsed, openTarget, paintState, primaryButton, secondaryButton, stepLine } from './console-connect-result-view';
import type { Bin } from './console-connect-result-view';
import { bindEnter } from './console-connect-result-view';
import { el } from './dom';
import { fetchProjects } from './projects-api';
import { fetchIssues } from './submissions-api';

type Connected = Extract<ConnectResultState, { kind: 'connected' }>;

interface WidgetSeen {
  host: string;
  at: string | null;
}

interface Progress {
  widget: WidgetSeen | null;
  report: FirstReport | null;
}

const REVOKE_NOTE = 'You can revoke this under Settings → Agent access.';
const NEXT_BEFORE_WIDGET = ' open your app, click the feedback button and send anything.';

function nextSentence(progress: Progress): string {
  if (progress.report) return ' open the inbox to see it.';
  if (progress.widget) return ` Open ${progress.widget.host}, click the feedback button and send anything.`;
  return NEXT_BEFORE_WIDGET;
}

interface Card {
  element: HTMLElement;
  head: HTMLElement;
  log: HTMLElement;
  next: HTMLElement;
}

function createCard(): Card {
  const head = el('header', { class: 'cxt-card-head' });
  const log = el('div', { class: 'cxt-live-lines' });
  log.setAttribute('role', 'status');
  const next = el('p', { class: 'cxt-next' });
  return { element: el('div', { class: 'cxt-card connect-live' }, [head, log, next]), head, log, next };
}

function fillCard(card: Card, flow: ConnectFlow, state: Connected, progress: Progress, bin: Bin): void {
  const app = appLabel(state.project);
  const agent = agentName(state.client);
  const watching = progress.report === null && state.project !== null;
  const lines = el('ol', { class: 'cxt-steps' }, [
    stepLine('✓', `approved for ${app}`, recalledApproval(flow.canvas)),
    stepLine('✓', `key collected by ${agent}`, state.connectedAt),
    ...(progress.widget ? [stepLine('✓', `widget seen on ${progress.widget.host}`, progress.widget.at)] : [])
  ]);
  if (progress.report) {
    lines.append(stepLine('✓', reportPaperText(progress.report), progress.report.at));
  } else if (watching) {
    const waiting = stepLine('…', 'waiting for the first report', null, [heartbeat(flow, bin)]);
    const elapsed = liveElapsed(state.connectedAt, bin);
    if (elapsed) waiting.append(elapsed);
    lines.append(waiting);
  }
  const eyebrow = progress.report ? 'done' : watching ? 'live' : null;
  card.log.replaceChildren(lines);
  card.head.replaceChildren(
    heartbeat(flow, bin, false),
    ...(eyebrow ? [el('span', { class: 'cxt-card-eyebrow connect-live-label', text: eyebrow })] : []),
    el('span', { class: 'cxt-card-meta', text: watching ? `${app.toLowerCase()} · checks every 3 s` : app.toLowerCase() })
  );
  card.next.replaceChildren(el('span', { class: 'cxt-next-label', text: 'next:' }), el('span', { text: nextSentence(progress) }));
}

function inkEntries(flow: ConnectFlow, state: Connected, progress: Progress): InkEntry[] {
  const agent = agentName(state.client);
  const entries: InkEntry[] = [
    { key: 'approved', line: { glyph: '✓', text: state.project ? `approved for ${state.project.name}` : 'approved', time: recalledApproval(flow.canvas) } },
    { key: 'key', line: { glyph: '✓', text: `key collected by ${agent}`, time: state.connectedAt } }
  ];
  if (progress.widget) entries.push({ key: 'widget', line: { glyph: '✓', text: `widget seen on ${progress.widget.host}`, time: progress.widget.at } });
  if (progress.report) entries.push({ key: 'report', line: { glyph: '✓', text: reportInkText(progress.report), time: progress.report.at } });
  else if (state.project) entries.push({ key: 'waiting', line: { glyph: '…', text: 'waiting for the first report', live: true, since: isoTime(state.connectedAt) } });
  return entries;
}

export function renderConnected(flow: ConnectFlow, state: Connected, signal: AbortSignal): void {
  const app = appLabel(state.project);
  const agent = agentName(state.client);
  const progress: Progress = { widget: null, report: null };
  const bin = createBin(signal);
  const card = createCard();
  const slot = el('div', { class: 'cxt-card-slot' }, [card.element]);
  const project = state.project;

  const inbox = primaryButton('Open the inbox', () => openTarget(flow, { page: 'inbox', project: project ? project.id : null }));
  const settings = project ? secondaryButton('app settings', () => openTarget(flow, { page: 'settings', section: 'install', project: project.id })) : null;

  const redraw = (): void => {
    bin.flush();
    fillCard(card, flow, state, progress, bin);
    syncInk(flow.canvas.terminal, inkEntries(flow, state, progress));
  };

  flow.canvas.setArt('celebrate');
  paintState(flow, {
    kind: 'connected',
    leaf: `${sentenceAgent(state.client)} is connected`,
    title: `${agent.toLowerCase()} is connected`,
    eyebrow: 'connected',
    body: `${project ? app : 'Your app'} is ready. Go back to your terminal; ${agent} finishes installing the widget.`,
    middle: [slot],
    actions: [inbox, ...(settings ? [settings] : [])],
    note: REVOKE_NOTE
  });
  redraw();
  bindEnter(flow, signal, () => inbox);

  if (!project) return;

  const live = (): boolean => !signal.aborted && flow.isLive();

  const loadReport = async (id: string, firstAt: string | null): Promise<FirstReport> => {
    try {
      const list = await fetchIssues({ project: id, perPage: '1', sort: 'first', dir: 'asc' });
      return firstReportOf(list.items[0] ?? null, firstAt);
    } catch (error) {
      if (error instanceof AuthError) throw error;
      if (error instanceof ApiError) return firstReportOf(null, firstAt);
      throw error;
    }
  };

  const tick = async (): Promise<boolean> => {
    let found;
    try {
      found = (await fetchProjects()).items.find((item) => item.id === project.id);
      if (!live()) return true;
      if (!found) return false;
      const host = found.widget_first_seen_host;
      const nextWidget = host ? { host, at: isoTime(found.widget_first_seen_at) } : null;
      const widgetChanged = nextWidget !== null && (progress.widget === null || progress.widget.host !== nextWidget.host || progress.widget.at !== nextWidget.at);
      if (widgetChanged) progress.widget = nextWidget;
      if (found.first_submission_at) {
        const report = await loadReport(project.id, found.first_submission_at);
        if (!live()) return true;
        progress.report = report;
        redraw();
        return true;
      }
      if (widgetChanged) redraw();
      return false;
    } catch (error) {
      if (error instanceof AuthError) {
        flow.host.restart();
        return true;
      }
      if (error instanceof ApiError) return false;
      throw error;
    }
  };

  createPoller({ signal, isLive: () => flow.isLive(), delay: () => POLL_FAST_MS, tick, fail: (error) => flow.fail(error) }).start(true);
}
