export interface ReportProblemWidget {
  apiKey: string;
}

export interface TestosaurusSdk {
  init(options: { apiKey: string; endpoint: string; showWelcome: boolean; reporterEmail?: string }): Promise<void>;
  open(): boolean;
}

export interface ReportProblemOptions {
  widget: () => ReportProblemWidget | null | undefined;
  email?: () => string | null | undefined;
  signal: AbortSignal;
  onFailure: () => void;
  loadSdk?: () => Promise<TestosaurusSdk>;
  reload?: () => void;
}

export interface ReportProblem {
  available(): boolean;
  open(): Promise<void>;
  retire(): void;
}

const SDK_SCRIPT_ID = 'testosaurus-sdk';
const SDK_SCRIPT_SRC = '/testosaurus.latest.js';
const SDK_HOST_ID = 'testosaurus-root';

function readSdkGlobal(): TestosaurusSdk | null {
  const sdk = (window as unknown as { Testosaurus?: Partial<TestosaurusSdk> }).Testosaurus;
  return sdk && typeof sdk.init === 'function' && typeof sdk.open === 'function' ? (sdk as TestosaurusSdk) : null;
}

export function loadSdkScript(): Promise<TestosaurusSdk> {
  const present = readSdkGlobal();
  if (present) return Promise.resolve(present);
  return new Promise<TestosaurusSdk>((resolve, reject) => {
    const existing = document.getElementById(SDK_SCRIPT_ID);
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', () => {
      const sdk = readSdkGlobal();
      if (sdk) {
        resolve(sdk);
        return;
      }
      script.remove();
      reject(new Error('the widget script did not define Testosaurus'));
    }, { once: true });
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error('the widget script could not be loaded'));
    }, { once: true });
    if (existing) return;
    script.id = SDK_SCRIPT_ID;
    script.setAttribute('src', SDK_SCRIPT_SRC);
    script.setAttribute('async', '');
    document.head.append(script);
  });
}

export function createReportProblem(options: ReportProblemOptions): ReportProblem {
  const { signal } = options;
  let started = false;
  let reloaded = false;
  let retired = false;
  let inFlight: Promise<void> | null = null;

  const apiKey = (): string | null => {
    const key = options.widget()?.apiKey;
    return typeof key === 'string' && key !== '' ? key : null;
  };
  const available = (): boolean => apiKey() !== null;

  const host = (): HTMLElement | null => document.getElementById(SDK_HOST_ID);
  const hideHost = (): void => {
    host()?.style.setProperty('display', 'none');
  };
  const showHost = (): void => {
    host()?.style.removeProperty('display');
  };

  const retire = (): void => {
    retired = true;
    hideHost();
    if (!started || reloaded) return;
    reloaded = true;
    (options.reload ?? (() => window.location.reload()))();
  };
  const onAbort = retire;
  if (signal.aborted) onAbort();
  else signal.addEventListener('abort', onAbort, { once: true });

  const run = async (key: string): Promise<void> => {
    try {
      const sdk = await (options.loadSdk ?? loadSdkScript)();
      if (signal.aborted || retired || !available()) return;
      started = true;
      const email = options.email?.();
      await sdk.init({ apiKey: key, endpoint: window.location.origin, showWelcome: false, ...(email ? { reporterEmail: email } : {}) });
      if (signal.aborted || retired || !available()) {
        hideHost();
        return;
      }
      showHost();
      if (!sdk.open()) options.onFailure();
    } catch {
      if (!signal.aborted) options.onFailure();
    }
  };

  const open = (): Promise<void> => {
    const key = apiKey();
    if (key === null) return Promise.resolve();
    if (inFlight) return inFlight;
    const pending = run(key).finally(() => {
      if (inFlight === pending) inFlight = null;
    });
    inFlight = pending;
    return pending;
  };

  return { available, open, retire };
}
