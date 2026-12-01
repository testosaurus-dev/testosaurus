export interface TargetResult {
  url: string;
  label: string;
  ok: boolean;
  status: number;
  ms: number;
  error: string | null;
}

export interface TargetState {
  label: string;
  down: boolean;
  failing: number;
  since: string;
  lastChecked: string;
  status: number;
  ms: number;
  error: string | null;
}

export interface CheckState {
  [url: string]: TargetState;
}

export interface Alert {
  kind: 'down' | 'recovery';
  url: string;
  label: string;
  error: string | null;
  failing: number;
  since: string;
  at: string;
}

export const CONFIRM_CHECKS = 3;
export const CONFIRM_MS = 10 * 60_000;

export function evaluate(prev: CheckState, results: TargetResult[], now: string): { state: CheckState; alerts: Alert[] } {
  const state: CheckState = { ...prev };
  const alerts: Alert[] = [];
  const nowMs = Date.parse(now);
  for (const result of results) {
    const was = state[result.url];
    const base = { label: result.label, lastChecked: now, status: result.status, ms: result.ms };
    if (result.ok) {
      if (was?.down) {
        state[result.url] = { ...base, down: false, failing: 0, since: now, error: null };
        alerts.push({ kind: 'recovery', url: result.url, label: result.label, error: null, failing: was.failing, since: was.since, at: now });
      } else {
        const healthy = was !== undefined && was.failing === 0;
        state[result.url] = { ...base, down: false, failing: 0, since: healthy ? was.since : now, error: null };
      }
      continue;
    }
    const failing = (was?.failing ?? 0) + 1;
    if (was?.down) {
      state[result.url] = { ...base, down: true, failing, since: was.since, error: result.error };
      continue;
    }
    const since = was !== undefined && was.failing > 0 ? was.since : now;
    const confirmed = failing >= CONFIRM_CHECKS && nowMs - Date.parse(since) >= CONFIRM_MS;
    state[result.url] = { ...base, down: confirmed, failing, since, error: result.error };
    if (confirmed) {
      alerts.push({ kind: 'down', url: result.url, label: result.label, error: result.error, failing, since, at: now });
    }
  }
  return { state, alerts };
}

export function renderStatusHtml(state: CheckState, supportAddress: string | null): string {
  const urls = Object.keys(state).sort();
  if (urls.length === 0) {
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Status — Testosaurus</title></head><body style="background:#0a0a0a;color:#e4e4e7;font-family:monospace"><p>No checks recorded yet.</p></body></html>';
  }
  const allUp = urls.every((u) => !state[u].down);
  const rows = urls
    .map((u) => {
      const s = state[u];
      const chip = s.down ? '<span class="down">Degraded</span>' : '<span class="up">Operational</span>';
      const checked = s.lastChecked.replace('T', ' ').slice(0, 16) + ' UTC';
      const http = s.status === 0 ? 'no response' : String(s.status);
      return `<tr><td>${s.label}</td><td>${chip}</td><td>${checked}</td><td>${http} · ${s.ms}ms</td></tr>`;
    })
    .join('');
  const incidents = supportAddress === null ? '' : ` Incidents: ${supportAddress}`;
  const banner = allUp ? '<h2 class="ok">All systems operational</h2>' : '<h2 class="bad">Degraded performance</h2>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Status — Testosaurus</title><style>body{background:#0a0a0a;color:#e4e4e7;font-family:ui-monospace,monospace;max-width:760px;margin:48px auto;padding:0 16px}h1{font-size:20px}h2.ok{color:#4ade80}h2.bad{color:#f87171}table{width:100%;border-collapse:collapse;margin-top:16px}td{border-top:1px solid rgba(255,255,255,.1);padding:10px 8px;font-size:13px}.up{color:#4ade80}.down{color:#f87171}p{color:#a1a1aa;font-size:13px}</style></head><body><h1>Testosaurus status</h1>${banner}<table><tr><td>Component</td><td>State</td><td>Checked</td><td>HTTP</td></tr>${rows}</table><p>Checked every 5 minutes by an independent watchdog worker.${incidents}</p></body></html>`;
}

function subjectFor(prefix: string, alerts: Alert[]): string {
  const rest = alerts.length - 1;
  return rest === 0 ? `[watchdog] ${prefix}: ${alerts[0].label}` : `[watchdog] ${prefix}: ${alerts[0].label} and ${rest} more`;
}

export function alertEmails(alerts: Alert[]): { subject: string; text: string }[] {
  const mails: { subject: string; text: string }[] = [];
  const down = alerts.filter((alert) => alert.kind === 'down');
  const recovered = alerts.filter((alert) => alert.kind === 'recovery');
  if (down.length > 0) {
    const entries = down.map((alert) => `${alert.label}\n${alert.url}\nReason: ${alert.error ?? 'unknown'}\nFailing since: ${alert.since}\nFailed checks: ${alert.failing}`);
    mails.push({
      subject: subjectFor('DOWN', down),
      text: `${entries.join('\n\n')}\n\nThe watchdog checks every 5 minutes, alerts after 10 minutes of failed checks, and will email again on recovery.`
    });
  }
  if (recovered.length > 0) {
    const entries = recovered.map((alert) => `${alert.label}\n${alert.url}\nRecovered at: ${alert.at}\nDown since: ${alert.since}`);
    mails.push({ subject: subjectFor('RECOVERED', recovered), text: entries.join('\n\n') });
  }
  return mails;
}

export interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface EmailLike {
  send(msg: { to: string; from: { email: string; name: string }; subject: string; text: string }): Promise<void>;
}

export interface Env {
  WATCHDOG: KvLike;
  MAIN?: { fetch(input: string, init?: RequestInit): Promise<Response> };
  EMAIL?: EmailLike;
  OPERATOR_EMAIL?: string;
  CHECK_TARGETS?: string;
  APP_BASE_URL?: string;
}

export interface Target {
  key: string;
  url: string;
  label: string;
  mode: 'binding' | 'public';
}

const STATE_KEY = 'watchdog.state.v3';
const BINDING_PREFIX = 'binding:';
const CHECK_TIMEOUT_MS = 10_000;

function siteHost(env: Env): string | null {
  if (!env.APP_BASE_URL) return null;
  try {
    return new URL(env.APP_BASE_URL).hostname;
  } catch {
    return null;
  }
}

function parseTarget(key: string): Target {
  if (!key.startsWith(BINDING_PREFIX)) return { key, url: key, label: key, mode: 'public' };
  const url = key.slice(BINDING_PREFIX.length).trim();
  return { key, url, label: `Worker (internal) ${url.replace(/^[a-z]+:\/\/[^/]*/i, '') || '/'}`, mode: 'binding' };
}

export function parseTargets(raw: string): Target[] {
  return raw
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map(parseTarget);
}

function currentState(state: CheckState, targets: Target[]): CheckState {
  const keys = new Set(targets.map((target) => target.key));
  return Object.fromEntries(Object.entries(state).filter(([key]) => keys.has(key)));
}

async function readState(env: Env, targets: Target[]): Promise<CheckState> {
  const raw = await env.WATCHDOG.get(STATE_KEY);
  return currentState(raw ? (JSON.parse(raw) as CheckState) : {}, targets);
}

function fetchTarget(env: Env, target: Target): Promise<Response> {
  const signal = AbortSignal.timeout(CHECK_TIMEOUT_MS);
  if (target.mode === 'public') return fetch(target.url, { redirect: 'follow', signal });
  if (!env.MAIN) return Promise.reject(new Error('MAIN service binding is not configured'));
  return env.MAIN.fetch(target.url, { signal });
}

function failureReason(err: unknown): string {
  if (err !== null && typeof err === 'object' && (err as { name?: unknown }).name === 'TimeoutError') {
    return `timed out after ${CHECK_TIMEOUT_MS / 1000} s`;
  }
  const message = err instanceof Error ? err.message : '';
  return message.replace(/\s+/g, ' ').trim().slice(0, 200) || 'request failed';
}

async function checkTarget(env: Env, target: Target): Promise<TargetResult> {
  const started = Date.now();
  let status = 0;
  let error: string | null = null;
  try {
    const res = await fetchTarget(env, target);
    status = res.status;
    try {
      void Promise.resolve(res.body?.cancel()).catch(() => undefined);
    } catch {}
    if (status < 200 || status >= 400) error = `HTTP ${status}`;
  } catch (err) {
    error = failureReason(err);
  }
  const ms = Date.now() - started;
  if (error !== null) {
    console.error(JSON.stringify({ event: 'watchdog.check_failed', target: target.key, status, error, ms }));
  }
  return { url: target.key, label: target.label, ok: error === null, status, ms, error };
}

export default {
  async scheduled(controller: { scheduledTime?: unknown } | undefined, env: Env): Promise<void> {
    const targets = parseTargets(env.CHECK_TARGETS ?? '');
    if (targets.length === 0) return;
    const now = new Date(typeof controller?.scheduledTime === 'number' ? controller.scheduledTime : Date.now()).toISOString();
    const results = await Promise.all(targets.map((target) => checkTarget(env, target)));
    const prev = await readState(env, targets);
    const { state, alerts } = evaluate(prev, results, now);
    await env.WATCHDOG.put(STATE_KEY, JSON.stringify(state));
    if (!env.OPERATOR_EMAIL || !env.EMAIL) return;
    const mails = alertEmails(alerts);
    if (mails.length === 0) return;
    const host = siteHost(env);
    if (host === null) {
      console.error(JSON.stringify({ event: 'watchdog.alert_unsent', reason: 'APP_BASE_URL is not configured', count: mails.length }));
      return;
    }
    for (const mail of mails) {
      try {
        await env.EMAIL.send({
          to: env.OPERATOR_EMAIL,
          from: { email: `alerts@${host}`, name: 'Testosaurus Watchdog' },
          subject: mail.subject,
          text: mail.text
        });
      } catch (err) {
        console.error('watchdog alert send failed', err);
      }
    }
  },

  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const state = await readState(env, parseTargets(env.CHECK_TARGETS ?? ''));
    if (url.pathname === '/status.json') {
      return Response.json({ checkedAt: new Date().toISOString(), state });
    }
    const host = siteHost(env);
    return new Response(renderStatusHtml(state, host === null ? null : `support@${host}`), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
} satisfies ExportedHandler<Env>;
