import type { ActiveConsentState } from './activeConsent';
import type { ConsentState } from './consent';
import type { ReplayConsentState } from './replayConsent';
import type { WidgetTheme } from '@testosaurus/shared';

export type SdkMode = 'passive' | 'active';

export type SubmitResult = { ok: true; queued?: boolean; retrying?: boolean } | { ok: false; reason?: string };

export interface WidgetDeps {
  position: 'bottom-right' | 'bottom-left';
  theme: WidgetTheme;
  mode: SdkMode;
  showWelcome?: boolean;
  configured: boolean;
  showBranding: boolean;
  consentState: ConsentState;
  onConsentChange: (value: boolean) => void;
  replayConsentState: ReplayConsentState;
  onReplayConsentChange: (value: boolean) => void;
  activeConsentState: ActiveConsentState;
  onActiveConsentChange: (value: boolean) => void;
  onSubmit: (raw: string, selectedTags: string[]) => Promise<SubmitResult>;
}
