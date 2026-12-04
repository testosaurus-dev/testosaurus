import { openPortal, startCheckout, updateResourceSettings } from './billing-api';
import type { UsageResourceRow } from './billing-api';
import { box, creditText, historyTable, meteredRows, planKind, purchasesAllowed, resourceName } from './console-billing-parts';
import type { BillingModel } from './console-billing-parts';
import { consoleFailureText } from './console-form';
import { disclosure, statusLine } from './console-kit';
import type { ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { AuthError } from './http';
import { FREE_PLAN_LINE, PRO_PLAN_LINE, UPGRADE_LABEL } from './plan-copy';
import { buildPromotionalCredit } from './views-offers';
import { button, setButtonLoading } from './ui';

export interface ActionEnv {
  ctx: ConsoleScreenContext;
  model: BillingModel;
  repaint: () => void;
}

const THRESHOLDS: ReadonlyArray<number> = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

export function redirectTo(url: string): void {
  window.location.assign(url);
}

function replaceRow(model: BillingModel, updated: UsageResourceRow): void {
  const rows = model.usage.resources ?? [];
  model.usage.resources = rows.map((row) => (row.id === updated.id ? { ...row, ...updated } : row));
}

export function purchasesOffLine(model: BillingModel): HTMLElement {
  const { usage, state } = model;
  const kind = planKind(usage);
  const customer = state?.hasCustomer === true;
  const text = usage.billingMode === 'beta' || state?.billingMode === 'beta'
    ? customer
      ? 'Purchases are disabled during the beta. Manage your existing subscription or payment method in Stripe.'
      : 'Purchases are disabled during the beta. No card or automatic charges.'
    : kind === 'internal' || kind === 'beta'
      ? customer
        ? 'Your access is sponsored. Manage your existing subscription or payment method in Stripe.'
        : 'Your access is sponsored. No card or automatic charges.'
      : 'Purchases are currently unavailable. Please contact support if you need help with billing.';
  return el('p', { class: 'cxu-bill-purchases-off', text });
}

function manageLink(env: ActionEnv, status: ReturnType<typeof statusLine>): HTMLElement {
  const manage = button({ label: 'Manage subscription', variant: 'link' });
  manage.classList.add('cxu-bill-manage');
  manage.addEventListener('click', () => {
    status.info('Opening Stripe…');
    setButtonLoading(manage, true);
    openPortal()
      .then(({ url }) => redirectTo(url))
      .catch((error: unknown) => {
        if (error instanceof AuthError) {
          env.ctx.onAuthError();
          return;
        }
        status.error(consoleFailureText(error));
      })
      .finally(() => setButtonLoading(manage, false));
  });
  return manage;
}

export function manageRow(env: ActionEnv): HTMLElement {
  const status = statusLine();
  return el('div', { class: 'cxu-bill-plan-actions' }, [manageLink(env, status), status.element]);
}

export function planSection(env: ActionEnv): HTMLElement | null {
  const { model, ctx } = env;
  const kind = planKind(model.usage);
  if (kind === 'internal' || kind === 'beta') return null;
  const status = statusLine();
  const children: Node[] = [];
  const customer = model.state?.hasCustomer === true;
  if (kind === 'free') {
    children.push(el('p', { class: 'cxu-bill-plan-text', text: FREE_PLAN_LINE }));
    const actions = el('div', { class: 'cxu-bill-plan-actions' });
    if (purchasesAllowed(model)) {
      const upgrade = button({ label: UPGRADE_LABEL, variant: 'primary' });
      upgrade.addEventListener('click', () => {
        status.info('Redirecting to Stripe…');
        setButtonLoading(upgrade, true);
        startCheckout('pro')
          .then(({ url }) => redirectTo(url))
          .catch((error: unknown) => {
            if (error instanceof AuthError) {
              ctx.onAuthError();
              return;
            }
            status.error(consoleFailureText(error));
          })
          .finally(() => setButtonLoading(upgrade, false));
      });
      actions.append(upgrade);
    }
    if (customer) actions.append(manageLink(env, status));
    if (actions.childElementCount > 0) children.push(actions);
  } else if (kind === 'enterprise') {
    children.push(el('p', { class: 'cxu-bill-plan-text', text: 'Enterprise: agreed allowances and support terms. Contact us for plan changes.' }));
  } else {
    children.push(el('p', { class: 'cxu-bill-plan-text', text: PRO_PLAN_LINE }));
    if (customer) children.push(el('div', { class: 'cxu-bill-plan-actions' }, [manageLink(env, status)]));
  }
  children.push(status.element);
  return box('section', { class: 'cxu-bill-plan' }, [el('h2', { class: 'cxu-bill-h2', text: 'Plan' }), ...children]);
}

export function creditLine(model: BillingModel): HTMLElement | null {
  const balance = model.state?.balanceMicros;
  if (typeof balance !== 'number' || !(balance > 0)) return null;
  return el('p', { class: 'cxu-bill-credit-line', text: `Prepaid credit: ${creditText(balance)}. It pays for managed coding runs.` });
}

function thresholdOptions(current: number): number[] {
  return THRESHOLDS.includes(current) ? [...THRESHOLDS] : [...THRESHOLDS, current].sort((a, b) => a - b);
}

function alertRow(env: ActionEnv, row: UsageResourceRow, status: ReturnType<typeof statusLine>): HTMLElement {
  const select = el('select', { class: 'cxu-bill-select', 'data-resource': row.id });
  for (const pct of thresholdOptions(row.alertThresholdPct)) select.append(el('option', { value: String(pct), text: pct === 0 ? 'off' : `${pct}%` }));
  select.value = String(row.alertThresholdPct);
  let previous = select.value;
  select.addEventListener('change', () => {
    const next = select.value;
    select.disabled = true;
    status.clear();
    updateResourceSettings(row.id, { alertThresholdPct: Number(next) })
      .then((updated) => {
        replaceRow(env.model, updated);
        previous = String(updated.alertThresholdPct);
        select.value = previous;
        status.saved();
      })
      .catch((error: unknown) => {
        select.value = previous;
        if (error instanceof AuthError) {
          env.ctx.onAuthError();
          return;
        }
        status.error(consoleFailureText(error));
      })
      .finally(() => {
        select.disabled = false;
      });
  });
  return el('label', { class: 'cxu-bill-alert-row' }, [
    el('span', { class: 'cxu-bill-alert-name', text: resourceName(row) }),
    el('span', { class: 'cxu-bill-alert-hint', text: 'email me at' }),
    select
  ]);
}

export function alertsFold(env: ActionEnv): HTMLElement | null {
  const internal = planKind(env.model.usage) === 'internal';
  const rows = meteredRows(env.model.usage).filter((row) => row.alertable && (internal || row.id !== 'ai'));
  if (rows.length === 0) return null;
  const status = statusLine();
  return disclosure({ summary: 'usage alerts', id: 'cxu-bill-alerts', children: [...rows.map((row) => alertRow(env, row, status)), status.element] });
}

export function detailsFold(env: ActionEnv): HTMLElement {
  const { model } = env;
  const body = el('div', { class: 'cxu-bill-details' });
  const credit = model.offers?.workspace.promotionalCredit;
  if (credit && (credit.availableMicros > 0 || credit.reservedMicros > 0 || credit.grantedMicros > 0 || credit.grants.length > 0)) {
    body.append(el('div', { class: 'cxu-bill-promo' }, [buildPromotionalCredit(credit)]));
  }
  if (model.usage.history) {
    body.append(el('section', { class: 'cxu-bill-history' }, [el('h3', { text: 'past months' }), historyTable(model.usage.history)]));
  }
  return disclosure({ summary: 'history', id: 'cxu-bill-details', children: [body] });
}
