import { AccountDeletionError, deleteAccount, fetchAccountDeletion } from './account-api';
import type { AccountDeletionPreview } from './account-api';
import { toggleRow } from './console-kit';
import type { ToggleRow } from './console-kit';
import { el, formatDate, formatEuros } from './dom';
import { AuthError } from './http';
import { openModal } from './modal';
import { MOMENT_POSES, momentCrop } from './moment';
import { supportAddress } from './site-address';
import { field } from './ui';

const DELETE_PHRASE = 'delete everything';
const TYPE_REASON = 'type the phrase to confirm';
const BOX_REASON = 'tick the box to confirm';
const BLOCKED_REASON = "you can't delete this account yet";
const PASSWORD_MISSING = 'Enter your password to confirm.';
const FAILED_TEXT = "Couldn't delete the account. Try again in a minute.";

export interface DeleteAccountOptions {
  opener: HTMLElement;
  onAuthError: () => void;
}

function deletionTile(): HTMLElement {
  const crop = momentCrop('error');
  const image = el('img', {
    src: `/assets/testo/${MOMENT_POSES.error.file}`,
    alt: '',
    decoding: 'async',
    style: `width:${crop.imageWidthPercent}%;left:${crop.imageLeftPercent}%;top:${crop.imageTopPercent}%`
  });
  const pose = el('div', { class: 'cxu-del-pose', style: `aspect-ratio:${crop.aspectRatio}` }, [image]);
  return el('div', { class: 'cxu-del-tile', 'data-pose': 'error' }, [pose]);
}

function sentence(text: string): string {
  const trimmed = text.trim();
  if (trimmed === '') return FAILED_TEXT;
  const cased = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(cased) ? cased : `${cased}.`;
}

function deletionErrorText(error: unknown): string {
  if (error instanceof AccountDeletionError) {
    const message = error.message.trim().toLowerCase();
    if (message === 'wrong password') return 'That password is incorrect.';
    if (message === 'wrong confirmation phrase') return `Type ${DELETE_PHRASE} to confirm.`;
    if (message === 'account deletion failed') return FAILED_TEXT;
    return sentence(error.message);
  }
  if (error instanceof TypeError) return "Couldn't reach Testosaurus. Check your connection and try again.";
  return FAILED_TEXT;
}

function deletionNotices(preview: AccountDeletionPreview): HTMLElement[] {
  const { billing } = preview;
  const notes: string[] = [];
  if (billing.subscription) {
    notes.push(billing.renewsAt
      ? `Your subscription is cancelled immediately. The current period runs until ${formatDate(billing.renewsAt)}, and there is no refund for it.`
      : 'Your subscription is cancelled immediately, and there is no refund for the current period.');
  }
  if (billing.balanceMicros > 0) {
    notes.push(`Your remaining ${formatEuros(billing.balanceMicros)} prepaid credit is forfeited. To ask for a refund instead, email ${supportAddress()} before deleting your account.`);
  }
  return notes.map((text) => el('p', { class: 'cxu-del-note', text }));
}

export function openDeleteAccountModal(options: DeleteAccountOptions): void {
  const billing = el('div', { class: 'cxu-del-billing' });
  billing.setAttribute('aria-live', 'polite');
  const blockerSlot = el('div', { class: 'cxu-del-blocker-slot' });
  const forfeitSlot = el('div', { class: 'cxu-del-forfeit-slot' });
  const password = field({ id: 'cxu-del-password', label: 'your password', type: 'password', autocomplete: 'current-password' });

  let blocker: string | null = null;
  let forfeit: ToggleRow | null = null;
  let phraseInput: HTMLInputElement | null = null;

  const body: Node[] = [
    el('p', { text: 'This permanently deletes your account, apps, reports and keys. Payment records are kept because accounting law requires them.' }),
    billing,
    blockerSlot,
    password.root,
    forfeitSlot
  ];

  const handle = openModal({
    eyebrow: 'delete account',
    title: 'Delete your account?',
    tone: 'danger',
    size: 'form',
    art: deletionTile(),
    panelClass: 'cxu-del',
    opener: options.opener,
    body,
    typeToConfirm: { name: DELETE_PHRASE, label: `type ${DELETE_PHRASE} to confirm`, reason: TYPE_REASON },
    labels: { close: 'Close', cancel: 'cancel', confirm: 'delete my account', actionFailed: FAILED_TEXT },
    onConfirm: async () => {
      const typed = password.value();
      if (typed === '') {
        password.input.focus();
        throw new Error(PASSWORD_MISSING);
      }
      try {
        await deleteAccount(typed, DELETE_PHRASE, forfeit?.checked() === true);
      } catch (error) {
        if (error instanceof AuthError) {
          options.onAuthError();
          return;
        }
        if (error instanceof AccountDeletionError && error.code === 'purchased_balance') requireForfeit(null);
        throw new Error(deletionErrorText(error));
      }
      location.href = '/deleted';
    }
  });

  phraseInput = handle.overlay.querySelector<HTMLInputElement>('.mdl-input');

  const gate = (): void => {
    if (blocker !== null) handle.setBlocked(BLOCKED_REASON);
    else if (phraseInput !== null && phraseInput.value.trim() !== DELETE_PHRASE) handle.setBlocked(TYPE_REASON);
    else if (forfeit !== null && !forfeit.checked()) handle.setBlocked(BOX_REASON);
    else handle.setBlocked(null);
  };

  function requireForfeit(balanceMicros: number | null): void {
    if (forfeit !== null) return;
    const amount = balanceMicros === null ? 'remaining' : formatEuros(balanceMicros);
    forfeit = toggleRow({
      id: 'cxu-del-forfeit',
      label: `I understand that my ${amount} prepaid credit is forfeited and will not be refunded.`,
      checked: false,
      onChange: gate
    });
    forfeitSlot.append(forfeit.root);
    gate();
  }

  phraseInput?.addEventListener('input', gate);
  password.input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    handle.confirmButton.click();
  });
  gate();

  void fetchAccountDeletion().then((preview) => {
    if (preview === null || !handle.overlay.isConnected) return;
    billing.replaceChildren(...deletionNotices(preview));
    if (preview.blocker !== null) {
      blocker = preview.blocker.error;
      const alert = el('p', { class: 'cxu-del-blocker', text: preview.blocker.error });
      alert.setAttribute('role', 'alert');
      blockerSlot.replaceChildren(alert);
    }
    if (preview.billing.balanceMicros > 0) requireForfeit(preview.billing.balanceMicros);
    gate();
  }).catch((error: unknown) => {
    if (error instanceof AuthError && handle.overlay.isConnected) {
      handle.close();
      options.onAuthError();
    }
  });
}
