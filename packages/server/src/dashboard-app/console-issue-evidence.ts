import { keyValueRows } from './console-kit';
import { browserName, clockSeconds, receivedAt, systemName, viewportText } from './console-issue-evidence-facts';
import { mountConsoleReplay, pauseConsoleReplay, stopConsoleReplay } from './console-replay';
import { el } from './dom';
import { AuthError } from './http';
import { StaleChunkError, staleChunkBlock } from './load-chunk';
import { fetchReplay, fetchSubmission, screenshotUrl } from './submissions-api';
import { button, tabs } from './ui';
import type { EvidenceOptions, IssueData, IssueEvidence } from './console-issue-parts';
import type { SubmissionContext } from './submissions-api';
import type { PanelTabItem, TabsControl } from './ui';

type TabId = 'console' | 'screenshot' | 'replay' | 'context';
type ReplayState = 'idle' | 'loading' | 'ready' | 'error';

interface EvidenceReport {
  id: string;
  createdAt: string;
  context: SubmissionContext;
}

interface ReplayHost {
  id: string;
  node: HTMLElement;
  state: ReplayState;
}

const ORDER: readonly TabId[] = ['console', 'screenshot', 'replay', 'context'];
const MIN_REPLAY_EVENTS = 2;

function consoleOf(report: EvidenceReport): SubmissionContext['console'] {
  return Array.isArray(report.context.console) ? report.context.console : [];
}

function reportsOf(data: IssueData, extras: ReadonlyMap<string, EvidenceReport>): EvidenceReport[] {
  const list: EvidenceReport[] = [];
  const seen = new Set<string>();
  const add = (report: EvidenceReport): void => {
    if (seen.has(report.id)) return;
    seen.add(report.id);
    list.push(report);
  };
  for (const occurrence of data.detail?.occurrences ?? []) add({ id: occurrence.id, createdAt: occurrence.createdAt, context: occurrence.context });
  add({ id: data.submission.id, createdAt: data.submission.created_at, context: data.submission.context });
  for (const report of extras.values()) add(report);
  return list;
}

function startingId(data: IssueData, reports: readonly EvidenceReport[]): string {
  const representative = data.detail?.issue.representativeSubmissionId ?? null;
  if (representative && reports.some((report) => report.id === representative)) return representative;
  return data.submission.id;
}

function note(text: string): HTMLElement {
  return el('p', { class: 'cxe-evidence-empty', text });
}

function consoleLine(entry: SubmissionContext['console'][number]): HTMLElement {
  const level = entry.level === 'warning' ? 'warn' : entry.level;
  const kind = level === 'error' || level === 'warn' ? level : 'log';
  const seconds = clockSeconds(entry.time);
  const line = el('div', { class: `cxe-line cxe-line-${kind}` });
  if (seconds) {
    const time = el('time', { class: 'cxe-time', text: seconds });
    time.setAttribute('datetime', entry.time);
    line.append(time);
  }
  const text = el('span', { class: 'cxe-text' });
  if (kind !== 'log') {
    text.append(el('span', { class: 'sr-only', text: kind === 'error' ? 'error ' : 'warning ' }));
    if (kind === 'error') text.append(el('span', { class: 'cxe-mark', 'aria-hidden': 'true', text: '✗ ' }));
  }
  text.append(document.createTextNode(entry.text));
  line.append(text);
  return line;
}

function contextRows(context: SubmissionContext): Array<readonly [string, string]> {
  const rows: Array<readonly [string, string]> = [];
  if (context.url) rows.push(['page', context.url]);
  const browser = browserName(context.userAgent);
  const system = systemName(context.userAgent);
  const agent = [browser, system].filter(Boolean).join(' · ') || context.userAgent;
  if (agent) rows.push(['browser', agent]);
  const viewport = viewportText(context);
  if (viewport) rows.push(['viewport', viewport]);
  if (context.language) rows.push(['language', context.language]);
  return rows;
}

export function mountEvidence(options: EvidenceOptions): IssueEvidence {
  const { root, signal } = options;
  let data = options.data;
  const extras = new Map<string, EvidenceReport>();
  const hosts = new Map<string, ReplayHost>();
  let shownId = startingId(data, reportsOf(data, extras));
  let chosen: TabId | null = null;
  let control: TabsControl | null = null;
  let signature = '';
  let panelsKey = '';
  let extraToken = 0;

  const caption = el('p', { class: 'cxe-evidence-caption' });
  caption.setAttribute('tabindex', '-1');
  caption.setAttribute('role', 'status');
  caption.setAttribute('aria-live', 'polite');
  caption.setAttribute('aria-atomic', 'true');
  const head = el('div', { class: 'cxe-evidence-head' }, [el('p', { class: 'ui-eyebrow', text: 'evidence' }), caption]);
  const tabSlot = el('div', { class: 'cxe-evidence-tabs' });
  const status = el('div', { class: 'cxe-evidence-status' });
  const panels: Record<TabId, HTMLElement> = {
    console: el('div', { class: 'cxe-panel cxe-console' }),
    screenshot: el('div', { class: 'cxe-panel cxe-shot-panel' }),
    replay: el('div', { class: 'cxe-panel cxe-replay-panel' }),
    context: el('div', { class: 'cxe-panel cxe-context' })
  };
  const replayNote = note('This report has no session replay.');
  panels.replay.append(replayNote);
  const element = el('section', { class: 'cxe-evidence', 'aria-label': 'evidence' }, [head, tabSlot, status, ...ORDER.map((id) => panels[id])]);

  const clearStatus = (): void => {
    status.replaceChildren();
    status.removeAttribute('role');
  };

  const showFailure = (message: string, retry: () => void): HTMLElement => {
    const line = el('p', { class: 'cxe-evidence-failure', text: message });
    line.append(' ', button({ label: 'retry', variant: 'link', size: 'dense', onClick: retry }));
    return line;
  };

  const loadReplay = async (host: ReplayHost): Promise<void> => {
    host.state = 'loading';
    const loading = note('Loading session replay…');
    loading.setAttribute('role', 'status');
    host.node.replaceChildren(loading);
    const fail = (): void => {
      host.state = 'error';
      const line = showFailure("Couldn't load the session replay.", () => void loadReplay(host));
      line.setAttribute('role', 'alert');
      host.node.replaceChildren(line);
    };
    let events: unknown[];
    try {
      events = await fetchReplay(host.id);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AuthError) {
        host.state = 'idle';
        host.node.replaceChildren();
        options.onAuthError();
        return;
      }
      fail();
      return;
    }
    if (signal.aborted) return;
    if (!Array.isArray(events) || events.length < MIN_REPLAY_EVENTS) {
      host.state = 'ready';
      host.node.replaceChildren(note('This session replay has no recorded activity.'));
      return;
    }
    try {
      const mounted = await mountConsoleReplay(host.node, events, root);
      if (signal.aborted) return;
      host.state = mounted ? 'ready' : 'idle';
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof StaleChunkError) {
        host.state = 'error';
        host.node.replaceChildren(staleChunkBlock());
        return;
      }
      stopConsoleReplay(host.node);
      fail();
    }
  };

  const shownReport = (): EvidenceReport => {
    const reports = reportsOf(data, extras);
    return reports.find((report) => report.id === shownId) ?? reports[0];
  };

  const ensureReplay = (): void => {
    if (signal.aborted) return;
    const report = shownReport();
    if (!report.context.replayRef) return;
    let host = hosts.get(report.id);
    if (!host) {
      host = { id: report.id, node: el('div', { class: 'cxe-replay' }), state: 'idle' };
      hosts.set(report.id, host);
      panels.replay.append(host.node);
    }
    if (host.state === 'idle') void loadReplay(host);
  };

  const select = (id: TabId): void => {
    chosen = id;
    if (id === 'replay') ensureReplay();
  };

  const panelsKeyOf = (report: EvidenceReport): string => {
    const { context } = report;
    return JSON.stringify([report.id, report.createdAt, consoleOf(report).length, context.screenshotRef ?? null, context.replayRef ?? null, context.userAgent ?? null, context.url ?? null, context.viewport ?? null, context.language ?? null]);
  };

  const fillPanels = (report: EvidenceReport): void => {
    const key = panelsKeyOf(report);
    if (key !== panelsKey) {
      panelsKey = key;
      rebuildPanels(report);
    }
    replayNote.hidden = Boolean(report.context.replayRef);
    for (const host of hosts.values()) {
      const hide = host.id !== report.id;
      if (hide && !host.node.hidden) pauseConsoleReplay(host.node);
      host.node.hidden = hide;
    }
  };

  const rebuildPanels = (report: EvidenceReport): void => {
    const entries = consoleOf(report);
    panels.console.replaceChildren(...entries.map(consoleLine));
    if (report.context.screenshotRef) {
      const when = receivedAt(report.createdAt);
      const image = el('img', { class: 'cxe-shot', alt: when ? `Screenshot from the report sent ${when}` : 'Screenshot from the report' });
      image.setAttribute('src', screenshotUrl(report.id));
      image.setAttribute('loading', 'lazy');
      const link = el('a', { class: 'cxe-shot-link' }, [image]);
      link.setAttribute('href', screenshotUrl(report.id));
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
      panels.screenshot.replaceChildren(link);
    } else panels.screenshot.replaceChildren(note('This report has no screenshot.'));
    panels.context.replaceChildren(keyValueRows(contextRows(report.context)));
  };

  const render = (): void => {
    const reports = reportsOf(data, extras);
    const report = reports.find((candidate) => candidate.id === shownId) ?? reports[0];
    shownId = report.id;
    const counts: Record<TabId, number> = {
      console: consoleOf(report).length,
      screenshot: reports.filter((candidate) => candidate.context.screenshotRef).length,
      replay: reports.filter((candidate) => candidate.context.replayRef).length,
      context: 0
    };
    const present = ORDER.filter((id) => id === 'context' || counts[id] > 0);
    const selected = chosen && present.includes(chosen) ? chosen : present[0];
    chosen = selected;
    const items: PanelTabItem[] = present.map((id) => (id === 'context' ? { id, label: id } : { id, label: id, count: counts[id] }));
    const next = items.map((item) => `${item.id}:${item.count ?? ''}`).join('|');
    const focused = control?.tabs.findIndex((tab) => tab === root.activeElement) ?? -1;
    const focusedId = focused >= 0 ? signature.split('|')[focused]?.split(':')[0] : null;
    caption.textContent = receivedAt(report.createdAt) ? `from report ${receivedAt(report.createdAt)}` : '';
    fillPanels(report);
    if (control && next === signature) control.select(selected);
    else {
      for (const id of ORDER) if (!present.includes(id)) panels[id].hidden = true;
      control = tabs({ kind: 'panels', label: 'evidence', idPrefix: 'cxe-evidence', items, selected, panels, onSelect: (id) => select(id as TabId) });
      signature = next;
      tabSlot.replaceChildren(control.root);
      const target = focusedId ? control.tabs[present.indexOf(focusedId as TabId)] ?? null : null;
      if (target) target.focus();
    }
    if (selected === 'replay') ensureReplay();
  };

  const loadExtra = (id: string): void => {
    const token = ++extraToken;
    clearStatus();
    fetchSubmission(id).then((submission) => {
      if (signal.aborted || token !== extraToken) return;
      extras.set(id, { id, createdAt: submission.created_at, context: submission.context });
      shownId = id;
      render();
    }, (error: unknown) => {
      if (signal.aborted || token !== extraToken) return;
      if (error instanceof AuthError) {
        options.onAuthError();
        return;
      }
      status.setAttribute('role', 'alert');
      status.replaceChildren(showFailure("Couldn't load that report's evidence.", () => loadExtra(id)));
    });
  };

  signal.addEventListener('abort', () => {
    for (const host of hosts.values()) stopConsoleReplay(host.node);
  }, { once: true });

  render();

  return {
    element,
    showReport: (reportId) => {
      if (signal.aborted) return;
      extraToken += 1;
      clearStatus();
      if (reportsOf(data, extras).some((report) => report.id === reportId)) {
        shownId = reportId;
        render();
        return;
      }
      loadExtra(reportId);
    },
    update: (next) => {
      if (signal.aborted) return;
      data = next;
      render();
    }
  };
}
