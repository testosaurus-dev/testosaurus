// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { UsageDocument, UsageResourceRow } from './api';

interface StripApi {
  buildBalanceStrip: (doc: UsageDocument) => HTMLElement | null;
  BALANCE_WARN_MICROS: number;
  mountBalanceStrip: (container: HTMLElement) => Promise<void>;
}

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => ''
  } as unknown as Response;
}

function stubFetch(handler: (url: string) => unknown): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return jsonResponse(handler(url));
  }) as typeof fetch;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

function submissionsRow(over: Partial<UsageResourceRow> = {}): UsageResourceRow {
  return {
    id: 'submissions',
    kind: 'metered',
    label: 'Submissions',
    unit: 'submission',
    description: '',
    usage: 0,
    usageLabel: '0 submissions',
    included: 10000,
    remaining: 10000,
    overageUnits: 0,
    rateMicros: 1000,
    estimatedOverageMicros: 0,
    chargedMicros: 0,
    period: '2026-09',
    overageAllowed: true,
    overageAvailable: true,
    policy: 'overage',
    alertThresholdPct: 80,
    alertable: true,
    behavior: '',
    requiredPlan: null,
    ...over
  };
}

function usageFixture(over: Partial<UsageDocument> = {}): UsageDocument {
  return {
    period: '2026-09',
    plan: 'pro',
    allowance: 10000,
    submissions: 0,
    overageSubmissions: 0,
    storage: { usedBytes: 0, quotaBytes: 25 * 1024 * 1024, objectCount: 0 },
    balanceMicros: 0,
    projects: [],
    history: [],
    resources: [submissionsRow()],
    ...over
  };
}

describe('balance strip', () => {
  let strip: StripApi;
  let state: typeof import('./state');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    strip = (await import('./balance-strip')) as unknown as StripApi;
    state = await import('./state');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stays hidden for a free plan with overages disabled and an empty balance', () => {
    const doc = usageFixture({
      plan: 'free',
      allowance: 100,
      balanceMicros: 0,
      resources: [submissionsRow({ included: 100, overageAllowed: false, policy: 'stop' })]
    });
    expect(strip.buildBalanceStrip(doc)).toBeNull();
  });

  it('stays hidden when overages are disabled, whether the balance is empty or low', () => {
    const stop = submissionsRow({ overageAllowed: false, policy: 'stop' });
    expect(strip.buildBalanceStrip(usageFixture({ balanceMicros: 0, resources: [stop] }))).toBeNull();
    expect(strip.buildBalanceStrip(usageFixture({ balanceMicros: 1_500_000, resources: [stop] }))).toBeNull();
  });

  it('shows for AI-only overage at an empty balance', () => {
    const doc = usageFixture({
      balanceMicros: 0,
      resources: [
        submissionsRow({ overageAllowed: false, policy: 'stop' }),
        submissionsRow({ id: 'ai', label: 'AI usage', unit: '€', overageAllowed: true, policy: 'overage' })
      ]
    });
    const el = strip.buildBalanceStrip(doc) as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.textContent).toContain('Prepaid balance is empty — reports over your allowance will be refused.');
  });

  it('stays hidden when AI runs on granted credit rather than commercial overage', () => {
    const doc = usageFixture({
      balanceMicros: 0,
      resources: [
        submissionsRow({ overageAllowed: false, policy: 'stop' }),
        submissionsRow({ id: 'ai', label: 'AI usage', unit: '€', overageAllowed: false, policy: 'overage' })
      ]
    });
    expect(strip.buildBalanceStrip(doc)).toBeNull();
  });

  it('stays hidden for promotional AI credit on a plan without paid overage, even with the switch saved on', () => {
    const doc = usageFixture({
      plan: 'free',
      balanceMicros: 0,
      resources: [
        submissionsRow({ overageAllowed: false, overageAvailable: false, policy: 'stop' }),
        submissionsRow({ id: 'ai', label: 'AI usage', unit: '€', overageAllowed: true, overageAvailable: false, policy: 'overage' })
      ]
    });
    expect(strip.buildBalanceStrip(doc)).toBeNull();
  });

  it('stays hidden while the balance is above the warn threshold', () => {
    expect(strip.buildBalanceStrip(usageFixture({ balanceMicros: strip.BALANCE_WARN_MICROS + 1 }))).toBeNull();
  });

  it('stays hidden when the balance is not part of the document (member view)', () => {
    const doc = usageFixture({ balanceMicros: 0 });
    delete (doc as Partial<UsageDocument>).balanceMicros;
    expect(strip.buildBalanceStrip(doc)).toBeNull();
  });

  it('stays hidden when the document carries no resources report', () => {
    const doc = usageFixture({ balanceMicros: 0 });
    delete doc.resources;
    expect(strip.buildBalanceStrip(doc)).toBeNull();
  });

  it('renders an error strip with an icon when overages are enabled and the balance is empty', () => {
    for (const balanceMicros of [0, -500_000]) {
      const el = strip.buildBalanceStrip(usageFixture({ balanceMicros })) as HTMLElement;
      expect(el.classList.contains('balance-strip')).toBe(true);
      expect(el.classList.contains('empty')).toBe(true);
      expect(el.getAttribute('role')).toBe('alert');
      expect(el.querySelector('.balance-strip-icon')?.textContent).toBeTruthy();
      expect(el.textContent).toContain('Prepaid balance is empty — reports over your allowance will be refused.');
      expect(el.textContent).not.toContain('are being refused');
      expect(el.querySelector('button.btn-small')?.textContent).toBe('Top up');
      el.remove();
    }
  });

  describe('paused extra usage', () => {
    it('shows an alert strip naming what is paused once credit cannot cover this month, even above the warn threshold', () => {
      const doc = usageFixture({
        balanceMicros: 3_000_000,
        resources: [
          submissionsRow({ overageBlocked: true }),
          submissionsRow({ id: 'storage', label: 'Storage', unit: 'GB-month', overageBlocked: true }),
          submissionsRow({ id: 'seats', label: 'Seats', unit: 'seat-month', overageBlocked: false })
        ]
      });
      const el = strip.buildBalanceStrip(doc) as HTMLElement;
      expect(el.classList.contains('empty')).toBe(true);
      expect(el.getAttribute('role')).toBe('alert');
      expect(el.querySelector('.balance-strip-icon')?.textContent).toBe('⛔');
      expect(el.querySelector('.balance-strip-text')?.textContent).toBe(
        "Extra usage is paused: your credit does not cover this month's extra usage so far. Top up to keep accepting reports and uploads over your plan."
      );
      expect(el.querySelector('button.btn-small')?.textContent).toBe('Top up');
      expect(el.textContent).not.toMatch(/owe/i);
    });

    it('keeps the empty-balance strip at a zero balance even with a blocked row', () => {
      const doc = usageFixture({ balanceMicros: 0, resources: [submissionsRow({ overageBlocked: true })] });
      const el = strip.buildBalanceStrip(doc) as HTMLElement;
      expect(el.textContent).toContain('Prepaid balance is empty — reports over your allowance will be refused.');
    });

    it('stays hidden for a blocked row whose overage is off', () => {
      const doc = usageFixture({ balanceMicros: 3_000_000, resources: [submissionsRow({ overageAllowed: false, policy: 'stop', overageBlocked: true })] });
      expect(strip.buildBalanceStrip(doc)).toBeNull();
    });
  });

  it('renders a warning strip at and below the threshold while overages are enabled', () => {
    for (const [balanceMicros, label] of [[strip.BALANCE_WARN_MICROS, '€2'], [1_500_000, '€1.50']] as Array<[number, string]>) {
      const el = strip.buildBalanceStrip(usageFixture({ balanceMicros })) as HTMLElement;
      expect(el.classList.contains('balance-strip')).toBe(true);
      expect(el.classList.contains('empty')).toBe(false);
      expect(el.getAttribute('role')).toBe('status');
      expect(el.querySelector('.balance-strip-icon')?.textContent).toBeTruthy();
      expect(el.textContent).toContain(`Prepaid balance is low: ${label} left`);
      expect(el.querySelector('button.btn-small')?.textContent).toBe('Top up');
      el.remove();
    }
  });

  describe('beta sponsored grant', () => {
    function betaDoc(sponsoredBalanceMicros: number, over: Partial<UsageDocument> = {}): UsageDocument {
      const access = { kind: 'beta', storedKind: 'beta', active: true, internal: false, purchasesAllowed: false, expiresAt: '2026-12-31T23:59:59.999Z', sponsoredBalanceMicros, sponsoredGrantedMicros: 10_000_000 } as unknown as UsageDocument['access'];
      return usageFixture({ access, purchasesAllowed: false, balanceMicros: 0, sponsoredMicros: sponsoredBalanceMicros, resources: [submissionsRow({ overageAllowed: false, policy: 'stop' })], ...over });
    }

    it('shows a warning strip at €0.50 that links to the access details', () => {
      const el = strip.buildBalanceStrip(betaDoc(500_000)) as HTMLElement;
      expect(el.classList.contains('balance-strip')).toBe(true);
      expect(el.classList.contains('empty')).toBe(false);
      expect(el.getAttribute('role')).toBe('status');
      expect(el.textContent).toContain('Your beta AI grant is low: €0.50 left.');
      expect(el.querySelector('button.btn-small')?.textContent).toBe('View details');
      expect(el.textContent).not.toContain('Top up');
    });

    it('shows an error strip at €0 that says analysis is paused', () => {
      const el = strip.buildBalanceStrip(betaDoc(0)) as HTMLElement;
      expect(el.classList.contains('empty')).toBe(true);
      expect(el.getAttribute('role')).toBe('alert');
      expect(el.textContent).toContain('Your beta AI grant is used up');
      expect(el.textContent).toContain('operator adds credit');
      expect(el.querySelector('button.btn-small')?.textContent).toBe('View details');
    });

    it('stays hidden while €1 or more of the grant remains', () => {
      expect(strip.buildBalanceStrip(betaDoc(1_000_000))).toBeNull();
      expect(strip.buildBalanceStrip(betaDoc(10_000_000))).toBeNull();
    });

    it('stays hidden once the beta has ended, where the ordinary rules apply', () => {
      const ended = { kind: 'standard', storedKind: 'beta', active: false, internal: false, purchasesAllowed: true, sponsoredBalanceMicros: 0 } as unknown as UsageDocument['access'];
      expect(strip.buildBalanceStrip(betaDoc(0, { access: ended, purchasesAllowed: true }))).toBeNull();
    });
  });

  it('navigates to usage when Top up is pressed on another view', () => {
    const navigations: string[] = [];
    state.setSwitchView((view) => { navigations.push(view); });
    const bar = strip.buildBalanceStrip(usageFixture({ balanceMicros: 1_000_000 })) as HTMLElement;
    expect(bar.querySelector('button')?.textContent).toBe('Top up');
    (bar.querySelector('button') as HTMLButtonElement).click();
    expect(navigations).toEqual(['usage']);
  });

  it('navigates to usage when View details is pressed on the beta strip', () => {
    const navigations: string[] = [];
    state.setSwitchView((view) => { navigations.push(view); });
    const access = { kind: 'beta', storedKind: 'beta', active: true, internal: false, purchasesAllowed: false, expiresAt: '2026-12-31T23:59:59.999Z', sponsoredBalanceMicros: 500_000, sponsoredGrantedMicros: 10_000_000 } as unknown as UsageDocument['access'];
    const bar = strip.buildBalanceStrip(usageFixture({ access, purchasesAllowed: false, balanceMicros: 0, sponsoredMicros: 500_000 })) as HTMLElement;
    expect(bar.querySelector('button')?.textContent).toBe('View details');
    (bar.querySelector('button') as HTMLButtonElement).click();
    expect(navigations).toEqual(['usage']);
  });

  it('mounts from the usage document and unhides the slot only when relevant', async () => {
    stubFetch((url) => (url.includes('/api/usage') ? usageFixture({ balanceMicros: 0 }) : { ok: true }));
    const host = document.createElement('div');
    host.hidden = true;
    document.body.append(host);
    await strip.mountBalanceStrip(host);
    await settle();
    expect(host.hidden).toBe(false);
    expect(host.querySelector('.balance-strip.empty')).not.toBeNull();
    host.remove();

    stubFetch((url) => (url.includes('/api/usage')
      ? usageFixture({ plan: 'free', balanceMicros: 0, resources: [submissionsRow({ overageAllowed: false, policy: 'stop' })] })
      : { ok: true }));
    const idle = document.createElement('div');
    idle.hidden = true;
    document.body.append(idle);
    await strip.mountBalanceStrip(idle);
    await settle();
    expect(idle.hidden).toBe(true);
    expect(idle.querySelector('.balance-strip')).toBeNull();
    idle.remove();
  });
});
