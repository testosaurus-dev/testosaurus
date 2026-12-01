import { getSession } from './auth-api';
import { fetchAccountAccess, readBetaInviteToken } from './access-api';
import type { AccountAccessResponse } from './access-api';
import { captureOfferLinks, readDiscountInviteToken } from './offers';
import { captureConnectRequest, readConnectRequest } from './connect-state';
import { clearGuidanceDrafts } from './views-guidance';
import { setGhOAuthResult, setInviteToken, setLinOAuthResult, setNavigationGuard, shadow } from './state';
import { mountConsoleAuth } from './console-auth';
import { captureLinkMarker, markSessionEnded, queueConsoleToast } from './console-front';
import type { ConsoleSignedInHost, FrontDoorLife, FrontDoorSession } from './console-front';
import { showFrontDoorFailure } from './console-front-error';
import { prefetchShell, seams } from './lazy-seams';
import { StaleChunkError, loadChunk } from './load-chunk';

const SIGNED_IN_HINT_KEY = 'testosaurus.signedIn';
const SIGN_IN_FIELDS: ReadonlySet<string> = new Set(['auth-email', 'auth-password', 'auth-name']);

let shellListeners: AbortController | null = null;
let accountAccess: AccountAccessResponse | null = null;
let screenEpoch = 0;
let signInWatch: AbortController | null = null;
let frontDoorListeners: AbortController | null = null;

function hasSignedInHint(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberSignedIn(): void {
  try {
    localStorage.setItem(SIGNED_IN_HINT_KEY, '1');
  } catch {
    return;
  }
}

function forgetSignedIn(): void {
  try {
    localStorage.removeItem(SIGNED_IN_HINT_KEY);
  } catch {
    return;
  }
}

function warmShellOnSignInFocus(signal: AbortSignal): void {
  const onFocus = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !SIGN_IN_FIELDS.has(target.id)) return;
    shadow.removeEventListener('focusin', onFocus);
    prefetchShell();
  };
  shadow.addEventListener('focusin', onFocus, { signal });
}

function restartWhileCurrent(epoch: number): () => void {
  return () => {
    if (epoch === screenEpoch) void boot();
  };
}

function watchForSignIn(onSignedIn: () => void): void {
  signInWatch?.abort();
  const watch = new AbortController();
  signInWatch = watch;
  let checking = false;
  const check = (): void => {
    if (watch.signal.aborted || checking || document.visibilityState === 'hidden') return;
    checking = true;
    getSession().then((session) => {
      if (watch.signal.aborted || !session) return;
      watch.abort();
      onSignedIn();
    }, () => undefined).finally(() => { checking = false; });
  };
  document.addEventListener('visibilitychange', check, { signal: watch.signal });
  window.addEventListener('focus', check, { signal: watch.signal });
}

function endShell(): void {
  shellListeners?.abort();
  shellListeners = null;
}

function endFrontDoor(): void {
  frontDoorListeners?.abort();
  frontDoorListeners = null;
}

function showFailure(): void {
  endShell();
  endFrontDoor();
  showFrontDoorFailure(() => void boot());
}

async function mountFront(epoch: number, mount: (life: FrontDoorLife) => boolean | Promise<boolean>): Promise<void> {
  endFrontDoor();
  const life = new AbortController();
  frontDoorListeners = life;
  const isLive = (): boolean => epoch === screenEpoch && !life.signal.aborted;
  const fail = (): void => {
    if (isLive()) showFailure();
  };
  let mounted = false;
  try {
    mounted = await mount({ signal: life.signal, isLive, fail });
  } catch (error) {
    if (error instanceof StaleChunkError && error.reloading) return;
    console.error(error);
  }
  if (!mounted) fail();
}

function mountSignedOut(epoch: number): Promise<void> {
  endShell();
  return mountFront(epoch, (life) => {
    warmShellOnSignInFocus(life.signal);
    return mountConsoleAuth({ ...life, restart: () => void boot() });
  });
}

function signedInHost(session: FrontDoorSession, epoch: number, life: FrontDoorLife): ConsoleSignedInHost {
  return { ...life, session, access: accountAccess, restart: restartWhileCurrent(epoch) };
}

async function enter(epoch: number): Promise<void> {
  signInWatch?.abort();
  signInWatch = null;
  captureLinkMarker();
  captureConnectRequest();
  captureOfferLinks();
  captureInviteToken();
  readBetaInviteToken();
  if (hasSignedInHint()) prefetchShell();
  let session: FrontDoorSession | null;
  try {
    session = await getSession();
  } catch {
    if (epoch === screenEpoch) await mountSignedOut(epoch);
    return;
  }
  if (epoch !== screenEpoch) return;
  if (!session) {
    forgetSignedIn();
    endShell();
    clearGuidanceDrafts();
    setNavigationGuard(null);
    await mountSignedOut(epoch);
    if (readConnectRequest()) watchForSignIn(() => void boot());
    return;
  }
  if (takeEmailConfirmedMarker()) queueConsoleToast(`email confirmed · you're still signed in as ${session.email}`, 'done');
  await mountApp(session, epoch);
}

async function boot(): Promise<void> {
  const epoch = ++screenEpoch;
  try {
    await enter(epoch);
  } catch (error) {
    if (epoch !== screenEpoch) return;
    if (error instanceof StaleChunkError && error.reloading) return;
    console.error(error);
    showFailure();
  }
}

function takeEmailConfirmedMarker(): boolean {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('emailConfirmed')) return false;
  const confirmed = url.searchParams.get('emailConfirmed') === '1';
  url.searchParams.delete('emailConfirmed');
  window.history.replaceState(window.history.state, '', url.toString());
  return confirmed;
}

function captureInviteToken(): void {
  const url = new URL(window.location.href);
  const token = url.searchParams.get('invite');
  if (!token) return;
  setInviteToken(token);
  url.searchParams.delete('invite');
  window.history.replaceState(window.history.state, '', url.toString());
}

async function mountApp(session: FrontDoorSession, epoch: number): Promise<void> {
  accountAccess = await fetchAccountAccess().catch(() => null);
  if (epoch !== screenEpoch) return;
  if (readConnectRequest()) {
    endFrontDoor();
    endShell();
    await mountFront(epoch, async (life) => {
      const door = await loadChunk(seams.connect);
      return life.isLive() && door.mountConsoleConnect(signedInHost(session, epoch, life));
    });
    return;
  }
  if (readDiscountInviteToken() || readBetaInviteToken()) {
    endFrontDoor();
    endShell();
    await mountFront(epoch, async (life) => {
      const door = await loadChunk(seams.claim);
      return life.isLive() && door.mountConsoleClaim(signedInHost(session, epoch, life));
    });
    return;
  }
  const { mountConsoleApp } = await loadChunk(seams.shell);
  if (epoch !== screenEpoch) return;
  endFrontDoor();
  endShell();
  const shell = new AbortController();
  shellListeners = shell;
  await mountConsoleApp({
    session,
    signal: shell.signal,
    isLive: () => epoch === screenEpoch,
    onAuthError: () => {
      if (epoch !== screenEpoch) return;
      markSessionEnded();
      void boot();
    },
    restart: () => void boot(),
    access: () => accountAccess,
    reloadAccess: async () => {
      accountAccess = await fetchAccountAccess().catch(() => accountAccess);
    },
    readOAuthResults
  });
  if (epoch === screenEpoch) rememberSignedIn();
}

function readOAuthResults(): void {
  const url = new URL(window.location.href);
  const params = url.searchParams;
  if (params.has('gh_connected')) setGhOAuthResult({ connected: true });
  if (params.has('gh_error')) setGhOAuthResult({ connected: false, error: params.get('gh_error') ?? 'GitHub authorization failed' });
  if (params.has('lin_connected')) setLinOAuthResult({ connected: true });
  if (params.has('lin_error')) setLinOAuthResult({ connected: false, error: params.get('lin_error') ?? 'Linear authorization failed' });
  for (const key of ['gh_connected', 'gh_error', 'lin_connected', 'lin_error']) params.delete(key);
  window.history.replaceState(window.history.state, '', url.toString());
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted && shadow.host.isConnected) void boot();
});

void boot();
