import type { Canvas } from './console-canvas';

export type ResetLimit = 'spacing' | 'daily';

export type RecoveryState =
  | { kind: 'forgot'; email: string; notice: string | null }
  | { kind: 'reset-sent'; email: string; sentAt: number | null; nextAt: number | null; limit: ResetLimit | null }
  | { kind: 'reset' }
  | { kind: 'reset-expired'; email: string }
  | { kind: 'verify-expired'; email: string }
  | { kind: 'link-dead' };

export type InboxState =
  | { kind: 'check-inbox'; email: string; send: boolean }
  | { kind: 'confirmed' };

export interface AuthNotice {
  text: string;
  tone: 'status' | 'alert';
}

export type AuthState =
  | { kind: 'sign-in'; email: string; notice: AuthNotice | null }
  | { kind: 'sign-up'; email: string }
  | InboxState
  | RecoveryState;

export interface AuthValues {
  name: string;
  email: string;
  password: string;
}

export interface AuthFlow {
  readonly canvas: Canvas;
  show(state: AuthState): void;
  setTitle(leaf: string): void;
  values(): AuthValues;
  remember(values: Partial<AuthValues>): void;
  signedIn(): void;
  isLive(): boolean;
  fail(error: unknown): void;
}

const RECOVERY_KINDS: ReadonlyArray<AuthState['kind']> = ['forgot', 'reset-sent', 'reset', 'reset-expired', 'verify-expired', 'link-dead'];
const INBOX_KINDS: ReadonlyArray<AuthState['kind']> = ['check-inbox', 'confirmed'];

export function isRecoveryState(state: AuthState): state is RecoveryState {
  return RECOVERY_KINDS.includes(state.kind);
}

export function isInboxState(state: AuthState): state is InboxState {
  return INBOX_KINDS.includes(state.kind);
}
