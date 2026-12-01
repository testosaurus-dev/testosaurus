import { createAuthFlow, firstAuthState } from './console-auth-router';
import type { FlowSetup } from './console-auth-context';
import { readAddressEntry } from './console-auth-entry';
import { hasInvitationTokens, loadInvitations } from './console-auth-offers';
import { allowSignedInRestart, probeSession, renderUnreachable } from './console-auth-unreachable';
import { takeRecoveryEntry } from './console-auth-recovery';
import { AUTH_TERMINAL_SCRIPT, buildCanvas, openFrontDoor } from './console-canvas';
import { takeLinkMarker } from './console-front';
import type { ConsoleAuthHost } from './console-front';
import { skeletonBlock } from './skeleton';

async function run(host: ConsoleAuthHost): Promise<void> {
  try {
    const baseTitle = document.title;
    const frontDoor = await openFrontDoor(host.signal);
    if (!host.isLive()) return;
    host.signal.addEventListener('abort', () => {
      document.title = baseTitle;
    }, { once: true });
    const reach = await probeSession(host.signal);
    if (!host.isLive()) return;
    if (reach === 'signed-in' && allowSignedInRestart()) {
      host.restart();
      return;
    }
    const canvas = buildCanvas({ ink: 'auth' });
    if (reach === 'unreachable') {
      frontDoor.show(canvas);
      renderUnreachable(host, canvas);
      return;
    }
    frontDoor.show(canvas);
    canvas.terminal?.play(AUTH_TERMINAL_SCRIPT);
    const recovery = takeRecoveryEntry(takeLinkMarker());
    const address = readAddressEntry();
    const waiting = hasInvitationTokens();
    if (waiting) canvas.paper.append(skeletonBlock('settings', 2));
    const invitations = await loadInvitations(host.signal);
    if (!host.isLive()) return;
    const setup: FlowSetup = { note: address.note, accessCode: address.accessCode, startOnSignUp: address.startOnSignUp, invitations };
    const flow = createAuthFlow(host, canvas, setup);
    flow.show(recovery ?? firstAuthState(setup));
  } catch (error) {
    if (host.signal.aborted) return;
    console.error(error);
    host.fail();
  }
}

export function mountConsoleAuth(host: ConsoleAuthHost): boolean {
  void run(host);
  return true;
}
