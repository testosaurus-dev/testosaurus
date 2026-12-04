import { setChunkFallbackBase } from './chunk-loader';
import { getConsentState, setConsent } from './consent';
import { installConsoleCapture } from './consoleRing';
import { flushQueue, isOffline, readQueue } from './queue';
import { clearReplay, startReplay } from './replay';
import { getReplayConsent, setReplayConsent } from './replayConsent';
import { getActiveConsent, setActiveConsent, type ActiveConsentState } from './activeConsent';
import { createTransport, type Transport, type WidgetConfig } from './transport';
import { createTurnstile, type TurnstileHandle } from './turnstile';
import { ensureMounted, markWidgetConfigured, mountWidget, openWidget, type WidgetDeps } from './ui';
import { submitFlow } from './submit-flow';
import type { SdkMode, SubmitResult } from './sdk-types';
export { isCaptureAllowed } from './submit-flow';
import { resolveWidgetTheme, type WidgetTheme } from '@testosaurus/shared';
import type { ReporterContactConfig } from './widget-views';

export interface InitOptions {
  endpoint?: string;
  apiKey: string;
  position?: 'bottom-right' | 'bottom-left';
  showWelcome?: boolean;
  reporterEmail?: string;
}

interface WidgetDepsInput {
  position: 'bottom-right' | 'bottom-left' | undefined;
  theme: WidgetTheme;
  mode: SdkMode;
  showWelcome?: boolean;
  configured: boolean;
  showBranding: boolean;
  captures: boolean;
  reporterContact: ReporterContactConfig | null;
  reporterEmail?: string;
  activeConsent: ActiveConsentState;
  getTurnstile: () => TurnstileHandle;
  transport: Transport;
}

function syncReplay(enabled: boolean): void {
  if (enabled) void startReplay(true);
  else clearReplay();
}

const FOLLOW_UP_DELAY_MS = 45_000;
const FOLLOW_UP_ROUNDS = 2;

let followUpScheduled = false;

function flushPending(transport: Transport, getTurnstile: () => TurnstileHandle, round = 0): void {
  void flushQueue(transport, () => getTurnstile().getToken(), () => getTurnstile().reset()).then(() => {
    if (!isOffline() && readQueue().length > 0) scheduleFollowUp(transport, getTurnstile, round);
  });
}

function scheduleFollowUp(transport: Transport, getTurnstile: () => TurnstileHandle, round: number): void {
  if (round >= FOLLOW_UP_ROUNDS || followUpScheduled) return;
  followUpScheduled = true;
  window.setTimeout(() => {
    followUpScheduled = false;
    flushPending(transport, getTurnstile, round + 1);
  }, FOLLOW_UP_DELAY_MS);
}

function buildWidgetDeps(input: WidgetDepsInput): WidgetDeps {
  return {
    position: input.position ?? 'bottom-right',
    theme: input.theme,
    mode: input.mode,
    showWelcome: input.showWelcome === false ? false : undefined,
    configured: input.configured,
    showBranding: input.showBranding,
    captures: input.captures,
    reporterContact: input.reporterContact,
    reporterEmail: input.reporterEmail,
    consentState: getConsentState(),
    onConsentChange: setConsent,
    replayConsentState: getReplayConsent(),
    onReplayConsentChange: (value) => {
      setReplayConsent(value);
      syncReplay(value);
    },
    activeConsentState: input.activeConsent,
    onActiveConsentChange: (value) => {
      setActiveConsent(value);
      syncReplay(value);
    },
    onSubmit: async (raw, selectedTags, reporter) => {
      const result = await submitFlow({ raw, selectedTags, mode: input.mode, turnstile: input.getTurnstile(), transport: input.transport, captures: input.captures, reporter });
      if (result.ok && !result.queued) flushPending(input.transport, input.getTurnstile);
      else if (result.ok && result.retrying) scheduleFollowUp(input.transport, input.getTurnstile, 0);
      return result;
    }
  };
}

const DEFAULT_ENDPOINT = 'https://testosaurus.dev';
const CONFIG_RETRY_MS = 2000;
const RUNTIME_KEY = Symbol.for('testosaurus.runtime');

interface WidgetRuntime {
  ensureMounted: () => void;
  open: () => boolean;
}

type RuntimeScope = typeof globalThis & { [RUNTIME_KEY]?: WidgetRuntime };

function runtimeScope(): RuntimeScope {
  return globalThis as RuntimeScope;
}

function whenDocumentParsed(): Promise<void> {
  if (document.readyState !== 'loading') return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });
}

export function open(): boolean {
  return runtimeScope()[RUNTIME_KEY]?.open() ?? false;
}

interface LoadedConfig {
  mode: SdkMode;
  turnstileSiteKey: string | null;
  turnstileCData: string | null;
  showBranding: boolean;
  captures: boolean;
  reporterContact: ReporterContactConfig | null;
  theme: WidgetTheme;
  awaitingBotProtection: boolean;
}

interface StartedWidget {
  host: HTMLElement;
  endpoint: string;
  transport: Transport;
  config: LoadedConfig;
}

function configFailureHint(err: unknown): string {
  if (isOffline()) return 'this browser is offline; reload the page once the connection is back.';
  if ((err as { status?: number } | null)?.status === 401) return 'check the apiKey passed to init.';
  if ((err as { status?: number } | null)?.status === 403 || err instanceof TypeError) {
    return "add this site's host to the allowed addresses in settings → install & domains.";
  }
  return 'the widget is not available on this page.';
}

function turnstileCDataOf(config: WidgetConfig): string | null {
  return typeof config.turnstileCData === 'string' && config.turnstileCData.length > 0 ? config.turnstileCData : null;
}

async function loadConfig(transport: Transport): Promise<LoadedConfig> {
  try {
    const config = await transport.getConfig();
    const turnstileCData = turnstileCDataOf(config);
    const turnstileSiteKey = turnstileCData === null ? null : config.turnstileSiteKey;
    const awaitingBotProtection = turnstileSiteKey == null;
    if (awaitingBotProtection) console.warn('[testosaurus] bot protection is still being set up for this project; checking again shortly.');
    return {
      mode: config.mode,
      turnstileSiteKey,
      turnstileCData,
      showBranding: config.showBranding !== false,
      captures: config.captures !== false,
      reporterContact: config.reporterContact ?? null,
      theme: resolveWidgetTheme(config.theme ?? {}),
      awaitingBotProtection
    };
  } catch (err) {
    console.warn(`[testosaurus] could not load the project config: ${configFailureHint(err)}`, err);
    return { mode: 'passive', turnstileSiteKey: null, turnstileCData: null, showBranding: true, captures: true, reporterContact: null, theme: resolveWidgetTheme({}), awaitingBotProtection: false };
  }
}

async function startWidget(options: InitOptions, getTurnstile: () => TurnstileHandle): Promise<StartedWidget> {
  installConsoleCapture();
  const endpoint = options.endpoint || DEFAULT_ENDPOINT;
  setChunkFallbackBase(endpoint);
  const transport = createTransport(endpoint, options.apiKey);
  const config = await loadConfig(transport);
  await whenDocumentParsed();
  const activeConsent = getActiveConsent();
  void startReplay(config.captures && (config.mode === 'active' ? activeConsent === 'granted' : getReplayConsent() === 'granted'));
  const host = mountWidget(
    buildWidgetDeps({
      position: options.position ?? config.theme.position,
      theme: config.theme,
      mode: config.mode,
      showWelcome: options.showWelcome,
      configured: config.turnstileSiteKey != null,
      showBranding: config.showBranding,
      captures: config.captures,
      reporterContact: config.reporterContact,
      reporterEmail: options.reporterEmail,
      activeConsent,
      getTurnstile,
      transport
    })
  );
  return { host, endpoint, transport, config };
}

export async function init(options: InitOptions): Promise<void> {
  if (!options?.apiKey) {
    console.warn('[testosaurus] init requires an apiKey; widget not mounted');
    return;
  }
  const scope = runtimeScope();
  const existing = scope[RUNTIME_KEY];
  if (existing) {
    existing.ensureMounted();
    return;
  }
  if (document.getElementById('testosaurus-root')) return;
  const runtime: WidgetRuntime = { ensureMounted, open: openWidget };
  scope[RUNTIME_KEY] = runtime;

  let turnstile: TurnstileHandle = { getToken: async () => null, reset: () => {}, failed: false, lastError: null };
  let started: StartedWidget;
  try {
    started = await startWidget(options, () => turnstile);
  } catch (err) {
    if (scope[RUNTIME_KEY] === runtime) delete scope[RUNTIME_KEY];
    throw err;
  }

  const { host, endpoint, transport, config } = started;
  const turnstileHost = (host.shadowRoot?.querySelector('#turnstile-host') as HTMLElement | null) ?? document.createElement('div');
  turnstile = await createTurnstile(config.turnstileSiteKey, turnstileHost, endpoint, config.turnstileCData);
  const flushIfCurrent = (): void => {
    if (scope[RUNTIME_KEY] === runtime) flushPending(transport, () => turnstile);
  };
  window.addEventListener('online', flushIfCurrent);
  flushIfCurrent();
  if (config.awaitingBotProtection) {
    window.setTimeout(async () => {
      if (scope[RUNTIME_KEY] !== runtime || !host.isConnected) return;
      try {
        const retried = await transport.getConfig();
        const retriedCData = turnstileCDataOf(retried);
        if (retried.turnstileSiteKey == null || retriedCData === null) {
          console.warn('[testosaurus] bot protection is not ready for this project yet; reload the page in a minute.');
          return;
        }
        turnstile = await createTurnstile(retried.turnstileSiteKey, turnstileHost, endpoint, retriedCData);
        markWidgetConfigured();
        flushIfCurrent();
      } catch (err) {
        console.warn('[testosaurus] could not check the project config again.', err);
      }
    }, CONFIG_RETRY_MS);
  }
}
