import type { PromotionalCredit } from './offers';
import { el, formatDate, formatEuros } from './dom';

export function buildPromotionalCredit(credit: PromotionalCredit): HTMLElement {
  const card = el('section', { class: 'panel section-card offer-credit', 'aria-label': 'Promotional AI credit' }, [
    el('div', { class: 'resource-head' }, [el('h2', { text: 'Promotional AI credit' }), el('span', { class: 'chip', text: 'Earned credit' })]),
    el('div', { class: 'stat-big', text: formatEuros(credit.availableMicros) }),
    el('p', { class: 'muted', text: `Available for AI analysis and coding where your plan permits. Credit does not pay for subscriptions, change quotas or convert to cash.${credit.nextExpiresAt ? ` Next expiry: ${formatDate(credit.nextExpiresAt)}.` : ''}` }),
    el('p', { class: 'muted', text: `${formatEuros(credit.reservedMicros)} reserved for active coding runs · ${formatEuros(credit.spentMicros)} used · ${formatEuros(credit.grantedMicros)} awarded` })
  ]);
  if (!credit.grants.length) {
    card.append(el('p', { class: 'muted', text: 'Earned referral credits will appear here with their expiry dates.' }));
    return card;
  }
  const history = el('details', { class: 'offer-credit-history' }, [el('summary', { text: 'Award history' })]);
  for (const grant of credit.grants) {
    const expired = Date.parse(grant.expiresAt) <= Date.now();
    const state = grant.revokedAt ? 'Revoked' : expired ? 'Expired' : grant.balanceMicros > 0 ? 'Available' : grant.reservedMicros > 0 ? 'Reserved' : 'Used';
    history.append(el('div', { class: 'offer-credit-row', 'data-grant-id': grant.id }, [
      el('div', { class: 'resource-head' }, [el('b', { text: `${formatEuros(grant.amountMicros)} · ${grant.reason}` }), el('span', { class: 'chip', text: state })]),
      el('p', { class: 'muted', text: `Awarded ${formatDate(grant.createdAt)} · expires ${formatDate(grant.expiresAt)}` }),
      el('p', { class: 'muted', text: `${formatEuros(grant.revokedAt || expired ? 0 : grant.balanceMicros)} available · ${formatEuros(grant.reservedMicros)} reserved · ${formatEuros(grant.spentMicros)} used` })
    ]));
  }
  card.append(history);
  return card;
}
