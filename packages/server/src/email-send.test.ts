import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverEmail, mailboxAddress } from './email-send';
import type { Env } from './types';

const message = {
  to: 'owner@private.test',
  from: { email: 'alerts@testosaurus.dev', name: 'Testosaurus' },
  subject: 'Subject',
  text: 'Body',
  html: '<p>Body</p>'
};

const PRODUCTION_URL = 'https://testosaurus.dev';

function errorLogs(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return spy.mock.calls.map((call: unknown[]) => JSON.parse(String(call[0])) as Record<string, unknown>);
}

describe('mailboxAddress', () => {
  it('names each mailbox on the APP_BASE_URL host', () => {
    const env = { APP_BASE_URL: PRODUCTION_URL };
    expect(mailboxAddress(env, 'alerts')).toBe('alerts@testosaurus.dev');
    expect(mailboxAddress(env, 'reports')).toBe('reports@testosaurus.dev');
    expect(mailboxAddress(env, 'support')).toBe('support@testosaurus.dev');
  });

  it('drops the port and path of the base URL', () => {
    expect(mailboxAddress({ APP_BASE_URL: 'https://feedback.example.org:8443' }, 'support')).toBe('support@feedback.example.org');
  });

  it('falls back to localhost when APP_BASE_URL is missing', () => {
    expect(mailboxAddress({}, 'alerts')).toBe('alerts@localhost');
  });
});

describe('deliverEmail', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns true and sends with the support Reply-To on success', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: PRODUCTION_URL } as unknown as Env;

    expect(await deliverEmail(env, message, 'usage_alert')).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ ...message, replyTo: 'support@testosaurus.dev' });
  });

  it('sets the Reply-To to the support mailbox of the configured host', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: 'https://feedback.example.org' } as unknown as Env;

    await deliverEmail(env, message, 'usage_alert');
    expect(send.mock.calls[0][0].replyTo).toBe('support@feedback.example.org');
  });

  it('sends without a Reply-To when the message asks for none', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send }, APP_BASE_URL: PRODUCTION_URL } as unknown as Env;

    await deliverEmail(env, { ...message, replyTo: null }, 'reporter_ack');
    expect(send.mock.calls[0][0]).not.toHaveProperty('replyTo');
  });

  it('passes extra headers through to the binding', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = { EMAIL: { send } } as unknown as Env;

    await deliverEmail(env, { ...message, headers: { 'List-Unsubscribe': '<https://testosaurus.dev/dashboard/?view=usage>' } }, 'usage_alert');
    expect(send.mock.calls[0][0].headers).toEqual({ 'List-Unsubscribe': '<https://testosaurus.dev/dashboard/?view=usage>' });
  });

  it('returns false and logs email.failed with the kind and error code, never the address, when send throws', async () => {
    const failure = Object.assign(new Error('rejected owner@private.test'), { code: 'E_RECIPIENT_SUPPRESSED' });
    const send = vi.fn().mockRejectedValue(failure);
    const env = { EMAIL: { send } } as unknown as Env;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await deliverEmail(env, message, 'balance_alert')).toBe(false);
    expect(errorLogs(spy)).toEqual([{ event: 'email.failed', kind: 'balance_alert', code: 'E_RECIPIENT_SUPPRESSED' }]);
    expect(spy.mock.calls.flat().join(' ')).not.toContain('owner@private.test');
  });

  it('falls back to the error name when the failure carries no code', async () => {
    const send = vi.fn().mockRejectedValue(new TypeError('owner@private.test is bad'));
    const env = { EMAIL: { send } } as unknown as Env;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await deliverEmail(env, message, 'usage_alert')).toBe(false);
    expect(errorLogs(spy)).toEqual([{ event: 'email.failed', kind: 'usage_alert', code: 'TypeError' }]);
    expect(spy.mock.calls.flat().join(' ')).not.toContain('owner@private.test');
  });

  it('returns false and logs when the EMAIL binding is missing', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await deliverEmail({} as Env, message, 'member_invite')).toBe(false);
    expect(errorLogs(spy)).toEqual([{ event: 'email.failed', kind: 'member_invite', code: 'unbound' }]);
  });
});
