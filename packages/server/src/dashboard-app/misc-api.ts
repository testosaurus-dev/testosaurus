import { apiFetch } from './http';

export function fetchOrigins(): Promise<{ items: string[] }> {
  return apiFetch('/api/origins');
}

export function addOrigin(origin: string): Promise<{ ok: boolean }> {
  return apiFetch('/api/origins', undefined, { method: 'POST', body: JSON.stringify({ origin }) });
}

export function removeOrigin(origin: string): Promise<{ ok: boolean }> {
  return apiFetch('/api/origins/' + encodeURIComponent(origin), undefined, { method: 'DELETE' });
}

export function getSdkVersion(): Promise<{ hash: string; url: string }> {
  return apiFetch('/testosaurus.version.json');
}
