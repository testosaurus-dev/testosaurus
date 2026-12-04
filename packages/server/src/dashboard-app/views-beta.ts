import { AuthError } from './api';
import { confirmTesterEmail, createBetaInvite, fetchAccountAccess, fetchOperatorBeta } from './access-api';
import type { BetaAccount, BetaInvite, OperatorBetaDirectory } from './access-api';
import { el, flashCopied, formatDate, formatEuros, showConfirmModal } from './dom';
import { mountOperatorOffers } from './views-operator-offers';
import { operatorPost, withOperatorStepUp } from './console-operator-step-up';

type AccessChange = 'grants' | 'extend';

const DAY_MS = 86_400_000;
const EXPIRY_CHIP_DAYS = 14;

function formatAccessEnd(iso: string | null): string {
  return iso ? formatDate(iso, { utc: true }) : 'No expiry';
}

function inviteState(invite: BetaInvite): string {
  return invite.claimedAt
    ? `Claimed ${formatDate(invite.claimedAt)}`
    : invite.revokedAt
      ? 'Revoked'
      : Date.parse(invite.expiresAt) <= Date.now()
        ? 'Expired'
        : `Available until ${formatDate(invite.expiresAt)}`;
}

function expiryChip(account: BetaAccount): string | null {
  if (account.kind !== 'beta' || !account.expiresAt) return null;
  const daysLeft = Math.ceil((Date.parse(account.expiresAt) - Date.now()) / DAY_MS);
  if (Date.parse(account.expiresAt) <= Date.now() || daysLeft > EXPIRY_CHIP_DAYS) return null;
  return daysLeft <= 0 ? 'Expires today' : daysLeft === 1 ? 'Expires in 1 day' : `Expires in ${daysLeft} days`;
}

function accountActions(account: BetaAccount, refresh: () => Promise<void>, onAuthError: () => void): HTMLElement {
  const internal = account.kind === 'internal';
  const ended = !internal && Date.parse(account.expiresAt ?? '') <= Date.now();
  const grant = el('input', { type: 'number', min: '0.01', max: '1000', step: '0.01', value: '10', required: true, 'aria-label': `AI grant in euros for ${account.email}` });
  const days = el('input', { type: 'number', min: '1', max: '365', step: '1', value: '30', required: true, 'aria-label': `Extension days for ${account.email}` });
  const reason = el('input', { type: 'text', maxLength: 500, required: true, placeholder: 'Reason for the change', 'aria-label': `Reason for ${account.email}` });
  const status = el('p', { role: 'status', class: 'status-line' });
  const grantButton = el('button', { type: 'button', class: 'btn-small', text: 'Grant AI credit' });
  const extendButton = el('button', { type: 'button', class: 'btn-small', text: 'Extend access' });
  const endButton = el('button', { type: 'button', class: 'btn-small danger', text: 'End access' });
  const idempotencyKeys: Record<AccessChange | 'end', string> = { grants: crypto.randomUUID(), extend: crypto.randomUUID(), end: crypto.randomUUID() };
  let saving = false;
  const save = async (change: AccessChange): Promise<void> => {
    if (saving || !reason.reportValidity() || !(change === 'grants' ? grant : days).reportValidity()) return;
    saving = true;
    grantButton.disabled = extendButton.disabled = true;
    status.textContent = 'Saving…';
    try {
      const body = change === 'grants' ? { amountMicros: Math.round(Number(grant.value) * 100) * 10_000 } : { days: Number(days.value) };
      await operatorPost(`/api/operator/beta/accounts/${encodeURIComponent(account.ownerId)}/${change}`, { ...body, reason: reason.value.trim(), idempotencyKey: idempotencyKeys[change] });
      await refresh();
    } catch (err) {
      if (err instanceof AuthError) {
        onAuthError();
        return;
      }
      status.textContent = err instanceof Error ? err.message : 'Could not update access.';
    } finally {
      saving = false;
      grantButton.disabled = extendButton.disabled = false;
    }
  };
  grantButton.addEventListener('click', () => {
    void save('grants');
  });
  extendButton.addEventListener('click', () => {
    void save('extend');
  });
  endButton.addEventListener('click', () => {
    if (!reason.reportValidity()) return;
    showConfirmModal({
      title: 'End access now?',
      message: internal
        ? `${account.email} loses Internal access immediately and returns to their commercial plan.`
        : `${account.email} returns to their commercial plan immediately. Any unused AI grant is paused, and they can claim a new invitation later.`,
      confirmLabel: 'End access',
      onConfirm: async () => {
        try {
          await operatorPost(`/api/operator/beta/accounts/${encodeURIComponent(account.ownerId)}/end`, { reason: reason.value.trim(), idempotencyKey: idempotencyKeys.end });
          await refresh();
        } catch (err) {
          if (err instanceof AuthError) {
            onAuthError();
            return;
          }
          throw err;
        }
      }
    });
  });
  return el('details', { class: 'beta-account-actions' }, [
    el('summary', { text: 'Manage access' }),
    el('div', { class: 'beta-action-fields' }, [
      el('label', {}, [el('span', { text: 'Reason' }), reason]),
      ...(internal ? [] : [
        el('div', { class: 'beta-inline-fields' }, [el('label', {}, [el('span', { text: 'AI grant (€)' }), grant]), grantButton]),
        el('div', { class: 'beta-inline-fields' }, [el('label', {}, [el('span', { text: 'Extend by days' }), days]), extendButton])
      ]),
      ...(ended ? [] : [el('div', { class: 'beta-inline-fields' }, [endButton])]),
      status
    ])
  ]);
}

function confirmEmailControls(email: string, refresh: () => Promise<void>, onAuthError: () => void): HTMLElement {
  const reason = el('input', { type: 'text', maxLength: 500, required: true, placeholder: 'How you confirmed it, for example a phone call', 'aria-label': `Reason for confirming ${email}` });
  const status = el('span', { role: 'status', class: 'status-line' });
  const confirm = el('button', { type: 'button', class: 'btn-small', text: 'Confirm email', 'aria-label': `Confirm email address for ${email}` });
  const idempotencyKey = crypto.randomUUID();
  confirm.addEventListener('click', async () => {
    if (confirm.disabled || !reason.reportValidity()) return;
    confirm.disabled = true;
    status.textContent = 'Saving…';
    try {
      await withOperatorStepUp(() => confirmTesterEmail(email, reason.value.trim(), idempotencyKey));
      await refresh();
    } catch (err) {
      if (err instanceof AuthError) onAuthError();
      else status.textContent = err instanceof Error ? err.message : 'Could not confirm this email.';
    } finally {
      confirm.disabled = false;
    }
  });
  return el('div', { class: 'beta-inline-fields' }, [el('label', {}, [el('span', { text: 'Reason' }), reason]), confirm, status]);
}

function confirmEmailForm(refresh: () => Promise<void>, onAuthError: () => void): HTMLElement {
  const email = el('input', { type: 'email', required: true, maxLength: 254, autocomplete: 'off', placeholder: 'tester@example.com', 'aria-label': 'Email address to confirm' });
  const reason = el('input', { type: 'text', maxLength: 500, required: true, placeholder: 'How you confirmed it, for example a phone call', 'aria-label': 'Reason for confirming the email address' });
  const submit = el('button', { type: 'submit', class: 'btn-small', text: 'Confirm email' });
  const status = el('p', { role: 'status', class: 'status-line' });
  let idempotencyKey = crypto.randomUUID();
  const form = el('form', { class: 'beta-confirm-form' }, [
    el('p', { class: 'muted', text: 'Use this only when mail never arrives, and only after you have confirmed the address with the tester outside Testosaurus (for example by phone). It marks that one address verified so the tester can sign in; the change is audited.' }),
    el('label', {}, [el('span', { text: 'Email address' }), email]),
    el('label', {}, [el('span', { text: 'Reason' }), reason]),
    submit,
    status
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || !email.reportValidity() || !reason.reportValidity()) return;
    submit.disabled = true;
    status.textContent = 'Saving…';
    try {
      const result = await withOperatorStepUp(() => confirmTesterEmail(email.value.trim(), reason.value.trim(), idempotencyKey));
      idempotencyKey = crypto.randomUUID();
      status.textContent = result.alreadyVerified ? `${result.email} was already confirmed.` : `Email confirmed for ${result.email}. They can now sign in and claim their invitation.`;
      email.value = '';
      reason.value = '';
      await refresh();
    } catch (err) {
      if (err instanceof AuthError) onAuthError();
      else status.textContent = err instanceof Error ? err.message : 'Could not confirm this email.';
    } finally {
      submit.disabled = false;
    }
  });
  return el('section', { class: 'panel section-card' }, [el('h2', { text: 'Confirm a tester’s email' }), form]);
}

function betaDirectory(directory: OperatorBetaDirectory, refresh: () => Promise<void>, onAuthError: () => void): HTMLElement[] {
  const invites = el('section', { class: 'panel section-card' }, [el('h2', { text: 'Invitations' })]);
  if (!directory.invites.length) invites.append(el('p', { class: 'muted', text: 'No invitations yet. Create one above and share its link yourself.' }));
  for (const invite of directory.invites) {
    const row = el('div', { class: 'beta-directory-row' }, [el('div', {}, [el('b', { text: invite.email }), el('p', { class: 'muted', text: inviteState(invite) })])]);
    if (!invite.claimedAt && !invite.revokedAt && Date.parse(invite.expiresAt) > Date.now()) {
      if (invite.hasAccount) {
        row.append(
          invite.accountVerified
            ? el('p', { class: 'muted', text: 'This address already has a verified account. Ask them to sign in and claim the invitation.' })
            : el('p', { class: 'muted', text: 'This address already has an account that is not verified. Confirm the address with the tester outside Testosaurus first, then confirm the email here so they can sign in and claim.' }),
          ...(invite.accountVerified ? [] : [confirmEmailControls(invite.email, refresh, onAuthError)])
        );
      }
      const revoke = el('button', { type: 'button', class: 'btn-small', text: 'Revoke invitation', 'aria-label': `Revoke invitation for ${invite.email}` });
      const status = el('span', { role: 'status', class: 'status-line' });
      revoke.addEventListener('click', async () => {
        revoke.disabled = true;
        try {
          await operatorPost(`/api/operator/beta/invites/${encodeURIComponent(invite.id)}/revoke`, {});
          await refresh();
        } catch (err) {
          if (err instanceof AuthError) onAuthError();
          else status.textContent = err instanceof Error ? err.message : 'Could not revoke invitation.';
        } finally {
          revoke.disabled = false;
        }
      });
      row.append(revoke, status, el('p', { class: 'muted', text: 'Wrong address? Revoke and re-invite.' }));
    }
    invites.append(row);
  }
  const accounts = el('section', { class: 'panel section-card' }, [el('h2', { text: 'Accounts' })]);
  if (!directory.accounts.length) accounts.append(el('p', { class: 'muted', text: 'Claimed beta and Internal accounts will appear here.' }));
  for (const account of directory.accounts) {
    const expired = account.kind === 'beta' && Date.parse(account.expiresAt ?? '') <= Date.now();
    const card = el('div', { class: 'beta-account' }, [
      el('div', { class: 'resource-head' }, [
        el('b', { text: account.email }),
        el('span', { class: 'chip', text: account.kind === 'internal' ? 'Internal' : expired ? 'Beta expired' : 'Beta · Pro' }),
        ...(expiryChip(account) ? [el('span', { class: 'chip', text: expiryChip(account)! })] : [])
      ]),
      el('p', {
        class: 'muted',
        text: account.kind === 'internal'
          ? 'Company-funded AI · no commercial quotas'
          : `${expired ? 'Ended' : 'Access until'} ${formatAccessEnd(account.expiresAt)} · ${formatEuros(account.sponsoredBalanceMicros)} AI ${expired ? 'paused' : 'remaining'} · ${formatEuros(account.sponsoredGrantedMicros)} granted`
      })
    ]);
    card.append(accountActions(account, refresh, onAuthError));
    accounts.append(card);
  }
  return [invites, accounts];
}

export async function mountBeta(content: HTMLElement, isCurrent: () => boolean, onAuthError: () => void): Promise<void> {
  content.replaceChildren(el('h1', { text: 'Beta access' }), el('p', { class: 'muted', text: 'Loading account access…' }));
  let directory: OperatorBetaDirectory;
  try {
    const access = await fetchAccountAccess();
    if (!isCurrent()) return;
    if (!access.operator) {
      content.replaceChildren(el('h1', { text: 'Beta access' }), el('p', { text: 'This panel is available to verified platform operators.' }));
      return;
    }
    directory = await withOperatorStepUp(() => fetchOperatorBeta());
  } catch (err) {
    if (err instanceof AuthError) {
      onAuthError();
      return;
    }
    if (isCurrent()) {
      content.replaceChildren(
        el('h1', { text: 'Beta access' }),
        el('p', { class: 'error', role: 'alert', text: err instanceof Error ? err.message : 'Could not load beta access.' }),
        el('button', {
          class: 'btn-small',
          text: 'Retry',
          onclick: () => {
            void mountBeta(content, isCurrent, onAuthError);
          }
        })
      );
    }
    return;
  }
  if (!isCurrent()) return;
  const directoryView = el('div', { class: 'beta-directory' });
  const refresh = async (): Promise<void> => {
    const latest = await withOperatorStepUp(() => fetchOperatorBeta());
    if (isCurrent()) directoryView.replaceChildren(...betaDirectory(latest, refresh, onAuthError));
  };
  const email = el('input', { type: 'email', required: true, maxLength: 254, placeholder: 'teammate@example.com', autocomplete: 'off', 'aria-label': 'Beta invite email' });
  const create = el('button', { type: 'submit', class: 'btn-small primary', text: 'Create invitation' });
  const result = el('div', { class: 'beta-invite-result', role: 'status' });
  const form = el('form', { class: 'beta-invite-form' }, [el('label', {}, [el('span', { text: 'Recipient email' }), email]), create]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (create.disabled || !email.reportValidity()) return;
    create.disabled = true;
    result.replaceChildren(el('p', { text: 'Creating invitation…' }));
    try {
      const created = await withOperatorStepUp(() => createBetaInvite(email.value.trim()));
      if (!isCurrent()) return;
      const link = el('input', { type: 'text', readOnly: true, value: created.claimUrl, 'aria-label': 'Beta invitation link' });
      const copyStatus = el('span', { role: 'status' });
      const copy = el('button', { type: 'button', class: 'btn-small', text: 'Copy invitation link' });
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
        el('p', { text: `Ready for ${created.invite.email}. Link expires ${formatDate(created.invite.expiresAt)}. Copy it now; it is only shown once. No email was sent.` }),
        link,
        el('div', { class: 'form-row' }, [copy, copyStatus])
      );
      email.value = '';
      try {
        await refresh();
      } catch {
        result.append(el('p', { text: 'Invitation created. Refresh the page to update the list after copying your link.' }));
      }
    } catch (err) {
      if (err instanceof AuthError) onAuthError();
      else result.replaceChildren(el('p', { class: 'error', text: err instanceof Error ? err.message : 'Could not create invitation.' }));
    } finally {
      create.disabled = false;
    }
  });
  content.replaceChildren(
    el('h1', { text: 'Beta access' }),
    el('p', { class: 'muted', text: 'Invite people to build with us. Each verified account gets Pro-level access free until the end of the month in which 60 days pass, with the normal Pro limits and a one-time €10 grant for managed coding runs.' }),
    el('section', { class: 'panel section-card' }, [
      el('h2', { text: 'Invite a beta tester' }),
      el('p', { class: 'muted', text: 'The link is tied to this email. Works for accounts without current beta access; expired testers can claim again. You share it; no card is requested.' }),
      form,
      result
    ]),
    confirmEmailForm(refresh, onAuthError),
    directoryView
  );
  directoryView.replaceChildren(...betaDirectory(directory, refresh, onAuthError));
  const offers = el('div', { class: 'operator-offers' });
  content.append(offers);
  await mountOperatorOffers(offers, isCurrent, onAuthError);
}
