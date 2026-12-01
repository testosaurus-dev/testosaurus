import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONNECT_FUNNEL_QUERY, buildConnectFunnel, excludedByPrefix, formatConnectFunnel, parseExcludePrefixes, parseTimestamp } from '../scripts/scoreboard-lib.mjs';

const NOW = Date.parse('2026-10-20T12:00:00.000Z');
const MINUTE = 60_000;
const at = (offsetMinutes: number): string => new Date(NOW + offsetMinutes * MINUTE).toISOString();

interface Row {
  user_id: string | null;
  event: string;
  request_id: string | null;
  new_account: number | null;
  created_at: string;
}

const row = (event: string, userId: string | null, requestId: string | null, offsetMinutes: number, newAccount: number | null = null): Row => ({ user_id: userId, event, request_id: requestId, new_account: newAccount, created_at: at(offsetMinutes) });

describe('connect funnel query', () => {
  it('is a single read-only SELECT over the connect events and first reports', () => {
    expect(CONNECT_FUNNEL_QUERY.startsWith('SELECT ')).toBe(true);
    expect(CONNECT_FUNNEL_QUERY).not.toContain(';');
    expect(CONNECT_FUNNEL_QUERY).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|PRAGMA|ATTACH|VACUUM)\b/i);
    for (const event of ['connect_started', 'connect_approved', 'connect_denied', 'agent_connected', 'first_submit']) expect(CONNECT_FUNNEL_QUERY).toContain(`'${event}'`);
    expect(CONNECT_FUNNEL_QUERY).toContain("$.requestId");
    expect(CONNECT_FUNNEL_QUERY).toContain("$.newAccount");
  });
});

describe('buildConnectFunnel', () => {
  const external = new Set(['u1', 'u2', 'u3']);

  it('counts the started requests of anyone and every other step for external accounts only', () => {
    const rows = [
      row('connect_started', null, 'r1', -600),
      row('connect_started', null, 'r2', -300),
      row('connect_started', null, 'r3', -20000),
      row('connect_approved', 'u1', 'r1', -595, 1),
      row('connect_approved', 'u2', 'r2', -290, 0),
      row('connect_approved', 'internal', 'r9', -280, 1),
      row('connect_denied', 'u3', 'r3', -19990),
      row('connect_denied', 'internal', 'r8', -19000),
      row('agent_connected', 'u1', 'r1', -594),
      row('agent_connected', 'internal', 'r9', -279)
    ];
    const funnel = buildConnectFunnel(rows, external, NOW);
    expect(funnel).toMatchObject({ started: 3, startedLast7d: 2, approved: 2, newAccounts: 1, denied: 1, connected: 1 });
  });

  it('counts a connection with a first report only when the first report came after it', () => {
    const rows = [
      row('agent_connected', 'u1', 'r1', -100),
      row('first_submit', 'u1', null, -50),
      row('agent_connected', 'u2', 'r2', -100),
      row('first_submit', 'u2', null, -200),
      row('agent_connected', 'u3', 'r3', -100),
      row('first_submit', 'internal', null, -50)
    ];
    const funnel = buildConnectFunnel(rows, external, NOW);
    expect(funnel.connected).toBe(3);
    expect(funnel.withFirstReport).toBe(1);
  });

  it('takes the median of start to connected from the matching request ids', () => {
    const rows = [
      row('connect_started', null, 'r1', -100),
      row('agent_connected', 'u1', 'r1', -96),
      row('connect_started', null, 'r2', -90),
      row('agent_connected', 'u2', 'r2', -80),
      row('connect_started', null, 'r3', -70),
      row('agent_connected', 'u3', 'r3', -68),
      row('agent_connected', 'u1', 'r-without-start', -10)
    ];
    expect(buildConnectFunnel(rows, external, NOW).medianStartToConnectedMinutes).toBe(4);
  });

  it('averages the two middle values when the number of timed connections is even', () => {
    const rows = [
      row('connect_started', null, 'r1', -100),
      row('agent_connected', 'u1', 'r1', -96),
      row('connect_started', null, 'r2', -90),
      row('agent_connected', 'u2', 'r2', -80)
    ];
    expect(buildConnectFunnel(rows, external, NOW).medianStartToConnectedMinutes).toBe(7);
  });

  it('reports no median when nothing has connected yet', () => {
    const funnel = buildConnectFunnel([row('connect_started', null, 'r1', -5)], external, NOW);
    expect(funnel).toMatchObject({ started: 1, connected: 0, withFirstReport: 0, medianStartToConnectedMinutes: null });
  });

  it('ignores rows without a timestamp it can read for the timing and the week window', () => {
    const rows = [{ ...row('connect_started', null, 'r1', 0), created_at: 'not a date' }];
    expect(buildConnectFunnel(rows, external, NOW)).toMatchObject({ started: 1, startedLast7d: 0 });
  });
});

describe('formatConnectFunnel', () => {
  it('prints the line from the design', () => {
    const line = formatConnectFunnel({ started: 14, startedLast7d: 6, approved: 9, newAccounts: 5, denied: 1, connected: 8, withFirstReport: 5, medianStartToConnectedMinutes: 6.24 });
    expect(line).toBe('Connect: 14 started (7d: 6), 9 approved (5 new accounts), 1 denied, 8 connected, 5 with a first report after connecting; median start to connected 6.2 min');
  });

  it('says n/a for the median and singular for one new account', () => {
    const line = formatConnectFunnel({ started: 1, startedLast7d: 1, approved: 1, newAccounts: 1, denied: 0, connected: 0, withFirstReport: 0, medianStartToConnectedMinutes: null });
    expect(line).toBe('Connect: 1 started (7d: 1), 1 approved (1 new account), 0 denied, 0 connected, 0 with a first report after connecting; median start to connected n/a');
  });
});

describe('parseTimestamp', () => {
  it('reads ISO, SQLite and epoch values and rejects the rest', () => {
    expect(parseTimestamp('2026-10-20T12:00:00.000Z')).toBe(NOW);
    expect(parseTimestamp('2026-10-20 12:00:00')).toBe(NOW);
    expect(parseTimestamp(String(NOW))).toBe(NOW);
    expect(parseTimestamp(null)).toBeNull();
    expect(parseTimestamp('nope')).toBeNull();
  });
});

describe('scoreboard exclude prefixes', () => {
  it('reads one trimmed, lowercased prefix per line and skips blanks and comments', () => {
    expect(parseExcludePrefixes('  Owner \r\n\n# my test accounts\r\nQA+@Example.test\n   \n')).toEqual(['owner', 'qa+@example.test']);
    expect(parseExcludePrefixes('')).toEqual([]);
    expect(parseExcludePrefixes('# only a comment\n')).toEqual([]);
  });

  it('matches an address that starts with a prefix, ignoring case', () => {
    expect(excludedByPrefix('Owner+t1@x.test', ['owner'])).toBe(true);
    expect(excludedByPrefix('owner@x.test', ['owner@x.test'])).toBe(true);
    expect(excludedByPrefix(' OWNER+T2@X.TEST ', ['owner'])).toBe(true);
    expect(excludedByPrefix('tester@x.test', ['owner', 'qa'])).toBe(false);
    expect(excludedByPrefix('owner@x.test', [])).toBe(false);
    expect(excludedByPrefix(null, ['owner'])).toBe(false);
    expect(excludedByPrefix(undefined, ['owner'])).toBe(false);
  });

  it('keeps the scoreboard off the operator address and on the local exclude file', () => {
    const script = readFileSync(fileURLToPath(new URL('../scripts/scoreboard.mjs', import.meta.url)), 'utf8');
    expect(script).not.toContain('OPERATOR_EMAIL');
    expect(script).toContain("'scoreboard-exclude'");
    expect(script).toContain('SCOREBOARD_EXCLUDE_EMAILS');
  });
});
