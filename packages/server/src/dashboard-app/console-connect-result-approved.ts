import { AuthError } from './http';
import { ConnectApiError, connectStatus } from './connect-api';
import type { ConnectStatus } from './connect-api';
import type { ConnectFlow, ConnectResultState } from './console-connect-flow';
import { dropApprovalWait, recalledApproval, rememberApproval, syncInk } from './console-connect-result-ink';
import type { InkEntry } from './console-connect-result-ink';
import { agentName } from './connect-state';
import { appLabel, sentenceAgent, POLL_FAST_MS, POLL_SLOW_MS, STALL_AFTER_MS } from './console-connect-result-model';
import { createPoller } from './console-connect-result-poll';
import { createBin, heartbeat, openDashboard, paintState, secondaryButton, stepLine } from './console-connect-result-view';
import { clockSeconds, clockTime } from './console-issue-model';
import { el } from './dom';

type Approved = Extract<ConnectResultState, { kind: 'approved' }>;

export function renderApproved(flow: ConnectFlow, state: Approved, signal: AbortSignal): void {
  const startedAt = Date.now();
  const agent = agentName(state.client);
  const app = appLabel(state.project);
  const bin = createBin(signal);
  let expiresAt = state.expiresAt;
  let left = false;
  let answered = false;

  rememberApproval(flow.canvas, state.approvedAt);
  dropApprovalWait(flow.canvas.terminal);
  const ink: InkEntry[] = [
    { key: 'approved', line: { glyph: '✓', text: state.project ? `approved for ${state.project.name}` : 'approved', time: state.approvedAt } },
    { key: 'collecting', line: { glyph: '…', text: `waiting for ${agent} to collect the key`, live: true, since: state.approvedAt } }
  ];
  syncInk(flow.canvas.terminal, ink);
  flow.canvas.setArt('keymaster');

  const live = (): boolean => !signal.aborted && flow.isLive();
  const expired = (): boolean => expiresAt !== null && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) <= Date.now();

  const tick = async (): Promise<boolean> => {
    let status: ConnectStatus;
    answered = false;
    try {
      status = await connectStatus(state.requestId);
    } catch (error) {
      if (error instanceof AuthError) {
        left = true;
        flow.host.restart();
        return true;
      }
      if (error instanceof ConnectApiError) return expired();
      throw error;
    }
    if (!live()) return true;
    answered = true;
    if (status.expiresAt) expiresAt = status.expiresAt;
    const client = status.client ?? state.client;
    if (status.status === 'consumed') {
      left = true;
      flow.showResult({
        kind: 'connected',
        requestId: state.requestId,
        client,
        project: status.project ?? state.project,
        connectedAt: status.consumedAt ?? status.connectedAt,
        domains: status.domains ?? state.domains
      });
      return true;
    }
    if (status.status === 'expired') {
      left = true;
      flow.showResult({ kind: 'expired', client });
      return true;
    }
    return expired();
  };

  const poller = createPoller({
    signal,
    isLive: () => flow.isLive(),
    delay: () => (Date.now() - startedAt < STALL_AFTER_MS ? POLL_FAST_MS : POLL_SLOW_MS),
    tick,
    fail: (error) => flow.fail(error)
  });

  const dashboard = (): HTMLButtonElement => secondaryButton('open the dashboard', () => openDashboard(flow));

  const paintWaiting = (): void => {
    bin.flush();
    const steps = el('ol', { class: 'cxt-steps' }, [
      stepLine('✓', `approved for ${app}`, recalledApproval(flow.canvas)),
      stepLine('…', `${agent} is collecting the key`, null, [heartbeat(flow, bin)])
    ]);
    const next = el('p', { class: 'cxt-next' }, [el('span', { class: 'cxt-next-label', text: 'next:' }), el('span', { text: ' it adds the widget; then send one report from your app' })]);
    const list = el('div', { class: 'cxt-checklist' }, [steps, next]);
    paintState(flow, { kind: 'approved', leaf: 'Approved', title: 'approved', middle: [list], actions: [dashboard()] });
  };

  const paintStalled = (): void => {
    bin.flush();
    const expiry = expiresAt && Number.isFinite(Date.parse(expiresAt)) ? ` This request expires at ${clockTime(expiresAt)}.` : '';
    const feedback = el('p', { class: 'cxt-note cxt-check-result' });
    feedback.setAttribute('role', 'status');
    const again = secondaryButton('check again', () => {
      again.setAttribute('aria-busy', 'true');
      void poller
        .now()
        .then(() => {
          again.removeAttribute('aria-busy');
          if (left || !live()) return;
          feedback.textContent = answered
            ? `Checked at ${clockSeconds(new Date().toISOString())}. ${sentenceAgent(state.client)} hasn't collected the key yet.`
            : 'Could not check just now. Try again in a moment.';
        })
        .catch((error: unknown) => flow.fail(error));
    });
    paintState(flow, {
      kind: 'stalled',
      leaf: 'Still waiting',
      title: 'still waiting',
      body: `${sentenceAgent(state.client)} hasn't collected the key yet. Is it still running? It checks every few seconds.${expiry}`,
      middle: [feedback],
      actions: [again, dashboard()]
    });
  };

  const stallTimer = setTimeout(() => {
    try {
      if (live() && !left) paintStalled();
    } catch (error) {
      flow.fail(error);
    }
  }, STALL_AFTER_MS);
  signal.addEventListener('abort', () => clearTimeout(stallTimer), { once: true });

  paintWaiting();
  poller.start(false);
}
