import type { AccountAccess } from './api';
import { betaEndDate } from './console-beta-lines';
import { authHeading } from './console-canvas';
import type { GuardedForm } from './console-form';
import { shortDate } from './console-issue-model';
import { discountTerms } from './offers';
import { button } from './ui';
import { el } from './dom';

export const INTERNAL_TEXT = "Internal accounts already have company-funded access and can't claim this offer.";

function terms(): HTMLElement {
  return el('section', { class: 'cxb-offer cxb-terms' }, [discountTerms()]);
}

export interface DiscountClaimViewOptions {
  expiresAt: string;
  form: GuardedForm;
  notNow: () => void;
}

export function discountClaimView(options: DiscountClaimViewOptions): HTMLElement[] {
  options.form.root.classList.add('cxb-form');
  return [
    authHeading('claim your discount'),
    terms(),
    el('p', { class: 'cxb-text cxb-expiry', text: `This invitation expires on ${shortDate(options.expiresAt)}. It works only for the address it was sent to.` }),
    options.form.root,
    el('div', { class: 'cxb-aside' }, [button({ label: 'not now', variant: 'link', onClick: options.notNow })])
  ];
}

export interface DiscountSavedViewOptions {
  access: AccountAccess | null;
  primary: HTMLButtonElement;
}

export function discountSavedView(options: DiscountSavedViewOptions): HTMLElement[] {
  const nodes: HTMLElement[] = [authHeading('discount saved'), terms()];
  const access = options.access;
  if (access && access.kind === 'beta' && access.active && access.expiresAt) {
    nodes.push(el('p', { class: 'cxb-text', text: `Beta: Pro until ${betaEndDate(access.expiresAt)}.` }));
  }
  options.primary.classList.add('cxb-primary');
  nodes.push(el('div', { class: 'cxb-actions' }, [options.primary]));
  return nodes;
}
