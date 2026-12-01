import { clearBetaInviteToken, inspectBetaInvitation, postJson, readBetaInviteToken, setBetaInviteToken } from './access-api';
import type { BetaInvitationPreview } from './access-api';
import type { AccountAccess } from './api';
import { betaOfferLines } from './console-beta-lines';
import { buildCanvas } from './console-canvas';
import { mountDiscountClaim } from './console-claim-discount';
import { runClaimScreen } from './console-claim-parts';
import type { ClaimScreen } from './console-claim-parts';
import { chooseReadyTarget } from './console-claim-ready';
import { LOOKUP_FAILED_TEXT, READY_HREFS, USED_TEXT, claimView, expiredText, noticeView, readyPrimary, readyView, wrongAccountText } from './console-claim-views';
import type { ReadyTarget } from './console-claim-views';
import type { ConsoleSignedInHost } from './console-front';
import { consoleFailureText, guardedForm } from './console-form';
import { AuthError } from './http';
import { readDiscountInviteToken } from './offers';
import { button } from './ui';

export function mountConsoleClaim(host: ConsoleSignedInHost): boolean {
  const discount = readDiscountInviteToken();
  if (discount) {
    void mountDiscountClaim(host, discount);
    return true;
  }
  const token = readBetaInviteToken();
  if (!token) return false;
  void runClaimScreen(host, (screen) => runBetaClaim(screen, token));
  return true;
}

async function runBetaClaim(screen: ClaimScreen, token: string): Promise<void> {
  const { host, guarded, fail, present, action } = screen;

  const leave = (): void => {
    clearBetaInviteToken();
    host.restart();
  };

  const keepToken = (): void => {
    setBetaInviteToken(token);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?betaInvite=${token}`);
  };

  const switchAccount = (): Promise<void> => screen.signOutThen(keepToken);

  const showReady = async (access: AccountAccess | null): Promise<void> => {
    let target: ReadyTarget;
    try {
      target = await chooseReadyTarget(host);
    } catch (error) {
      if (error instanceof AuthError) {
        host.restart();
        return;
      }
      throw error;
    }
    if (!host.isLive()) return;
    const go = (): void => {
      clearBetaInviteToken();
      window.history.replaceState(window.history.state, '', READY_HREFS[target]);
      host.restart();
    };
    const primary = readyPrimary(target, 'ink-primary', guarded(go));
    const moment = buildCanvas({ ink: 'moment', art: 'celebrate' });
    screen.setTitle("You're in");
    moment.paper.append(...readyView({ endsAt: access?.expiresAt ?? null, primary }));
    screen.replaceCanvas(moment, () => primary.click());
  };

  const showClaim = (preview: BetaInvitationPreview): void => {
    const submit = button({ label: 'Claim beta access', variant: 'primary', size: 'large', hint: '⏎', type: 'submit' });
    submit.classList.add('cxb-primary');
    const form = guardedForm({
      fields: [],
      submit,
      successText: null,
      failureText: consoleFailureText,
      onAuthError: () => host.restart(),
      onSubmit: async () => {
        const result = await postJson<{ access: AccountAccess }>('/api/beta/claim', { token });
        clearBetaInviteToken();
        await showReady(result.access).catch(fail);
      }
    });
    const view = claimView({ lines: betaOfferLines(preview), form, notNow: guarded(leave) });
    present(view, { title: 'Claim beta access', switchThen: keepToken, primary: () => form.submit() });
  };

  const showUnavailable = (preview: BetaInvitationPreview): void => {
    clearBetaInviteToken();
    const expired = preview.unavailableReason === 'expired';
    const primary = action('Open the dashboard', leave);
    const text = expired ? expiredText(preview.expiresAt) : USED_TEXT;
    present(noticeView({ heading: expired ? 'invitation expired' : 'invitation unavailable', text, tone: 'status', primary }), { title: expired ? 'Invitation expired' : 'Invitation unavailable', primary: () => primary.click() });
  };

  const showWrongAccount = (preview: BetaInvitationPreview): void => {
    const primary = action('Switch account', switchAccount);
    present(noticeView({ heading: 'wrong account', text: wrongAccountText(preview.maskedEmail), tone: 'status', primary }), { title: 'Wrong account', primary: () => primary.click() });
  };

  const showRetry = (): void => {
    const primary = action('Retry', lookup);
    present(noticeView({ heading: 'your invitation', text: LOOKUP_FAILED_TEXT, tone: 'alert', primary }), { title: 'Your invitation', primary: () => primary.click() });
  };

  async function lookup(): Promise<void> {
    screen.setNote('Checking your invitation…');
    let preview: BetaInvitationPreview;
    try {
      preview = await inspectBetaInvitation(token);
    } catch (error) {
      if (!host.isLive()) return;
      if (error instanceof AuthError) {
        host.restart();
        return;
      }
      showRetry();
      return;
    }
    if (!host.isLive()) return;
    if (preview.available) {
      if (preview.matchesAccount === false) showWrongAccount(preview);
      else showClaim(preview);
      return;
    }
    if (host.access?.access?.kind === 'beta' && host.access.access.active) {
      clearBetaInviteToken();
      await showReady(host.access.access);
      return;
    }
    showUnavailable(preview);
  }

  await lookup();
}
