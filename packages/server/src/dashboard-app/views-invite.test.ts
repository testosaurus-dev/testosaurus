// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InviteCtx } from './views-invite';

interface InviteApi {
  mountInvite: (ctx: InviteCtx) => Promise<void>;
}

interface StateApi {
  setInviteToken: (token: string) => void;
  getInviteToken: () => string | null;
}

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => ''
  } as unknown as Response;
}

function stubFetch(handler: (url: string, init?: RequestInit) => unknown): Array<{ url: string; method: string; body?: string }> {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined });
    const out = handler(url, init);
    if (out && typeof out === 'object' && 'status' in out && 'body' in out) {
      return jsonResponse((out as { body: unknown }).body, (out as { status: number }).status);
    }
    return jsonResponse(out);
  }) as typeof fetch;
  return calls;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

describe('invite accept view', () => {
  let views: InviteApi;
  let state: StateApi;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    views = (await import('./views-invite')) as unknown as InviteApi;
    state = (await import('./state')) as unknown as StateApi;
  });

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function baseCtx(over: Partial<InviteCtx> = {}): InviteCtx {
    return {
      content: document.createElement('div'),
      isCurrent: () => true,
      sessionEmail: 'invited@x.test',
      onAuthError: () => {},
      onJoined: () => {},
      ...over
    };
  }

  it('warns and disables joining when the session email differs from the invite', async () => {
    stubFetch((url) => (url.includes('/api/members/invite')
      ? { ownerEmail: 'owner@x.test', email: 'invited@x.test' }
      : { ok: true }));
    state.setInviteToken('tok123');
    const ctx = baseCtx({ sessionEmail: 'someoneelse@x.test' });
    await views.mountInvite(ctx);
    const text = ctx.content.textContent ?? '';
    expect(text).toContain('owner@x.test');
    expect(text).toContain('This invite was sent to invited@x.test');
    const join = ctx.content.querySelector('button.btn-primary, button.btn-small') as HTMLButtonElement;
    expect(join?.disabled).toBe(true);
  });

  it('joins on click, clears the stored token, and reports success', async () => {
    const calls = stubFetch((url, init) => {
      if (url.includes('/api/members/invite')) return { ownerEmail: 'owner@x.test', email: 'invited@x.test' };
      if (url.includes('/api/members/accept')) return { ok: true };
      return { ok: true };
    });
    state.setInviteToken('tok123');
    const onJoined = vi.fn();
    const ctx = baseCtx({ onJoined });
    await views.mountInvite(ctx);
    const join = ctx.content.querySelector('button.btn-primary, button.btn-small') as HTMLButtonElement;
    expect(join.disabled).toBe(false);
    join.click();
    await settle();
    const accept = calls.find((c) => c.url.includes('/api/members/accept'));
    expect(accept?.method).toBe('POST');
    expect(JSON.parse(accept?.body ?? '{}')).toEqual({ inviteToken: 'tok123' });
    expect(state.getInviteToken()).toBeNull();
    expect(onJoined).toHaveBeenCalledTimes(1);
    expect(ctx.content.textContent).toContain('Joined');
  });

  it('surfaces the server error when acceptance is rejected', async () => {
    stubFetch((url, init) => {
      if (init?.method === 'POST') return { status: 409, body: { error: 'already a member of a workspace' } };
      return { ownerEmail: 'owner@x.test', email: 'invited@x.test' };
    });
    state.setInviteToken('tok123');
    const ctx = baseCtx();
    await views.mountInvite(ctx);
    (ctx.content.querySelector('button.btn-primary, button.btn-small') as HTMLButtonElement).click();
    await settle();
    expect(ctx.content.textContent).toContain('already a member of a workspace');
    expect(state.getInviteToken()).toBe('tok123');
  });

  it('shows an invalid invite and clears the token when leaving', async () => {
    stubFetch(() => ({ status: 404, body: { error: 'invite not found' } }));
    state.setInviteToken('tok123');
    const ctx = baseCtx();
    await views.mountInvite(ctx);
    expect(ctx.content.textContent).toContain('no longer valid');
    const back = Array.from(ctx.content.querySelectorAll('button')).find((b) => b.textContent === 'Back to dashboard') as HTMLButtonElement;
    back.click();
    expect(state.getInviteToken()).toBeNull();
  });

  it('treats a rate-limited preview as temporary, keeps the token and retries on request', async () => {
    let limited = true;
    stubFetch((url) => {
      if (!url.includes('/api/members/invite')) return { ok: true };
      return limited ? { status: 429, body: { error: 'rate limited', code: 'rate_limited' } } : { ownerEmail: 'owner@x.test', email: 'invited@x.test' };
    });
    state.setInviteToken('tok123');
    const ctx = baseCtx();
    await views.mountInvite(ctx);
    const text = ctx.content.textContent ?? '';
    expect(text).not.toContain('no longer valid');
    expect(text).not.toContain('rate limited');
    expect(text).toContain('try again');
    expect(state.getInviteToken()).toBe('tok123');
    const retry = Array.from(ctx.content.querySelectorAll('button')).find((b) => b.textContent === 'Try again') as HTMLButtonElement;
    expect(retry).toBeTruthy();
    limited = false;
    retry.click();
    await settle();
    expect(ctx.content.textContent).toContain('owner@x.test');
    expect((ctx.content.querySelector('button.btn-small.accent') as HTMLButtonElement).disabled).toBe(false);
    expect(state.getInviteToken()).toBe('tok123');
  });

  it('treats a server error or a dropped connection as temporary too', async () => {
    stubFetch(() => ({ status: 500, body: { error: 'boom' } }));
    state.setInviteToken('tok123');
    const failing = baseCtx();
    await views.mountInvite(failing);
    expect(failing.content.textContent).not.toContain('no longer valid');
    expect(failing.content.textContent).not.toContain('boom');
    expect(state.getInviteToken()).toBe('tok123');
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
    const offline = baseCtx();
    await views.mountInvite(offline);
    expect(offline.content.textContent).not.toContain('no longer valid');
    expect(offline.content.textContent).toContain('Try again');
    expect(state.getInviteToken()).toBe('tok123');
  });

  it('lets the person dismiss a temporarily unavailable invite with Not now', async () => {
    stubFetch(() => ({ status: 429, body: { error: 'rate limited' } }));
    state.setInviteToken('tok123');
    const ctx = baseCtx();
    await views.mountInvite(ctx);
    const notNow = Array.from(ctx.content.querySelectorAll('button')).find((b) => b.textContent === 'Not now') as HTMLButtonElement;
    notNow.click();
    expect(state.getInviteToken()).toBeNull();
  });

  it('warns and disables joining when the account owns projects or pays for a plan', async () => {
    const calls = stubFetch((url) => (url.includes('/api/members/invite')
      ? { ownerEmail: 'owner@x.test', email: 'invited@x.test', joinBlocked: 'You own apps in your own workspace; leave or delete them first, or join with another account' }
      : { ok: true }));
    state.setInviteToken('tok123');
    const ctx = baseCtx();
    await views.mountInvite(ctx);
    expect(ctx.content.textContent).toContain('You own apps in your own workspace');
    const join = ctx.content.querySelector('button.btn-primary, button.btn-small') as HTMLButtonElement;
    expect(join.disabled).toBe(true);
    join.click();
    await settle();
    expect(calls.some((call) => call.url.includes('/api/members/accept'))).toBe(false);
  });
});
