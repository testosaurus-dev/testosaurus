// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle } from './console-test-kit';
import type { Fixture, FixtureRequest } from './console-test-kit';
import { PAUSE_RULE } from './overage-pause';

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
    storage: { label: 'Storage', unit: 'GB-month', usage: 0.1, included: 1, remaining: 0.9 },
    ai: { label: 'AI usage', unit: '€', usage: 20_000, included: 1_000_000, remaining: 980_000 },
    seats: { label: 'Seats', unit: 'seat-month', usage: 1, included: 1, remaining: 0 }
  };
  return {
    id,
    kind: 'metered',
    description: '',
    usageLabel: '',
    overageUnits: 0,
    rateMicros: null,
    estimatedOverageMicros: 0,
    chargedMicros: 0,
    period: '2026-10',
    overageAllowed: false,
    overageAvailable: false,
    policy: 'stop',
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
const HISTORY = [{ period: '2026-09', submissions: 120, overageSubmissions: 20, chargedMicros: 20_000, charges: { submissions: 20_000, storage: 0, seats: 0, ai: 0, coding: 0 }, closedAt: '2026-10-01T00:00:00Z' }];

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
    balanceAlerts: false,
    access: accessOf('standard'),
    billingMode: 'live',
    purchasesAllowed: true,
    projects: [{ name: 'Demo', submissions: 15 }, { name: 'Shop', submissions: 0 }],
    history: HISTORY,
    resources: [row('submissions'), row('storage'), row('ai'), row('seats')],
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
      row('submissions', { included: 10_000, remaining: 9_985, rateMicros: 1_000, overageAvailable: true }),
      row('storage', { included: 25, remaining: 24.9, rateMicros: 200_000, overageAvailable: true }),
      row('ai', { included: 3_000_000, remaining: 2_980_000, rateMicros: 1, overageAvailable: true }),
      row('seats', { usage: 2, included: 5, remaining: 3, rateMicros: 5_000_000, overageAvailable: true })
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
      row('storage', { included: 25, remaining: 24.9 }),
      row('ai', { included: 3_000_000, remaining: 2_980_000, policy: 'overage' }),
      row('seats', { usage: 1, included: 5, remaining: 4 })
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
    resources: [row('submissions', { included: -1, remaining: null }), row('storage', { included: -1, remaining: null }), row('ai', { included: -1, remaining: null }), row('seats', { included: -1, remaining: null })]
  });
}

function billingState(patch: Row = {}): Row {
  return { plan: 'free', balanceMicros: 0, hasCustomer: false, billingMode: 'live', purchasesAllowed: true, communityDiscount: null, ...patch };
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
  fixture.responses['/api/members'] = { items: [], seats: setup.seats ?? { included: 1, occupied: 1, rateMicros: null, overageAllowed: false, plan: 'free' } };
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

describe('billing screen: page frame and order', () => {
  it('renders the free page in the order of spec 4.17 with the one primary', async () => {
    const test = await mount();
    const root = page(test);
    expect(textOf(root.querySelector('h1')).replace(/^›/, '')).toBe('billing & usage');
    expect(textOf(root.querySelector('.ui-page-scope'))).toBe('account · all apps');
    const order = ['.cxu-bill-status', '.cxu-bill-usage', '.cxu-bill-limits', '.cxu-bill-plan', '.cxu-bill-credit', '#cxu-bill-details', '#cxu-bill-models', '#cxu-bill-alerts', '.cxu-bill-storage-note'];
    const found = order.map((selector) => {
      const node = root.querySelector(selector);
      expect(node, selector).not.toBeNull();
      return node!;
    });
    for (let index = 1; index < found.length; index++) {
      expect(found[index - 1].compareDocumentPosition(found[index]) & Node.DOCUMENT_POSITION_FOLLOWING, order[index]).toBeTruthy();
    }
    const primaries = Array.from(root.querySelectorAll('.ui-btn-primary'));
    expect(primaries).toHaveLength(1);
    expect(textOf(primaries[0])).toContain('upgrade to pro');
    expect(root.textContent).not.toContain('Usage & billing');
  });

  it('writes the status line per plan', async () => {
    let test = await mount();
    expect(textOf(page(test).querySelector('.cxu-bill-status'))).toBe('Free plan · October 2026');
    test = await mount({ usage: proUsage(), state: billingState({ plan: 'pro' }) });
    expect(textOf(page(test).querySelector('.cxu-bill-status'))).toBe('Pro · October 2026');
    test = await mount({ usage: internalUsage() });
    expect(textOf(page(test).querySelector('.cxu-bill-status'))).toBe('Internal · October 2026');
    test = await mount({ usage: betaUsage() });
    expect(textOf(page(test).querySelector('.cxu-bill-status'))).toBe('Beta: Pro until Dec 31, 2026. No card, no automatic charge.');
  });

  it('does not claim a renewal date the data does not have', async () => {
    const test = await mount({ usage: proUsage(), state: billingState({ plan: 'pro' }) });
    expect(textOf(page(test).querySelector('.cxu-bill-status'))).not.toContain('renews');
  });

  it('keeps scrubbed words out of the page', async () => {
    for (const setup of [{}, { usage: proUsage(), state: billingState({ plan: 'pro', hasCustomer: true }) }, { usage: betaUsage() }]) {
      const test = await mount(setup);
      const clone = page(test).cloneNode(true) as HTMLElement;
      clone.querySelector('.cxu-bill-details')?.remove();
      const text = textOf(clone);
      for (const banned of [/Overage/, /Stops at limit/, /Prepaid balance/, /ubmission/, /roject/, /Workspace storage/]) expect(text, String(banned)).not.toMatch(banned);
    }
  });
});

describe('billing screen: usage meters', () => {
  it('shows reports, AI analysis and storage as meters with honest values', async () => {
    const test = await mount();
    const reports = meterOf(test, 'reports');
    expect(textOf(reports.querySelector('.ui-meter-value'))).toBe('15 of 100 · 15%');
    expect(textOf(reports.querySelector('.ui-meter-foot'))).toBe('resets Nov 1');
    const ai = meterOf(test, 'AI analysis');
    expect(textOf(ai.querySelector('.ui-meter-value'))).toBe('€0.02 of €1.00 · 2%');
    expect(textOf(ai.querySelector('.ui-meter-foot'))).toBe('resets Nov 1');
    const storage = meterOf(test, 'storage');
    expect(textOf(storage.querySelector('.ui-meter-value'))).toBe('0.1 MB of 1 GB · <1%');
    expect(storage.querySelector('.ui-meter-foot')).toBeNull();
    expect(textOf(page(test).querySelector('.cxu-bill-usage h2'))).toBe('This month');
  });

  it('shows euro meters in cents and below one cent as <€0.01', async () => {
    const sub = await mount({ usage: freeUsage({ resources: [row('submissions'), row('storage'), row('ai', { usage: 2560, included: 3_000_000 }), row('seats')] }) });
    expect(textOf(meterOf(sub, 'AI analysis').querySelector('.ui-meter-value'))).toBe('<€0.01 of €3.00 · <1%');
    const none = await mount({ usage: freeUsage({ resources: [row('submissions'), row('storage'), row('ai', { usage: 0, included: 3_000_000 }), row('seats')] }) });
    expect(textOf(meterOf(none, 'AI analysis').querySelector('.ui-meter-value'))).toBe('€0.00 of €3.00 · 0%');
    const cents = await mount({ usage: freeUsage({ resources: [row('submissions'), row('storage'), row('ai', { usage: 14_999, included: 1_000_000 }), row('seats')] }) });
    expect(textOf(meterOf(cents, 'AI analysis').querySelector('.ui-meter-value'))).toBe('€0.01 of €1.00 · 1%');
    const almost = await mount({ usage: freeUsage({ resources: [row('submissions'), row('storage'), row('ai', { usage: 2_996_000, included: 3_000_000 }), row('seats')] }) });
    expect(textOf(meterOf(almost, 'AI analysis').querySelector('.ui-meter-value'))).toMatch(/^€2\.99 of €3\.00 · /);
  });

  it('writes a tiny storage use as <0.1 MB rather than 0 MB, and exactly zero as 0 MB', async () => {
    const tiny = await mount({ usage: freeUsage({ storage: { usedBytes: 40_000, quotaBytes: GB, objectCount: 1 } }) });
    expect(textOf(meterOf(tiny, 'storage').querySelector('.ui-meter-value'))).toBe('<0.1 MB of 1 GB · <1%');
    expect(meterOf(tiny, 'storage').getAttribute('data-nonzero')).toBe('true');
    const zero = await mount({ usage: freeUsage({ storage: { usedBytes: 0, quotaBytes: GB, objectCount: 0 } }) });
    expect(textOf(meterOf(zero, 'storage').querySelector('.ui-meter-value'))).toBe('0 MB of 1 GB · 0%');
  });

  it('never rounds a non-zero value to 0% and keeps a visible minimum', async () => {
    const test = await mount({ usage: freeUsage({ allowance: 1000, submissions: 1 }) });
    const reports = meterOf(test, 'reports');
    expect(textOf(reports.querySelector('.ui-meter-value'))).toBe('1 of 1,000 · <1%');
    expect(reports.getAttribute('data-nonzero')).toBe('true');
    const zero = await mount({ usage: freeUsage({ submissions: 0 }) });
    const empty = meterOf(zero, 'reports');
    expect(textOf(empty.querySelector('.ui-meter-value'))).toBe('0 of 100 · 0%');
    expect(empty.getAttribute('data-nonzero')).toBeNull();
  });

  it('marks a full meter and says what happens at the limit', async () => {
    const test = await mount({ usage: freeUsage({ submissions: 100 }) });
    const reports = meterOf(test, 'reports');
    expect(reports.getAttribute('data-full')).toBe('true');
    expect(textOf(reports.querySelector('.ui-meter-value'))).toBe('100 of 100 · 100%');
    expect(textOf(reports.querySelector('.ui-meter-foot'))).toBe('limit reached · resets Nov 1');
    expect(meterOf(test, 'AI analysis').getAttribute('data-full')).toBeNull();
  });

  it('does not call a meter full while extra usage is on', async () => {
    const usage = proUsage({
      submissions: 10_000,
      resources: [row('submissions', { usage: 10_000, included: 10_000, remaining: 0, rateMicros: 1_000, overageAvailable: true, overageAllowed: true, policy: 'overage' }), row('ai', { included: 3_000_000 }), row('seats', { included: 5 })]
    });
    const test = await mount({ usage, state: billingState({ plan: 'pro' }) });
    expect(textOf(meterOf(test, 'reports').querySelector('.ui-meter-foot'))).toBe('included amount used · extra usage on · resets Nov 1');
  });

  it('says extra usage is paused until credit is added when the server blocks it', async () => {
    const usage = proUsage({
      submissions: 10_000,
      resources: [row('submissions', { usage: 10_000, included: 10_000, remaining: 0, rateMicros: 1_000, overageAvailable: true, overageAllowed: true, overageBlocked: true, policy: 'overage' }), row('ai', { included: 3_000_000 }), row('seats', { included: 5 })]
    });
    const test = await mount({ usage, state: billingState({ plan: 'pro' }) });
    expect(textOf(meterOf(test, 'reports').querySelector('.ui-meter-foot'))).toBe('included amount used · extra usage paused until you add credit · resets Nov 1');
    expect(textOf(page(test).querySelector('[data-extra="submissions"]'))).toBe(
      'reports: extra usage is on but paused. Add credit to keep accepting reports over your plan · turn off'
    );
  });

  it('says credit covers the rest when funded AI analysis passes its included amount', async () => {
    const usage = betaUsage({ resources: [row('submissions', { included: 10_000 }), row('ai', { usage: 3_000_000, included: 3_000_000, remaining: 0, policy: 'overage' })] });
    const test = await mount({ usage });
    expect(textOf(meterOf(test, 'AI analysis').querySelector('.ui-meter-foot'))).toBe('included amount used · credit covers the rest · resets Nov 1');
  });

  it('shows unlimited resources with the used value and no bar', async () => {
    const test = await mount({ usage: internalUsage() });
    for (const label of ['reports', 'storage']) {
      expect(test.root.querySelectorAll('.cxu-bill .ui-meter')).toHaveLength(0);
      expect(textOf(page(test).querySelector(`[data-unlimited="${label}"]`))).toContain('no limit');
    }
    expect(textOf(page(test).querySelector('[data-unlimited="storage"]'))).toBe('storage 5 GB · no limit');
    expect(page(test).querySelector('[data-unlimited] .ui-meter-track')).toBeNull();
  });

  it('holds the per-app report counts in a fold', async () => {
    const test = await mount();
    const fold = page(test).querySelector('#cxu-bill-apps')!;
    expect(textOf(fold.querySelector('summary'))).toContain('by app');
    expect(textOf(fold)).toContain('Demo');
    expect(textOf(fold)).toContain('Shop');
  });

  it('falls back to the top-level fields when resources are missing', async () => {
    const test = await mount({ usage: freeUsage({ resources: undefined }) });
    expect(textOf(meterOf(test, 'reports').querySelector('.ui-meter-value'))).toBe('15 of 100 · 15%');
    expect(page(test).textContent).not.toContain('AI analysis €');
  });
});

describe('billing screen: plan limits', () => {
  it('prints the plan limits as one line with the Free sentence on Free', async () => {
    const test = await mount({ apps: { count: 1, limit: 1 } });
    expect(textOf(page(test).querySelector('.cxu-bill-limits'))).toBe('seats 1 of 1 · apps 1 of 1 · Free includes one app and one seat');
  });

  it('waits for the app count before claiming one, then fills it in', async () => {
    const test = await mount({ usage: betaUsage(), seats: { included: 5, occupied: 1, rateMicros: null, overageAllowed: false, plan: 'pro' } });
    test.setSnapshot({ ready: false, apps: { count: 0, limit: null } });
    await test.remount();
    await settle();
    expect(textOf(page(test).querySelector('.cxu-bill-limits'))).not.toContain('apps');
    expect(textOf(page(test).querySelector('.cxu-bill-beta'))).not.toMatch(/apps/);
    test.setSnapshot({ ready: true, apps: { count: 1, limit: 10 } });
    await settle();
    expect(textOf(page(test).querySelector('.cxu-bill-beta'))).toContain('10 apps · 5 seats');
    expect(textOf(meterOf(test, 'apps').querySelector('.ui-meter-value'))).toBe('1 of 10');
  });

  it('leaves the Free sentence off elsewhere and drops "of" for an unlimited app count', async () => {
    const test = await mount({ usage: internalUsage(), apps: { count: 3, limit: null }, seats: { included: -1, occupied: 1, rateMicros: null, overageAllowed: false, plan: 'enterprise' } });
    expect(textOf(page(test).querySelector('.cxu-bill-limits'))).toBe('seats 1 · apps 3');
  });

  it('turns seats and apps above one into meters on Pro, and a count at its limit is not a warning', async () => {
    const test = await mount({ usage: proUsage(), state: billingState({ plan: 'pro' }), apps: { count: 10, limit: 10 }, seats: { included: 5, occupied: 5, rateMicros: 5_000_000, overageAllowed: false, plan: 'pro' } });
    const seats = meterOf(test, 'seats');
    expect(textOf(seats.querySelector('.ui-meter-value'))).toBe('5 of 5');
    expect(seats.getAttribute('data-full')).toBeNull();
    const apps = meterOf(test, 'apps');
    expect(textOf(apps.querySelector('.ui-meter-value'))).toBe('10 of 10');
    expect(apps.getAttribute('data-full')).toBeNull();
    expect(page(test).querySelector('.cxu-bill-limits')).toBeNull();
  });

  it('reads seats from the usage resources for a member', async () => {
    const test = await mount({ member: true, usage: freeUsage({ balanceMicros: undefined }), apps: { count: 1, limit: 1 } });
    expect(textOf(page(test).querySelector('.cxu-bill-limits'))).toContain('apps 1 of 1');
    expect(requestsTo(test, '/api/members')).toHaveLength(0);
  });
});

describe('billing screen: plan block', () => {
  it('describes Free from the data and starts checkout from the one primary', async () => {
    const assign = stubAssign();
    const test = await mount({
      apps: { count: 1, limit: 1 },
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/checkout' ? { status: 200, data: { url: 'https://checkout.stripe.test/pro' } } : undefined)
    });
    const plan = page(test).querySelector<HTMLElement>('.cxu-bill-plan')!;
    expect(textOf(plan)).toContain('Free: 1 app, 100 reports a month, €1 of AI analysis. Pauses at the limit.');
    const compare = Array.from(plan.querySelectorAll<HTMLAnchorElement>('a')).find((link) => textOf(link).startsWith('compare plans'))!;
    expect(compare.getAttribute('href')).toBe('/pricing');
    expect(compare.getAttribute('target')).toBe('_blank');
    expect(compare.getAttribute('rel')).toContain('noopener');
    buttonNamed(plan, 'upgrade to pro').click();
    await settle();
    expect(requestsTo(test, '/api/billing/checkout', 'POST')[0].body).toMatchObject({ plan: 'pro' });
    expect(assign).toHaveBeenCalledWith('https://checkout.stripe.test/pro');
  });

  it('shows a failed checkout in plain words and keeps the page usable', async () => {
    const assign = stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/checkout' ? { status: 502, data: { error: 'upstream' } } : undefined)
    });
    const upgrade = buttonNamed(page(test).querySelector('.cxu-bill-plan')!, 'upgrade to pro');
    upgrade.click();
    await settle();
    expect(textOf(page(test).querySelector('.cxu-bill-plan'))).toContain('✗ Something went wrong on our side. Try again in a minute.');
    expect(assign).not.toHaveBeenCalled();
    expect(upgrade.getAttribute('aria-busy')).toBeNull();
  });

  it('leaves out the app count when the limit is not known', async () => {
    const test = await mount({ apps: { count: 1, limit: null } });
    expect(textOf(page(test).querySelector('.cxu-bill-plan'))).toContain('Free: 100 reports a month, €1 of AI analysis. Pauses at the limit.');
  });

  it('shows extra usage switches on Pro and confirms with the rate before turning one on', async () => {
    const updated = row('submissions', { included: 10_000, remaining: 0, rateMicros: 1_000, overageAvailable: true, overageAllowed: true, policy: 'overage' });
    const test = await mount({
      usage: proUsage(),
      state: billingState({ plan: 'pro' }),
      route: ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/usage/settings/submissions' ? { status: 200, data: updated } : undefined)
    });
    const line = page(test).querySelector<HTMLElement>('[data-extra="submissions"]')!;
    expect(textOf(line)).toBe('reports: extra usage is off · turn on');
    expect(page(test).querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    const opener = buttonNamed(line, 'turn on');
    expect(opener.getAttribute('aria-label')).toBe('turn on extra usage for reports');
    expect(Array.from(page(test).querySelectorAll('[data-extra] button')).map((node) => node.getAttribute('aria-label'))).toEqual(
      Array.from(page(test).querySelectorAll('[data-extra]')).map((node) => `turn on extra usage for ${textOf(node).split(':')[0]}`)
    );
    opener.click();
    await settle();
    const modal = test.root.querySelector('[aria-modal="true"]')!;
    expect(textOf(modal)).toContain('Reports beyond 10,000 cost €0.001 each, drawn from your credit.');
    expect(textOf(modal)).toContain(PAUSE_RULE);
    expect(requestsTo(test, '/api/usage/settings/submissions', 'PATCH')).toHaveLength(0);
    modal.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    expect(requestsTo(test, '/api/usage/settings/submissions', 'PATCH')[0].body).toEqual({ overageAllowed: true });
    expect(textOf(page(test).querySelector('[data-extra="submissions"]'))).toBe('reports: extra usage is on · turn off');
    expect(test.root.querySelector('[aria-modal="true"]')).toBeNull();
    const after = page(test).querySelector<HTMLElement>('[data-extra="submissions"] button')!;
    expect(after.getAttribute('aria-label')).toBe('turn off extra usage for reports');
    expect(activeOf(after)).toBe(after);
  });

  it('turns extra usage off without a confirm and reports a failure plainly', async () => {
    const on = row('submissions', { included: 10_000, rateMicros: 1_000, overageAvailable: true, overageAllowed: true, policy: 'overage' });
    const usage = proUsage({ resources: [on, row('ai', { included: 3_000_000 }), row('seats', { included: 5 })] });
    let fail = true;
    const test = await mount({
      usage,
      state: billingState({ plan: 'pro' }),
      route: ({ method, url }) => {
        if (method !== 'PATCH' || url.pathname !== '/api/usage/settings/submissions') return undefined;
        if (fail) return { status: 422, data: { error: '[body.overageAllowed] must be a boolean' } };
        return { status: 200, data: { ...on, overageAllowed: false, policy: 'stop' } };
      }
    });
    buttonNamed(page(test).querySelector('[data-extra="submissions"]')!, 'turn off').click();
    await settle();
    expect(test.root.querySelector('[aria-modal="true"]')).toBeNull();
    expect(requestsTo(test, '/api/usage/settings/submissions', 'PATCH')[0].body).toEqual({ overageAllowed: false });
    expect(textOf(page(test).querySelector('.cxu-bill-plan'))).toContain('✗ Must be a boolean.');
    expect(textOf(page(test).querySelector('.cxu-bill-plan'))).not.toContain('[body');
    fail = false;
    buttonNamed(page(test).querySelector('[data-extra="submissions"]')!, 'turn off').click();
    await settle();
    expect(textOf(page(test).querySelector('[data-extra="submissions"]'))).toBe('reports: extra usage is off · turn on');
    const turnedOn = page(test).querySelector<HTMLElement>('[data-extra="submissions"] button')!;
    expect(turnedOn.getAttribute('aria-label')).toBe('turn on extra usage for reports');
    expect(activeOf(turnedOn)).toBe(turnedOn);
  });

  it('hides the plan and credit blocks when purchases are not allowed', async () => {
    const usage = freeUsage({ purchasesAllowed: false, billingMode: 'beta' });
    const test = await mount({ usage, state: billingState({ purchasesAllowed: false, billingMode: 'beta' }) });
    expect(page(test).querySelector('.cxu-bill-plan')).toBeNull();
    expect(textOf(page(test))).not.toContain('add credit');
    expect(page(test).querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    expect(textOf(page(test).querySelector('.cxu-bill-purchases-off'))).toBe('Purchases are disabled during the beta. No card, top-ups or automatic charges.');
    expect(page(test).querySelector('#cxu-bill-details')).not.toBeNull();
  });
});

describe('billing screen: credit', () => {
  it('shows the credit balance once, with promotional credit and the community discount', async () => {
    const credit = { ...NO_CREDIT, availableMicros: 5_000_000, grantedMicros: 5_000_000, nextExpiresAt: '2026-12-01T00:00:00Z' };
    const discount = { percentOff: 30, durationMonths: 12, redeemBy: '2027-03-01T00:00:00Z', activatedAt: null, endsAt: null, status: 'eligible' };
    const test = await mount({ state: billingState({ balanceMicros: 1_500_000, communityDiscount: discount }), offers: offers(credit) });
    const text = textOf(page(test));
    expect((text.match(/credit/g) ?? []).length).toBeGreaterThan(0);
    expect(textOf(page(test).querySelector('.cxu-bill-credit'))).toContain('€1.50 credit · €5.00 promotional until Dec 1, 2026');
    expect(page(test).querySelectorAll('.cxu-bill-credit')).toHaveLength(1);
    expect((text.match(/€1\.50 credit/g) ?? []).length).toBe(1);
    expect(textOf(page(test).querySelector('.cxu-bill-offers'))).toContain('30% off the first year of your first Pro subscription.');
    expect(textOf(page(test).querySelector('.cxu-bill-offers'))).toContain('Redeem by Mar 1, 2027.');
  });

  it('starts a top-up from each preset with the amount in micros', async () => {
    const assign = stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/topup' ? { status: 200, data: { url: 'https://checkout.stripe.test/topup' } } : undefined)
    });
    expect(textOf(page(test).querySelector('.cxu-bill-credit'))).toContain('€0.00 credit');
    for (const [label, micros] of [['€10', 10_000_000], ['€25', 25_000_000], ['€50', 50_000_000]] as const) {
      buttonNamed(page(test).querySelector('.cxu-bill-credit')!, 'add credit').click();
      await settle();
      const modal = test.root.querySelector('[aria-modal="true"]')!;
      expect(textOf(modal.querySelector('.mdl-title'))).toBe('Add credit');
      expect(textOf(modal.querySelector('.mdl-eyebrow'))).toBe('add credit');
      buttonNamed(modal, label).click();
      await settle();
      expect(requestsTo(test, '/api/billing/topup', 'POST').at(-1)!.body).toMatchObject({ micros });
      expect(assign).toHaveBeenLastCalledWith('https://checkout.stripe.test/topup');
      test.root.querySelector<HTMLButtonElement>('.mdl-close')?.click();
      await settle();
    }
  });

  it('offers exactly the €10, €25 and €50 presets', async () => {
    const test = await mount();
    buttonNamed(page(test).querySelector('.cxu-bill-credit')!, 'add credit').click();
    await settle();
    const presets = Array.from(test.root.querySelectorAll('[aria-modal="true"] .cxu-bill-presets button')).map((node) => textOf(node));
    expect(presets).toEqual(['€10', '€25', '€50']);
    expect(textOf(test.root.querySelector('[aria-modal="true"] #cxu-bill-amount-hint'))).toBe('€10 to €10,000, up to two decimals.');
  });

  it.each([['free', freeUsage()], ['pro', proUsage()]] as const)('says VAT is added at checkout before the presets on %s', async (_name, usage) => {
    const test = await mount({ usage, state: billingState({ plan: _name }) });
    buttonNamed(page(test).querySelector('.cxu-bill-credit')!, 'add credit').click();
    await settle();
    const modal = test.root.querySelector('[aria-modal="true"]')!;
    const vat = Array.from(modal.querySelectorAll('p')).find((node) => textOf(node).includes('VAT is added at checkout where it applies; you get the full amount you pick as credit.'));
    expect(vat).toBeDefined();
    const presets = modal.querySelector('.cxu-bill-presets')!;
    expect(vat!.compareDocumentPosition(presets) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows a negative balance as an amount owed and never as zero', async () => {
    const test = await mount({ state: billingState({ balanceMicros: -4_200_000 }) });
    const line = textOf(page(test).querySelector('.cxu-bill-credit-line'));
    expect(line).toContain('−€4.20 owed from a refunded or disputed payment; your next credit covers it first');
    expect(line).not.toContain('€0.00');
  });

  it('validates a custom amount from €10 to €10,000 with up to two decimals', async () => {
    const assign = stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/topup' ? { status: 200, data: { url: 'https://checkout.stripe.test/custom' } } : undefined)
    });
    buttonNamed(page(test).querySelector('.cxu-bill-credit')!, 'add credit').click();
    await settle();
    const modal = test.root.querySelector('[aria-modal="true"]')!;
    const input = modal.querySelector<HTMLInputElement>('input[name="amount"]')!;
    expect(textOf(modal.querySelector('label[for="' + input.id + '"]'))).toContain('amount in euros');
    const form = modal.querySelector<HTMLFormElement>('form')!;
    for (const bad of ['9.99', '4.99', '10000.01', '12.345', 'abc', '', '-5']) {
      input.value = bad;
      form.requestSubmit();
      await settle();
      expect(textOf(modal.querySelector('.field-error')), bad).toContain('Enter an amount from €10 to €10,000 with up to two decimals.');
    }
    expect(requestsTo(test, '/api/billing/topup', 'POST')).toHaveLength(0);
    input.value = '12.5';
    form.requestSubmit();
    await settle();
    expect(requestsTo(test, '/api/billing/topup', 'POST')[0].body).toMatchObject({ micros: 12_500_000 });
    expect(assign).toHaveBeenCalledWith('https://checkout.stripe.test/custom');
  });

  it('accepts the two ends of the custom range', async () => {
    stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/topup' ? { status: 200, data: { url: 'https://checkout.stripe.test/c' } } : undefined)
    });
    for (const [text, micros] of [['10', 10_000_000], ['10000', 10_000_000_000], ['10.05', 10_050_000]] as const) {
      buttonNamed(page(test).querySelector('.cxu-bill-credit')!, 'add credit').click();
      await settle();
      const modal = test.root.querySelector('[aria-modal="true"]')!;
      modal.querySelector<HTMLInputElement>('input[name="amount"]')!.value = text;
      modal.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await settle();
      expect(requestsTo(test, '/api/billing/topup', 'POST').at(-1)!.body).toMatchObject({ micros });
      test.root.querySelector<HTMLButtonElement>('.mdl-close')?.click();
      await settle();
    }
  });

  it('shows a failed top-up in the dialog in plain words', async () => {
    stubAssign();
    const test = await mount({
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/topup' ? { status: 503, data: { error: 'stripe down' } } : undefined)
    });
    buttonNamed(page(test).querySelector('.cxu-bill-credit')!, 'add credit').click();
    await settle();
    const modal = test.root.querySelector('[aria-modal="true"]')!;
    buttonNamed(modal, '€10').click();
    await settle();
    expect(textOf(modal.querySelector('.mdl-error'))).toBe('Something went wrong on our side. Try again in a minute.');
  });

  it('hides add credit when purchases are not allowed', async () => {
    const test = await mount({ state: billingState({ purchasesAllowed: false }) });
    expect(page(test).querySelector('.cxu-bill-credit')?.textContent ?? '').not.toContain('add credit');
  });

  it('saves the low-credit email switch', async () => {
    const test = await mount({
      route: ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/usage/settings/balance' ? { status: 200, data: { balanceAlerts: true } } : undefined)
    });
    const input = page(test).querySelector<HTMLInputElement>('input#cxu-bill-balance-alerts')!;
    expect(textOf(page(test).querySelector('label[for="cxu-bill-balance-alerts"]'))).toBe('Email me when credit runs low');
    expect(input.checked).toBe(false);
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(requestsTo(test, '/api/usage/settings/balance', 'PATCH')[0].body).toEqual({ alertThresholdPct: 80 });
    expect(input.checked).toBe(true);
  });

  it('puts the switch back and says why when saving fails', async () => {
    const test = await mount({ route: ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/usage/settings/balance' ? { status: 500, data: { error: 'x' } } : undefined) });
    const input = page(test).querySelector<HTMLInputElement>('input#cxu-bill-balance-alerts')!;
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(input.checked).toBe(false);
    expect(textOf(page(test).querySelector('.cxu-bill-credit'))).toContain('Something went wrong on our side.');
  });
});

describe('billing screen: details, models and alerts', () => {
  const RECEIPTS = 'Receipts and invoices for purchases come from Link by email or, where Stripe invoices in our name, from Stripe.';

  it('folds invoices and history collapsed, with no form, invoice list, top-ups or monthly credit', async () => {
    const test = await mount({ state: billingState({ plan: 'pro', hasCustomer: true }), usage: proUsage() });
    const details = page(test).querySelector<HTMLDetailsElement>('#cxu-bill-details')!;
    expect(details.open).toBe(false);
    expect(textOf(details.querySelector('summary'))).toContain('invoices and history');
    openFold(test, 'cxu-bill-details');
    await settle();
    expect(details.querySelector('input[name="name"]')).toBeNull();
    const text = textOf(details);
    for (const gone of ['Invoice history', 'automatic top-ups', 'Monthly credit']) expect(text).not.toContain(gone);
    expect(text).toContain('manage card and invoices in Stripe');
    expect(test.fixture.requests.filter((item) => item.url.includes('/api/billing/accounting') || item.url.includes('/api/billing/funding'))).toHaveLength(0);
  });

  it('starts the fold with the Link receipts line for free, beta and customer owners', async () => {
    const free = await mount();
    const freeBody = page(free).querySelector('#cxu-bill-details .cxu-bill-details')!;
    expect(textOf(freeBody.firstElementChild)).toBe(RECEIPTS);
    expect(freeBody.firstElementChild!.classList.contains('cxu-bill-receipts')).toBe(true);
    await free.destroy();
    const beta = await mount({ usage: betaUsage(), state: billingState({ plan: 'free', purchasesAllowed: false, billingMode: 'beta' }) });
    const betaBody = page(beta).querySelector('#cxu-bill-details .cxu-bill-details')!;
    expect(textOf(betaBody.firstElementChild)).toBe(RECEIPTS);
    expect(betaBody.querySelector('.cxu-bill-portal')).toBeNull();
    await beta.destroy();
    const customer = await mount({ usage: proUsage(), state: billingState({ plan: 'pro', hasCustomer: true }) });
    const body = page(customer).querySelector('#cxu-bill-details .cxu-bill-details')!;
    expect(textOf(body.children[0])).toBe(RECEIPTS);
    expect(body.children[1].classList.contains('cxu-bill-portal')).toBe(true);
  });

  it('shows Redeem by on a saved offer that has a deadline and the old text without one', async () => {
    const saved = { percentOff: 30, durationMonths: 12, status: 'waiting_for_billing', activatedAt: null, endsAt: null };
    const dated = await mount({ state: billingState({ communityDiscount: { ...saved, redeemBy: '2027-03-01T00:00:00Z' } }) });
    expect(textOf(page(dated).querySelector('.cxu-bill-offers'))).toContain('Purchases are currently unavailable. Redeem by Mar 1, 2027.');
    await dated.destroy();
    const undated = await mount({ state: billingState({ communityDiscount: { ...saved, redeemBy: null } }) });
    expect(textOf(page(undated).querySelector('.cxu-bill-offers'))).toContain('Purchases are currently unavailable. Your redemption deadline will be set after beta access ends and live billing is available.');
  });

  it('opens the Stripe portal from the fold', async () => {
    const assign = stubAssign();
    const test = await mount({
      state: billingState({ plan: 'pro', hasCustomer: true }),
      usage: proUsage(),
      route: ({ method, url }) => (method === 'POST' && url.pathname === '/api/billing/portal' ? { status: 200, data: { url: 'https://billing.stripe.test/p' } } : undefined)
    });
    openFold(test, 'cxu-bill-details');
    buttonNamed(page(test).querySelector('#cxu-bill-details')!, 'manage card and invoices in Stripe').click();
    await settle();
    expect(requestsTo(test, '/api/billing/portal', 'POST')).toHaveLength(1);
    expect(assign).toHaveBeenCalledWith('https://billing.stripe.test/p');
  });

  it('leaves the Stripe portal out without a customer', async () => {
    const test = await mount();
    expect(textOf(page(test).querySelector('#cxu-bill-details'))).not.toContain('manage card and invoices in Stripe');
  });

  it('lists past months in a table inside the fold', async () => {
    const test = await mount();
    const table = page(test).querySelector('#cxu-bill-details table.cxk-table')!;
    const cells = Array.from(table.querySelectorAll('tbody td')).map((cell) => textOf(cell));
    expect(cells).toEqual(['September 2026', '120', '20', '€0.02']);
    expect(Array.from(table.querySelectorAll('th')).map((cell) => textOf(cell))).toEqual(['month', 'reports', 'extra reports', 'charged']);
  });

  it('shows the model table only in its own fold, with the model id in mono', async () => {
    const test = await mount();
    const fold = page(test).querySelector('#cxu-bill-models')!;
    expect(textOf(fold.querySelector('summary'))).toContain('AI analysis by model');
    expect(textOf(fold.querySelector('summary'))).not.toContain('by task');
    expect(Array.from(fold.querySelectorAll('th')).map((cell) => textOf(cell))).toEqual(['model', 'AI calls', 'tokens in', 'tokens out', 'cost']);
    const cells = Array.from(fold.querySelectorAll('tbody td')).map((cell) => textOf(cell));
    expect(cells).toEqual(['openai/gpt-4o-mini', '3', '1,200', '300', '€0.02']);
    expect(fold.querySelector('td .cxu-bill-mono')).not.toBeNull();
    const clone = page(test).cloneNode(true) as HTMLElement;
    clone.querySelector('#cxu-bill-models')?.remove();
    expect(clone.textContent).not.toContain('gpt-4o-mini');
  });

  it('names a model by its catalogue label, the way the AI analysis page does, and keeps the id for one the catalogue lacks', async () => {
    const test = await mount({
      usage: freeUsage({ modelBreakdown: [...MODELS, { model: 'retired/old-model', events: 1, promptTokens: 1, completionTokens: 1, micros: 1_000 }] }),
      models: [{ id: 'openai/gpt-4o-mini', label: 'GPT-4o mini', owner: 'openai', inMicrosPerTok: 1, outMicrosPerTok: 1, vision: true, structuredOutput: true, free: false }]
    });
    const names = Array.from(page(test).querySelectorAll('#cxu-bill-models tbody tr')).map((tr) => textOf(tr.querySelector('td:first-child')));
    expect(names).toEqual(['GPT-4o mini', 'retired/old-model']);
  });

  it('still lists the models by id when the catalogue does not load', async () => {
    const test = await mount({ failPaths: ['/api/models'] });
    expect(textOf(page(test).querySelector('#cxu-bill-models tbody td'))).toBe('openai/gpt-4o-mini');
  });

  it('writes sub-cent model costs as <€0.01 and every other cost in cents', async () => {
    const test = await mount({
      usage: freeUsage({
        modelBreakdown: [
          { model: 'a/tiny', events: 1, promptTokens: 10, completionTokens: 5, micros: 1_234 },
          { model: 'b/zero', events: 1, promptTokens: 0, completionTokens: 0, micros: 0 },
          { model: 'c/cent', events: 2, promptTokens: 100, completionTokens: 50, micros: 10_000 },
          { model: 'd/mid', events: 4, promptTokens: 900, completionTokens: 90, micros: 1_234_567 }
        ]
      })
    });
    const costs = Array.from(page(test).querySelectorAll('#cxu-bill-models tbody tr')).map((tr) => textOf(tr.querySelector('td:last-child')));
    expect(costs).toEqual(['<€0.01', '€0.00', '€0.01', '€1.23']);
  });

  it('keeps every classic-class rule of the details fold under its container and free of colour literals', async () => {
    const { consoleBillingStyles } = await import('./console-billing-styles');
    expect(consoleBillingStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|backdrop-filter/);
    const classic = /\.(btn-small|billing-block|funding-[a-z-]+|accounting-[a-z-]+|form-row|toggle-row|status-line|muted|error)\b/;
    const selectors = Array.from(consoleBillingStyles.matchAll(/(?:^|[}{])\s*([^@{}]+)\{/g))
      .flatMap((match) => match[1].split(','))
      .map((selector) => selector.trim())
      .filter((selector) => selector !== '' && classic.test(selector));
    expect(selectors.length).toBeGreaterThan(8);
    const stray = selectors.filter((selector) => !selector.startsWith('.cxu-bill-details'));
    expect(stray).toEqual([]);
    expect(consoleBillingStyles).toMatch(/\.cxu-bill-details h4[^{]*\{[^}]*text-transform: lowercase/);
    expect(consoleBillingStyles).toMatch(/\.cxu-bill-details \.btn-small[^{]*\{[^}]*text-transform: lowercase/);
    expect(consoleBillingStyles).toMatch(/\.cxu-bill-details \.status-line\.error \{ color: var\(--danger\); \}/);
    expect(consoleBillingStyles.indexOf('.cxu-bill-details .status-line.error')).toBeGreaterThan(consoleBillingStyles.indexOf('.cxu-bill-details .status-line {'));
    expect(consoleBillingStyles).toMatch(/\.cxu-bill-details \.accounting-adopt-review \.btn-small \{[^}]*text-transform: none/);
  });

  it('sets usage alerts per metered resource', async () => {
    const test = await mount({
      usage: proUsage(),
      state: billingState({ plan: 'pro' }),
      route: ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/usage/settings/submissions' ? { status: 200, data: row('submissions', { alertThresholdPct: 90, included: 10_000 }) } : undefined)
    });
    const select = page(test).querySelector<HTMLSelectElement>('#cxu-bill-alerts select[data-resource="submissions"]')!;
    expect(Array.from(select.options).map((option) => option.text)).toEqual(['off', '10%', '20%', '30%', '40%', '50%', '60%', '70%', '80%', '90%', '100%']);
    expect(select.value).toBe('80');
    expect(textOf(select.closest('label'))).toContain('reports');
    expect(textOf(select.closest('label'))).toContain('email me at');
    select.value = '90';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(requestsTo(test, '/api/usage/settings/submissions', 'PATCH')[0].body).toEqual({ alertThresholdPct: 90 });
    expect(select.value).toBe('90');
  });

  it('links the storage note to the app data settings', async () => {
    const test = await mount();
    const note = page(test).querySelector<HTMLElement>('.cxu-bill-storage-note')!;
    expect(textOf(note)).toBe("Storage per app lives in each app's data settings.");
    const link = note.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(test.ctx.href({ page: 'settings', section: 'data' }));
    expect(link.hasAttribute('data-cx-nav')).toBe(true);
  });
});

describe('billing screen: beta accounts', () => {
  it('replaces the money parts with one card of computed facts', async () => {
    const test = await mount({
      usage: betaUsage(),
      state: billingState({ plan: 'free', purchasesAllowed: false }),
      apps: { count: 1, limit: 10 },
      seats: { included: 5, occupied: 1, rateMicros: null, overageAllowed: false, plan: 'pro' }
    });
    const card = page(test).querySelector<HTMLElement>('.cxu-bill-beta')!;
    expect(textOf(card.querySelector('h2, h3'))).toBe('What you get in the beta');
    expect(textOf(card)).toContain('10 apps · 5 seats · 10,000 reports a month · €3 AI analysis a month, plus a €10 AI grant');
    expect(textOf(card)).not.toContain('billing details');
    expect(page(test).querySelector('.cxu-bill-plan')).toBeNull();
    expect(page(test).querySelector('.cxu-bill-credit')).toBeNull();
    const fold = page(test).querySelector<HTMLDetailsElement>('#cxu-bill-details');
    expect(fold).not.toBeNull();
    expect(fold!.open).toBe(false);
    expect(page(test).querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    expect(textOf(page(test))).not.toContain('add credit');
    expect(page(test).querySelector('input[name="name"]')).toBeNull();
    expect(requestsTo(test, '/api/billing/accounting')).toHaveLength(0);
  });

  it('leaves out any part the data does not give', async () => {
    const usage = betaUsage({
      access: accessOf('beta', { expiresAt: '2026-12-31T23:59:59.000Z', sponsoredGrantedMicros: 0 }),
      resources: [row('submissions', { included: 10_000 }), row('storage', { included: 25 })]
    });
    const test = await mount({ usage, apps: { count: 1, limit: null }, failPaths: ['/api/members'] });
    const card = page(test).querySelector<HTMLElement>('.cxu-bill-beta')!;
    expect(textOf(card)).toContain('10,000 reports a month');
    expect(textOf(card)).not.toMatch(/apps ·|seats|AI analysis a month|AI grant/);
  });

  it('shows the grant left and the grant given as two muted lines, as the classic access summary does', async () => {
    const usage = betaUsage({
      access: accessOf('beta', { expiresAt: '2026-12-31T23:59:59.000Z', sponsoredBalanceMicros: 4_500_000, sponsoredGrantedMicros: 10_000_000 })
    });
    const test = await mount({ usage });
    const lines = Array.from(page(test).querySelectorAll<HTMLElement>('.cxu-bill-beta .cxu-bill-beta-grant')).map((node) => textOf(node));
    expect(lines).toEqual([
      '€4.50 AI grant remaining',
      '€10 granted in total. Report analysis uses the monthly Pro allowance first; further analysis and coding proposals use this grant.'
    ]);
  });

  it('says the grant is used up when nothing is left of a grant that was given', async () => {
    const usage = betaUsage({
      access: accessOf('beta', { expiresAt: '2026-12-31T23:59:59.000Z', sponsoredBalanceMicros: 0, sponsoredGrantedMicros: 10_000_000 })
    });
    const test = await mount({ usage });
    const lines = Array.from(page(test).querySelectorAll<HTMLElement>('.cxu-bill-beta .cxu-bill-beta-grant')).map((node) => textOf(node));
    expect(lines).toEqual(['Your AI grant is used up. Report analysis continues within the monthly Pro allowance; email support@localhost for more credit.']);
  });

  it('shows no grant line when the grant fields are missing or nothing was ever granted', async () => {
    for (const patch of [{ sponsoredBalanceMicros: undefined, sponsoredGrantedMicros: undefined }, { sponsoredBalanceMicros: 0, sponsoredGrantedMicros: 0 }]) {
      const usage = betaUsage({ access: accessOf('beta', { expiresAt: '2026-12-31T23:59:59.000Z', ...patch }) });
      const test = await mount({ usage });
      expect(page(test).querySelector('.cxu-bill-beta-grant')).toBeNull();
      expect(textOf(page(test).querySelector('.cxu-bill-beta'))).not.toContain('support@');
    }
  });

  it('keeps the usage meters on the beta page', async () => {
    const test = await mount({ usage: betaUsage() });
    expect(meterOf(test, 'reports')).not.toBeNull();
    expect(page(test).querySelector('#cxu-bill-models')).not.toBeNull();
  });
});

describe('billing screen: beta accounts with billing details', () => {
  const BETA_SEATS = { included: 5, occupied: 1, rateMicros: null, overageAllowed: false, plan: 'pro' };
  const DISCOUNT = { percentOff: 30, durationMonths: 12, status: 'waiting_for_billing', redeemBy: null, activatedAt: null, endsAt: null };
  const PORTAL_ROUTE = ({ method, url }: FixtureRequest) => (method === 'POST' && url.pathname === '/api/billing/portal' ? { status: 200, data: { url: 'https://billing.stripe.test/p' } } : undefined);

  function betaState(patch: Row = {}): Row {
    return billingState({ plan: 'free', purchasesAllowed: false, billingMode: 'beta', ...patch });
  }

  it('lists the beta page in order with the details fold closed and no primary button', async () => {
    const test = await mount({ usage: betaUsage(), state: betaState(), seats: BETA_SEATS, apps: { count: 1, limit: 10 } });
    const root = page(test);
    const order = ['.cxu-bill-status', '.cxu-bill-usage', '.cxu-bill-beta', '#cxu-bill-details', '#cxu-bill-models', '#cxu-bill-alerts', '.cxu-bill-storage-note'];
    const found = order.map((selector) => {
      const node = root.querySelector(selector);
      expect(node, selector).not.toBeNull();
      return node!;
    });
    for (let index = 1; index < found.length; index++) {
      expect(found[index - 1].compareDocumentPosition(found[index]) & Node.DOCUMENT_POSITION_FOLLOWING, order[index]).toBeTruthy();
    }
    expect(root.querySelector('.cxu-bill-purchases-off')).toBeNull();
    expect(root.querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Beta: Pro until Dec 31, 2026. No card, no automatic charge.');
    const details = root.querySelector<HTMLDetailsElement>('#cxu-bill-details')!;
    expect(details.open).toBe(false);
    expect(textOf(root.querySelector('.cxu-bill-beta'))).not.toContain('billing details');
    openFold(test, 'cxu-bill-details');
    await settle();
    expect(details.querySelector('input[name="name"]')).toBeNull();
    expect(textOf(details)).not.toContain('manage card and invoices in Stripe');
  });

  it('drops the no-card claim and points to Stripe when the beta owner has a customer', async () => {
    const assign = stubAssign();
    const test = await mount({ usage: betaUsage(), state: betaState({ hasCustomer: true }), seats: BETA_SEATS, route: PORTAL_ROUTE });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Beta: Pro until Dec 31, 2026.');
    const line = root.querySelector('.cxu-bill-purchases-off')!;
    expect(textOf(line)).toBe('Purchases are disabled during the beta. Manage your existing subscription or payment method in Stripe.');
    const order = ['.cxu-bill-status', '.cxu-bill-usage', '.cxu-bill-purchases-off', '.cxu-bill-beta', '#cxu-bill-details', '#cxu-bill-models'];
    const found = order.map((selector) => {
      const node = root.querySelector(selector);
      expect(node, selector).not.toBeNull();
      return node!;
    });
    for (let index = 1; index < found.length; index++) {
      expect(found[index - 1].compareDocumentPosition(found[index]) & Node.DOCUMENT_POSITION_FOLLOWING, order[index]).toBeTruthy();
    }
    expect(root.querySelectorAll('.ui-btn-primary')).toHaveLength(0);
    openFold(test, 'cxu-bill-details');
    await settle();
    buttonNamed(root.querySelector('#cxu-bill-details')!, 'manage card and invoices in Stripe').click();
    await settle();
    expect(requestsTo(test, '/api/billing/portal', 'POST')).toHaveLength(1);
    expect(assign).toHaveBeenCalledWith('https://billing.stripe.test/p');
  });

  it('shows the sponsored line, the shortened status and the portal button for a sandbox beta owner with a customer', async () => {
    const assign = stubAssign();
    const test = await mount({
      usage: betaUsage({ billingMode: 'sandbox' }),
      state: betaState({ billingMode: 'sandbox', hasCustomer: true }),
      seats: BETA_SEATS,
      route: PORTAL_ROUTE
    });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Beta: Pro until Dec 31, 2026.');
    expect(textOf(root.querySelector('.cxu-bill-purchases-off'))).toBe('Your access is sponsored. Manage your existing subscription or payment method in Stripe.');
    openFold(test, 'cxu-bill-details');
    await settle();
    buttonNamed(root.querySelector('#cxu-bill-details')!, 'manage card and invoices in Stripe').click();
    await settle();
    expect(requestsTo(test, '/api/billing/portal', 'POST')).toHaveLength(1);
    expect(assign).toHaveBeenCalledWith('https://billing.stripe.test/p');
  });

  it('ends the status line at Pro when the beta owner has a customer and no end date', async () => {
    const test = await mount({
      usage: betaUsage({ access: accessOf('beta', { expiresAt: null }) }),
      state: betaState({ hasCustomer: true })
    });
    expect(textOf(page(test).querySelector('.cxu-bill-status'))).toBe('Beta: Pro.');
  });

  it('says sponsored access with a customer is managed in Stripe, and without one has no card', async () => {
    const { purchasesOffLine } = await import('./console-billing-actions');
    const withCustomer = purchasesOffLine({ usage: internalUsage() as never, state: betaState({ billingMode: 'live', hasCustomer: true }) as never, seats: null, offers: null, models: null });
    expect(textOf(withCustomer)).toBe('Your access is sponsored. Manage your existing subscription or payment method in Stripe.');
    const without = purchasesOffLine({ usage: internalUsage() as never, state: betaState({ billingMode: 'live' }) as never, seats: null, offers: null, models: null });
    expect(textOf(without)).toBe('Your access is sponsored. No card, top-ups or automatic charges.');
  });

  it('shows the promotional credit with its award history in the opened fold', async () => {
    const grant = { id: 'g1', amountMicros: 5_000_000, balanceMicros: 5_000_000, reservedMicros: 0, spentMicros: 0, reason: 'welcome', source: 'admin', reference: null, createdAt: '2026-10-01T00:00:00Z', expiresAt: '2099-01-01T00:00:00Z', revokedAt: null };
    const credit = { availableMicros: 5_000_000, reservedMicros: 0, grantedMicros: 5_000_000, spentMicros: 0, nextExpiresAt: null, grants: [grant] };
    const test = await mount({ usage: betaUsage(), state: betaState(), seats: BETA_SEATS, offers: offers(credit) });
    openFold(test, 'cxu-bill-details');
    await settle();
    const promo = page(test).querySelector('#cxu-bill-details .cxu-bill-promo');
    expect(promo).not.toBeNull();
    expect(promo!.querySelector('.offer-credit-history')).not.toBeNull();
  });

  it('shows the saved community discount inside the beta card and keeps it through a repaint', async () => {
    const test = await mount({ usage: betaUsage(), state: betaState({ communityDiscount: DISCOUNT }), seats: BETA_SEATS, apps: { count: 1, limit: 10 } });
    const block = (): HTMLElement | null => page(test).querySelector<HTMLElement>('.cxu-bill-beta .cxu-bill-offers');
    expect(textOf(block()?.querySelector('.cxu-bill-offer-head') ?? null)).toBe('Community discount · Offer saved');
    expect(textOf(block())).toContain('30% off the first year of your first Pro subscription.');
    test.setSnapshot({ ready: true, apps: { count: 2, limit: 10 } });
    await settle();
    expect(block()).not.toBeNull();
    expect(textOf(page(test).querySelector('.cxu-bill-beta'))).toContain('10 apps');
  });

  it('shows no discount block without a saved discount', async () => {
    const test = await mount({ usage: betaUsage(), state: betaState(), seats: BETA_SEATS });
    expect(page(test).querySelector('.cxu-bill-offers')).toBeNull();
  });

  it('treats the retired funding marker like no marker', async () => {
    const test = await mount({ usage: betaUsage(), state: betaState(), seats: BETA_SEATS, search: '?view=settings&section=billing&billing=funding' });
    expect(page(test).querySelector<HTMLDetailsElement>('#cxu-bill-details')!.open).toBe(false);
    expect(page(test).querySelector('.cxu-bill-return')).toBeNull();
  });

  it('keeps the fold away from members of a beta workspace', async () => {
    const test = await mount({ member: true, usage: betaUsage() });
    expect(page(test).querySelector('#cxu-bill-details')).toBeNull();
    expect(page(test).querySelector('.cxu-bill-beta')).toBeNull();
  });
});

describe('billing screen: members', () => {
  it('shows a member the status, the meters, the limits and the owner note only', async () => {
    const test = await mount({ member: true, usage: freeUsage({ balanceMicros: undefined, history: undefined, promotionalMicros: undefined, balanceAlerts: undefined }), apps: { count: 1, limit: 1 } });
    const root = page(test);
    expect(textOf(root.querySelector('.cxu-bill-status'))).toBe('Free plan · October 2026');
    expect(meterOf(test, 'reports')).not.toBeNull();
    expect(root.querySelector('.cxu-bill-limits')).not.toBeNull();
    expect(textOf(root)).toContain('Billing, invoices and payment methods are managed by the workspace owner.');
    for (const selector of ['.cxu-bill-plan', '.cxu-bill-credit', '#cxu-bill-details', '#cxu-bill-alerts', '.ui-btn-primary']) expect(root.querySelector(selector), selector).toBeNull();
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
    expect(textOf(page(test).querySelector('.cxu-bill-limits'))).toBe('apps 1 of 1 · Free includes one app');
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
