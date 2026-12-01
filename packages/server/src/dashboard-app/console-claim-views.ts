import { authHeading } from './console-canvas';
import type { GuardedForm } from './console-form';
import { betaEndDate, betaEndDay } from './console-beta-lines';
import type { BetaOfferLines } from './console-beta-lines';
import { shortDate } from './console-issue-model';
import { buttonLink, button } from './ui';
import { el } from './dom';

export type ReadyTarget = 'setup' | 'connect' | 'inbox';

const READY_LABELS: Readonly<Record<ReadyTarget, string>> = {
  setup: 'Set up your first app',
  connect: 'Connect Claude Code',
  inbox: 'Open your inbox'
};

export const READY_HREFS: Readonly<Record<ReadyTarget, string>> = {
  setup: '/dashboard/?view=setup',
  connect: '/dashboard/?view=settings&section=agent',
  inbox: '/dashboard/?view=inbox'
};

const PRICING_HREF = '/docs/pricing#beta-invitation';
const READY_BODY = 'No card, no automatic charge. Thanks for building with us.';
const MISSING_ADDRESS = 'the invited address';

export interface ClaimViewOptions {
  lines: BetaOfferLines | null;
  form: GuardedForm;
  notNow: () => void;
}

export function claimView(options: ClaimViewOptions): HTMLElement[] {
  const nodes: HTMLElement[] = [authHeading('claim beta access')];
  if (options.lines) {
    nodes.push(
      el('section', { class: 'cxb-offer' }, [
        el('h2', { class: 'cxb-subhead', text: 'What you get in the beta' }),
        el('p', { class: 'cxb-promise', text: options.lines.promise }),
        el(
          'ul',
          { class: 'cxb-checks' },
          options.lines.checks.map((line) => el('li', { class: 'cxb-check' }, [el('span', { class: 'cxb-tick', 'aria-hidden': 'true', text: '✓' }), el('span', { text: line })]))
        )
      ])
    );
  }
  options.form.root.classList.add('cxb-form');
  nodes.push(
    options.form.root,
    el('div', { class: 'cxb-aside' }, [button({ label: 'not now', variant: 'link', onClick: options.notNow })])
  );
  return nodes;
}

export interface NoticeViewOptions {
  heading: string;
  text: string;
  tone: 'status' | 'alert';
  primary: HTMLButtonElement;
}

export function noticeView(options: NoticeViewOptions): HTMLElement[] {
  const text = el('p', { class: 'cxb-text', text: options.text });
  text.setAttribute('role', options.tone === 'alert' ? 'alert' : 'status');
  options.primary.classList.add('cxb-primary');
  return [authHeading(options.heading), text, el('div', { class: 'cxb-actions' }, [options.primary])];
}

export function wrongAccountText(maskedEmail: string | null): string {
  return `This invitation is for ${maskedEmail ?? MISSING_ADDRESS}. Sign in with that address to claim it.`;
}

export function expiredText(expiresAt: string | null): string {
  const when = expiresAt ? ` on ${shortDate(expiresAt)}` : '';
  return `This invitation expired${when}. Ask the person who invited you for a new link.`;
}

export const USED_TEXT = 'This invitation was already used or withdrawn. Ask the person who invited you for a new link.';
export const LOOKUP_FAILED_TEXT = "Couldn't load the invitation. Your invitation is saved; retry to continue.";

function readyHeadline(endsAt: string | null): string {
  return endsAt ? `You're in. Pro until ${betaEndDate(endsAt)}.` : "You're in.";
}

function afterBetaLabel(endsAt: string | null): string {
  return `What happens after ${endsAt ? betaEndDay(endsAt) : 'the beta'} ↗`;
}

export interface ReadyViewOptions {
  endsAt: string | null;
  primary: HTMLButtonElement;
}

export function readyView(options: ReadyViewOptions): HTMLElement[] {
  const headline = el('h1', { class: 'cxb-headline', text: readyHeadline(options.endsAt) });
  headline.setAttribute('tabindex', '-1');
  options.primary.classList.add('cxb-primary');
  const more = buttonLink({ label: afterBetaLabel(options.endsAt), href: PRICING_HREF, variant: 'link', external: true });
  more.classList.add('cxb-more');
  return [
    el('p', { class: 'cxb-eyebrow', text: 'beta' }),
    headline,
    el('p', { class: 'cxb-body', text: READY_BODY }),
    el('div', { class: 'cxb-actions' }, [options.primary, more])
  ];
}

export function readyPrimary(target: ReadyTarget, variant: 'primary' | 'ink-primary', onClick: () => void): HTMLButtonElement {
  return button({ label: READY_LABELS[target], variant, size: 'large', hint: '⏎', onClick });
}
