import type { ActiveConsentState } from './activeConsent';
import type { ConsentState } from './consent';
import type { ReplayConsentState } from './replayConsent';
import type { ReporterContact, WidgetTheme } from '@testosaurus/shared';
import type { ReporterContactConfig } from './widget-views';

export type SdkMode = 'passive' | 'active';

export type SubmitResult = { ok: true; queued?: boolean; retrying?: boolean } | { ok: false; reason?: string };

export interface WidgetDeps {
  position: 'bottom-right' | 'bottom-left';
  theme: WidgetTheme;
  mode: SdkMode;
  showWelcome?: boolean;
  configured: boolean;
  captures: boolean;
  reporterContact: ReporterContactConfig | null;
  reporterEmail?: string;
  showBranding: boolean;
  consentState: ConsentState;
  onConsentChange: (value: boolean) => void;
  replayConsentState: ReplayConsentState;
  onReplayConsentChange: (value: boolean) => void;
  activeConsentState: ActiveConsentState;
  onActiveConsentChange: (value: boolean) => void;
  onSubmit: (raw: string, selectedTags: string[], reporter?: ReporterContact) => Promise<SubmitResult>;
}
