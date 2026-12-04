import { listConnectRequests } from './connect-api';
import { agentName } from './connect-state';
import type { ConnectClient } from './connect-state';
import { createChecklist } from './console-setup-agent-list';
import { advanceRequests, reportOf, reportTerminalText, startProgress, widgetSeenOf } from './console-setup-agent-state';
import type { ApprovedRequest, RequestChange, RequestProgress } from './console-setup-agent-state';
import { authHeading } from './console-canvas';
import type { TerminalLine } from './console-canvas';
import type { FirstReportFacts, SetupHost } from './console-setup-flow';
import { pollWhileVisible } from './console-setup-poll';
import { el } from './dom';
import { AuthError } from './http';
import { fetchProjects } from './projects-api';
import { connectOneLiner, pluginInstallBlock } from './settings-connect-agent';
import { fetchIssues } from './submissions-api';
import { button, copyButton, notice } from './ui';

export interface AgentPathDeps {
  keyCollected(): void;
  reported(facts: FirstReportFacts, keep: HTMLElement): void;
}

export interface AgentPathView {
  heading: HTMLElement;
}

type Phase = 'approval' | 'key' | 'report' | 'done';

const FIX_COMMAND = '/mcp__testosaurus__fix_top_issue';
const AGENT_POLL_MS = 3000;
const AGENT_STALLED_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const APPROVE_TEXT = 'approve the request (it opens in a new tab)';
const REPORT_PENDING = 'waiting for the first report';
const HINT = "Run it in your app's folder. When it asks, approve the request on the page it opens.";
const REFUSED_SUFFIX = 'ask your agent to start again';
const FIX_ASK = 'Fix the top Testosaurus issue.';

function connectLine(host: SetupHost): { node: HTMLElement; copy: () => Promise<boolean> } {
  const copier = copyButton({
    label: 'copy line',
    hint: 'C',
    text: connectOneLiner(window.location.origin),
    variant: 'secondary',
    size: 'dense',
    onFailed: () => {
      host.ctx.toast("Couldn't copy the line.", 'error');
    }
  });
  const pre = el('pre', { class: 'ui-code-scroll' }, [el('code', { text: connectOneLiner(window.location.origin) })]);
  pre.setAttribute('tabindex', '0');
  pre.setAttribute('role', 'group');
  pre.setAttribute('aria-label', 'agent connect line');
  const code = el('div', { class: 'ui-code cxp-code' }, [pre, copier.root]);
  return { node: el('div', { class: 'cxp-connect' }, [code, pluginInstallBlock('cxp-hint')]), copy: copier.copy };
}

function stalledNotice(): HTMLElement {
  const link = el('a', { href: '/connect', text: `${window.location.host}/connect` });
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener');
  const node = notice({ message: '' });
  node.querySelector('.ui-notice-text')!.replaceChildren("Nothing yet? Check that Claude Code is running in your app's folder, or open ", link, ' and type the code it shows.');
  return node;
}

function nextLine(client: ConnectClient): Node[] {
  if (client === 'claude-code') {
    const copier = copyButton({ label: 'copy command', text: FIX_COMMAND, variant: 'secondary', size: 'dense' });
    return [document.createTextNode('next: in a new Claude Code session run '), el('code', { text: FIX_COMMAND }), copier.root];
  }
  const copier = copyButton({ label: 'copy line', text: FIX_ASK, variant: 'secondary', size: 'dense' });
  const restart = client === 'codex' ? 'restart Codex from a new shell' : `restart ${client === 'cursor' ? 'Cursor' : 'your coding agent'}`;
  return [document.createTextNode(`next: ${restart} and ask it to fix the top Testosaurus issue `), copier.root];
}

export function mountAgentPath(host: SetupHost, root: HTMLElement, signal: AbortSignal, deps: AgentPathDeps): AgentPathView {
  const { ctx, canvas } = host;
  const terminal = canvas.terminal;
  const pathStart = new Date().toISOString();

  const heading = authHeading('paste this into claude code');
  const line = connectLine(host);
  const step = el('div', { class: 'cxp-step' }, [heading, line.node, el('p', { class: 'cxp-hint', text: HINT })]);
  const checklist = createChecklist();
  const stalled = el('div', { class: 'cxp-stalled' });
  stalled.setAttribute('role', 'status');
  const links = el('div', { class: 'cxp-links' }, [
    button({ label: 'set it up myself instead', variant: 'link', onClick: () => host.choosePath('manual') }),
    button({ label: 'finish later', variant: 'link', onClick: () => host.finishLater() })
  ]);
  root.classList.add('cxp-agent');
  root.replaceChildren(step, checklist.element, stalled, links);

  const offKeys = ctx.keys.register([{ id: 'copy-setup-line', keys: ['c'], group: 'everywhere', label: 'copy the agent connect line', run: () => { void line.copy(); return true; } }]);

  let progress: RequestProgress | null = null;
  let serverNow = '';
  let announcedApp: string | null = null;
  let widgetShown = false;
  let phase: Phase = 'approval';
  let phaseSince = pathStart;
  let liveId: string | null = null;
  let approvedSeen = false;

  const liveText = (): string | null => {
    if (phase === 'approval') return 'waiting for approval';
    if (phase === 'key') return `waiting for ${agentName(progress?.approved?.client)} to collect its key`;
    if (phase === 'report') return REPORT_PENDING;
    return null;
  };

  const dropLive = (): void => {
    if (liveId !== null) terminal?.remove(liveId);
    liveId = null;
  };

  const showLive = (): void => {
    dropLive();
    const text = liveText();
    if (text !== null && terminal) liveId = terminal.append({ glyph: '…', text, live: true, since: phaseSince });
  };

  const logEvent = (entry: TerminalLine): void => {
    dropLive();
    terminal?.append(entry);
    showLive();
  };

  const enterPhase = (next: Phase): void => {
    phase = next;
    phaseSince = new Date().toISOString();
    showLive();
  };

  const renderRequests = (): void => {
    const current = progress;
    const approved = current?.approved ?? null;
    const collected = current?.collected ?? null;
    const agent = agentName(approved?.client);
    checklist.approve.set(approved ? 'done' : 'now', approved ? (approved.appName ? `approved for ${approved.appName}` : 'approved') : APPROVE_TEXT);
    if (collected && approved) checklist.collect.set('done', `key collected by ${agent}`);
    else checklist.collect.set(approved ? 'now' : 'todo', `waiting for ${agent} to collect its key`);
    if (phase !== 'done') checklist.report.set(approved && collected ? 'now' : 'todo', REPORT_PENDING);
    const problem = current?.problem ?? null;
    checklist.setRefusal(problem ? `request ${problem.kind} · ${REFUSED_SUFFIX}` : null);
  };

  const applyChange = (change: RequestChange): void => {
    if (change.kind === 'approved') {
      approvedSeen = true;
      stalled.replaceChildren();
      logEvent({ glyph: '✓', text: change.approved.appName ? `approved for ${change.approved.appName}` : 'approved', time: change.approved.decidedAt });
      enterPhase('key');
      return;
    }
    if (change.kind === 'collected') {
      logEvent({ glyph: '✓', text: `key collected by ${agentName(change.approved.client)}`, time: change.collected.at });
      deps.keyCollected();
      void ctx.status.refresh().catch(() => undefined);
      enterPhase('report');
      return;
    }
    logEvent({ glyph: '✗', text: `request ${change.problem.kind}`, time: change.problem.at });
    if (phase !== 'approval') enterPhase('approval');
  };

  const followApp = async (approved: ApprovedRequest, keyIsCollected: boolean): Promise<boolean> => {
    if (approved.appId === null) return false;
    const { items } = await fetchProjects();
    if (signal.aborted) return true;
    const project = items.find((item) => item.id === approved.appId);
    if (!project) return false;
    if (announcedApp !== project.id) {
      announcedApp = project.id;
      host.appCreated(project);
    }
    const seen = widgetSeenOf(project);
    if (seen && !widgetShown) {
      widgetShown = true;
      checklist.setWidget(`widget seen on ${seen.host}`);
      logEvent({ glyph: '✓', text: `widget seen on ${seen.host}`, time: seen.at });
    }
    if (!keyIsCollected || !project.first_submission_at) return false;
    const answer = await fetchIssues({ project: project.id, sort: 'created', dir: 'asc', perPage: '1' }, signal);
    if (signal.aborted) return true;
    const item = answer.items[0];
    if (!item) return false;
    const found = reportOf(item);
    phase = 'done';
    checklist.report.set('done', found.label);
    checklist.setNext(nextLine(approved.client));
    checklist.finish();
    logEvent({ glyph: '✓', text: reportTerminalText(found.facts), time: found.createdAt });
    window.clearTimeout(stalledTimer);
    stalled.replaceChildren();
    deps.reported(found.facts, checklist.element);
    return true;
  };

  const tick = async (): Promise<boolean> => {
    try {
      if (progress === null) {
        const first = await listConnectRequests(new Date(Date.now() - DAY_MS).toISOString());
        if (signal.aborted) return true;
        serverNow = first.now;
        progress = startProgress(first.items.map((item) => item.id));
        return false;
      }
      const answer = await listConnectRequests(serverNow);
      if (signal.aborted) return true;
      const advanced = advanceRequests(progress, answer.items);
      progress = advanced.progress;
      for (const change of advanced.changes) applyChange(change);
      renderRequests();
      return progress.approved === null ? false : await followApp(progress.approved, progress.collected !== null);
    } catch (error) {
      if (error instanceof AuthError) {
        ctx.onAuthError();
        return true;
      }
      return false;
    }
  };

  const stalledTimer = window.setTimeout(() => {
    if (signal.aborted || approvedSeen) return;
    stalled.replaceChildren(stalledNotice());
  }, AGENT_STALLED_MS);

  signal.addEventListener('abort', () => {
    window.clearTimeout(stalledTimer);
    offKeys();
    dropLive();
    checklist.destroy();
  }, { once: true });

  renderRequests();
  showLive();
  pollWhileVisible({ signal, intervalMs: AGENT_POLL_MS, run: tick });
  return { heading: heading.querySelector<HTMLElement>('h1')! };
}
