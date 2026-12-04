import { setBetaInviteToken, verificationCallbackUrl } from './access-api';
import { signUp } from './auth-api';
import { ACCESS_CODE_FROM_LINK, ACCESS_CODE_HINT, newPasswordIssue, nameIssue, PASSWORD_HINT, signUpEmailIssue, signUpFailureText, signUpFieldErrors } from './console-auth-fields';
import { betaNotice, offerBlock, referralSignup, workspaceAside } from './console-auth-offers';
import { betaIntro, invitedLine, promiseLine, switchLink } from './console-auth-parts';
import { freeFacts, freePromise, proPromise } from './console-auth-plan';
import type { StateContext } from './console-auth-context';
import type { AuthState } from './console-auth-flow';
import { authHeading, factStrip } from './console-canvas';
import { guardedForm } from './console-form';
import type { GuardedForm } from './console-form';
import { el } from './dom';
import { clearReferralCode } from './offers';
import { setInviteToken } from './state';
import { button, field } from './ui';

type SignUpState = Extract<AuthState, { kind: 'sign-up' }>;

const REFERRAL_PROMISE = 'Create your account and accept the referral terms below.';
const WORKSPACE_INVITE_CODE = /^[a-f0-9]{32}$/;
const BETA_INVITE_CODE = /^[a-f0-9]{64}$/;

function legalLine(): HTMLElement {
  const link = (href: string, text: string): HTMLElement => el('a', { href, target: '_blank', rel: 'noopener', text });
  return el('p', { class: 'cxl-legal' }, [
    el('span', { text: 'By creating an account you agree to the ' }),
    link('/docs/terms', 'Terms'),
    el('span', { text: ' and the ' }),
    link('/docs/privacy-policy', 'Privacy Policy'),
    el('span', { text: '.' })
  ]);
}

function routeAccessCode(raw: string): string | undefined {
  const code = raw.trim();
  const lowered = code.toLowerCase();
  if (WORKSPACE_INVITE_CODE.test(lowered)) setInviteToken(lowered);
  else if (BETA_INVITE_CODE.test(lowered)) setBetaInviteToken(lowered);
  else if (code !== '') return code;
  return undefined;
}

export function renderSignUp(ctx: StateContext, state: SignUpState): void {
  const { flow, canvas, host, setup } = ctx;
  const { invitations } = setup;
  const landing = invitations.beta?.kind === 'landing' ? invitations.beta : null;
  const kept = flow.values();
  const restoring = ctx.from === 'check-inbox';
  const joining = !landing && invitations.workspace?.kind === 'preview';
  const referred = !landing && !joining && invitations.referral?.preview?.available === true;
  const joinLabel = 'Join the workspace';
  flow.setTitle(landing ? "You're invited to the beta" : joining ? joinLabel : 'Start free');

  const name = field({
    id: 'auth-name',
    name: 'name',
    label: 'name',
    autocomplete: 'name',
    size: 'auth',
    value: kept.name,
    validate: nameIssue
  });
  const email = field({
    id: 'auth-email',
    name: 'email',
    label: 'email',
    type: 'email',
    autocomplete: 'email',
    placeholder: 'you@example.com',
    size: 'auth',
    value: state.email || (invitations.workspace?.kind === 'preview' ? invitations.workspace.email : ''),
    validate: signUpEmailIssue
  });
  const password = field({
    id: 'auth-password',
    name: 'password',
    label: 'password',
    type: 'password',
    autocomplete: 'new-password',
    hint: PASSWORD_HINT,
    size: 'auth',
    value: restoring ? kept.password : '',
    validate: newPasswordIssue
  });
  const fields = [name, email, password];
  if (setup.accessCode !== null) {
    const code = field({ id: 'auth-invite', name: 'invite', label: 'access code', autocomplete: 'off', hint: setup.accessCode === '' ? ACCESS_CODE_HINT : ACCESS_CODE_FROM_LINK, size: 'auth', value: setup.accessCode });
    code.root.classList.add('cxl-field-long');
    fields.push(code);
  }
  const submit = button({ label: landing ? 'Join the beta' : joining ? joinLabel : 'Start free', hint: '⏎', variant: 'primary', size: 'large', type: 'submit', id: 'auth-submit' });

  const form: GuardedForm = guardedForm({
    id: 'auth-sign-up',
    ariaLabel: landing ? 'Join the beta' : joining ? joinLabel : 'Start free',
    fields,
    submit,
    successText: null,
    onAuthError: () => host.restart(),
    failureText: signUpFailureText,
    fieldErrors: signUpFieldErrors,
    onSubmit: async (values) => {
      const person = values.name.trim();
      const address = values.email.trim();
      const referral = referralSignup(invitations, canvas.paper);
      const inviteCode = routeAccessCode(values.invite ?? '');
      await signUp(address, values.password, person, inviteCode, referral, verificationCallbackUrl());
      clearReferralCode();
      flow.remember({ name: person, email: address, password: values.password });
      if (flow.isLive()) flow.show({ kind: 'check-inbox', email: address, send: false });
    }
  });
  form.root.classList.add('cxl-form');

  name.input.addEventListener('input', () => flow.remember({ name: name.input.value }));
  email.input.addEventListener('input', () => flow.remember({ email: email.input.value }));

  if (landing?.preview.maskedEmail) {
    email.root.after(invitedLine(landing.preview.maskedEmail));
  }

  const freeIntro = (): HTMLElement[] => [authHeading('start free', 'free plan'), promiseLine(freePromise()), promiseLine(proPromise())];
  const intro: HTMLElement[] = landing
    ? betaIntro(landing.lines)
    : joining
      ? [authHeading('join the workspace', 'workspace invitation')]
      : referred
        ? [authHeading('start free', 'referral'), promiseLine(REFERRAL_PROMISE)]
        : freeIntro();
  const backToFree = (): void => {
    if (!referred) return;
    for (const node of intro.slice(1)) node.remove();
    intro[0].replaceWith(...freeIntro());
    canvas.foot.append(factStrip(freeFacts()));
  };
  const focusStart = (): void => {
    (canvas.paper.querySelector('#auth-name') as HTMLElement | null)?.focus();
  };
  const extras = [workspaceAside(invitations.workspace), betaNotice(invitations.beta), offerBlock(invitations, 'sign-up', () => {
    backToFree();
    focusStart();
  })].filter((node): node is HTMLElement => node !== null);
  canvas.paper.append(...intro, ...extras, form.root, legalLine());
  if (!landing && !joining && !referred) canvas.foot.append(factStrip(freeFacts()));

  const toSignIn = (): void => {
    const typed = email.input.value.trim();
    flow.remember({ email: typed });
    flow.show({ kind: 'sign-in', email: typed, notice: null });
  };
  canvas.setSwitchLink(switchLink(landing ? 'already have an account? sign in to claim →' : 'already have an account? sign in →', '/dashboard/', toSignIn));
}
