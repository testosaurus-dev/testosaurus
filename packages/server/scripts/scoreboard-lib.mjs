const DAY = 86_400_000;
const MINUTE = 60_000;

export const CONNECT_FUNNEL_QUERY = "SELECT user_id, event, json_extract(meta_json, '$.requestId') AS request_id, json_extract(meta_json, '$.newAccount') AS new_account, created_at FROM activation_events WHERE event IN ('connect_started', 'connect_approved', 'connect_denied', 'agent_connected', 'first_submit')";

export function parseTimestamp(value) {
  if (value === null || value === undefined) return null;
  if (/^\d+$/.test(String(value))) return Number(value);
  const text = String(value);
  const iso = text.includes('T') ? text : text.replace(' ', 'T');
  const parsed = Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(parsed) ? null : parsed;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function buildConnectFunnel(rows, externalIds, now) {
  const weekAgo = now - 7 * DAY;
  const byEvent = (event) => rows.filter((row) => row.event === event);
  const ofExternal = (event) => byEvent(event).filter((row) => externalIds.has(row.user_id));
  const started = byEvent('connect_started');
  const approved = ofExternal('connect_approved');
  const connected = ofExternal('agent_connected');
  const startedAt = new Map(started.filter((row) => row.request_id).map((row) => [row.request_id, parseTimestamp(row.created_at)]));
  const firstReportAt = new Map();
  for (const row of ofExternal('first_submit')) {
    const time = parseTimestamp(row.created_at);
    if (time !== null && time < (firstReportAt.get(row.user_id) ?? Infinity)) firstReportAt.set(row.user_id, time);
  }
  const durations = connected.flatMap((row) => {
    const from = startedAt.get(row.request_id) ?? null;
    const to = parseTimestamp(row.created_at);
    return from === null || to === null ? [] : [(to - from) / MINUTE];
  });
  return {
    started: started.length,
    startedLast7d: started.filter((row) => (parseTimestamp(row.created_at) ?? 0) >= weekAgo).length,
    approved: approved.length,
    newAccounts: approved.filter((row) => Number(row.new_account) === 1).length,
    denied: ofExternal('connect_denied').length,
    connected: connected.length,
    withFirstReport: connected.filter((row) => (firstReportAt.get(row.user_id) ?? -Infinity) > (parseTimestamp(row.created_at) ?? Infinity)).length,
    medianStartToConnectedMinutes: median(durations)
  };
}

export function formatConnectFunnel(funnel) {
  const timing = funnel.medianStartToConnectedMinutes === null ? 'n/a' : `${funnel.medianStartToConnectedMinutes.toFixed(1)} min`;
  const accounts = funnel.newAccounts === 1 ? '1 new account' : `${funnel.newAccounts} new accounts`;
  return `Connect: ${funnel.started} started (7d: ${funnel.startedLast7d}), ${funnel.approved} approved (${accounts}), ${funnel.denied} denied, ${funnel.connected} connected, ${funnel.withFirstReport} with a first report after connecting; median start to connected ${timing}`;
}

export function parseExcludePrefixes(text) {
  return text.split(/\r?\n/).map((line) => line.trim().toLowerCase()).filter((line) => line !== '' && !line.startsWith('#'));
}

export function excludedByPrefix(email, prefixes) {
  const address = String(email ?? '').trim().toLowerCase();
  return prefixes.some((prefix) => address.startsWith(prefix));
}
