import type { Canvas } from './console-canvas';
import type { ConnectClient } from './connect-state';
import type { ConsoleSignedInHost } from './console-front';

export interface ConnectApp {
  id: string;
  name: string;
}

export type ConnectResultState =
  | { kind: 'approved'; requestId: string; code: string; client: ConnectClient | null; project: ConnectApp | null; approvedAt: string | null; expiresAt: string | null; domains: string[]; approvedHere: boolean }
  | { kind: 'connected'; requestId: string; client: ConnectClient | null; project: ConnectApp | null; connectedAt: string | null; domains: string[] }
  | { kind: 'already-connected'; client: ConnectClient | null; project: ConnectApp | null }
  | { kind: 'denied'; client: ConnectClient | null }
  | { kind: 'expired'; client: ConnectClient | null }
  | { kind: 'unavailable' }
  | { kind: 'member' };

export interface ConnectFlow {
  readonly host: ConsoleSignedInHost;
  readonly canvas: Canvas;
  setTitle(leaf: string): void;
  showResult(state: ConnectResultState): void;
  enterCode(): void;
  isLive(): boolean;
  fail(error: unknown): void;
}
