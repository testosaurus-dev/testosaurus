import { AuthError } from './api';
import { fetchAccountAccess, postJson } from './access-api';
import { discountTerms, fetchOffers, referralTerms } from './offers';
import type { OwnerOffers } from './offers';
import { buildPromotionalCredit } from './views-offers';
import { el, flashCopied, formatDate, formatEuros } from './dom';

interface CreatedReferralLink {
  code: string;
  displayName: string;
  url: string;
}

function referralStateLabel(state: string): string {
  return state === 'review' ? 'Under review' : state === 'awarded' ? 'Credit awarded' : state === 'denied' ? 'Not approved' : 'Waiting for activation';
}

function buildReferralLink(url: string): HTMLElement {
  const input = el('input', { type: 'text', readOnly: true, value: url, 'aria-label': 'Your referral link' });
  const status = el('span', { role: 'status' });
  const copy = el('button', { type: 'button', class: 'btn-small', text: 'Copy referral link' });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      flashCopied(status);
    } catch {
      input.select();
      status.textContent = 'Select and copy the link above.';
    }
  });
  return el('div', { class: 'beta-invite-result' }, [input, el('div', { class: 'form-row' }, [copy, status])]);
}

function buildReferralClaim(offers: OwnerOffers, reload: () => void, onAuthError: () => void): HTMLElement {
  const referral = offers.referral!;
  const status = el('p', { role: 'status' });
  const card = el('section', { class: 'panel section-card' }, [el('h2', { text: referral.claimedAt ? 'Your referral progress' : 'Claim your referral offer' })]);
  if (referral.claimedAt) {
    card.append(el('p', { class: 'chip', text: referralStateLabel(referral.state) }));
    if (referral.state === 'waiting') {
      card.append(el('p', {
        text: referral.program === 'beta'
          ? 'Create your app, install its production widget on a public domain, and get a real report successfully analyzed. Demo, local and manually created reports do not qualify.'
          : 'Your first paid Pro invoice can qualify after the payment review period.'
      }));
    }
    if (referral.decisionReason) card.append(el('p', { text: referral.decisionReason }));
  } else {
    card.append(el('p', {
      text: referral.program === 'beta'
        ? 'Your new account can claim Pro until the end of the month in which 60 days pass and a one-time €10 AI grant, while places remain.'
        : 'Claim to confirm the paid referral offer you accepted.'
    }));
    const claim = el('button', { type: 'button', class: 'btn-small primary', text: 'Claim referral offer', disabled: offers.personalAccess.internal });
    claim.addEventListener('click', async () => {
      if (claim.disabled) return;
      claim.disabled = true;
      try {
        await postJson('/api/referrals/claim', {});
        reload();
      } catch (err) {
        if (err instanceof AuthError) onAuthError();
        else status.textContent = err instanceof Error ? err.message : 'Could not claim this offer.';
        claim.disabled = false;
      }
    });
    card.append(claim, status);
  }
  card.append(el('p', { class: 'muted', text: `Accepted terms: ${referral.termsVersion}. This acquisition cannot earn both beta and paid referral rewards.` }));
  return card;
}

export async function mountReferrals(content: HTMLElement, isCurrent: () => boolean, onAuthError: () => void): Promise<void> {
  content.classList.add('offers-personal');
  content.replaceChildren(el('h1', { text: 'Invite friends' }), el('p', { class: 'muted', text: 'Loading your offers…' }));
  const reload = (): void => void mountReferrals(content, isCurrent, onAuthError);
  try {
    const [offers, access] = await Promise.all([fetchOffers(), fetchAccountAccess()]);
    if (!isCurrent()) return;
    if (!access.referralsEnabled) {
      content.replaceChildren(
        el('h1', { text: 'Invite friends' }),
        el('section', { class: 'panel section-card' }, [
          el('h2', { text: 'Referrals are paused' }),
          el('p', { text: 'Referral links cannot be created or claimed at the moment. Nothing is needed from you; this page returns when referrals reopen.' })
        ])
      );
      if (offers.community) content.append(el('section', { class: 'panel section-card' }, [el('h2', { text: 'Your saved community discount' }), discountTerms()]));
      return;
    }
    content.replaceChildren(el('h1', { text: 'Invite friends' }), el('p', { class: 'muted', text: 'These offers and rewards belong to your personal account, regardless of the workspace selected.' }));
    if (offers.referral) content.append(buildReferralClaim(offers, reload, onAuthError));
    if (offers.community) content.append(el('section', { class: 'panel section-card' }, [el('h2', { text: 'Your saved community discount' }), discountTerms()]));
    if (!offers.sharing.eligible) {
      content.append(el('section', { class: 'panel section-card' }, [
        el('h2', { text: 'Referral sharing is unavailable' }),
        el('p', { text: 'Sharing requires a verified personal account. Internal accounts use company-funded AI and do not receive referral rewards.' })
      ]));
      return;
    }
    const sharing = el('section', { class: 'panel section-card' }, [
      el('h2', { text: `Give friends a useful start. Earn ${formatEuros(offers.program.rewardMicros)} AI credit.` }),
      referralTerms(offers.program)
    ]);
    const nameInput = el('input', { type: 'text', required: true, maxLength: 80, value: offers.sharing.displayName ?? '', placeholder: 'The name your friends recognize', 'aria-label': 'Public referral name' });
    const submit = el('button', { type: 'submit', class: 'btn-small primary', text: offers.sharing.code ? 'Update sharing name' : 'Create referral link', disabled: offers.program.referralProgram === 'beta' && offers.program.placesRemaining === 0 });
    const status = el('p', { role: 'status' });
    const linkSlot = el('div');
    if (offers.sharing.code) linkSlot.append(buildReferralLink(new URL(`/dashboard/#referral=${offers.sharing.code}`, window.location.origin).toString()));
    const form = el('form', { class: 'beta-invite-form' }, [el('label', {}, [el('span', { text: 'Name shown to friends' }), nameInput]), submit]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled || !nameInput.reportValidity() || !nameInput.value.trim()) return;
      submit.disabled = true;
      status.textContent = '';
      try {
        const link = await postJson<CreatedReferralLink>('/api/referrals/link', { displayName: nameInput.value.trim() });
        if (!isCurrent()) return;
        linkSlot.replaceChildren(buildReferralLink(link.url));
        submit.textContent = 'Update sharing name';
      } catch (err) {
        if (err instanceof AuthError) onAuthError();
        else status.textContent = err instanceof Error ? err.message : 'Could not create a referral link.';
      } finally {
        submit.disabled = false;
      }
    });
    sharing.append(form, status, linkSlot);
    const invitations = el('section', { class: 'panel section-card' }, [
      el('h2', { text: 'Your invitations' }),
      el('p', { text: `${offers.sharing.rewardedThisMonth} of ${offers.program.rewardsPerMonth} rewards this UTC month.` })
    ]);
    if (!offers.sharing.referrals.length) invitations.append(el('p', { class: 'muted', text: 'No friends have signed up through your link yet.' }));
    for (const referral of offers.sharing.referrals) {
      invitations.append(el('div', { class: 'beta-directory-row' }, [
        el('div', {}, [
          el('b', { text: referralStateLabel(referral.state) }),
          el('p', { class: 'muted', text: `Joined ${formatDate(referral.acceptedAt)}` }),
          ...(referral.decisionReason ? [el('p', { text: referral.decisionReason })] : [])
        ])
      ]));
    }
    invitations.append(el('p', { class: 'muted', text: 'Your friends’ email addresses, reports and usage stay private.' }));
    content.append(sharing, buildPromotionalCredit(offers.promotionalCredit), invitations);
  } catch (err) {
    if (err instanceof AuthError) {
      onAuthError();
      return;
    }
    if (isCurrent()) {
      content.replaceChildren(
        el('h1', { text: 'Invite friends' }),
        el('p', { role: 'alert', class: 'error', text: err instanceof Error ? err.message : 'Could not load offers.' }),
        el('button', { class: 'btn-small', text: 'Retry', onclick: reload })
      );
    }
  }
}
