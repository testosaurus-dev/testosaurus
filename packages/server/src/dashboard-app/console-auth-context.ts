import type { BetaInvitationPreview } from './access-api';
import type { AuthFlow, AuthNotice, AuthState } from './console-auth-flow';
import type { BetaOfferLines } from './console-beta-lines';
import type { Canvas } from './console-canvas';
import type { ConsoleAuthHost } from './console-front';
import type { ConnectRequest } from './connect-state';
import type { ReferralPreview } from './offers';

export type BetaEntry =
  | { kind: 'landing'; preview: BetaInvitationPreview; lines: BetaOfferLines | null }
  | { kind: 'unavailable'; text: string };

export type WorkspaceEntry =
  | { kind: 'preview'; ownerEmail: string; email: string }
  | { kind: 'missing' };

export interface ReferralEntry {
  code: string;
  preview: ReferralPreview | null;
}

export interface Invitations {
  connect: ConnectRequest | null;
  beta: BetaEntry | null;
  workspace: WorkspaceEntry | null;
  referral: ReferralEntry | null;
  discount: boolean;
  invited: boolean;
}

export interface FlowSetup {
  note: AuthNotice | null;
  accessCode: string | null;
  startOnSignUp: boolean;
  invitations: Invitations;
}

export interface StateContext {
  host: ConsoleAuthHost;
  flow: AuthFlow;
  canvas: Canvas;
  signal: AbortSignal;
  setup: FlowSetup;
  from: AuthState['kind'] | null;
}
