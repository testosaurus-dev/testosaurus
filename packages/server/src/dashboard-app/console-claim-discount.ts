import { postJson } from './access-api';
import type { AccountAccess } from './api';
import { runClaimScreen } from './console-claim-parts';
import type { ClaimScreen } from './console-claim-parts';
import { chooseReadyTarget } from './console-claim-ready';
import { INTERNAL_TEXT, discountClaimView, discountSavedView } from './console-claim-discount-views';
import { LOOKUP_FAILED_TEXT, READY_HREFS, USED_TEXT, expiredText, noticeView, readyPrimary } from './console-claim-views';
import type { ConsoleSignedInHost } from './console-front';
import { consoleFailureText, guardedForm } from './console-form';
import { AuthError } from './http';
import { clearDiscountInviteToken, fetchOffers, inspectDiscountInvite } from './offers';
import type { DiscountInvitePreview, OwnerOffers } from './offers';
import { button } from './ui';

export function mountDiscountClaim(host: ConsoleSignedInHost, token: string): Promise<void> {
  return runClaimScreen(host, (screen) => runDiscountClaim(screen, token));
}

async function runDiscountClaim(screen: ClaimScreen, token: string): Promise<void> {
  const { host, guarded, present, action } = screen;

  const leave = (): void => {
    clearDiscountInviteToken();
    host.restart();
  };

  const showSaved = async (access: AccountAccess | null): Promise<void> => {
    let target: Awaited<ReturnType<typeof chooseReadyTarget>>;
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
      window.history.replaceState(window.history.state, '', READY_HREFS[target]);
      host.restart();
    };
    const primary = readyPrimary(target, 'primary', guarded(go));
    present(discountSavedView({ access, primary }), { title: 'Discount saved', primary: () => primary.click() });
  };

  const showClaim = (preview: Extract<DiscountInvitePreview, { available: true }>): void => {
    const submit = button({ label: 'Claim discount', variant: 'primary', size: 'large', hint: '⏎', type: 'submit' });
    submit.classList.add('cxb-primary');
    const form = guardedForm({
      fields: [],
      submit,
      successText: null,
      failureText: consoleFailureText,
      onAuthError: () => host.restart(),
      onSubmit: async () => {
        const result = await postJson<{ access: AccountAccess }>('/api/offers/discount/claim', { token });
        clearDiscountInviteToken();
        await showSaved(result.access).catch(screen.fail);
      }
    });
    present(discountClaimView({ expiresAt: preview.expiresAt, form, notNow: guarded(leave) }), { title: 'Claim your discount', switchThen: () => undefined, primary: () => form.submit() });
  };

  const showUnavailable = (preview: DiscountInvitePreview): void => {
    clearDiscountInviteToken();
    const expired = preview.expiresAt !== null && new Date(preview.expiresAt).getTime() <= Date.now();
    const primary = action('Open the dashboard', leave);
    const text = expired ? expiredText(preview.expiresAt) : USED_TEXT;
    present(noticeView({ heading: 'invitation unavailable', text, tone: 'status', primary }), { title: 'Invitation unavailable', primary: () => primary.click() });
  };

  const showInternal = (): void => {
    const primary = action('Open the dashboard', leave);
    present(noticeView({ heading: 'claim your discount', text: INTERNAL_TEXT, tone: 'status', primary }), { title: 'Claim your discount', primary: () => primary.click() });
  };

  const showRetry = (): void => {
    const primary = action('Retry', lookup);
    present(noticeView({ heading: 'your invitation', text: LOOKUP_FAILED_TEXT, tone: 'alert', primary }), { title: 'Your invitation', primary: () => primary.click() });
  };

  async function lookup(): Promise<void> {
    screen.setNote('Checking your invitation…');
    let preview: DiscountInvitePreview;
    let offers: OwnerOffers;
    try {
      [preview, offers] = await Promise.all([inspectDiscountInvite(token), fetchOffers()]);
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
    if (offers.community !== null) {
      clearDiscountInviteToken();
      await showSaved(offers.personalAccess);
      return;
    }
    if (!preview.available) {
      showUnavailable(preview);
      return;
    }
    if (offers.personalAccess.internal) {
      showInternal();
      return;
    }
    showClaim(preview);
  }

  await lookup();
}
