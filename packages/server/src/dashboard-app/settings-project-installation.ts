import {
  AuthError,
  retryProvisionTurnstile,
  updateProjectTurnstile,
  updateTurnstileMode
} from './api';
import { el, setStatus } from './dom';
import { botProtectionReady } from './installation';
import { trackSettingsForm } from './settings-drafts';
import { setSavedStatus } from './settings-shared';
import type { Project } from './api';
import type { El } from './dom';
import type { SettingsCtx } from './settings-shared';

export function buildTurnstileCard(ctx: SettingsCtx, p: Project): El {
  const byok = p.turnstile_source === 'byok';
  const showNudge = !byok && p.turnstile_mode === 'managed' && !turnstileNudgeDismissed(p.id);
  const card = el('section', { class: 'panel section-card' }, [
    el('h3', { text: 'Turnstile' }),
    el('p', { class: 'section-desc', text: 'Bot protection on the feedback widget.' }),
    el('label', { class: 'toggle-row' }, [
      el('input', { type: 'checkbox', id: `byok-toggle-${p.id}` }),
      el('span', { text: 'Use my own Turnstile widget' })
    ]),
    el('div', { class: 'form-row', id: `byok-fields-${p.id}`, hidden: !byok }, [
      el('input', { type: 'text', placeholder: 'Turnstile site key', 'aria-label': 'Turnstile site key', id: `project-sitekey-${p.id}`, value: byok ? p.turnstile_sitekey ?? '' : '', autocomplete: 'off' }),
      el('input', { type: 'password', placeholder: 'Turnstile secret', 'aria-label': 'Turnstile secret', id: `project-secret-${p.id}`, autocomplete: 'new-password' }),
      el('button', { class: 'btn-small', id: `turnstile-save-${p.id}`, text: 'Save turnstile' }),
      el('span', { 'aria-live': 'polite', class: 'error status-line', id: `turnstile-status-${p.id}` })
    ]),
    el('p', { class: 'muted', id: `byok-hint-${p.id}`, hidden: !byok, text: `Add ${window.location.hostname} to your widget's hostnames in Cloudflare.` }),
    el('p', { class: 'muted', id: `byok-note-${p.id}`, hidden: byok, text: 'Testosaurus protects this app with its shared Turnstile widget for the selected mode.' }),
    ...(byok
      ? [el('p', { class: 'muted', id: `turnstile-mode-note-${p.id}`, text: 'Widget mode is managed in your Cloudflare dashboard.' })]
      : [
          el('p', { class: 'muted', id: `turnstile-mode-hint-${p.id}`, text: 'Invisible runs silently; managed shows an interactive checkbox when Cloudflare requires interaction.' }),
          ...(showNudge
            ? [el('div', { class: 'form-row', id: `turnstile-nudge-${p.id}` }, [
                el('span', { class: 'muted', text: 'Your widget shows an interactive checkbox. Switch to invisible for a cleaner form — you can switch back anytime.' }),
                el('button', { class: 'btn-small', id: `turnstile-nudge-switch-${p.id}`, text: 'Switch to invisible' }),
                el('button', { class: 'btn-link', id: `turnstile-nudge-dismiss-${p.id}`, text: 'Dismiss' })
              ])]
            : []),
          el('div', { class: 'form-row', id: `turnstile-mode-row-${p.id}` }, [
            el('select', { id: `turnstile-mode-${p.id}`, 'aria-label': 'Turnstile widget mode' }, [
              el('option', { value: 'invisible', text: 'Invisible' }),
              el('option', { value: 'managed', text: 'Managed (interactive)' })
            ]),
            el('span', { 'aria-live': 'polite', class: 'error status-line', id: `turnstile-mode-status-${p.id}` })
          ])
        ]),
    buildProvisionWarning(ctx, p)
  ]);
  const toggle = card.querySelector(`#byok-toggle-${p.id}`) as HTMLInputElement;
  toggle.checked = byok;
  toggle.addEventListener('change', () => {
    (card.querySelector(`#byok-fields-${p.id}`) as HTMLElement).hidden = !toggle.checked;
    (card.querySelector(`#byok-hint-${p.id}`) as HTMLElement).hidden = !toggle.checked;
    (card.querySelector(`#byok-note-${p.id}`) as HTMLElement).hidden = toggle.checked;
    const modeRow = card.querySelector(`#turnstile-mode-row-${p.id}`) as HTMLElement | null;
    if (modeRow) modeRow.hidden = toggle.checked;
    const modeHint = card.querySelector(`#turnstile-mode-hint-${p.id}`) as HTMLElement | null;
    if (modeHint) modeHint.hidden = toggle.checked;
    const modeNote = card.querySelector(`#turnstile-mode-note-${p.id}`) as HTMLElement | null;
    if (modeNote) modeNote.hidden = !toggle.checked;
    const nudgeRow = card.querySelector(`#turnstile-nudge-${p.id}`) as HTMLElement | null;
    if (nudgeRow) nudgeRow.hidden = toggle.checked;
  });
  if (!byok) {
    const modeSelect = card.querySelector(`#turnstile-mode-${p.id}`) as HTMLSelectElement;
    modeSelect.value = p.turnstile_mode ?? 'invisible';
    modeSelect.addEventListener('change', () => void saveTurnstileMode(ctx, p.id));
    const nudge = card.querySelector(`#turnstile-nudge-${p.id}`) as HTMLElement | null;
    if (nudge) {
      (card.querySelector(`#turnstile-nudge-switch-${p.id}`) as HTMLButtonElement).addEventListener('click', () => {
        modeSelect.value = 'invisible';
        void saveTurnstileMode(ctx, p.id).then((saved) => {
          if (saved) nudge.remove();
        });
      });
      (card.querySelector(`#turnstile-nudge-dismiss-${p.id}`) as HTMLButtonElement).addEventListener('click', () => {
        dismissTurnstileNudge(p.id);
        nudge.remove();
      });
    }
  }
  card.querySelector(`#turnstile-save-${p.id}`)!.addEventListener('click', () => void saveTurnstile(ctx, p.id));
  trackSettingsForm(card.querySelector<HTMLElement>(`#byok-fields-${p.id}`)!);
  return card;
}

function turnstileNudgeKey(projectId: string): string {
  return `tsto-turnstile-nudge-dismissed-${projectId}`;
}

function turnstileNudgeDismissed(projectId: string): boolean {
  try {
    return localStorage.getItem(turnstileNudgeKey(projectId)) === '1';
  } catch {
    return false;
  }
}

function dismissTurnstileNudge(projectId: string): void {
  try {
    localStorage.setItem(turnstileNudgeKey(projectId), '1');
  } catch { console.error('Failed to write localStorage'); }
}

async function saveTurnstile(ctx: SettingsCtx, projectId: string): Promise<void> {
  const siteKeyInput = ctx.container.querySelector(`#project-sitekey-${projectId}`) as HTMLInputElement | null;
  const secretInput = ctx.container.querySelector(`#project-secret-${projectId}`) as HTMLInputElement | null;
  const status = ctx.container.querySelector(`#turnstile-status-${projectId}`) as HTMLElement | null;
  const siteKey = siteKeyInput?.value.trim() ?? '';
  const secret = secretInput?.value.trim() ?? '';
  if (!siteKey || !secret) {
    setStatus(status, 'Both site key and secret are required.', 'error');
    return;
  }
  try {
    await updateProjectTurnstile(projectId, siteKey, secret);
    if (!ctx.isCurrent()) return;
    if (secretInput) secretInput.value = '';
    setSavedStatus(status, 'Saved.');
  } catch (err) {
    if (err instanceof AuthError) {
      ctx.onAuthError();
      return;
    }
    setStatus(status, err instanceof Error ? err.message : 'Could not save turnstile.', 'error');
  }
}

async function saveTurnstileMode(ctx: SettingsCtx, projectId: string): Promise<boolean> {
  const select = ctx.container.querySelector(`#turnstile-mode-${projectId}`) as HTMLSelectElement | null;
  const status = ctx.container.querySelector(`#turnstile-mode-status-${projectId}`) as HTMLElement | null;
  const mode = select?.value === 'managed' ? 'managed' : 'invisible';
  try {
    await updateTurnstileMode(projectId, mode);
    setStatus(status, 'Saved.', 'success');
    return true;
  } catch (err) {
    if (err instanceof AuthError) {
      ctx.onAuthError();
      return false;
    }
    setStatus(status, err instanceof Error ? err.message : 'Could not save widget mode.', 'error');
    return false;
  }
}

function buildProvisionWarning(ctx: SettingsCtx, p: Project): El {
  const ready = botProtectionReady(p);
  const box = el('div', { id: `provision-warn-${p.id}`, hidden: ready, style: 'margin-top: 8px;' });
  if (ready) return box;
  const status = el('span', { class: 'error status-line', id: `provision-status-${p.id}`, style: 'margin: 0 0 0 8px;' });
  const btn = el('button', { class: 'btn-small', id: `provision-retry-${p.id}`, text: 'Retry' });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    setStatus(status, 'Checking…', 'pending');
    try {
      p.turnstile_sitekey = (await retryProvisionTurnstile(p.id)).sitekey;
      status.textContent = '';
      box.hidden = true;
      if (ctx.isCurrent()) ctx.installation?.updateProject(p);
    } catch (err) {
      setStatus(status, err instanceof Error ? err.message : 'Bot protection is not available yet.', 'error');
      btn.disabled = false;
    }
  });
  box.append(
    el('p', { class: 'muted', style: 'color: var(--sev-high); margin: 0 0 6px;' }, [
      el('span', { text: '⚠ ' }),
      el('span', { text: "Bot protection isn't set up yet, so the widget can't send reports." })
    ]),
    el('div', { class: 'project-actions' }, [btn, status])
  );
  return box;
}
