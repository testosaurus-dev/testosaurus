import { TITLE_SUFFIX } from './console-auth-entry';
import type { FlowSetup, StateContext } from './console-auth-context';
import { isInboxState, isRecoveryState } from './console-auth-flow';
import type { AuthFlow, AuthState, AuthValues } from './console-auth-flow';
import { renderInbox } from './console-auth-inbox';
import { renderRecovery } from './console-auth-recovery';
import { renderSignIn } from './console-auth-sign-in';
import { renderSignUp } from './console-auth-sign-up';
import type { Canvas } from './console-canvas';
import type { ConsoleAuthHost } from './console-front';

export function firstAuthState(setup: FlowSetup): AuthState {
  const { invitations } = setup;
  const signIn: AuthState = { kind: 'sign-in', email: '', notice: null };
  const signUp: AuthState = { kind: 'sign-up', email: '' };
  if (invitations.connect !== null) return signIn;
  if (invitations.beta?.kind === 'landing') return invitations.beta.preview.hasAccount ? signIn : signUp;
  return invitations.invited || setup.startOnSignUp ? signUp : signIn;
}

function focusTarget(canvas: Canvas, state: AuthState, from: AuthState['kind'] | null): HTMLElement | null {
  if (state.kind === 'reset') return null;
  if (state.kind === 'sign-up' && from === 'check-inbox') return canvas.paper.querySelector<HTMLElement>('#auth-email');
  return canvas.paper.querySelector<HTMLElement>('h1');
}

export function createAuthFlow(host: ConsoleAuthHost, canvas: Canvas, setup: FlowSetup): AuthFlow {
  const kept: AuthValues = { name: '', email: '', password: '' };
  let current: AbortController | null = null;
  let detach: (() => void) | null = null;
  let previous: AuthState['kind'] | null = null;
  let entryNote = setup.note;

  const flow: AuthFlow = {
    canvas,
    show(state) {
      if (!host.isLive()) return;
      current?.abort();
      detach?.();
      const controller = new AbortController();
      const onHost = (): void => controller.abort();
      host.signal.addEventListener('abort', onHost, { once: true });
      current = controller;
      detach = () => host.signal.removeEventListener('abort', onHost);

      const from = previous;
      const onForm = state.kind === 'sign-in' || state.kind === 'sign-up';
      const notice = state.kind === 'sign-in' && state.notice !== null ? state.notice : onForm ? entryNote : null;
      if (notice !== null) canvas.setNote(notice.text, notice.tone);
      else if (from !== null) canvas.setNote(null);
      entryNote = null;
      canvas.paper.replaceChildren();
      canvas.foot.replaceChildren();
      canvas.setSwitchLink(null);
      previous = state.kind;

      const context: StateContext = { host, flow, canvas, signal: controller.signal, setup, from };
      try {
        if (isRecoveryState(state)) renderRecovery(flow, state, controller.signal);
        else if (isInboxState(state)) renderInbox(flow, state, controller.signal);
        else if (state.kind === 'sign-in') renderSignIn(context, state);
        else renderSignUp(context, state);
      } catch (error) {
        flow.fail(error);
        return;
      }
      focusTarget(canvas, state, from)?.focus();
    },
    setTitle(leaf) {
      document.title = `${leaf}${TITLE_SUFFIX}`;
    },
    values: () => ({ ...kept }),
    remember(values) {
      if (values.name !== undefined) kept.name = values.name;
      if (values.email !== undefined) kept.email = values.email;
      if (values.password !== undefined) kept.password = values.password;
    },
    signedIn() {
      host.restart();
    },
    isLive: () => host.isLive(),
    fail(error) {
      console.error(error);
      host.fail();
    }
  };
  return flow;
}
