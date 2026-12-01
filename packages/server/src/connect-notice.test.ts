import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from './test-env';
import { sendConnectNotice } from './connect-notice';
import type { ConnectNoticeInput } from './connect-notice';
import type { Env } from './types';

interface Sent {
  to: string;
  from: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
}

const CONNECTED_AT = new Date('2026-10-16T21:14:30.000Z');

let db: D1Database;
let counter = 0;

beforeAll(async () => {
  db = await createTestD1();
});

function notice(overrides: Partial<ConnectNoticeInput> = {}): ConnectNoticeInput {
  counter += 1;
  return {
    email: `owner-${counter}@example.com`,
    client: 'claude-code',
    keyName: 'Claude Code on dev-laptop · my-app',
    projectName: 'my-app',
    domains: ['localhost', 'app.example.com'],
    requester: { country: 'RO', city: 'Bucharest' },
    approver: { country: 'RO', city: 'Bucharest' },
    consumer: { country: 'RO', city: 'Bucharest' },
    connectedAt: CONNECTED_AT,
    deviceName: 'dev-laptop',
    ...overrides
  };
}

function mail(appBaseUrl = 'https://testosaurus.dev'): { env: Env; sent: Sent[] } {
  const sent: Sent[] = [];
  const env = { DB: db, APP_BASE_URL: appBaseUrl, EMAIL: { send: async (message: Sent) => { sent.push(message); } } } as unknown as Env;
  return { env, sent };
}

describe('sendConnectNotice', () => {
  it('tells the owner which agent connected, with the key, the app and three approximate places', async () => {
    const { env, sent } = mail();
    const input = notice();
    await sendConnectNotice(env, input);
    expect(sent).toHaveLength(1);
    const message = sent[0];
    expect(message.to).toBe(input.email);
    expect(message.subject).toBe("Claude Code connected to your Testosaurus account");
    expect(message.from.name).toBe('Testosaurus');
    expect(message.text.split('\n')[0]).toBe('Claude Code can now read your issues');
    expect(message.text).toContain('Claude Code, which called itself “dev-laptop”, connected to your account on 16 October 2026 at 21:14 UTC.');
    expect(message.text).toContain("It has a triage key named “Claude Code on dev-laptop · my-app”: it can read issues and reports and record fixes; it can't change settings, delete data or spend credit.");
    expect(message.text).toContain('App: my-app, accepting reports from localhost and app.example.com');
    expect(message.text).toContain('Approximate places, from the network: requested near Bucharest, Romania, approved near Bucharest, Romania, connected near Bucharest, Romania.');
    expect(message.text).toContain('https://testosaurus.dev/dashboard/?view=workspace');
    expect(message.html).toContain('>Review agent access</a>');
    expect(message.html).toContain('href="https://testosaurus.dev/dashboard/?view=workspace"');
    expect(message.html).toContain('>agent access</p>');
    expect(message.html).toContain('>Claude Code can now read your issues</h1>');
    expect(message.html).toContain('testo-keymaster.png');
  });

  it('sends from the alerts mailbox and links the dashboard of the configured host', async () => {
    const { env, sent } = mail('https://feedback.example.org');
    await sendConnectNotice(env, notice());
    expect(sent[0].from).toEqual({ email: 'alerts@feedback.example.org', name: 'Testosaurus' });
    expect(sent[0].html).toContain('href="https://feedback.example.org/dashboard/?view=workspace"');
    expect(sent[0].text).toContain('https://feedback.example.org/dashboard/?view=workspace');
    expect(sent[0].html).not.toContain('testosaurus.dev');
  });

  it('gives the revoke-now advice with the button first and the password reset second', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice());
    const advice = 'If this wasn\'t you, revoke the key now with the button below, then choose “Forgot password?” on the sign-in page to set a new password, which signs every other device out.';
    expect(sent[0].text).toContain(advice);
    expect(sent[0].html).toContain(advice.replace(/'/g, '&#39;'));
    expect(sent[0].text.indexOf('revoke the key now')).toBeLessThan(sent[0].text.indexOf('Forgot password?'));
    expect(sent[0].text).not.toContain('Management keys');
    expect(sent[0].text).not.toContain('Workspace settings');
    expect(sent[0].text).not.toContain('nothing to do');
    expect(sent[0].html).not.toContain('ignore this email');
  });

  it('labels the device as what the agent reported and leaves the clause out without one', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice({ deviceName: 'maya-laptop' }));
    await sendConnectNotice(env, notice({ deviceName: null, keyName: 'Claude Code · my-app' }));
    expect(sent[0].text).toContain('Claude Code, which called itself “maya-laptop”, connected to your account on');
    expect(sent[1].text).toContain('Claude Code connected to your account on 16 October 2026 at 21:14 UTC.');
    expect(sent[1].text).not.toContain('called itself');
  });

  it('names a different place for each step, from the network, and says when one is unknown', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice({ requester: { country: 'DE', city: 'Berlin' }, approver: { country: 'RO', city: null }, consumer: { country: null, city: null } }));
    expect(sent[0].text).toContain('Approximate places, from the network: requested near Berlin, Germany, approved in Romania, connected from an unknown location.');
    expect(sent[0].html).toContain('Approximate places, from the network:');
  });

  it('names a city without a country', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice({ requester: { country: null, city: 'Berlin' } }));
    expect(sent[0].text).toContain('requested near Berlin, approved near Bucharest, Romania');
  });

  it('names the Tor network instead of a country code', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice({ requester: { country: 'T1', city: null }, approver: { country: 'RO', city: 'Bucharest' }, consumer: { country: 'T1', city: null } }));
    expect(sent[0].text).toContain('requested from the Tor network, approved near Bucharest, Romania, connected from the Tor network.');
    expect(sent[0].html).toContain('requested from the Tor network,');
    expect(sent[0].text).not.toContain('T1');
  });

  it('names one domain, three domains and a project with none', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice({ domains: ['localhost'] }));
    await sendConnectNotice(env, notice({ domains: ['localhost', 'a.example.com', 'b.example.com'] }));
    await sendConnectNotice(env, notice({ domains: [] }));
    expect(sent[0].text).toContain('App: my-app, accepting reports from localhost\n');
    expect(sent[1].text).toContain('App: my-app, accepting reports from localhost, a.example.com and b.example.com');
    expect(sent[2].text).toContain('App: my-app\n');
  });

  it('uses only the fixed agent name in the subject and the headline, whatever the agent reported', async () => {
    const { env, sent } = mail();
    await sendConnectNotice(env, notice({ client: 'other', keyName: 'Your coding agent on <b>boom</b> · app', deviceName: '<b>boom</b>', projectName: 'app' }));
    await sendConnectNotice(env, notice({ client: 'codex' }));
    await sendConnectNotice(env, notice({ client: 'cursor' }));
    expect(sent.map((message) => message.subject)).toEqual([
      "Your coding agent connected to your Testosaurus account",
      "Codex connected to your Testosaurus account",
      "Cursor connected to your Testosaurus account"
    ]);
    expect(sent[0].subject).not.toContain('boom');
    expect(sent[0].text.split('\n')[0]).toBe('Your coding agent can now read your issues');
    expect(sent[0].text).toContain('Your coding agent, which called itself');
  });

  it('escapes every value the agent controlled in the HTML part', async () => {
    const { env, sent } = mail();
    const payload = '<img src=x onerror=alert(1)>';
    await sendConnectNotice(env, notice({
      keyName: `Claude Code on ${payload} · ${payload}`,
      deviceName: payload,
      projectName: payload,
      domains: [payload, 'localhost'],
      requester: { country: 'RO', city: payload },
      approver: { country: 'RO', city: payload },
      consumer: { country: 'RO', city: payload }
    }));
    const html = sent[0].html;
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('onerror=alert(1)>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(sent[0].subject).not.toContain('img');
  });

  it('sends at most ten notices a day to one address', async () => {
    const { env, sent } = mail();
    const input = notice({ email: 'busy@example.com' });
    for (let index = 0; index < 12; index++) await sendConnectNotice(env, input);
    expect(sent).toHaveLength(10);
  });

  it('gives the allowance back when delivery fails', async () => {
    const send = vi.fn(async () => { throw new Error('mail down'); });
    const failing = { DB: db, EMAIL: { send } } as unknown as Env;
    const input = notice({ email: 'flaky@example.com' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (let index = 0; index < 12; index++) await sendConnectNotice(failing, input);
    expect(send).toHaveBeenCalledTimes(12);
    const { env, sent } = mail();
    await sendConnectNotice(env, input);
    expect(sent).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('does nothing when the mail binding is missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(sendConnectNotice({ DB: db } as unknown as Env, notice())).resolves.toBeUndefined();
    vi.restoreAllMocks();
  });
});
