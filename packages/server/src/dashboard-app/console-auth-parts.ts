import type { BetaOfferLines } from './console-beta-lines';
import { authHeading } from './console-canvas';
import { el } from './dom';

const BETA_HEADING = "you're invited to the beta";
const BETA_EYEBROW = 'beta invitation';

export function switchLink(label: string, href: string, onActivate: () => void): HTMLAnchorElement {
  const link = el('a', { class: 'cxl-switch-link', text: label });
  link.setAttribute('href', href);
  link.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onActivate();
  });
  return link;
}

export function promiseLine(text: string): HTMLElement {
  return el('p', { class: 'cxl-promise', text });
}

export function invitedLine(maskedEmail: string): HTMLElement {
  return el('p', { class: 'cxl-for', text: `This invitation is for ${maskedEmail}.` });
}

export function betaIntro(lines: BetaOfferLines | null): HTMLElement[] {
  const nodes: HTMLElement[] = [authHeading(BETA_HEADING, BETA_EYEBROW)];
  if (lines === null) return nodes;
  nodes.push(promiseLine(lines.promise));
  const list = el('ul', { class: 'cxl-checks' });
  for (const text of lines.checks) {
    list.append(el('li', {}, [el('span', { class: 'cxl-check-glyph', 'aria-hidden': 'true', text: '✓' }), el('span', { text })]));
  }
  nodes.push(list);
  return nodes;
}

export function capitalized(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}
