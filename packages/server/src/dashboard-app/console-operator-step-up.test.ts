// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type StepUp = typeof import('./console-operator-step-up');
type Http = typeof import('./http');

interface Reply {
  status: number;
  data: unknown;
}

const VERIFIED: Reply = { status: 200, data: { steppedUp: true, expiresAt: '2026-12-01T12:00:00.000Z' } };
const INVALID_TEXT = 'That code did not work. Wait for the next code and try again.';
const FORMAT_TEXT = 'Enter the 6-digit code from your authenticator app.';

let stepUp: StepUp;
let http: Http;
let shadow: ShadowRoot;
let replies: Reply[];
let posted: unknown[];

async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

function required(): Error {
  return new http.ApiError(403, 'operator_step_up_required', 'Enter your authenticator code to use operator tools');
}

function dialogs(): HTMLElement[] {
  return Array.from(shadow.querySelectorAll<HTMLElement>('#cx-step-up'));
}

function dialog(): HTMLElement {
  const found = dialogs();
  if (found.length !== 1) throw new Error(`expected one step-up dialog, found ${found.length}`);
  return found[0];
}

function codeInput(): HTMLInputElement {
  return dialog().querySelector<HTMLInputElement>('#cx-step-up-code')!;
}

function errorText(): string {
  return dialog().querySelector('.mdl-error')?.textContent ?? '';
}

async function enter(code: string): Promise<void> {
  const input = codeInput();
  input.value = code;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle();
}

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  stepUp = await import('./console-operator-step-up');
  http = await import('./http');
  shadow = (await import('./state')).shadow;
});

beforeEach(() => {
  replies = [];
  posted = [];
  shadow.replaceChildren();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url, 'http://localhost');
    if (url.pathname !== '/api/operator/step-up') throw new Error(`unexpected request ${url.pathname}`);
    posted.push(typeof init?.body === 'string' ? JSON.parse(init.body) : null);
    const reply = replies.shift() ?? VERIFIED;
    return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, json: async () => reply.data, text: async () => JSON.stringify(reply.data) } as unknown as Response;
  }) as typeof fetch;
});

afterEach(async () => {
  for (const open of dialogs()) open.querySelector<HTMLButtonElement>('.mdl-btn-secondary')?.click();
  await settle();
});

describe('withOperatorStepUp', () => {
  it('opens no dialog when the call passes', async () => {
    const run = vi.fn().mockResolvedValue('directory');
    await expect(stepUp.withOperatorStepUp(run)).resolves.toBe('directory');
    expect(dialogs()).toHaveLength(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('asks for the code, posts it once without spaces and retries the call once', async () => {
    const run = vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('retried');
    const result = stepUp.withOperatorStepUp(run);
    await settle();
    const opened = dialog();
    const titleId = opened.getAttribute('aria-labelledby')!;
    expect(shadow.querySelector(`#${titleId}`)?.textContent).toBe('Enter your authenticator code');
    expect(opened.querySelector('.mdl-eyebrow')?.textContent).toBe('operator');
    expect(opened.textContent).toContain('Operator tools need a code from your authenticator app. One code keeps them open in this browser session for 12 hours.');
    expect(opened.querySelector('label[for="cx-step-up-code"]')?.textContent).toBe('authenticator code');
    const input = codeInput();
    expect(shadow.activeElement).toBe(input);
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(opened.querySelector('.mdl-btn-primary')?.textContent).toBe('verify');
    expect(opened.querySelector('.mdl-btn-secondary')?.textContent).toContain('cancel');
    await enter('12 34 56');
    await expect(result).resolves.toBe('retried');
    expect(posted).toEqual([{ code: '123456' }]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(dialogs()).toHaveLength(0);
  });

  it('shares one dialog between concurrent calls and retries both', async () => {
    const first = vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('first');
    const second = vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('second');
    const results = Promise.all([stepUp.withOperatorStepUp(first), stepUp.withOperatorStepUp(second)]);
    await settle();
    expect(dialogs()).toHaveLength(1);
    await enter('123456');
    await expect(results).resolves.toEqual(['first', 'second']);
    expect(posted).toHaveLength(1);
  });

  it('opens a fresh dialog for a later call after an earlier one was verified', async () => {
    const first = stepUp.withOperatorStepUp(vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('first'));
    await settle();
    await enter('123456');
    await expect(first).resolves.toBe('first');
    const second = stepUp.withOperatorStepUp(vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('second'));
    await settle();
    expect(dialogs()).toHaveLength(1);
    await enter('654321');
    await expect(second).resolves.toBe('second');
    expect(posted).toEqual([{ code: '123456' }, { code: '654321' }]);
  });

  it('keeps the dialog open on a wrong code with an empty, focused field, then accepts the next code', async () => {
    replies = [{ status: 400, data: { error: 'That code is not valid', code: 'operator_step_up_invalid' } }];
    const result = stepUp.withOperatorStepUp(vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('done'));
    await settle();
    await enter('111111');
    expect(errorText()).toBe(INVALID_TEXT);
    expect(codeInput().value).toBe('');
    expect(shadow.activeElement).toBe(codeInput());
    await enter('222222');
    await expect(result).resolves.toBe('done');
    expect(posted).toEqual([{ code: '111111' }, { code: '222222' }]);
  });

  it('asks for six digits before sending anything', async () => {
    const result = stepUp.withOperatorStepUp(vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('done'));
    await settle();
    await enter('12345');
    expect(errorText()).toBe(FORMAT_TEXT);
    await enter('12a456');
    expect(errorText()).toBe(FORMAT_TEXT);
    expect(posted).toEqual([]);
    await enter('123456');
    await expect(result).resolves.toBe('done');
  });

  it('rejects with the original error and does not retry when Esc cancels', async () => {
    const run = vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('never');
    const result = stepUp.withOperatorStepUp(run);
    const rejected = result.catch((error: unknown) => error);
    await settle();
    codeInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle();
    const error = await rejected;
    expect(error).toBeInstanceOf(http.ApiError);
    expect((error as InstanceType<Http['ApiError']>).code).toBe('operator_step_up_required');
    expect(run).toHaveBeenCalledTimes(1);
    expect(dialogs()).toHaveLength(0);
    expect(posted).toEqual([]);
  });

  it('shows the server text when codes are rate limited', async () => {
    replies = [{ status: 429, data: { error: 'Too many codes; wait a minute and try again', code: 'rate_limited' } }];
    void stepUp.withOperatorStepUp(vi.fn().mockRejectedValueOnce(required())).catch(() => undefined);
    await settle();
    await enter('123456');
    expect(errorText()).toBe('Too many codes; wait a minute and try again');
  });

  it('opens no dialog when the server has no operator codes', async () => {
    const unavailable = new http.ApiError(403, 'operator_step_up_unavailable', 'Operator codes are not set up on this server');
    await expect(stepUp.withOperatorStepUp(vi.fn().mockRejectedValue(unavailable))).rejects.toBe(unavailable);
    expect(dialogs()).toHaveLength(0);
  });

  it('closes the dialog and rejects as signed out when the session ended', async () => {
    replies = [{ status: 401, data: { error: 'unauthorized' } }];
    const run = vi.fn().mockRejectedValueOnce(required()).mockResolvedValueOnce('never');
    const rejected = stepUp.withOperatorStepUp(run).catch((error: unknown) => error);
    await settle();
    await enter('123456');
    expect(await rejected).toBeInstanceOf(http.AuthError);
    expect(dialogs()).toHaveLength(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('rejects without a second dialog when the retry still needs a code', async () => {
    const again = required();
    const rejected = stepUp.withOperatorStepUp(vi.fn().mockRejectedValueOnce(required()).mockRejectedValueOnce(again)).catch((error: unknown) => error);
    await settle();
    await enter('123456');
    expect(await rejected).toBe(again);
    await settle();
    expect(dialogs()).toHaveLength(0);
    expect(posted).toHaveLength(1);
  });
});
