import { fetchModels } from './api';
import { fetchBillingState, fetchUsage } from './billing-api';
import type { BillingState } from './billing-api';
import { alertsFold, creditSection, detailsFold, planSection, purchasesOffLine } from './console-billing-actions';
import type { ActionEnv } from './console-billing-actions';
import { appsTable, betaCard, limitMeters, limitsLine, modelTable, planKind, purchasesAllowed, statusText, usageMeters } from './console-billing-parts';
import { box } from './console-billing-parts';
import type { AppCount, BillingModel } from './console-billing-parts';
import { consoleFailureText } from './console-form';
import { disclosure, scopeLabel } from './console-kit';
import { modelLabel } from './console-settings-ai-models';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { el } from './dom';
import { AuthError } from './http';
import { fetchMembers } from './members-api';
import { fetchOffers } from './offers';
import { captureBillingReturn } from './billing-return';
import { createLoadController } from './skeleton';
import { pageHeader } from './ui';

type ReturnMarker = 'checkout' | 'cancel';

const POLL_INTERVAL_MS = 2000;
const POLL_LIMIT_MS = 15_000;
const MEMBER_NOTE = 'Billing, invoices and payment methods are managed by the workspace owner.';

function readMarker(): ReturnMarker | null {
  try {
    const value = new URLSearchParams(window.location.search).get('billing');
    return value === 'checkout' || value === 'cancel' ? value : null;
  } catch {
    return null;
  }
}

async function soft<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return null;
  }
}

async function loadModel(ctx: ConsoleScreenContext): Promise<BillingModel | null> {
  const owner = !ctx.isMember();
  try {
    const [usage, state, members, offers, catalog] = await Promise.all([
      fetchUsage(),
      owner ? fetchBillingState() : Promise.resolve(null),
      owner ? soft(fetchMembers()) : Promise.resolve(null),
      owner ? soft(fetchOffers()) : Promise.resolve(null),
      owner ? soft(fetchModels()) : Promise.resolve(null)
    ]);
    return { usage, state, seats: members?.seats ?? null, offers, models: Array.isArray(catalog?.models) ? catalog.models : null };
  } catch (error) {
    if (error instanceof AuthError) {
      ctx.onAuthError();
      return null;
    }
    throw error;
  }
}

function mountBilling(ctx: ConsoleScreenContext): ConsoleScreenHandle {
  const marker = readMarker();
  captureBillingReturn();
  const root = el('div', { class: 'cx-page cxu-bill' });
  root.append(pageHeader({ title: 'billing & usage', scope: scopeLabel('account', null) }));
  const body = el('div', { class: 'cxu-bill-body' });
  let returnLine: HTMLElement | null = null;
  let pollTimer: number | undefined;
  let polling = false;

  const setReturn = (text: string): void => {
    if (!returnLine) {
      returnLine = el('p', { class: 'cxu-bill-return', role: 'status' });
      root.insertBefore(returnLine, body);
    }
    returnLine.textContent = text;
  };
  const stopPoll = (): void => {
    if (pollTimer !== undefined) window.clearInterval(pollTimer);
    pollTimer = undefined;
  };

  let refresh: (() => void) | null = null;
  ctx.status.subscribe(() => refresh?.());

  root.append(body);
  ctx.screen.append(root);
  if (marker === 'cancel') setReturn('Checkout was cancelled. Nothing was charged.');

  const paint = (loaded: BillingModel | null): void => {
    if (!loaded || !ctx.isCurrent()) {
      refresh = null;
      body.replaceChildren();
      return;
    }
    const model: BillingModel = loaded;
    const owner = !ctx.isMember();
    const kind = planKind(model.usage);
    const apps = (): AppCount | null => {
      const snapshot = ctx.status.snapshot();
      return snapshot.ready || snapshot.apps.limit !== null ? snapshot.apps : null;
    };
    const env: ActionEnv = { ctx, model, repaint: () => repaint() };
    let usageEl = buildUsage();
    let planEl = owner && kind !== 'beta' && purchasesAllowed(model) ? planSection(env, apps()) : null;

    function buildUsage(): HTMLElement {
      const section = el('section', { class: 'cxu-bill-usage' }, [
        el('h2', { class: 'cxu-bill-h2', text: 'This month' }),
        el('div', { class: 'cxu-bill-meters' }, usageMeters(model.usage))
      ]);
      const extra = limitMeters(model, apps());
      if (extra.length > 0) section.append(el('div', { class: 'cxu-bill-meters cxu-bill-limit-meters' }, extra));
      section.append(disclosure({ summary: 'by app', id: 'cxu-bill-apps', children: [appsTable(model.usage)] }));
      return section;
    }

    function repaint(): void {
      if (!ctx.isCurrent()) return;
      const nextUsage = buildUsage();
      usageEl.replaceWith(nextUsage);
      usageEl = nextUsage;
      const nextLimits = limitsLine(model, apps());
      if (limitsEl && nextLimits) limitsEl.replaceWith(nextLimits);
      else if (limitsEl) limitsEl.remove();
      else if (nextLimits) usageEl.after(nextLimits);
      limitsEl = nextLimits;
      if (betaEl) {
        const nextBeta = betaCard(model, apps());
        betaEl.replaceWith(nextBeta);
        betaEl = nextBeta;
      }
      if (planEl) {
        const nextPlan = planSection(env, apps());
        if (nextPlan) planEl.replaceWith(nextPlan);
        else planEl.remove();
        planEl = nextPlan;
      }
    }

    const sections: HTMLElement[] = [el('p', { class: 'cxu-bill-status', text: statusText(model.usage, model.state?.hasCustomer === true) }), usageEl];
    let limitsEl = limitsLine(model, apps());
    if (limitsEl) sections.push(limitsEl);
    let betaEl: HTMLElement | null = null;
    if (!owner) {
      sections.push(el('p', { class: 'cxu-bill-owner-note', text: MEMBER_NOTE }));
    } else if (kind === 'beta') {
      if (model.state?.hasCustomer === true) sections.push(purchasesOffLine(model));
      betaEl = betaCard(model, apps());
      sections.push(betaEl);
      sections.push(detailsFold(env));
    } else {
      if (planEl) sections.push(planEl);
      else if (!purchasesAllowed(model)) sections.push(purchasesOffLine(model));
      const credit = creditSection(env);
      if (credit) sections.push(credit);
      sections.push(detailsFold(env));
    }
    if (owner) {
      sections.push(disclosure({ summary: 'AI analysis by model', id: 'cxu-bill-models', children: [modelTable(model.usage, (id) => (model.models ? modelLabel(id, model.models) : null))] }));
      const alerts = alertsFold(env);
      if (alerts) sections.push(alerts);
      sections.push(box('p', { class: 'cxu-bill-storage-note' }, ["Storage per app lives in each app's ", el('a', { href: ctx.href({ page: 'settings', section: 'data' }), 'data-cx-nav': '', text: 'data settings' }), '.']));
    }
    body.replaceChildren(...sections);
    let shown = JSON.stringify(apps());
    refresh = () => {
      const next = JSON.stringify(apps());
      if (next === shown) return;
      shown = next;
      repaint();
    };
    if (marker === 'checkout' && owner && model.state && purchasesAllowed(model)) startPoll(model.state);
  };

  const controller = createLoadController<BillingModel | null>({
    container: body,
    shape: 'settings',
    loadingLabel: 'Loading billing and usage',
    failureText: 'Could not load billing and usage.',
    load: () => loadModel(ctx),
    render: paint
  });

  function startPoll(initial: BillingState): void {
    if (polling) return;
    polling = true;
    setReturn('Processing your payment…');
    const startedAt = Date.now();
    let busy = false;
    pollTimer = window.setInterval(() => {
      if (!ctx.isCurrent()) {
        stopPoll();
        return;
      }
      if (busy) return;
      if (Date.now() - startedAt >= POLL_LIMIT_MS) {
        stopPoll();
        setReturn('Still processing. Refresh in a moment to see the update.');
        return;
      }
      busy = true;
      fetchBillingState()
        .then((fresh) => {
          if (!ctx.isCurrent() || pollTimer === undefined) return;
          if (fresh.plan === initial.plan && fresh.balanceMicros === initial.balanceMicros) return;
          stopPoll();
          setReturn('Payment received.');
          void controller.run();
        })
        .catch((error: unknown) => {
          stopPoll();
          if (!ctx.isCurrent()) return;
          if (error instanceof AuthError) {
            ctx.onAuthError();
            return;
          }
          setReturn(consoleFailureText(error));
        })
        .finally(() => {
          busy = false;
        });
    }, POLL_INTERVAL_MS);
    ctx.signal.addEventListener('abort', stopPoll, { once: true });
  }

  void controller.run();
  return {
    destroy: () => {
      stopPoll();
      controller.dispose();
    }
  };
}

export const billingScreen: ConsoleScreen | null = {
  needsProject: false,
  mount: mountBilling
};
