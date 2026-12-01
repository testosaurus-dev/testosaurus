import { fetchUsage } from './api';
import { el, formatEuros } from './dom';
import { keepAcceptingText, pausedOverageIds } from './overage-pause';
import { switchView } from './state';
import type { UsageDocument, UsageResourceRow } from './api';

export const BALANCE_WARN_MICROS = 2_000_000;
const BETA_GRANT_WARN_MICROS = 1_000_000;

export function drawsFromPrepaid(row: UsageResourceRow): boolean {
  return row.policy === 'overage' && row.overageAvailable && row.overageAllowed;
}

function overageEnabled(doc: UsageDocument): boolean {
  return (doc.resources ?? []).some(drawsFromPrepaid);
}

function buildBetaGrantStrip(grantMicros: number): HTMLElement | null {
  if (grantMicros >= BETA_GRANT_WARN_MICROS) return null;
  const empty = grantMicros <= 0;
  const strip = el('div', { class: empty ? 'balance-strip empty' : 'balance-strip', role: empty ? 'alert' : 'status' });
  strip.append(
    el('span', { class: 'balance-strip-icon', 'aria-hidden': 'true', text: empty ? '⛔' : '⚠' }),
    el('span', {
      class: 'balance-strip-text',
      text: empty
        ? 'Your beta AI grant is used up — analysis beyond the monthly allowance is paused until an operator adds credit.'
        : `Your beta AI grant is low: ${formatEuros(grantMicros)} left.`
    })
  );
  strip.append(el('button', { class: 'btn-small', text: 'View details', onclick: () => switchView('usage') }));
  return strip;
}

function buildPausedStrip(paused: string[]): HTMLElement {
  const strip = el('div', { class: 'balance-strip empty', role: 'alert' });
  strip.append(
    el('span', { class: 'balance-strip-icon', 'aria-hidden': 'true', text: '⛔' }),
    el('span', {
      class: 'balance-strip-text',
      text: `Extra usage is paused: your credit does not cover this month's extra usage so far. Top up to ${keepAcceptingText(paused)}.`
    })
  );
  const topUp = el('button', { class: 'btn-small', text: 'Top up' });
  topUp.addEventListener('click', () => switchView('usage'));
  strip.append(topUp);
  return strip;
}

export function buildBalanceStrip(doc: UsageDocument): HTMLElement | null {
  if (doc.access?.kind === 'beta') return buildBetaGrantStrip(doc.access.sponsoredBalanceMicros);
  if (doc.purchasesAllowed === false || doc.access?.kind === 'internal') return null;
  if (typeof doc.balanceMicros !== 'number') return null;
  if (!overageEnabled(doc)) return null;
  const paused = doc.balanceMicros > 0 ? pausedOverageIds((doc.resources ?? []).filter(drawsFromPrepaid)) : [];
  if (paused.length > 0) return buildPausedStrip(paused);
  if (doc.balanceMicros > BALANCE_WARN_MICROS) return null;
  const empty = doc.balanceMicros <= 0;
  const strip = el('div', { class: empty ? 'balance-strip empty' : 'balance-strip', role: empty ? 'alert' : 'status' });
  strip.append(
    el('span', { class: 'balance-strip-icon', 'aria-hidden': 'true', text: empty ? '⛔' : '⚠' }),
    el('span', {
      class: 'balance-strip-text',
      text: empty
        ? 'Prepaid balance is empty — reports over your allowance will be refused.'
        : `Prepaid balance is low: ${formatEuros(doc.balanceMicros)} left.`
    })
  );
  const topUp = el('button', { class: 'btn-small', text: 'Top up' });
  topUp.addEventListener('click', () => switchView('usage'));
  strip.append(topUp);
  return strip;
}

export async function mountBalanceStrip(container: HTMLElement): Promise<void> {
  let doc: UsageDocument;
  try {
    doc = await fetchUsage();
  } catch {
    return;
  }
  const strip = buildBalanceStrip(doc);
  if (!strip) return;
  container.replaceChildren(strip);
  container.hidden = false;
}
