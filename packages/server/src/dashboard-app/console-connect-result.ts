import { renderApproved } from './console-connect-result-approved';
import { renderClosed } from './console-connect-result-closed';
import { renderConnected } from './console-connect-result-connected';
import type { ConnectFlow, ConnectResultState } from './console-connect-flow';

export function renderConnectResult(flow: ConnectFlow, state: ConnectResultState, signal: AbortSignal): void {
  try {
    if (state.kind === 'approved') renderApproved(flow, state, signal);
    else if (state.kind === 'connected') renderConnected(flow, state, signal);
    else renderClosed(flow, state, signal);
  } catch (error) {
    flow.fail(error);
  }
}
