import { clearResetToken, readResetToken, storeResetToken } from './console-auth-recovery-ledger';
import { renderForgot, renderResetSent } from './console-auth-recovery-forgot';
import { renderLinkDead, renderResetExpired, renderVerifyExpired } from './console-auth-recovery-links';
import { renderReset } from './console-auth-recovery-reset';
import type { AuthFlow, RecoveryState } from './console-auth-flow';
import type { LinkMarker } from './console-front';

const TOKEN_PARAM = 'token';
const ERROR_PARAM = 'error';

function nameOf(pair: string): string {
  const equals = pair.indexOf('=');
  return equals < 0 ? pair : pair.slice(0, equals);
}

function without(names: ReadonlyArray<string>): void {
  const { pathname, search, hash } = window.location;
  if (search.length < 2) return;
  const kept = search.slice(1).split('&').filter((pair) => !names.includes(nameOf(pair)));
  window.history.replaceState(window.history.state, '', `${pathname}${kept.length > 0 ? `?${kept.join('&')}` : ''}${hash}`);
}

function deadLinkState(marker: LinkMarker | null): RecoveryState {
  if (marker === 'verify') return { kind: 'verify-expired', email: '' };
  if (marker === 'reset') return { kind: 'reset-expired', email: '' };
  return { kind: 'link-dead' };
}

export function takeRecoveryEntry(marker: LinkMarker | null): RecoveryState | null {
  const params = new URLSearchParams(window.location.search);
  const token = params.get(TOKEN_PARAM);
  if (token !== null && token !== '') {
    storeResetToken(token);
    without([TOKEN_PARAM]);
    return { kind: 'reset' };
  }
  const hasError = params.has(ERROR_PARAM);
  if (hasError) without([ERROR_PARAM]);
  if (readResetToken() !== null) return { kind: 'reset' };
  clearResetToken();
  if (hasError) return deadLinkState(marker);
  return null;
}

export function renderRecovery(flow: AuthFlow, state: RecoveryState, signal: AbortSignal): void {
  if (signal.aborted) return;
  try {
    switch (state.kind) {
      case 'forgot':
        renderForgot(flow, state, signal);
        return;
      case 'reset-sent':
        renderResetSent(flow, state, signal);
        return;
      case 'reset':
        renderReset(flow, signal);
        return;
      case 'reset-expired':
        renderResetExpired(flow, state, signal);
        return;
      case 'verify-expired':
        renderVerifyExpired(flow, state, signal);
        return;
      case 'link-dead':
        renderLinkDead(flow, signal);
        return;
    }
  } catch (error) {
    flow.fail(error);
  }
}
