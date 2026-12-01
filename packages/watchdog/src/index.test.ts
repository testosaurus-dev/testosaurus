import { afterEach, describe, expect, it, vi } from 'vitest';
import watchdog, { alertEmails, evaluate, parseTargets, renderStatusHtml, type CheckState, type Alert, type Env, type TargetResult, type TargetState } from './index';

const URL_A = 'https://x/up';
const T0 = '2026-10-23T10:00:00.000Z';
const T1 = '2026-10-23T10:01:00.000Z';
const T2 = '2026-10-23T10:02:00.000Z';
const T5 = '2026-10-23T10:05:00.000Z';
const T10 = '2026-10-23T10:10:00.000Z';
const T15 = '2026-10-23T10:15:00.000Z';
const T20 = '2026-10-23T10:20:00.000Z';

function result(url: string, ok: boolean, status = ok ? 200 : 503): TargetResult {
  return { url, label: url, ok, status, ms: 42, error: ok ? null : `HTTP ${status}` };
}

function target(overrides: Partial<TargetState> = {}): TargetState {
  return { label: URL_A, down: false, failing: 0, since: T0, lastChecked: T0, status: 200, ms: 42, error: null, ...overrides };
}

function memoryKv(initial: Record<string, string> = {}): Env['WATCHDOG'] & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async get(key: string) {
      return data.get(key) ?? null;
    },
    async put(key: string, value: string) {
      data.set(key, value);
    }
  };
}

interface TextFiles {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

async function readWranglerToml(): Promise<string> {
  const fsModule: string = 'node:fs';
  const fs = (await import(fsModule)) as TextFiles;
  return fs.readFileSync(new URL('../wrangler.toml', (import.meta as ImportMeta & { url: string }).url), 'utf8');
}

describe('evaluate', () => {
  it('stays silent on the first failed run and records the reason', () => {
    const { state, alerts } = evaluate({}, [result(URL_A, false)], T0);
    expect(alerts).toEqual([]);
    expect(state[URL_A]).toMatchObject({ down: false, failing: 1, since: T0, error: 'HTTP 503', status: 503 });
  });

  it('announces DOWN once, on the third failed run ten minutes after the first', () => {
    let state: CheckState = {};
    const sent: string[] = [];
    for (const at of [T0, T5, T10, T15]) {
      const next = evaluate(state, [result(URL_A, false)], at);
      state = next.state;
      sent.push(...next.alerts.map((alert) => `${alert.kind}@${alert.at}`));
    }
    expect(sent).toEqual([`down@${T10}`]);
    expect(state[URL_A]).toMatchObject({ down: true, failing: 4, since: T0 });
  });

  it('reports the failing streak in the DOWN alert', () => {
    const prev: CheckState = { [URL_A]: target({ failing: 2, since: T0 }) };
    const { alerts } = evaluate(prev, [result(URL_A, false)], T10);
    expect(alerts).toEqual([{ kind: 'down', url: URL_A, label: URL_A, error: 'HTTP 503', failing: 3, since: T0, at: T10 }]);
  });

  it('does not announce three failed runs inside two minutes', () => {
    let state: CheckState = {};
    for (const at of [T0, T1, T2]) {
      const next = evaluate(state, [result(URL_A, false)], at);
      expect(next.alerts).toEqual([]);
      state = next.state;
    }
    expect(state[URL_A]).toMatchObject({ down: false, failing: 3 });
  });

  it('does not announce ten minutes of time with fewer than three failed runs', () => {
    const first = evaluate({}, [result(URL_A, false)], T0);
    const second = evaluate(first.state, [result(URL_A, false)], T10);
    expect(second.alerts).toEqual([]);
    expect(second.state[URL_A].failing).toBe(2);
  });

  it('resets silently when a failing streak ends before confirmation', () => {
    let state: CheckState = {};
    for (const at of [T0, T5]) state = evaluate(state, [result(URL_A, false)], at).state;
    const { state: after, alerts } = evaluate(state, [result(URL_A, true)], T10);
    expect(alerts).toEqual([]);
    expect(after[URL_A]).toMatchObject({ down: false, failing: 0, error: null, since: T10 });
  });

  it('announces recovery with the original since after an announced outage', () => {
    const prev: CheckState = { [URL_A]: target({ down: true, failing: 5, since: T0, lastChecked: T15, status: 503, error: 'HTTP 503' }) };
    const { state, alerts } = evaluate(prev, [result(URL_A, true)], T20);
    expect(alerts).toEqual([{ kind: 'recovery', url: URL_A, label: URL_A, error: null, failing: 5, since: T0, at: T20 }]);
    expect(state[URL_A]).toMatchObject({ down: false, failing: 0, since: T20, error: null });
  });

  it('stays silent for healthy targets, records first-seen time and keeps it', () => {
    const first = evaluate({}, [result(URL_A, true)], T0);
    expect(first.alerts).toEqual([]);
    expect(first.state[URL_A]).toMatchObject({ down: false, failing: 0, since: T0 });
    const second = evaluate(first.state, [result(URL_A, true)], T5);
    expect(second.state[URL_A]).toMatchObject({ since: T0, lastChecked: T5 });
  });

  it('keeps status 0 for connection failures', () => {
    const { state } = evaluate({}, [{ url: URL_A, label: URL_A, ok: false, status: 0, ms: 5000, error: 'request failed' }], T0);
    expect(state[URL_A]).toMatchObject({ status: 0, error: 'request failed' });
  });
});

describe('alertEmails', () => {
  const down = (label: string): Alert => ({ kind: 'down', url: `https://x/${label}`, label, error: 'HTTP 503', failing: 3, since: T0, at: T10 });
  const recovery = (label: string): Alert => ({ kind: 'recovery', url: `https://x/${label}`, label, error: null, failing: 4, since: T0, at: T20 });

  it('writes one DOWN email for a single target with reason, since and failed checks', () => {
    const mails = alertEmails([down('a')]);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe('[watchdog] DOWN: a');
    expect(mails[0].text).toContain('https://x/a');
    expect(mails[0].text).toContain('HTTP 503');
    expect(mails[0].text).toContain(T0);
    expect(mails[0].text).toContain('Failed checks: 3');
    expect(mails[0].text).toContain('The watchdog checks every 5 minutes, alerts after 10 minutes of failed checks, and will email again on recovery.');
  });

  it('writes one RECOVERED email naming when it recovered and when the outage began', () => {
    const mails = alertEmails([recovery('a')]);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe('[watchdog] RECOVERED: a');
    expect(mails[0].text).toContain(T20);
    expect(mails[0].text).toContain(T0);
    expect(mails[0].text).toContain('https://x/a');
  });

  it('groups several targets into one email per kind', () => {
    const mails = alertEmails([down('a'), down('b'), down('c'), recovery('d'), recovery('e')]);
    expect(mails.map((mail) => mail.subject)).toEqual(['[watchdog] DOWN: a and 2 more', '[watchdog] RECOVERED: d and 1 more']);
    expect(mails[0].text).toContain('https://x/b');
    expect(mails[0].text).toContain('https://x/c');
    expect(mails[1].text).toContain('https://x/e');
  });

  it('writes nothing when no target changed', () => {
    expect(alertEmails([])).toEqual([]);
  });
});

describe('renderStatusHtml', () => {
  it('reports all operational when nothing is down', () => {
    const state: CheckState = { 'https://x/up': target({ lastChecked: '2026-09-02T18:00:00.000Z' }) };
    const html = renderStatusHtml(state, 'support@testosaurus.dev');
    expect(html).toContain('All systems operational');
    expect(html).toContain('Operational');
  });

  it('reports degraded and names the failing component', () => {
    const state: CheckState = {
      'https://x/up': target({ lastChecked: '2026-09-02T18:00:00.000Z' }),
      'https://x/dashboard/': target({ label: 'https://x/dashboard/', down: true, failing: 3, lastChecked: '2026-09-02T18:00:00.000Z', status: 503, error: 'HTTP 503' })
    };
    const html = renderStatusHtml(state, 'support@testosaurus.dev');
    expect(html).toContain('Degraded performance');
    expect(html).toContain('https://x/dashboard/');
    expect(html).toContain('Degraded');
  });

  it('keeps a target operational while its failures are unconfirmed and shows no response for status 0', () => {
    const state: CheckState = { 'https://x/up': target({ failing: 2, status: 0, error: 'timed out after 10 s', lastChecked: '2026-09-02T18:00:00.000Z' }) };
    const html = renderStatusHtml(state, 'support@testosaurus.dev');
    expect(html).toContain('All systems operational');
    expect(html).toContain('no response');
    expect(html).not.toContain('0 · ');
  });

  it('ends with the incidents address of the site', () => {
    const state: CheckState = { 'https://x/up': target({ lastChecked: '2026-09-02T18:00:00.000Z' }) };
    expect(renderStatusHtml(state, 'support@testosaurus.dev')).toContain('<p>Checked every 5 minutes by an independent watchdog worker. Incidents: support@testosaurus.dev</p>');
  });

  it('leaves the incidents sentence off when no support address is known', () => {
    const state: CheckState = { 'https://x/up': target({ lastChecked: '2026-09-02T18:00:00.000Z' }) };
    const html = renderStatusHtml(state, null);
    expect(html).toContain('<p>Checked every 5 minutes by an independent watchdog worker.</p>');
    expect(html).not.toContain('Incidents');
  });

  it('renders a neutral empty state before the first check', () => {
    expect(renderStatusHtml({}, 'support@testosaurus.dev')).toContain('No checks recorded yet');
  });
});

describe('targets', () => {
  it('parses binding targets as internal checks and plain URLs as public checks', () => {
    expect(parseTargets('binding:https://testosaurus.dev/health, https://testosaurus.dev/health ,,')).toEqual([
      { key: 'binding:https://testosaurus.dev/health', url: 'https://testosaurus.dev/health', label: 'Worker (internal) /health', mode: 'binding' },
      { key: 'https://testosaurus.dev/health', url: 'https://testosaurus.dev/health', label: 'https://testosaurus.dev/health', mode: 'public' }
    ]);
  });

  it('labels a malformed binding target instead of throwing', () => {
    expect(parseTargets('binding:not a url')).toEqual([{ key: 'binding:not a url', url: 'not a url', label: 'Worker (internal) not a url', mode: 'binding' }]);
    expect(parseTargets('binding:https://testosaurus.dev')[0].label).toBe('Worker (internal) /');
  });
});

describe('scheduled checks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends binding targets through MAIN and public targets through global fetch with a timeout, never MAIN', async () => {
    const mainFetch = vi.fn(async () => new Response('ok'));
    const publicFetch = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', publicFetch);
    const kv = memoryKv();
    const env: Env = { WATCHDOG: kv, MAIN: { fetch: mainFetch }, CHECK_TARGETS: 'binding:https://testosaurus.dev/health, https://testosaurus.dev/dashboard/' };
    await watchdog.scheduled({}, env);
    expect(mainFetch).toHaveBeenCalledTimes(1);
    expect((mainFetch.mock.calls[0] as unknown as [string])[0]).toBe('https://testosaurus.dev/health');
    expect(publicFetch).toHaveBeenCalledTimes(1);
    const [url, init] = publicFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://testosaurus.dev/dashboard/');
    expect(init.redirect).toBe('follow');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const state = JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState;
    expect(state['binding:https://testosaurus.dev/health'].label).toBe('Worker (internal) /health');
    expect(state['https://testosaurus.dev/dashboard/'].down).toBe(false);
  });

  it('marks a binding target down when MAIN is not bound instead of falling back to a public fetch', async () => {
    const publicFetch = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', publicFetch);
    const kv = memoryKv();
    await watchdog.scheduled({}, { WATCHDOG: kv, CHECK_TARGETS: 'binding:https://testosaurus.dev/health' });
    expect(publicFetch).not.toHaveBeenCalled();
    const state = JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState;
    expect(state['binding:https://testosaurus.dev/health']).toMatchObject({ down: false, failing: 1, status: 0, error: 'MAIN service binding is not configured' });
  });

  it('drops state for targets that are no longer checked', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')));
    const stale: CheckState = { 'https://testosaurus.example.workers.dev/health': target({ label: 'https://testosaurus.example.workers.dev/health', ms: 5 }) };
    const kv = memoryKv({ 'watchdog.state.v3': JSON.stringify(stale) });
    await watchdog.scheduled({}, { WATCHDOG: kv, CHECK_TARGETS: 'https://testosaurus.dev/health' });
    expect(Object.keys(JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState)).toEqual(['https://testosaurus.dev/health']);
  });

  describe('failure handling', () => {
    const FIVE = 'binding:https://testosaurus.dev/health, https://testosaurus.dev/health, https://testosaurus.dev/health/cron, https://testosaurus.dev/testosaurus.version.json, https://testosaurus.dev/dashboard/';

    function seeded(targets: string, failing: number, ago: number): ReturnType<typeof memoryKv> {
      const since = new Date(Date.now() - ago).toISOString();
      const state: CheckState = {};
      for (const parsed of parseTargets(targets)) state[parsed.key] = target({ label: parsed.label, failing, since, error: 'HTTP 0' });
      return memoryKv({ 'watchdog.state.v3': JSON.stringify(state) });
    }

    it('sends one DOWN email for five targets confirmed in the same run', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
      const send = vi.fn(async () => undefined);
      const kv = seeded(FIVE, 2, 10 * 60_000);
      await watchdog.scheduled({}, { WATCHDOG: kv, MAIN: { fetch: vi.fn(async () => new Response('down', { status: 500 })) }, EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', APP_BASE_URL: 'https://testosaurus.dev', CHECK_TARGETS: FIVE });
      expect(send).toHaveBeenCalledTimes(1);
      const mail = (send.mock.calls[0] as unknown as [{ subject: string; text: string; from: { email: string; name: string } }])[0];
      expect(mail.from).toEqual({ email: 'alerts@testosaurus.dev', name: 'Testosaurus Watchdog' });
      expect(mail.subject).toBe('[watchdog] DOWN: Worker (internal) /health and 4 more');
      for (const parsed of parseTargets(FIVE)) expect(mail.text).toContain(parsed.key);
      const state = JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState;
      expect(Object.values(state).every((entry) => entry.down && entry.failing === 3)).toBe(true);
    });

    it('measures the confirmation window from the scheduled time', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
      const send = vi.fn(async () => undefined);
      const scheduledTime = Date.parse('2026-10-23T10:10:00.000Z');
      const since = '2026-10-23T10:00:00.000Z';
      const url = 'https://testosaurus.dev/health';
      const kv = memoryKv({ 'watchdog.state.v3': JSON.stringify({ [url]: target({ label: parseTargets(url)[0].label, failing: 2, since, error: 'HTTP 503' }) }) });
      await watchdog.scheduled({ scheduledTime }, { WATCHDOG: kv, EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', APP_BASE_URL: 'https://testosaurus.dev', CHECK_TARGETS: url });
      expect(send).toHaveBeenCalledTimes(1);
      expect((send.mock.calls[0] as unknown as [{ from: { email: string; name: string } }])[0].from).toEqual({ email: 'alerts@testosaurus.dev', name: 'Testosaurus Watchdog' });
    });

    it('sends from the alerts mailbox of the configured host', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
      const send = vi.fn(async () => undefined);
      const url = 'https://feedback.example.org/health';
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const kv = memoryKv({ 'watchdog.state.v3': JSON.stringify({ [url]: target({ label: url, failing: 2, since, error: 'HTTP 503' }) }) });
      await watchdog.scheduled({}, { WATCHDOG: kv, EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', APP_BASE_URL: 'https://feedback.example.org:8443', CHECK_TARGETS: url });
      expect((send.mock.calls[0] as unknown as [{ from: { email: string } }])[0].from.email).toBe('alerts@feedback.example.org');
    });

    it.each([['missing', undefined], ['invalid', 'not a url']])('sends nothing and logs watchdog.alert_unsent when APP_BASE_URL is %s', async (_name, appBaseUrl) => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
      const send = vi.fn(async () => undefined);
      const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const url = 'https://testosaurus.dev/health';
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const kv = memoryKv({ 'watchdog.state.v3': JSON.stringify({ [url]: target({ label: url, failing: 2, since, error: 'HTTP 503' }) }) });
      await watchdog.scheduled({}, { WATCHDOG: kv, EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', ...(appBaseUrl === undefined ? {} : { APP_BASE_URL: appBaseUrl }), CHECK_TARGETS: url });
      expect(send).not.toHaveBeenCalled();
      const events = logs.mock.calls.map((call) => String(call[0])).filter((line) => line.includes('watchdog.alert_unsent'));
      expect(events.map((line) => JSON.parse(line) as unknown)).toEqual([{ event: 'watchdog.alert_unsent', reason: 'APP_BASE_URL is not configured', count: 1 }]);
      logs.mockRestore();
    });

    it('does not email a first failure', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
      const send = vi.fn(async () => undefined);
      await watchdog.scheduled({}, { WATCHDOG: memoryKv(), MAIN: { fetch: vi.fn(async () => new Response('down', { status: 500 })) }, EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', CHECK_TARGETS: FIVE });
      expect(send).not.toHaveBeenCalled();
    });

    it('stores a timeout reason and logs the failed check', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))));
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const kv = memoryKv();
        await watchdog.scheduled({}, { WATCHDOG: kv, CHECK_TARGETS: 'https://testosaurus.dev/health' });
        const state = JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState;
        expect(state['https://testosaurus.dev/health']).toMatchObject({ status: 0, failing: 1, error: 'timed out after 10 s' });
        const lines = logged.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatchObject({ event: 'watchdog.check_failed', target: 'https://testosaurus.dev/health', status: 0, error: 'timed out after 10 s' });
        expect(typeof lines[0].ms).toBe('number');
      } finally {
        logged.mockRestore();
      }
    });

    it('records the message of other thrown errors on one line, cut to 200 characters', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error(`boom\n${'x'.repeat(300)}`))));
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const kv = memoryKv();
        await watchdog.scheduled({}, { WATCHDOG: kv, CHECK_TARGETS: 'https://testosaurus.dev/health' });
        const state = JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState;
        const error = state['https://testosaurus.dev/health'].error ?? '';
        expect(error.startsWith('boom xxx')).toBe(true);
        expect(error).toHaveLength(200);
        expect(error).not.toContain('\n');
      } finally {
        logged.mockRestore();
      }
    });

    it('falls back to a generic reason when the thrown error has no message', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error(''))));
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const kv = memoryKv();
        await watchdog.scheduled({}, { WATCHDOG: kv, CHECK_TARGETS: 'https://testosaurus.dev/health' });
        const state = JSON.parse(kv.data.get('watchdog.state.v3') ?? '{}') as CheckState;
        expect(state['https://testosaurus.dev/health'].error).toBe('request failed');
      } finally {
        logged.mockRestore();
      }
    });

    it('cancels response bodies so they do not hold connections open', async () => {
      const failing = new Response('down', { status: 503 });
      const healthy = new Response('ok');
      const cancelFailing = vi.spyOn(failing.body as ReadableStream, 'cancel');
      const cancelHealthy = vi.spyOn(healthy.body as ReadableStream, 'cancel');
      vi.stubGlobal('fetch', vi.fn(async () => failing));
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        await watchdog.scheduled({}, { WATCHDOG: memoryKv(), MAIN: { fetch: vi.fn(async () => healthy) }, CHECK_TARGETS: 'binding:https://testosaurus.dev/health, https://testosaurus.dev/health' });
        expect(cancelFailing).toHaveBeenCalledTimes(1);
        expect(cancelHealthy).toHaveBeenCalledTimes(1);
      } finally {
        logged.mockRestore();
      }
    });
  });
});

describe('status page', () => {
  it('renders the internal label and hides state for targets that are no longer checked', async () => {
    const state: CheckState = {
      'binding:https://testosaurus.dev/health': target({ label: 'Worker (internal) /health', lastChecked: '2026-10-10T08:00:00.000Z', ms: 4 }),
      'https://testosaurus.example.workers.dev/health': target({ label: 'https://testosaurus.example.workers.dev/health', lastChecked: '2026-10-10T08:00:00.000Z', ms: 4 })
    };
    const env: Env = { WATCHDOG: memoryKv({ 'watchdog.state.v3': JSON.stringify(state) }), CHECK_TARGETS: 'binding:https://testosaurus.dev/health' };
    const html = await (await watchdog.fetch(new Request('https://status.example/'), env)).text();
    expect(html).toContain('Worker (internal) /health');
    expect(html).not.toContain('workers.dev');
    const json = (await (await watchdog.fetch(new Request('https://status.example/status.json'), env)).json()) as { state: CheckState };
    expect(Object.keys(json.state)).toEqual(['binding:https://testosaurus.dev/health']);
  });
});

describe('status page incidents address', () => {
  it('names the support mailbox of the configured host', async () => {
    const state: CheckState = { 'https://example.org/health': target({ label: 'https://example.org/health', lastChecked: '2026-10-10T08:00:00.000Z' }) };
    const env: Env = { WATCHDOG: memoryKv({ 'watchdog.state.v3': JSON.stringify(state) }), CHECK_TARGETS: 'https://example.org/health', APP_BASE_URL: 'https://example.org' };
    const html = await (await watchdog.fetch(new Request('https://status.example/'), env)).text();
    expect(html).toContain('Incidents: support@example.org');
  });

  it('leaves the incidents sentence off without APP_BASE_URL', async () => {
    const state: CheckState = { 'https://example.org/health': target({ label: 'https://example.org/health', lastChecked: '2026-10-10T08:00:00.000Z' }) };
    const env: Env = { WATCHDOG: memoryKv({ 'watchdog.state.v3': JSON.stringify(state) }), CHECK_TARGETS: 'https://example.org/health' };
    const html = await (await watchdog.fetch(new Request('https://status.example/'), env)).text();
    expect(html).not.toContain('Incidents');
  });
});

describe('wrangler.toml', () => {
  it('sets APP_BASE_URL to the public site', async () => {
    expect(await readWranglerToml()).toMatch(/^APP_BASE_URL\s*=\s*"https:\/\/testosaurus\.dev"/m);
  });

  it('checks the public testosaurus.dev URLs, including cron health, and never the dead workers.dev host', async () => {
    const toml = await readWranglerToml();
    const line = /^CHECK_TARGETS\s*=\s*"([^"]*)"/m.exec(toml);
    const targets = parseTargets(line?.[1] ?? '');
    expect(targets.map((target) => target.key)).toEqual([
      'binding:https://testosaurus.dev/health',
      'https://testosaurus.dev/health',
      'https://testosaurus.dev/health/cron',
      'https://testosaurus.dev/testosaurus.version.json',
      'https://testosaurus.dev/dashboard/'
    ]);
    expect(toml).not.toContain('workers.dev');
    expect(toml).toMatch(/^compatibility_flags\s*=\s*\[[^\]]*"global_fetch_strictly_public"/m);
  });

  it('sends alerts to the role mailbox', async () => {
    expect(await readWranglerToml()).toMatch(/^OPERATOR_EMAIL = "ops@testosaurus\.dev"$/m);
  });
});
