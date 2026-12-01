import { acceptInvite, ApiError, AuthError, fetchInvitePreview } from './api';
import type { InvitePreview } from './api';
import { el } from './dom';
import { clearInviteToken, getInviteToken, switchView } from './state';

export interface InviteCtx {
  content: HTMLElement;
  isCurrent: () => boolean;
  sessionEmail: string;
  onAuthError: () => void;
  onJoined: () => void;
}

export async function mountInvite(ctx: InviteCtx): Promise<void> {
  const token = getInviteToken();
  if (!token) return;
  ctx.content.replaceChildren(el('div', { class: 'muted-accent', text: 'Checking your invite…' }));
  let preview: InvitePreview;
  try {
    preview = await fetchInvitePreview(token);
  } catch (err) {
    if (!ctx.isCurrent()) return;
    if (err instanceof ApiError && err.status === 404) renderProblem(ctx, err.message);
    else renderUnavailable(ctx);
    return;
  }
  if (!ctx.isCurrent()) return;
  renderCard(ctx, token, preview);
}

function renderCard(ctx: InviteCtx, token: string, preview: InvitePreview): void {
  const matches = ctx.sessionEmail.trim().toLowerCase() === preview.email.trim().toLowerCase();
  const card = el('div', { class: 'invite-card' });
  card.append(el('h2', { text: 'Join a Testosaurus workspace' }));
  card.append(el('p', { text: `${preview.ownerEmail} invited you to their workspace. Accepting switches your dashboard to their apps and reports.` }));
  if (!matches) {
    card.append(el('p', { class: 'invite-warning', text: `This invite was sent to ${preview.email}. Sign in as that account to accept it.` }));
  }
  if (preview.joinBlocked) card.append(el('p', { class: 'invite-warning', text: preview.joinBlocked }));
  const join = el('button', { class: 'btn-small accent', text: 'Join the workspace' }) as HTMLButtonElement;
  join.disabled = !matches || Boolean(preview.joinBlocked);
  const notNow = el('button', { class: 'btn-link', text: 'Not now' }) as HTMLButtonElement;
  const message = el('p', { class: 'invite-error' });
  join.addEventListener('click', () => {
    join.disabled = true;
    message.textContent = 'Joining…';
    void joinWorkspace(ctx, token, message, join);
  });
  notNow.addEventListener('click', () => {
    clearInviteToken();
    switchView('home');
  });
  card.append(el('div', { class: 'invite-actions' }, [join, notNow]), message);
  ctx.content.replaceChildren(card);
}

async function joinWorkspace(ctx: InviteCtx, token: string, message: HTMLElement, join: HTMLButtonElement): Promise<void> {
  try {
    await acceptInvite(token);
    clearInviteToken();
    ctx.content.replaceChildren(el('p', { class: 'muted-accent', text: 'Joined! Loading your workspace…' }));
    ctx.onJoined();
  } catch (err) {
    if (err instanceof AuthError) {
      ctx.onAuthError();
      return;
    }
    message.textContent = err instanceof Error ? err.message : 'Accepting the invite failed.';
    join.disabled = false;
  }
}

function renderUnavailable(ctx: InviteCtx): void {
  const card = el('div', { class: 'invite-card' });
  card.append(el('h2', { text: 'We could not check your invite.' }));
  card.append(el('p', { class: 'invite-error', text: 'The invite is still saved. Wait a moment and try again.' }));
  const retry = el('button', { class: 'btn-small accent', text: 'Try again' }) as HTMLButtonElement;
  const notNow = el('button', { class: 'btn-link', text: 'Not now' }) as HTMLButtonElement;
  retry.addEventListener('click', () => void mountInvite(ctx));
  notNow.addEventListener('click', () => {
    clearInviteToken();
    switchView('home');
  });
  card.append(el('div', { class: 'invite-actions' }, [retry, notNow]));
  ctx.content.replaceChildren(card);
}

function renderProblem(ctx: InviteCtx, detail: string): void {
  const card = el('div', { class: 'invite-card' });
  card.append(el('h2', { text: 'This invite is no longer valid.' }));
  if (detail) card.append(el('p', { class: 'invite-error', text: detail }));
  const back = el('button', { class: 'btn-small', text: 'Back to dashboard' }) as HTMLButtonElement;
  back.addEventListener('click', () => {
    clearInviteToken();
    switchView('home');
  });
  card.append(back);
  ctx.content.replaceChildren(card);
}
