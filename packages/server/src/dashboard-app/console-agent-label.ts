import type { ConnectClient } from './connect-state';

export function agentLabel(client: ConnectClient | null | undefined, name: string | null | undefined): string | null {
  if (client && client !== 'other') return client;
  return name ?? null;
}
