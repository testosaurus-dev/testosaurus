// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle } from './console-test-kit';
import type { Fixture, FixtureRequest } from './console-test-kit';

const GB = 1024 * 1024 * 1024;
const SEARCH = '?ui=console&view=settings&section=billing';

let current: ScreenTest | null = null;

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
});

type Row = Record<string, unknown>;

function row(id: string, patch: Row = {}): Row {
  const base: Record<string, Row> = {
    submissions: { label: 'Submissions', unit: 'submission', usage: 15, included: 100, remaining: 85 },
    ai_reports: { label: 'AI-sorted reports', unit: 'report', usage: 12, included: 100, remaining: 88 },
    storage: { label: 'Storage', unit: 'GB-month', usage: 0.1, included: 1, remaining: 0.9 },
    ai: { label: 'AI usage', unit: '€', usage: 20_000, included: 1_000_000, remaining: 980_000 },
    seats: { label: 'Seats', unit: 'seat-month', usage: 1, included: 2, remaining: 1 }
  };
  return {
    id,
    kind: 'metered',
    description: '',
    usageLabel: '',
    chargedMicros: 0,
    period: '2026-10',
    alertThresholdPct: 80,
    alertable: true,
    behavior: '',
    requiredPlan: null,
    ...base[id],
    ...patch
  };
}

function accessOf(kind: 'standard' | 'beta' | 'internal', patch: Row = {}): Row {
  return {
    kind,
    storedKind: kind === 'standard' ? null : kind,
    active: true,
    internal: kind === 'internal',
    commercialPlan: 'free',
    effectivePlan: kind === 'standard' ? 'free' : 'pro',
    aiFundingSource: 'commercial',
    purchasesAllowed: kind === 'standard',
    expiresAt: null,
    sponsoredBalanceMicros: 0,
    sponsoredGrantedMicros: 0,
    ...patch
  };
}

const MODELS = [{ model: 'openai/gpt-4o-mini', events: 3, promptTokens: 1200, completionTokens: 300, micros: 20_000 }];
const HISTORY = [{ period: '2026-09', submissions: 120, chargedMicros: 0, charges: { submissions: 20_000, storage: 0, seats: 0, ai: 0, coding: 0 }, closedAt: '2026-10-01T00:00:00Z' }];

function freeUsage(patch: Row = {}): Row {
  return {
    period: '2026-10',
    plan: 'free',
    allowance: 100,
    submissions: 15,
    overageSubmissions: 0,
    storage: { usedBytes: 104_858, quotaBytes: GB, objectCount: 3 },
    balanceMicros: 0,
    promotionalMicros: 0,
    access: accessOf('standard'),
    billingMode: 'live',
    purchasesAllowed: true,
    projects: [{ name: 'Demo', submissions: 15 }, { name: 'Shop', submissions: 0 }],
    history: HISTORY,
    resources: [row('submissions'), row('ai_reports'), row('storage'), row('ai'), row('seats')],
    modelBreakdown: MODELS,
    ...patch
  };
}

function proUsage(patch: Row = {}): Row {
  return freeUsage({
    plan: 'pro',
    allowance: 10_000,
    access: accessOf('standard', { commercialPlan: 'pro', effectivePlan: 'pro' }),
    resources: [
      row('submissions', { included: 10_000, remaining: 9_985 }),
      row('ai_reports', { usage: 200, included: 1_000, remaining: 800 }),
      row('storage', { included: 25, remaining: 24.9 }),
      row('ai', { included: 5_000_000, remaining: 4_980_000 }),
      row('seats', { usage: 2, included: -1, remaining: null })
    ],
    ...patch
  });
}

function betaUsage(patch: Row = {}): Row {
  return freeUsage({
    plan: 'pro',
    allowance: 10_000,
    access: accessOf('beta', { expiresAt: '2026-12-31T23:59:59.000Z', sponsoredBalanceMicros: 10_000_000, sponsoredGrantedMicros: 10_000_000 }),
    purchasesAllowed: false,
    billingMode: 'beta',
    resources: [
      row('submissions', { included: 10_000, remaining: 9_985 }),
      row('ai_reports', { usage: 12, included: 1_000, remaining: 988 }),
      row('storage', { included: 25, remaining: 24.9 }),
      row('ai', { included: 5_000_000, remaining: 4_980_000 }),
      row('seats', { usage: 1, included: -1, remaining: null })
    ],
    ...patch
  });
}

function internalUsage(): Row {
  return freeUsage({
    plan: 'enterprise',
    allowance: -1,
    storage: { usedBytes: 5 * GB, quotaBytes: -1, objectCount: 3 },
    access: accessOf('internal'),
    purchasesAllowed: false,
    resources: [row('submissions', { included: -1, remaining: null }), row('ai_reports', { included: -1, remaining: null }), row('storage', { included: -1, remaining: null }), row('ai', { included: -1, remaining: null }), row('seats', { included: -1, remaining: null })]
  });
}

function billingState(patch: Row = {}): Row {
  return { plan: 'free', balanceMicros: 0, hasCustomer: false, billingMode: 'live', purchasesAllowed: true, ...patch };
}

const NO_CREDIT = { availableMicros: 0, reservedMicros: 0, grantedMicros: 0, spentMicros: 0, nextExpiresAt: null, grants: [] };

function offers(credit: Row = NO_CREDIT): Row {
  return { ownerId: 'u1', workspace: { ownerId: 'u1', promotionalCredit: credit }, promotionalCredit: credit, referral: null, sharing: { eligible: false, code: null, displayName: null, rewardedThisMonth: 0, referrals: [] } };
}

interface Setup {
  usage?: Row;
  state?: Row;
  seats?: Row;
  offers?: Row;
  member?: boolean;
  search?: string;
  apps?: { count: number; limit: number | null };
  width?: number;
  route?: (request: FixtureRequest) => { status: number; data: unknown } | undefined;
  failPaths?: string[];
  models?: Row[];
}

function fixtureOf(setup: Setup): Fixture {
  const fixture = createFixture({ usage: setup.usage ?? freeUsage() });
  fixture.responses['/api/billing/state'] = setup.state ?? billingState();
  fixture.responses['/api/members'] = { items: [], seats: setup.seats ?? { included: 2, occupied: 1, plan: 'free' } };
  fixture.responses['/api/offers'] = setup.offers ?? offers();
  if (setup.models) fixture.responses['/api/models'] = { default: 'openai/gpt-4o-mini', models: setup.models };
  if (setup.route) fixture.route = setup.route;
  if (setup.failPaths) fixture.failPaths = setup.failPaths;
  return fixture;
}

async function mount(setup: Setup = {}): Promise<ScreenTest> {
  const fixture = fixtureOf(setup);
  current = await mountScreenForTest(async () => (await import('./console-settings-billing')).billingScreen, {
    search: setup.search ?? SEARCH,
    fixture,
    member: setup.member,
    width: setup.width,
    snapshot: setup.apps ? { apps: setup.apps } : undefined
  });
  await settle();
  return current;
}

function page(test: ScreenTest): HTMLElement {
  return test.root.querySelector<HTMLElement>('.cxu-bill')!;
}

function meterOf(test: ScreenTest, label: string): HTMLElement {
  const found = Array.from(test.root.querySelectorAll<HTMLElement>('.cxu-bill .ui-meter')).find((node) => node.querySelector('.ui-meter-label')?.textContent === label);
  if (!found) throw new Error(`no meter ${label}`);
  return found;
}

function textOf(node: Element | null): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function buttonNamed(root: ParentNode, name: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((node) => textOf(node).replace(/\s*[a-z]$/, '') === name || textOf(node) === name);
  if (!found) throw new Error(`no button ${name}`);
  return found;
}

function activeOf(node: Node): Element | null {
  const root = node.getRootNode() as Document | ShadowRoot;
  return root.activeElement;
}

function requestsTo(test: ScreenTest, path: string, method = 'GET'): Array<{ url: string; method: string; body: unknown }> {
  return test.fixture.requests.filter((item) => item.url.split('?')[0] === path && item.method === method);
}

function openFold(test: ScreenTest, id: string): HTMLDetailsElement {
  const details = test.root.querySelector<HTMLDetailsElement>(`#${id}`)!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
  return details;
}

function stubAssign(): MockInstance<(url: string | URL) => void> {
  return vi.spyOn(window.location, 'assign').mockImplementation(() => undefined);
}


const FREE_LINE = 'Free · 1 app · you + 1 teammate · 100 reports a month, all AI-sorted · 90-day retention';
const PRO_LINE = 'Pro · EUR 9 a month, VAT included · 10 apps · unlimited teammates · 1,000 AI-sorted reports a month · 365-day retention';
const UPGRADE = 'Upgrade to Pro: EUR 9 a month, VAT included';

function assertNoRemovedControls(test: ScreenTest): void {
  const root = page(test);
  const words = /top.?up|overage|prepaid|extra usage|community discount|add credit|turn on|20\.30|30% (off|discount)/i;
  const allowed = root.querySelector('.cxu-bill-credit-line');
  const text = textOf(root).replace(textOf(allowed), '');
  expect(text).not.toMatch(words);
  expect(root.querySelectorAll('[data-extra], input[name="amount"], .cxu-bill-presets')).toHaveLength(0);
  expect(buttonsText(root)).not.toMatch(/credit|top|extra/i);
}

function buttonsText(root: ParentNode): string {
  return Array.from(root.querySelectorAll('button')).map((node) => textOf(node)).join(' | ');
}

describe('billing screen: plan cards and meters', () => {
  it('renders the Free card, the one primary and the customer meters', async () => {
    const test = await mount({ apps: { count: 1, limit: 1 } });
    const root = page(test);
    expect(textOf(root.querySelector('h1')).replace(/^›/, '')).toBe('billing & usage');
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Free plan · October 2026');
    const plan = root.querySelector<HTMLElement>('.cxu-bill-plan')!;
    expect(textOf(plan.querySelector('.cxu-bill-plan-text'))).toBe(FREE_LINE);
    const primaries = Array.from(root.querySelectorAll('.ui-btn-primary'));
    expect(primaries).toHaveLength(1);
    expect(textOf(primaries[0])).toContain(UPGRADE);
    expect(textOf(meterOf(test, 'Reports this month').querySelector('.ui-meter-value'))).toContain('15 of 100');
    expect(textOf(meterOf(test, 'AI-sorted this month').querySelector('.ui-meter-value'))).toContain('12 of 100');
    expect(meterOf(test, 'Storage')).not.toBeNull();
    expect(textOf(meterOf(test, 'Teammates').querySelector('.ui-meter-value'))).toBe('1 of 2');
    expect(() => meterOf(test, 'AI analysis')).toThrow();
    assertNoRemovedControls(test);
  });

  it('starts checkout from the upgrade button', async () => {
    const assign = stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/checkout' ? { status: 200, data: { url: 'https://checkout.stripe.test/pro' } } : undefined)
    });
    buttonNamed(page(test).querySelector('.cxu-bill-plan')!, UPGRADE).click();
    await settle();
    expect(requestsTo(test, '/api/billing/checkout', 'POST')[0].body).toMatchObject({ plan: 'pro' });
    expect(assign).toHaveBeenCalledWith('https://checkout.stripe.test/pro');
  });

  it('shows a failed checkout in plain words and keeps the page usable', async () => {
    const assign = stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/checkout' ? { status: 502, data: { error: 'upstream' } } : undefined)
    });
    const upgrade = buttonNamed(page(test).querySelector('.cxu-bill-plan')!, UPGRADE);
    upgrade.click();
    await settle();
    expect(textOf(page(test).querySelector('.cxu-bill-plan'))).toContain('✗ Something went wrong on our side. Try again in a minute.');
    expect(assign).not.toHaveBeenCalled();
    expect(upgrade.getAttribute('aria-busy')).toBeNull();
  });

  it('says what happens at the Free report limit', async () => {
    const test = await mount({ usage: freeUsage({ submissions: 100 }) });
    expect(textOf(meterOf(test, 'Reports this month'))).toContain('Free stops accepting reports at 100 a month. Upgrade to Pro to keep them coming.');
  });

  it('renders the Pro card, the Pro meters and no seat limit', async () => {
    const test = await mount({ usage: proUsage(), state: billingState({ plan: 'pro', hasCustomer: true }), apps: { count: 3, limit: 10 }, seats: { included: -1, occupied: 2, plan: 'pro' } });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Pro · October 2026');
    expect(textOf(root.querySelector('.cxu-bill-plan-text'))).toBe(PRO_LINE);
    expect(root.querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    expect(buttonNamed(root.querySelector('.cxu-bill-plan')!, 'Manage subscription')).toBeTruthy();
    expect(textOf(meterOf(test, 'Reports this month').querySelector('.ui-meter-value'))).toContain('15 of 10,000');
    expect(textOf(meterOf(test, 'AI-sorted this month').querySelector('.ui-meter-value'))).toContain('200 of 1,000');
    expect(textOf(meterOf(test, 'Apps').querySelector('.ui-meter-value'))).toBe('3 of 10');
    expect(() => meterOf(test, 'Teammates')).toThrow();
    expect(() => meterOf(test, 'AI analysis')).toThrow();
    assertNoRemovedControls(test);
  });

  it('says new reports wait for next month at the Pro AI-sorted limit', async () => {
    const usage = proUsage({ resources: [row('submissions', { included: 10_000 }), row('ai_reports', { usage: 1_000, included: 1_000, remaining: 0 }), row('storage', { included: 25 })] });
    const test = await mount({ usage, state: billingState({ plan: 'pro' }) });
    expect(textOf(meterOf(test, 'AI-sorted this month'))).toContain('New reports are stored and sorted from the 1st of next month.');
  });

  it('opens the Stripe portal from Manage subscription', async () => {
    const assign = stubAssign();
    const test = await mount({
      usage: proUsage(),
      state: billingState({ plan: 'pro', hasCustomer: true }),
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/portal' ? { status: 200, data: { url: 'https://billing.stripe.test/p' } } : undefined)
    });
    buttonNamed(page(test), 'Manage subscription').click();
    await settle();
    expect(assign).toHaveBeenCalledWith('https://billing.stripe.test/p');
  });

  it('writes the founder beta line, the beta facts and the same meters', async () => {
    const test = await mount({ usage: betaUsage(), state: billingState({ purchasesAllowed: false, billingMode: 'beta' }), apps: { count: 1, limit: 10 } });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Founder beta: Pro-level access free until Dec 31, 2026. No card needed.');
    expect(textOf(root.querySelector('.cxu-bill-beta-facts'))).toBe('10 apps · unlimited teammates · 10,000 reports a month · 1,000 AI-sorted');
    expect(textOf(meterOf(test, 'AI-sorted this month').querySelector('.ui-meter-value'))).toContain('12 of 1,000');
    expect(root.querySelector('.cxu-bill-plan')).toBeNull();
    expect(root.querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    assertNoRemovedControls(test);
  });

  it('shows internal accounts the AI analysis meter in euros and no plan card', async () => {
    const test = await mount({ usage: internalUsage(), apps: { count: 3, limit: null } });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Internal · October 2026');
    expect(root.querySelector('.cxu-bill-plan')).toBeNull();
    expect(root.querySelector('[data-unlimited="ai"]')).not.toBeNull();
    expect(root.querySelector('[data-unlimited="ai-reports"]')).not.toBeNull();
  });

  it('keeps the plan card on Enterprise', async () => {
    const test = await mount({ usage: freeUsage({ plan: 'enterprise' }), state: billingState({ plan: 'enterprise' }) });
    expect(textOf(page(test).querySelector('.cxu-bill-plan'))).toContain('Enterprise: agreed allowances');
  });

  it('hides the plan card when purchases are not allowed and says why', async () => {
    const test = await mount({ usage: freeUsage({ purchasesAllowed: false }), state: billingState({ purchasesAllowed: false }) });
    expect(page(test).querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    expect(textOf(page(test).querySelector('.cxu-bill-purchases-off'))).toContain('Purchases are currently unavailable');
  });
});

describe('billing screen: prepaid balance line', () => {
  it('shows one quiet line for a leftover balance and nothing for none', async () => {
    const test = await mount({ state: billingState({ balanceMicros: 12_500_000 }) });
    expect(textOf(page(test).querySelector('.cxu-bill-credit-line'))).toBe('Prepaid credit: EUR 12.50. It pays for managed coding runs.');
    expect(page(test).querySelectorAll('.cxu-bill-credit button, .cxu-bill-credit-line button')).toHaveLength(0);
    await test.destroy();
    const none = await mount();
    expect(page(none).querySelector('.cxu-bill-credit-line')).toBeNull();
  });
});

describe('billing screen: details, models and alerts', () => {
  it('folds history collapsed and lists past months without extra-report or charge columns', async () => {
    const test = await mount({ state: billingState({ plan: 'pro', hasCustomer: true }), usage: proUsage() });
    const details = page(test).querySelector<HTMLDetailsElement>('#cxu-bill-details')!;
    expect(details.open).toBe(false);
    openFold(test, 'cxu-bill-details');
    const text = textOf(details);
    expect(text).toContain('September 2026');
    expect(text).not.toMatch(/extra reports|charged/);
  });

  it('lists AI analysis by model without a cost column for customers and with one for internal', async () => {
    const customer = await mount({ usage: proUsage(), state: billingState({ plan: 'pro' }), models: [{ id: 'openai/gpt-4o-mini', label: 'GPT-4o mini' }] });
    openFold(customer, 'cxu-bill-models');
    expect(textOf(page(customer).querySelector('#cxu-bill-models'))).not.toContain('cost');
    await customer.destroy();
    const internal = await mount({ usage: internalUsage() });
    expect(textOf(page(internal).querySelector('#cxu-bill-models'))).toContain('cost');
  });

  it('offers usage alerts for the report meters but not the AI spend meter', async () => {
    const test = await mount({ usage: proUsage({ resources: [row('submissions', { included: 10_000 }), row('ai_reports', { included: 1_000 }), row('ai', { included: 5_000_000 })] }), state: billingState({ plan: 'pro' }) });
    openFold(test, 'cxu-bill-alerts');
    const names = Array.from(page(test).querySelectorAll('.cxu-bill-alert-name')).map((node) => textOf(node));
    expect(names).toEqual(['reports', 'AI-sorted reports']);
  });

  it('saves an alert threshold', async () => {
    const updated = row('submissions', { alertThresholdPct: 50 });
    const test = await mount({
      route: ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/usage/settings/submissions' ? { status: 200, data: updated } : undefined)
    });
    openFold(test, 'cxu-bill-alerts');
    const select = page(test).querySelector<HTMLSelectElement>('select[data-resource="submissions"]')!;
    select.value = '50';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(requestsTo(test, '/api/usage/settings/submissions', 'PATCH')[0].body).toEqual({ alertThresholdPct: 50 });
  });
});

describe('billing screen: members', () => {
  it('shows a member the status, the meters and the owner note only', async () => {
    const test = await mount({ member: true, usage: freeUsage({ balanceMicros: undefined, history: undefined, promotionalMicros: undefined }), apps: { count: 1, limit: 1 } });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Free plan · October 2026');
    expect(meterOf(test, 'Reports this month')).not.toBeNull();
    expect(textOf(root)).toContain('Billing, invoices and payment methods are managed by the workspace owner.');
    for (const selector of ['.cxu-bill-plan', '.cxu-bill-credit-line', '#cxu-bill-details', '#cxu-bill-alerts', '.ui-btn-primary']) expect(root.querySelector(selector), selector).toBeNull();
    for (const path of ['/api/billing/state', '/api/members', '/api/offers']) expect(requestsTo(test, path), path).toHaveLength(0);
  });
});

describe('billing screen: loading and failure', () => {
  it('fetches usage, billing state, members and offers in parallel on mount', async () => {
    const test = await mount();
    for (const path of ['/api/usage', '/api/billing/state', '/api/members', '/api/offers']) expect(requestsTo(test, path), path).toHaveLength(1);
  });

  it('shows a retry block when usage cannot load', async () => {
    const test = await mount({ failPaths: ['/api/usage'] });
    expect(test.root.querySelector('.cxu-bill .load-error')).not.toBeNull();
    expect(page(test).querySelector('.cxu-bill-usage')).toBeNull();
    expect(page(test).querySelector('h1')).not.toBeNull();
  });

  it('still renders the page when members or offers cannot load, and leaves out the seat count it does not have', async () => {
    const test = await mount({ usage: freeUsage({ resources: [row('submissions')] }), failPaths: ['/api/members', '/api/offers'] });
    expect(page(test).querySelector('.cxu-bill-usage')).not.toBeNull();
    expect(() => meterOf(test, 'Teammates')).toThrow();
  });

  it('sends an expired session to the auth handler once', async () => {
    const fixture = fixtureOf({});
    current = await mountScreenForTest(async () => (await import('./console-settings-billing')).billingScreen, { search: SEARCH, fixture });
    fixture.route = () => ({ status: 401, data: { error: 'unauthorized' } });
    await current.remount();
    await settle();
    expect(current.calls.authErrors).toBe(1);
  });

  it('declares itself a page that needs no app', async () => {
    const { billingScreen } = await import('./console-settings-billing');
    expect(billingScreen?.needsProject).toBe(false);
  });
});

describe('billing screen: returning from Stripe', () => {
  const PAID = billingState({ plan: 'pro', balanceMicros: 5_000_000 });

  function pollRoute(after: Row | null): { route: Setup['route']; calls: () => number } {
    let count = 0;
    return {
      route: ({ url }) => {
        if (url.pathname !== '/api/billing/state') return undefined;
        count += 1;
        return { status: 200, data: count > 1 && after ? after : billingState() };
      },
      calls: () => count
    };
  }

  async function mountFake(setup: Setup): Promise<ScreenTest> {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    return mount(setup);
  }

  it('clears ?billing= without a new history entry and says nothing for an unknown marker', async () => {
    const before = window.history.length;
    const test = await mount({ search: `${SEARCH}&billing=bogus` });
    expect(window.location.search).not.toContain('billing=');
    expect(window.history.length).toBe(before);
    expect(page(test).querySelector('.cxu-bill-return')).toBeNull();
  });

  it('polls after checkout until the plan or balance changes, then reloads the page data', async () => {
    const { route, calls } = pollRoute(PAID);
    const before = window.history.length;
    const test = await mountFake({ search: `${SEARCH}&billing=checkout`, route });
    expect(window.location.search).not.toContain('billing=');
    expect(window.history.length).toBe(before);
    expect(textOf(page(test).querySelector('.cxu-bill-return'))).toBe('Processing your payment…');
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(calls()).toBeGreaterThanOrEqual(2);
    expect(textOf(page(test).querySelector('.cxu-bill-return'))).toBe('Payment received.');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(requestsTo(test, '/api/usage')).toHaveLength(2);
  });

  it('gives up after 15 seconds with the plain message', async () => {
    const { route, calls } = pollRoute(null);
    const test = await mountFake({ search: `${SEARCH}&billing=checkout`, route });
    await vi.advanceTimersByTimeAsync(16_000);
    await settle();
    expect(textOf(page(test).querySelector('.cxu-bill-return'))).toBe('Still processing. Refresh in a moment to see the update.');
    const seen = calls();
    expect(seen).toBeLessThanOrEqual(9);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls()).toBe(seen);
  });

  it('stops polling and says so plainly when a poll request fails', async () => {
    let count = 0;
    const test = await mountFake({
      search: `${SEARCH}&billing=checkout`,
      route: ({ url }) => {
        if (url.pathname !== '/api/billing/state') return undefined;
        count += 1;
        return count > 1 ? { status: 500, data: { error: 'down' } } : { status: 200, data: billingState() };
      }
    });
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(textOf(page(test).querySelector('.cxu-bill-return'))).toBe('Something went wrong on our side. Try again in a minute.');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(count).toBe(2);
  });

  it('stops polling when the screen goes away', async () => {
    const { route, calls } = pollRoute(null);
    const test = await mountFake({ search: `${SEARCH}&billing=checkout`, route });
    await vi.advanceTimersByTimeAsync(2000);
    const seen = calls();
    await test.destroy();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls()).toBe(seen);
  });

  it('says a cancelled checkout charged nothing and does not poll', async () => {
    const { route, calls } = pollRoute(PAID);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const test = await mount({ search: `${SEARCH}&billing=cancel`, route });
    expect(textOf(page(test).querySelector('.cxu-bill-return'))).toBe('Checkout was cancelled. Nothing was charged.');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls()).toBe(1);
    expect(window.location.search).not.toContain('billing=');
  });
});
