import { el } from './dom';
import { button } from './ui';

export interface ApprovalBar {
  element: HTMLElement;
  deny: HTMLButtonElement;
  setReason(text: string): void;
}

export interface ApprovalBarOptions {
  email: string;
  allow: HTMLButtonElement;
  alert: HTMLElement;
  onDeny: () => void;
}

export function buildAllowButton(): HTMLButtonElement {
  return button({ label: 'Allow', variant: 'primary', hint: '⏎', id: 'cxn-allow' });
}

export function buildApprovalBar(options: ApprovalBarOptions): ApprovalBar {
  const reason = el('p', { class: 'cxn-bar-reason', id: 'cxn-reason' });
  reason.setAttribute('role', 'status');
  options.alert.classList.add('cxn-bar-alert');
  const account = el('p', { class: 'cxn-bar-account', id: 'cxn-account' }, [
    el('span', { text: 'allowing as ' }),
    el('strong', { class: 'cxn-bar-email', text: options.email })
  ]);
  const deny = button({ label: 'deny', variant: 'secondary', id: 'cxn-deny', onClick: options.onDeny });
  const element = el('div', { class: 'cxn-bar' }, [
    el('div', { class: 'cxn-bar-text' }, [reason, options.alert, account]),
    el('div', { class: 'cxn-bar-actions' }, [deny, options.allow])
  ]);
  return {
    element,
    deny,
    setReason(text) {
      reason.textContent = text;
    }
  };
}
