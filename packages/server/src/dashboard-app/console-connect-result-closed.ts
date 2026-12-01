import { clearConnectRequest } from './connect-state';
import type { ConnectFlow, ConnectResultState } from './console-connect-flow';
import { endInk } from './console-connect-result-ink';
import { appLabel, sentenceAgent } from './console-connect-result-model';
import { bindEnter, openDashboard, openTarget, paintState, primaryButton, secondaryButton } from './console-connect-result-view';

type Closed = Exclude<ConnectResultState, { kind: 'approved' | 'connected' }>;

export function renderClosed(flow: ConnectFlow, state: Closed, signal: AbortSignal): void {
  const dashboard = (): HTMLButtonElement => primaryButton('Open the dashboard', () => openDashboard(flow));
  const enterCode = (): HTMLButtonElement => secondaryButton('enter a code', () => flow.enterCode());

  switch (state.kind) {
    case 'denied': {
      clearConnectRequest();
      endInk(flow.canvas.terminal, { glyph: '✗', text: 'denied' });
      const primary = dashboard();
      paintState(flow, {
        kind: 'denied',
        leaf: 'Request denied',
        title: 'request denied',
        body: `Nothing was shared. ${sentenceAgent(state.client)} will see that you said no.`,
        actions: [primary]
      });
      bindEnter(flow, signal, () => primary);
      return;
    }
    case 'expired': {
      clearConnectRequest();
      endInk(flow.canvas.terminal, { glyph: '✗', text: 'expired' });
      const primary = dashboard();
      paintState(flow, {
        kind: 'expired',
        leaf: 'Request expired',
        title: 'request expired',
        body: 'This request expired. Ask your agent to start again.',
        actions: [primary, enterCode()]
      });
      bindEnter(flow, signal, () => primary);
      return;
    }
    case 'already-connected': {
      endInk(flow.canvas.terminal, { glyph: '✓', text: 'already connected' });
      const primary = primaryButton('Open agent access', () => openTarget(flow, { page: 'settings', section: 'agent', project: null }));
      const subject = state.project ? `${sentenceAgent(state.client)} is connected to ${appLabel(state.project)}.` : `${sentenceAgent(state.client)} is connected.`;
      paintState(flow, {
        kind: 'already-connected',
        leaf: 'Already connected',
        title: 'already connected',
        body: `${subject} Manage its key under Settings → Agent access.`,
        actions: [primary]
      });
      bindEnter(flow, signal, () => primary);
      return;
    }
    case 'member': {
      endInk(flow.canvas.terminal, { glyph: '✗', text: 'not the workspace owner' });
      const primary = dashboard();
      paintState(flow, {
        kind: 'member',
        leaf: 'Only the owner can connect an agent',
        title: 'only the owner can connect an agent',
        body: "Ask the workspace owner to approve this, or switch to the owner's account.",
        actions: [primary]
      });
      bindEnter(flow, signal, () => primary);
      return;
    }
    case 'unavailable': {
      endInk(flow.canvas.terminal, { glyph: '✗', text: 'used by another account' });
      paintState(flow, {
        kind: 'unavailable',
        leaf: 'Code already used',
        title: 'code already used',
        body: 'That code was already used by another account. Ask your agent to start again.',
        actions: [enterCode()]
      });
      return;
    }
  }
}
