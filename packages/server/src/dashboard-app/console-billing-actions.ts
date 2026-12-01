import { isPostPaidResource } from '../monetization';
import { openPortal, startCheckout, startTopup, updateBalanceAlerts, updateResourceSettings } from './billing-api';
import type { UsageResourceRow } from './billing-api';
import { appCount, box, countText, discountLines, euroText, historyTable, meteredRows, planKind, promotionalOf, purchasesAllowed, resourceName } from './console-billing-parts';
import type { AppCount, BillingModel } from './console-billing-parts';
import { consoleFailureText, guardedForm } from './console-form';
import { disclosure, statusLine, toggleRow } from './console-kit';
import type { ConsoleScreenContext } from './console-screen';
import { el, formatDate, formatEuros, formatSignedEuros } from './dom';
import { AuthError } from './http';
import { openModal } from './modal';
import type { ModalHandle } from './modal';
import { PAUSE_RULE, keepAcceptingText } from './overage-pause';
import { buildPromotionalCredit } from './views-offers';
import { button, field, setButtonDisabled, setButtonLoading } from './ui';

export interface ActionEnv {
  ctx: ConsoleScreenContext;
  model: BillingModel;
  repaint: () => void;
}

const TOPUP_PRESETS: ReadonlyArray<{ label: string; micros: number }> = [
  { label: '€10', micros: 10_000_000 },
  { label: '€25', micros: 25_000_000 },
  { label: '€50', micros: 50_000_000 }
];

const AMOUNT_ERROR = 'Enter an amount from €10 to €10,000 with up to two decimals.';
const MIN_CENTS = 1000;
const MAX_CENTS = 1_000_000;
const MICROS_PER_CENT = 10_000;
const AMOUNT_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;
const THRESHOLDS: ReadonlyArray<number> = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

export function redirectTo(url: string): void {
  window.location.assign(url);
}

export function amountMicros(text: string): number | null {
  const match = AMOUNT_PATTERN.exec(text.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < MIN_CENTS || cents > MAX_CENTS) return null;
  return cents * MICROS_PER_CENT;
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
      : 'Purchases are disabled during the beta. No card, top-ups or automatic charges.'
    : kind === 'internal' || kind === 'beta'
      ? customer
        ? 'Your access is sponsored. Manage your existing subscription or payment method in Stripe.'
        : 'Your access is sponsored. No card, top-ups or automatic charges.'
      : 'Purchases are currently unavailable. Please contact support if you need help with billing.';
  return el('p', { class: 'cxu-bill-purchases-off', text });
}

function freePlanText(model: BillingModel, apps: AppCount | null): string {
  const parts: string[] = [];
  const limit = appCount(apps)?.limit ?? null;
  if (limit !== null) parts.push(`${countText(limit)} ${limit === 1 ? 'app' : 'apps'}`);
  if (typeof model.usage.allowance === 'number' && model.usage.allowance > 0) parts.push(`${countText(model.usage.allowance)} reports a month`);
  const ai = (model.usage.resources ?? []).find((row) => row.id === 'ai');
  if (ai && ai.included > 0) parts.push(`${formatEuros(ai.included)} of AI analysis`);
  return `${parts.length > 0 ? `Free: ${parts.join(', ')}.` : 'Free plan.'} Pauses at the limit.`;
}

function rateSentence(row: UsageResourceRow): string {
  const name = resourceName(row);
  const head = name.charAt(0).toUpperCase() + name.slice(1);
  const rate = row.rateMicros !== null && row.rateMicros > 0 ? formatEuros(row.rateMicros) : null;
  if (row.id === 'submissions') return `${head} beyond ${countText(row.included)} cost ${rate ?? 'the listed rate'} each, drawn from your credit.`;
  if (row.id === 'storage') return `${head} beyond ${countText(row.included)} GB costs ${rate ?? 'the listed rate'} per GB a month, drawn from your credit.`;
  if (row.id === 'seats') return `${head} beyond ${countText(row.included)} cost ${rate ?? 'the listed rate'} each a month, drawn from your credit.`;
  if (row.id === 'ai') return `${head} beyond ${euroText(row.included)} is charged at the model's cost plus the platform fee, drawn from your credit.`;
  return `Usage beyond the included amount is charged at ${rate ?? 'the listed rate'}, drawn from your credit.`;
}

function focusExtraButton(root: ParentNode, id: string): void {
  const next = root.querySelector<HTMLElement>(`[data-extra="${id}"] button`);
  if (next) next.focus();
}

async function applyExtraUsage(env: ActionEnv, row: UsageResourceRow, allowed: boolean, opener: HTMLElement, focusNow: boolean): Promise<void> {
  const updated = await updateResourceSettings(row.id, { overageAllowed: allowed });
  const root = opener.getRootNode() as ParentNode;
  replaceRow(env.model, updated);
  env.ctx.toast(`Extra usage is ${allowed ? 'on' : 'off'} for ${resourceName(row)}`, 'done');
  env.repaint();
  if (focusNow) focusExtraButton(root, row.id);
}

function confirmExtraUsage(env: ActionEnv, row: UsageResourceRow, opener: HTMLElement): void {
  const root = opener.getRootNode() as ParentNode;
  openModal({
    eyebrow: 'extra usage',
    title: `Turn on extra usage for ${resourceName(row)}?`,
    body: isPostPaidResource(row.id) ? [el('p', { text: rateSentence(row) }), el('p', { text: PAUSE_RULE })] : [el('p', { text: rateSentence(row) })],
    labels: { close: 'Close', cancel: 'cancel', confirm: 'turn on', actionFailed: 'Could not turn on extra usage.' },
    opener,
    onClose: (reason) => {
      if (reason === 'confirm') focusExtraButton(root, row.id);
    },
    onConfirm: async () => {
      try {
        await applyExtraUsage(env, row, true, opener, false);
      } catch (error) {
        if (error instanceof AuthError) {
          env.ctx.onAuthError();
          return;
        }
        throw new Error(consoleFailureText(error));
      }
    }
  });
}

function extraLine(env: ActionEnv, row: UsageResourceRow, status: ReturnType<typeof statusLine>): HTMLElement {
  const on = row.overageAllowed;
  const toggle = button({ label: on ? 'turn off' : 'turn on', variant: 'link', size: 'dense', ariaLabel: `turn ${on ? 'off' : 'on'} extra usage for ${resourceName(row)}` });
  toggle.addEventListener('click', () => {
    if (!on) {
      confirmExtraUsage(env, row, toggle);
      return;
    }
    status.clear();
    setButtonLoading(toggle, true);
    applyExtraUsage(env, row, false, toggle, true).catch((error: unknown) => {
      setButtonLoading(toggle, false);
      if (error instanceof AuthError) {
        env.ctx.onAuthError();
        return;
      }
      status.error(consoleFailureText(error));
    });
  });
  return box('p', { class: 'cxu-bill-extra', 'data-extra': row.id }, [
    el('span', {
      text: on && row.overageBlocked === true
        ? `${resourceName(row)}: extra usage is on but paused. Add credit to ${keepAcceptingText([row.id])}`
        : `${resourceName(row)}: extra usage is ${on ? 'on' : 'off'}`
    }),
    ' · ',
    toggle
  ]);
}

export function planSection(env: ActionEnv, apps: AppCount | null): HTMLElement | null {
  const { model, ctx } = env;
  const kind = planKind(model.usage);
  const status = statusLine();
  const children: Node[] = [];
  if (kind === 'free') {
    const upgrade = button({ label: 'upgrade to pro', variant: 'primary' });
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
    const compare = el('a', { class: 'cxu-bill-compare', href: '/pricing', target: '_blank', rel: 'noopener noreferrer', text: 'compare plans ↗' });
    children.push(
      el('p', { class: 'cxu-bill-plan-text', text: freePlanText(model, apps) }),
      el('div', { class: 'cxu-bill-plan-actions' }, [upgrade, compare])
    );
  } else if (kind === 'enterprise') {
    children.push(el('p', { class: 'cxu-bill-plan-text', text: 'Enterprise: agreed allowances and support terms. Contact us for plan changes.' }));
  } else {
    const rows = meteredRows(model.usage).filter((row) => row.overageAvailable);
    for (const row of rows) children.push(extraLine(env, row, status));
  }
  if (children.length === 0) return null;
  children.push(status.element);
  return box('section', { class: 'cxu-bill-plan' }, [el('h2', { class: 'cxu-bill-h2', text: 'Plan' }), ...children]);
}

function openTopup(env: ActionEnv, opener: HTMLElement): void {
  const { ctx, model } = env;
  let pending = false;
  let handle: ModalHandle | null = null;
  const presets = TOPUP_PRESETS.map((preset) => button({ label: preset.label, variant: 'secondary', onClick: () => void buyPreset(preset.micros) }));
  const amount = field({
    id: 'cxu-bill-amount',
    name: 'amount',
    label: 'amount in euros',
    hint: '€10 to €10,000, up to two decimals.',
    validate: (value) => (amountMicros(value) === null ? AMOUNT_ERROR : null)
  });
  amount.input.setAttribute('inputmode', 'decimal');
  amount.input.setAttribute('autocomplete', 'off');
  const submit = button({ label: 'continue to stripe', variant: 'primary', type: 'submit' });
  const form = guardedForm({
    fields: [amount],
    submit,
    ariaLabel: 'custom amount',
    successText: null,
    onAuthError: () => {
      ctx.onAuthError();
      handle?.close();
    },
    onSubmit: async (values) => {
      const micros = amountMicros(values.amount);
      if (micros === null || pending) return;
      pending = true;
      try {
        const { url } = await startTopup(micros);
        redirectTo(url);
      } finally {
        pending = false;
      }
    }
  });
  async function buyPreset(micros: number): Promise<void> {
    if (pending || form.busy()) return;
    pending = true;
    handle?.setError('');
    for (const node of presets) setButtonDisabled(node, true);
    try {
      const { url } = await startTopup(micros);
      redirectTo(url);
    } catch (error) {
      if (error instanceof AuthError) {
        ctx.onAuthError();
        handle?.close();
        return;
      }
      handle?.setError(consoleFailureText(error));
    } finally {
      pending = false;
      for (const node of presets) setButtonDisabled(node, false);
    }
  }
  const intro = planKind(model.usage) === 'free'
    ? 'Credit pays for coding runs.'
    : 'Credit pays for coding runs and, with extra usage on, for usage beyond what your plan includes.';
  const vat = 'VAT is added at checkout where it applies; you get the full amount you pick as credit.';
  handle = openModal({
    eyebrow: 'add credit',
    title: 'Add credit',
    size: 'form',
    body: [el('p', { class: 'cxu-bill-modal-text', text: intro }), el('p', { class: 'cxu-bill-modal-text', text: vat }), el('div', { class: 'cxu-bill-presets' }, presets), form.root],
    labels: { close: 'Close', cancel: 'cancel', confirm: 'add credit', actionFailed: 'Could not start the payment.' },
    opener,
    onConfirm: () => undefined
  });
  handle.confirmButton.remove();
}

function balanceAlerts(env: ActionEnv, status: ReturnType<typeof statusLine>): HTMLElement | null {
  const current = env.model.usage.balanceAlerts;
  if (typeof current !== 'boolean') return null;
  const row = toggleRow({
    id: 'cxu-bill-balance-alerts',
    label: 'Email me when credit runs low',
    checked: current,
    onChange: (checked) => {
      row.input.disabled = true;
      status.clear();
      updateBalanceAlerts(checked)
        .then((saved) => {
          row.set(saved.balanceAlerts);
          status.saved();
        })
        .catch((error: unknown) => {
          row.set(!checked);
          if (error instanceof AuthError) {
            env.ctx.onAuthError();
            return;
          }
          status.error(consoleFailureText(error));
        })
        .finally(() => {
          row.input.disabled = false;
        });
    }
  });
  return row.root;
}

export function creditSection(env: ActionEnv): HTMLElement | null {
  const { model } = env;
  const balance = model.state?.balanceMicros;
  if (typeof balance !== 'number') return null;
  const allowed = purchasesAllowed(model);
  if (!allowed && (balance <= 0 || planKind(model.usage) === 'beta' || planKind(model.usage) === 'internal')) return null;
  const promo = promotionalOf(model);
  const promoText = promo.micros > 0 ? ` · ${euroText(promo.micros)} promotional${promo.expiresAt ? ` until ${formatDate(promo.expiresAt, { utc: true })}` : ''}` : '';
  const owed = balance < 0;
  const line = box('p', { class: 'cxu-bill-credit-line' }, [
    el('span', { class: 'cxu-bill-credit-amount', text: owed ? formatSignedEuros(balance) : euroText(balance) }),
    `${owed ? ' owed from a refunded or disputed payment; your next credit covers it first' : ' credit'}${promoText}`
  ]);
  const head = el('div', { class: 'cxu-bill-credit-head' }, [line]);
  const status = statusLine();
  const children: Node[] = [head];
  if (allowed) {
    const add = button({ label: 'add credit', variant: 'secondary' });
    add.addEventListener('click', () => openTopup(env, add));
    head.append(add);
  }
  const discount = discountLines(model.state);
  if (discount) children.push(discount);
  if (allowed) {
    const alerts = balanceAlerts(env, status);
    if (alerts) children.push(alerts);
  }
  children.push(status.element);
  const node = el('section', { class: 'cxu-bill-credit', 'aria-label': 'credit' });
  node.append(...children);
  return node;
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
  const rows = meteredRows(env.model.usage).filter((row) => row.alertable);
  if (rows.length === 0) return null;
  const status = statusLine();
  return disclosure({ summary: 'usage alerts', id: 'cxu-bill-alerts', children: [...rows.map((row) => alertRow(env, row, status)), status.element] });
}

const RECEIPTS_LINE = 'Receipts and invoices for purchases come from Link by email or, where Stripe invoices in our name, from Stripe.';

export function detailsFold(env: ActionEnv): HTMLElement {
  const { ctx, model } = env;
  const body = el('div', { class: 'cxu-bill-details' }, [el('p', { class: 'cxu-bill-receipts muted', text: RECEIPTS_LINE })]);
  const state = model.state;
  if (state?.hasCustomer) {
    const portal = button({ label: 'manage card and invoices in Stripe', variant: 'secondary' });
    const status = statusLine();
    portal.addEventListener('click', () => {
      status.info('Opening Stripe…');
      setButtonLoading(portal, true);
      openPortal()
        .then(({ url }) => redirectTo(url))
        .catch((error: unknown) => {
          if (error instanceof AuthError) {
            ctx.onAuthError();
            return;
          }
          status.error(consoleFailureText(error));
        })
        .finally(() => setButtonLoading(portal, false));
    });
    body.append(el('div', { class: 'cxu-bill-portal' }, [portal, status.element]));
  }
  const credit = model.offers?.workspace.promotionalCredit;
  if (credit && (credit.availableMicros > 0 || credit.reservedMicros > 0 || credit.grantedMicros > 0 || credit.grants.length > 0)) {
    body.append(el('div', { class: 'cxu-bill-promo' }, [buildPromotionalCredit(credit)]));
  }
  if (model.usage.history) {
    body.append(el('section', { class: 'cxu-bill-history' }, [el('h3', { text: 'past months' }), historyTable(model.usage.history)]));
  }
  return disclosure({ summary: 'invoices and history', id: 'cxu-bill-details', children: [body] });
}
