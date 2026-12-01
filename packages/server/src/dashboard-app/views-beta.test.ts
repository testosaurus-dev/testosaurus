// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BetaAccount, BetaInvite, OperatorBetaDirectory } from './access-api';

const DAY_MS = 86_400_000;

type Views = typeof import('./views-beta');
type Shadow = ShadowRoot;

interface Call {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
}

const operatorOffers = {
  program: { termsVersion: 't', referralProgram: 'beta', admissionCap: 0, admitted: 0, placesRemaining: 0, rewardMicros: 3_000_000, friendRewardMicros: 0, rewardsPerMonth: 5, promoExpiryDays: 180, discountPercent: 30, discountMonths: 12, paidProgramEnabled: false, referralsEnabled: false, month: '2026-10' },
  discountInvites: [],
  referrals: [],
  metrics: { claimedPlaces: 0, pending: 0, underReview: 0, awarded: 0, creditGrantedMicros: 0, providerCostMicros: 0 }
};

function inSeconds(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

function invite(over: Partial<BetaInvite> = {}): BetaInvite {
  return { id: 'inv-1', email: 'jane@example.com', createdAt: inSeconds(-1), expiresAt: inSeconds(6), revokedAt: null, claimedBy: null, claimedAt: null, hasAccount: false, accountVerified: false, ...over };
}

function account(over: Partial<BetaAccount> = {}): BetaAccount {
  return { ownerId: 'owner-1', email: 'tester@x.test', name: null, kind: 'beta', startsAt: inSeconds(-40), expiresAt: inSeconds(40), sponsoredBalanceMicros: 5_000_000, sponsoredGrantedMicros: 10_000_000, ...over };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('beta access console', () => {
  let views: Views;
  let shadow: Shadow;
  let directory: OperatorBetaDirectory;
  let calls: Call[];
  let content: HTMLElement;
  let betaNeedsCode: boolean;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    views = await import('./views-beta');
    shadow = (await import('./state')).shadow;
  });

  beforeEach(async () => {
    directory = { invites: [], accounts: [] };
    calls = [];
    betaNeedsCode = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null });
      const path = new URL(url, 'http://localhost').pathname;
      if (path === '/api/operator/step-up') betaNeedsCode = false;
      if (path === '/api/operator/beta' && betaNeedsCode) {
        return { ok: false, status: 403, json: async () => ({ error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' }), text: async () => '' } as unknown as Response;
      }
      const body = path === '/api/account/access' ? { access: null, operator: true, emailVerified: true, referralsEnabled: false } : path === '/api/operator/beta' ? directory : path === '/api/operator/offers' ? operatorOffers : { ok: true, confirmed: true, access: {} };
      return { ok: true, status: 200, json: async () => body, text: async () => '' } as unknown as Response;
    }) as typeof fetch;
    content = document.createElement('div');
    shadow.replaceChildren();
  });

  async function mount(): Promise<void> {
    await views.mountBeta(content, () => true, () => {});
    await settle();
  }

  function buttons(root: ParentNode, label: string): HTMLButtonElement[] {
    return Array.from(root.querySelectorAll('button')).filter((button) => button.textContent === label);
  }

  function posts(): Call[] {
    return calls.filter((call) => call.method === 'POST');
  }

  it('asks for the authenticator code on load, then shows the directory', async () => {
    betaNeedsCode = true;
    directory = { invites: [invite()], accounts: [] };
    const mounted = views.mountBeta(content, () => true, () => {});
    await settle();
    expect(shadow.querySelector('#cx-step-up h2')?.textContent).toBe('Enter your authenticator code');
    const input = shadow.querySelector<HTMLInputElement>('#cx-step-up-code')!;
    input.value = '123456';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await mounted;
    await settle();
    expect(shadow.querySelector('#cx-step-up')).toBeNull();
    expect(posts().map((call) => [new URL(call.url).pathname, call.body])).toEqual([['/api/operator/step-up', { code: '123456' }]]);
    expect(content.querySelector('h1')?.textContent).toBe('Beta access');
    expect(content.textContent).toContain('jane@example.com');
  });

  it('explains the lock and offers a retry when the operator cancels the code', async () => {
    betaNeedsCode = true;
    const mounted = views.mountBeta(content, () => true, () => {});
    await settle();
    shadow.querySelector<HTMLButtonElement>('#cx-step-up .mdl-btn-secondary')!.click();
    await mounted;
    await settle();
    expect(shadow.querySelector('#cx-step-up')).toBeNull();
    expect(content.querySelector('[role=alert]')?.textContent).toBe('Enter your authenticator code to use operator tools');
    expect(buttons(content, 'Retry')).toHaveLength(1);
    expect(posts()).toHaveLength(0);
  });

  it('states the month-end rule and that expired testers can claim again', async () => {
    await mount();
    expect(content.textContent).toContain('Works for accounts without current beta access; expired testers can claim again.');
    expect(content.textContent).toContain('until the end of the month in which 60 days pass');
    expect(content.textContent).not.toContain('gets 60 days of Pro');
  });

  it('offers to revoke and re-invite under an invitation nobody has claimed', async () => {
    directory = { invites: [invite(), invite({ id: 'inv-2', email: 'claimed@x.test', claimedAt: inSeconds(-2), claimedBy: 'owner-9' })], accounts: [] };
    await mount();
    const rows = Array.from(content.querySelectorAll('.beta-directory-row'));
    const open = rows.find((row) => row.textContent?.includes('jane@example.com')) as HTMLElement;
    const claimed = rows.find((row) => row.textContent?.includes('claimed@x.test')) as HTMLElement;
    expect(open.textContent).toContain('Wrong address? Revoke and re-invite.');
    expect(buttons(open, 'Revoke invitation')).toHaveLength(1);
    expect(claimed.textContent).not.toContain('Wrong address?');
  });

  it('flags an invitation whose address already has an unverified account and confirms it out of band', async () => {
    directory = { invites: [invite({ hasAccount: true, accountVerified: false })], accounts: [] };
    await mount();
    const row = content.querySelector('.beta-directory-row') as HTMLElement;
    expect(row.textContent).toContain('already has an account');
    expect(row.textContent).toContain('outside Testosaurus');
    const reason = row.querySelector('input[type="text"]') as HTMLInputElement;
    reason.value = 'Confirmed by phone';
    buttons(row, 'Confirm email')[0].click();
    await settle();
    const [post] = posts();
    expect(new URL(post.url).pathname).toBe('/api/operator/accounts/confirm-email');
    expect(post.body).toMatchObject({ email: 'jane@example.com', reason: 'Confirmed by phone' });
    expect(typeof post.body?.idempotencyKey).toBe('string');
    expect(calls.filter((call) => call.method === 'GET' && call.url.includes('/api/operator/beta')).length).toBeGreaterThan(1);
  });

  it('does not offer to confirm an account that is already verified', async () => {
    directory = { invites: [invite({ hasAccount: true, accountVerified: true })], accounts: [] };
    await mount();
    const row = content.querySelector('.beta-directory-row') as HTMLElement;
    expect(buttons(row, 'Confirm email')).toHaveLength(0);
    expect(row.textContent).toContain('sign in and claim');
  });

  it('confirms an address from the small form, noting that it needs outside confirmation first', async () => {
    await mount();
    const form = content.querySelector('form.beta-confirm-form') as HTMLFormElement;
    expect(form.textContent).toContain('confirmed the address with the tester outside Testosaurus');
    (form.querySelector('input[type="email"]') as HTMLInputElement).value = 'stranded@x.test';
    (form.querySelector('input[type="text"]') as HTMLInputElement).value = 'Verified over a call';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(posts()[0].body).toMatchObject({ email: 'stranded@x.test', reason: 'Verified over a call' });
    expect(form.querySelector('[role=status]')?.textContent).toContain('confirmed');
  });

  it('puts an expiry chip on beta accounts ending within 14 days only', async () => {
    directory = {
      invites: [],
      accounts: [account({ ownerId: 'a', email: 'soon@x.test', expiresAt: inSeconds(5.5) }), account({ ownerId: 'b', email: 'later@x.test', expiresAt: inSeconds(40) }), account({ ownerId: 'c', email: 'gone@x.test', expiresAt: inSeconds(-3) })]
    };
    await mount();
    const rows = Array.from(content.querySelectorAll('.beta-account'));
    const text = (email: string): string => rows.find((row) => row.textContent?.includes(email))?.textContent ?? '';
    expect(text('soon@x.test')).toContain('Expires in 6 days');
    expect(text('later@x.test')).not.toContain('Expires in');
    expect(text('gone@x.test')).not.toContain('Expires in');
    expect(text('gone@x.test')).toContain('Beta expired');
  });

  describe.each(['Europe/Bucharest', 'Pacific/Auckland', 'America/Los_Angeles'])('month-end expiry viewed from %s', (zone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', zone);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('shows the last UTC day of the month for an account, active or ended', async () => {
      const lastDay = new Date('2026-12-31T23:59:59.999Z').toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
      expect(lastDay).toContain('31');
      directory = { invites: [], accounts: [account({ ownerId: 'a', email: 'ends@x.test', expiresAt: '2026-12-31T23:59:59.999Z' }), account({ ownerId: 'b', email: 'ended@x.test', expiresAt: '2020-12-31T23:59:59.999Z' })] };
      await mount();
      const rows = Array.from(content.querySelectorAll('.beta-account'));
      const text = (email: string): string => rows.find((row) => row.textContent?.includes(email))?.textContent ?? '';
      expect(text('ends@x.test')).toContain(`Access until ${lastDay}`);
      expect(text('ended@x.test')).toContain(`Ended ${new Date('2020-12-31T23:59:59.999Z').toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })}`);
    });
  });

  it('ends a beta account after the operator confirms, with the reason and a key', async () => {
    directory = { invites: [], accounts: [account()] };
    await mount();
    const card = content.querySelector('.beta-account') as HTMLElement;
    const end = buttons(card, 'End access')[0];
    expect(end).toBeDefined();
    end.click();
    expect(posts()).toHaveLength(0);
    const reason = card.querySelector('input[aria-label="Reason for tester@x.test"]') as HTMLInputElement;
    reason.value = 'Testing is over';
    end.click();
    const confirm = shadow.getElementById('confirm-ok') as HTMLButtonElement;
    confirm.click();
    await settle();
    const [post] = posts();
    expect(new URL(post.url).pathname).toBe('/api/operator/beta/accounts/owner-1/end');
    expect(post.body).toMatchObject({ reason: 'Testing is over' });
    expect(typeof post.body?.idempotencyKey).toBe('string');
  });

  it('lets the operator end internal access too, but not an access that already ended', async () => {
    directory = { invites: [], accounts: [account({ ownerId: 'staff', email: 'staff@x.test', kind: 'internal', expiresAt: null, sponsoredBalanceMicros: 0, sponsoredGrantedMicros: 0 }), account({ ownerId: 'gone', email: 'gone@x.test', expiresAt: inSeconds(-3) })] };
    await mount();
    const rows = Array.from(content.querySelectorAll('.beta-account'));
    const staff = rows.find((row) => row.textContent?.includes('staff@x.test')) as HTMLElement;
    const gone = rows.find((row) => row.textContent?.includes('gone@x.test')) as HTMLElement;
    expect(buttons(staff, 'End access')).toHaveLength(1);
    expect(buttons(staff, 'Grant AI credit')).toHaveLength(0);
    expect(buttons(gone, 'End access')).toHaveLength(0);
    expect(buttons(gone, 'Extend access')).toHaveLength(1);
  });
});
