import { getChunk } from './chunk-registry';
import { toTrustedScriptURL } from './trusted-types';

const LOAD_TIMEOUT_MS = 15_000;
const ownScript = typeof document === 'undefined' ? null : (document.currentScript as HTMLScriptElement | null);
const ownBaseUrl = ownScript?.src || null;
const nonce = ownScript?.nonce ?? '';

const loading = new Map<string, Promise<unknown>>();

let endpointBaseUrl: string | null = null;

export function setChunkFallbackBase(endpoint: string): void {
  endpointBaseUrl = `${endpoint.replace(/\/+$/, '')}/`;
}

function chunkUrl(file: string, version: string, baseUrl: string): string {
  const url = new URL(file, baseUrl);
  url.searchParams.set('v', version);
  return url.href;
}

function injectScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const settle = (error?: Error): void => {
      clearTimeout(timer);
      script.remove();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => settle(new Error(`timed out loading ${url}`)), LOAD_TIMEOUT_MS);
    script.addEventListener('load', () => settle(), { once: true });
    script.addEventListener('error', () => settle(new Error(`could not load ${url}`)), { once: true });
    script.async = true;
    if (nonce) script.nonce = nonce;
    try {
      script.src = toTrustedScriptURL(url);
    } catch (error) {
      settle(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    (document.head ?? document.documentElement).appendChild(script);
  });
}

export function loadChunk<T>(name: string, file: string, version: string): Promise<T> {
  const registered = getChunk<T>(name);
  if (registered !== undefined) return Promise.resolve(registered);
  const inflight = loading.get(name);
  if (inflight) return inflight as Promise<T>;
  const baseUrl = ownBaseUrl ?? endpointBaseUrl;
  if (baseUrl === null) return Promise.reject(new Error(`could not locate ${file}: call init first`));
  const attempt = injectScript(chunkUrl(file, version, baseUrl))
    .then(() => {
      const loaded = getChunk<T>(name);
      if (loaded === undefined) throw new Error(`${file} did not register ${name}`);
      return loaded;
    })
    .finally(() => loading.delete(name));
  loading.set(name, attempt);
  return attempt;
}
