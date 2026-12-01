import { signIn } from './auth-api';
import { verificationCallbackUrl } from './access-api';
import { betaNotice, offerBlock, workspaceAside } from './console-auth-offers';
import { isUnverified, signInEmailIssue, signInFailureText, signInPasswordIssue, UNVERIFIED } from './console-auth-fields';
import { betaIntro, capitalized, invitedLine, switchLink } from './console-auth-parts';
import type { StateContext } from './console-auth-context';
import type { AuthFlow, AuthState } from './console-auth-flow';
import { authHeading } from './console-canvas';
import { guardedForm } from './console-form';
import type { GuardedForm } from './console-form';
import { agentName } from './connect-state';
import { el } from './dom';
import { clearReferralCode } from './offers';
import { button, field } from './ui';

type SignInState = Extract<AuthState, { kind: 'sign-in' }>;

function offerNewLink(form: GuardedForm, flow: AuthFlow, address: string): void {
  form.setAlert(UNVERIFIED);
  const link = button({
    label: 'send a new link',
    variant: 'link',
    id: 'auth-send-link',
    onClick: () => flow.show({ kind: 'check-inbox', email: address, send: true })
  });
  link.classList.add('cxl-send-link');
  form.alert.after(link);
  form.root.addEventListener('submit', () => link.remove(), { once: true });
}

function waitForEnd(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
}

export function renderSignIn(ctx: StateContext, state: SignInState): void {
  const { flow, canvas, host, setup, signal } = ctx;
  const { invitations } = setup;
  const connect = invitations.connect;
  const landing = connect === null && invitations.beta?.kind === 'landing' ? invitations.beta : null;
  flow.setTitle(connect ? 'Sign in to approve' : 'Sign in');

  const email = field({
    id: 'auth-email',
    name: 'email',
    label: 'email',
    type: 'email',
    autocomplete: 'email',
    placeholder: 'you@example.com',
    size: 'auth',
    value: state.email || (invitations.workspace?.kind === 'preview' ? invitations.workspace.email : ''),
    validate: signInEmailIssue
  });
  const password = field({
    id: 'auth-password',
    name: 'password',
    label: 'password',
    type: 'password',
    autocomplete: 'current-password',
    size: 'auth',
    validate: signInPasswordIssue
  });
  const submit = button({ label: 'Sign in', hint: '⏎', variant: 'primary', size: 'large', type: 'submit', id: 'auth-submit' });

  const form: GuardedForm = guardedForm({
    id: 'auth-sign-in',
    ariaLabel: 'Sign in',
    fields: [email, password],
    submit,
    successText: null,
    onAuthError: () => host.restart(),
    failureText: signInFailureText,
    onSubmit: async (values) => {
      const address = values.email.trim();
      try {
        await signIn(address, values.password, verificationCallbackUrl());
      } catch (error) {
        if (!isUnverified(error)) throw error;
        if (!signal.aborted) offerNewLink(form, flow, address);
        return;
      }
      clearReferralCode();
      if (!flow.isLive()) return;
      flow.signedIn();
      await waitForEnd(signal);
    }
  });
  form.root.classList.add('cxl-form');
  if (landing?.preview.maskedEmail) {
    email.root.after(invitedLine(landing.preview.maskedEmail));
  }

  email.input.addEventListener('input', () => flow.remember({ email: email.input.value }));
  const forgot = button({
    label: 'forgot password?',
    variant: 'link',
    id: 'auth-forgot',
    onClick: () => {
      const typed = email.input.value.trim();
      flow.remember({ email: typed });
      flow.show({ kind: 'forgot', email: typed, notice: null });
    }
  });
  password.root.querySelector('.ui-field-row')?.append(forgot);

  const intro: HTMLElement[] = connect
    ? [
      authHeading('sign in to approve', null),
      el('p', { class: 'cxl-promise', text: `${capitalized(agentName(connect.agent))} is waiting to connect. Sign in to the account it should use.` })
    ]
    : landing
      ? betaIntro(landing.lines)
      : [authHeading('sign in', 'welcome back')];
  const extras = [workspaceAside(invitations.workspace), betaNotice(invitations.beta), offerBlock(invitations, 'sign-in')].filter((node): node is HTMLElement => node !== null);
  canvas.paper.append(...intro, ...extras, form.root);

  const toSignUp = (): void => {
    const typed = email.input.value.trim();
    flow.remember({ email: typed });
    flow.show({ kind: 'sign-up', email: typed });
  };
  canvas.setSwitchLink(switchLink(landing ? 'new here? join the beta →' : 'new here? start free →', '/dashboard/?auth=signup', toSignUp));
}
