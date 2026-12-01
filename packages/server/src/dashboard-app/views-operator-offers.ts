import { AuthError } from './api';
import { operatorPost, withOperatorStepUp } from './console-operator-step-up';
import { el, flashCopied, formatDate, formatEuros } from './dom';
import { fetchOperatorOffers } from './offers';
import type { DiscountInvite, OperatorOffers } from './offers';

interface CreatedDiscountInvite {
  invite: DiscountInvite;
  claimUrl: string;
}

type ReferralDecision = 'approve' | 'deny';

function field(label: string, control: HTMLElement): HTMLLabelElement {
  return el('label', {}, [el('span', { text: label }), control]);
}

function showError(err: unknown, target: HTMLElement, onAuthError: () => void): void {
  if (err instanceof AuthError) onAuthError();
  else target.textContent = err instanceof Error ? err.message : 'Could not save this change.';
}

function discountLinks(offers: OperatorOffers, refresh: () => Promise<void>, onAuthError: () => void): HTMLElement {
  const section = el('section', { class: 'panel section-card' }, [el('h2', { text: 'Discount links' })]);
  if (!offers.discountInvites.length) section.append(el('p', { class: 'muted', text: 'No discount links yet. Create one for a member and share it personally.' }));
  for (const invite of offers.discountInvites) {
    const available = !invite.claimedAt && !invite.revokedAt && Date.parse(invite.expiresAt) > Date.now();
    const state = invite.claimedAt ? `Claimed ${formatDate(invite.claimedAt)}` : invite.revokedAt ? 'Revoked' : available ? `Available until ${formatDate(invite.expiresAt)}` : 'Expired';
    const row = el('div', { class: 'beta-directory-row' }, [el('div', {}, [el('b', { text: invite.email }), el('p', { class: 'muted', text: state })])]);
    if (available) {
      const revoke = el('button', { type: 'button', class: 'btn-small', text: 'Revoke discount link', 'aria-label': `Revoke discount link for ${invite.email}` });
      const status = el('span', { role: 'status', class: 'status-line' });
      revoke.addEventListener('click', async () => {
        if (revoke.disabled) return;
        revoke.disabled = true;
        try {
          await operatorPost(`/api/operator/offers/discount-invites/${encodeURIComponent(invite.id)}/revoke`, {});
          await refresh();
        } catch (err) {
          showError(err, status, onAuthError);
        } finally {
          revoke.disabled = false;
        }
      });
      row.append(revoke, status);
    }
    section.append(row);
  }
  return section;
}

function referralReview(offers: OperatorOffers, refresh: () => Promise<void>, onAuthError: () => void): HTMLElement {
  const section = el('section', { class: 'panel section-card' }, [
    el('h2', { text: 'Referral review' }),
    el('p', { class: 'muted', text: 'Review qualified beta referrals before awarding credit. A different email or domain alone does not establish a separate customer. Review reasons are visible to the referrer; leave out private customer details.' })
  ]);
  if (!offers.referrals.length) section.append(el('p', { class: 'muted', text: 'No referred accounts yet.' }));
  const stateLabels: Record<string, string> = { waiting: 'Waiting for activation', review: 'Under review', awarded: 'Credit awarded', denied: 'Not awarded' };
  for (const referral of offers.referrals) {
    const recipient = referral.recipientEmail ?? referral.recipientName ?? 'Deleted account';
    const row = el('div', { class: 'offer-review-row', 'data-referral-owner': referral.ownerId }, [
      el('div', { class: 'resource-head' }, [el('b', { text: recipient }), el('span', { class: 'chip', text: stateLabels[referral.state] })]),
      el('p', { class: 'muted', text: `Referred by ${referral.referrerName ?? 'Deleted account'} · joined ${formatDate(referral.acceptedAt)} · ${formatEuros(referral.rewardMicros)} reward` })
    ]);
    if (referral.decisionReason) row.append(el('p', { text: referral.decisionReason }));
    if (referral.state === 'review' && referral.program === 'beta') {
      if (referral.qualifiedSubmissionId && referral.qualifiedProjectId) row.append(el('p', { class: 'muted', text: 'Production widget report and successful analysis verified.' }));
      const reason = el('textarea', { rows: 2, maxLength: 500, required: true, 'aria-label': `Review reason for ${recipient}`, placeholder: 'Reason visible to the referrer' });
      const approve = el('button', { type: 'button', class: 'btn-small primary', text: `Approve ${formatEuros(referral.rewardMicros)} credit` });
      const decline = el('button', { type: 'button', class: 'btn-small', text: 'Decline reward' });
      const status = el('p', { role: 'status', class: 'status-line' });
      let lastPayload = '';
      let idempotencyKey = crypto.randomUUID();
      const decide = async (decision: ReferralDecision): Promise<void> => {
        if (approve.disabled) return;
        if (!reason.value.trim()) {
          status.textContent = 'Enter a review reason that can be shared with the referrer.';
          reason.focus();
          return;
        }
        if (!reason.reportValidity()) return;
        const payload = JSON.stringify({ decision, reason: reason.value.trim() });
        if (lastPayload && payload !== lastPayload) idempotencyKey = crypto.randomUUID();
        lastPayload = payload;
        approve.disabled = decline.disabled = true;
        status.textContent = 'Saving review…';
        try {
          await operatorPost(`/api/operator/offers/referrals/${encodeURIComponent(referral.ownerId)}/review`, { decision, reason: reason.value.trim(), idempotencyKey });
          await refresh();
        } catch (err) {
          showError(err, status, onAuthError);
        } finally {
          approve.disabled = decline.disabled = false;
        }
      };
      approve.addEventListener('click', () => {
        void decide('approve');
      });
      decline.addEventListener('click', () => {
        void decide('deny');
      });
      row.append(field('Review reason', reason), el('div', { class: 'form-row' }, [approve, decline]), status);
    }
    section.append(row);
  }
  return section;
}

function offerActivity(offers: OperatorOffers): HTMLElement {
  const metrics: Array<[label: string, value: string]> = [
    ['Places claimed', String(offers.metrics.claimedPlaces)],
    ['Waiting for activation', String(offers.metrics.pending)],
    ['Under review', String(offers.metrics.underReview)],
    ['Rewards awarded', String(offers.metrics.awarded)],
    ['Promotional credit granted', formatEuros(offers.metrics.creditGrantedMicros)],
    ['Provider cost consumed', formatEuros(offers.metrics.providerCostMicros)]
  ];
  return el('section', { class: 'panel section-card offer-metrics' }, [
    el('h2', { text: 'Offer activity' }),
    el('p', {
      class: 'muted',
      text: `${offers.program.placesRemaining} places remaining · ${offers.program.admitted} of ${offers.program.admissionCap} total beta places claimed · up to ${offers.program.rewardsPerMonth} rewarded referrals per referrer each UTC month`
    }),
    el('dl', {}, metrics.flatMap(([label, value]) => [el('div', {}, [el('dt', { text: label }), el('dd', { text: value })])]))
  ]);
}

export async function mountOperatorOffers(container: HTMLElement, isCurrent: () => boolean, onAuthError: () => void): Promise<void> {
  container.replaceChildren(el('p', { class: 'muted', text: 'Loading discount links and referrals…' }));
  let offers: OperatorOffers;
  try {
    offers = await withOperatorStepUp(() => fetchOperatorOffers());
  } catch (err) {
    if (!isCurrent()) return;
    const message = el('p', { role: 'alert', class: 'error' });
    showError(err, message, onAuthError);
    container.replaceChildren(message, el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Retry offers',
      onclick: () => {
        void mountOperatorOffers(container, isCurrent, onAuthError);
      }
    }));
    return;
  }
  if (!isCurrent()) return;
  let createdInviteId: string | null = null;
  const result = el('div', { class: 'beta-invite-result', role: 'status' });
  const listings = el('div', { class: 'offers-listings' });
  const renderListings = (): void => listings.replaceChildren(offerActivity(offers), discountLinks(offers, refresh, onAuthError), referralReview(offers, refresh, onAuthError));
  const refresh = async (): Promise<void> => {
    const latest = await withOperatorStepUp(() => fetchOperatorOffers());
    if (!isCurrent()) return;
    offers = latest;
    renderListings();
    const created = offers.discountInvites.find((invite) => invite.id === createdInviteId);
    if (created && (created.revokedAt || created.claimedAt || Date.parse(created.expiresAt) <= Date.now())) {
      const outcome = created.revokedAt ? 'revoked' : created.claimedAt ? 'claimed' : 'expired';
      result.replaceChildren(el('p', { text: `The discount link for ${created.email} has been ${outcome}.` }));
      createdInviteId = null;
    }
  };
  const email = el('input', { type: 'email', required: true, maxLength: 254, autocomplete: 'off', placeholder: 'member@example.com', 'aria-label': 'Discount recipient email' });
  const expiresInDays = el('input', { type: 'number', min: '1', max: '30', step: '1', required: true, value: '7', 'aria-label': 'Discount link expiry in days' });
  const create = el('button', { type: 'submit', class: 'btn-small primary', text: 'Create discount link' });
  const inviteForm = el('form', { class: 'offer-form discount-invite-form' }, [field('Recipient email', email), field('Link expires in days', expiresInDays), create]);
  inviteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (create.disabled || !inviteForm.reportValidity()) return;
    createdInviteId = null;
    create.disabled = true;
    result.replaceChildren(el('p', { text: 'Creating secure link…' }));
    try {
      const created = await operatorPost<CreatedDiscountInvite>('/api/operator/offers/discount-invites', { email: email.value.trim(), expiresInDays: Number(expiresInDays.value) });
      if (!isCurrent()) return;
      createdInviteId = created.invite.id;
      const link = el('input', { type: 'text', readOnly: true, value: created.claimUrl, 'aria-label': 'Secure discount link' });
      const copy = el('button', { type: 'button', class: 'btn-small', text: 'Copy discount link' });
      const copyStatus = el('span', { role: 'status' });
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(created.claimUrl);
          flashCopied(copyStatus);
        } catch {
          link.select();
          copyStatus.textContent = 'Select and copy the link above.';
        }
      });
      result.replaceChildren(
        el('p', { text: `Ready for ${created.invite.email}. Expires ${formatDate(created.invite.expiresAt)}. Copy it now; this secure link is only shown once. No email was sent.` }),
        link,
        el('div', { class: 'form-row' }, [copy, copyStatus])
      );
      email.value = '';
      try {
        await refresh();
      } catch {
        result.append(el('p', { text: 'Link created. Copy it before refreshing this page to update the list.' }));
      }
    } catch (err) {
      showError(err, result, onAuthError);
    } finally {
      create.disabled = false;
    }
  });
  const admissionCap = el('input', { type: 'number', min: '0', max: '10000', step: '1', required: true, value: String(offers.program.admissionCap), 'aria-label': 'Total beta places' });
  const capReason = el('input', { type: 'text', maxLength: 500, required: true, placeholder: 'Reason for the limit', 'aria-label': 'Reason for place limit' });
  const saveCap = el('button', { type: 'submit', class: 'btn-small', text: 'Save place limit' });
  const capStatus = el('p', { role: 'status', class: 'status-line' });
  const capForm = el('form', { class: 'offer-form offer-cap-form' }, [field('Total beta places', admissionCap), field('Reason', capReason), saveCap]);
  let lastCapPayload = '';
  let capIdempotencyKey = crypto.randomUUID();
  capForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saveCap.disabled) return;
    if (!capReason.value.trim()) {
      capStatus.textContent = 'Enter a reason for changing the place limit.';
      capReason.focus();
      return;
    }
    if (!capForm.reportValidity()) return;
    const settings = { admissionCap: Number(admissionCap.value), reason: capReason.value.trim() };
    const payload = JSON.stringify(settings);
    if (lastCapPayload && payload !== lastCapPayload) capIdempotencyKey = crypto.randomUUID();
    lastCapPayload = payload;
    saveCap.disabled = true;
    capStatus.textContent = 'Saving limit…';
    try {
      await operatorPost('/api/operator/offers/settings', { ...settings, idempotencyKey: capIdempotencyKey });
      await refresh();
      capStatus.textContent = 'Place limit saved';
      capIdempotencyKey = crypto.randomUUID();
      lastCapPayload = '';
    } catch (err) {
      showError(err, capStatus, onAuthError);
    } finally {
      saveCap.disabled = false;
    }
  });
  container.replaceChildren(
    el('section', { class: 'panel section-card' }, [
      el('h2', { text: 'Invite with a community discount' }),
      el('p', { class: 'offer-highlight', text: '30% off the first year of your first Pro subscription.' }),
      el('p', { class: 'muted', text: 'Create a single-use link tied to a verified recipient email. Eligible new beta members also receive Pro until the end of the month in which 60 days pass and one €10 AI grant. Existing beta members save the discount without another grant or an access reset. No email is sent; share the link personally.' }),
      inviteForm,
      result
    ]),
    el('section', { class: 'panel section-card' }, [
      el('h2', { text: 'Beta place limit' }),
      el('p', { class: 'muted', text: 'The total cap covers new discount and referral admissions. Existing beta accounts and public Free signup are unaffected. Setting zero pauses new admissions.' }),
      capForm,
      capStatus
    ]),
    listings
  );
  renderListings();
}
