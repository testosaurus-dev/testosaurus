export const CONNECT_FUNNEL_QUERY: string;

export interface ConnectFunnelRow {
  user_id: string | null;
  event: string;
  request_id: string | null;
  new_account: number | null;
  created_at: string;
}

export interface ConnectFunnel {
  started: number;
  startedLast7d: number;
  approved: number;
  newAccounts: number;
  denied: number;
  connected: number;
  withFirstReport: number;
  medianStartToConnectedMinutes: number | null;
}

export function parseTimestamp(value: string | number | null | undefined): number | null;
export function buildConnectFunnel(rows: ConnectFunnelRow[], externalIds: Set<string>, now: number): ConnectFunnel;
export function formatConnectFunnel(funnel: ConnectFunnel): string;
export function parseExcludePrefixes(text: string): string[];
export function excludedByPrefix(email: string | null | undefined, prefixes: string[]): boolean;
