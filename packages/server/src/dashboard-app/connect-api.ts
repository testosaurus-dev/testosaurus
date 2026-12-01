import { AuthError, apiUrl } from './api';
import type { ConnectClient } from './connect-state';

export interface ConnectPlace {
  country: string | null;
  city: string | null;
}

export interface ConnectProjectOption {
  id: string;
  name: string;
  domains: string[];
  match: 'domain' | 'name' | null;
}

export interface ConnectPendingLookup {
  status: 'pending';
  code: string;
  client: ConnectClient;
  deviceName: string | null;
  app: { name: string | null; framework: string | null; domains: string[] };
  createdAt: string;
  expiresAt: string;
  requester: ConnectPlace;
  viewer: ConnectPlace;
  plan: { label: string; projectLimit: number; projectCount: number };
  projects: ConnectProjectOption[];
  canCreate: boolean;
  suggested: { projectId: string } | { create: string } | null;
}

export interface ConnectSettledLookup {
  status: 'approved' | 'consumed';
  requestId: string;
  project: { id: string; name: string } | null;
  client?: ConnectClient;
  createdAt?: string;
  approvedAt?: string | null;
  consumedAt?: string | null;
  expiresAt?: string | null;
  domains?: string[];
}

export interface ConnectClosedLookup {
  status: 'denied' | 'unavailable' | 'expired';
}

export type ConnectLookup = ConnectPendingLookup | ConnectSettledLookup | ConnectClosedLookup;

export interface ConnectApproveBody {
  code: string;
  project: { id: string } | { create: { name: string } };
  domains: string[];
  confirmed_location: boolean;
  user_id: string;
}

export interface ConnectApproveResult {
  status: 'approved';
  requestId: string;
  project: { id: string; name: string; created: boolean };
  domains: string[];
}

export interface ConnectStatus {
  status: 'approved' | 'consumed' | 'expired';
  project: { id: string; name: string } | null;
  connectedAt: string | null;
  client?: ConnectClient;
  createdAt?: string;
  approvedAt?: string | null;
  consumedAt?: string | null;
  expiresAt?: string | null;
  domains?: string[];
}

export interface ConnectRequestSummary {
  id: string;
  client: ConnectClient;
  status: 'approved' | 'consumed' | 'denied' | 'expired';
  project: { id: string; name: string } | null;
  createdAt: string;
  decidedAt: string | null;
  consumedAt: string | null;
}

export class ConnectApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly body: Record<string, unknown>) {
    super(code);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), { credentials: 'same-origin', ...init });
  if (res.status === 401) throw new AuthError();
  let body: Record<string, unknown> = {};
  try {
    const parsed = (await res.json()) as unknown;
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {}
  if (!res.ok) throw new ConnectApiError(res.status, typeof body.error === 'string' ? body.error : `http_${res.status}`, body);
  return body as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export function lookupConnect(code: string): Promise<ConnectLookup> {
  return postJson('/api/connect/lookup', { code });
}

export function approveConnect(body: ConnectApproveBody): Promise<ConnectApproveResult> {
  return postJson('/api/connect/approve', body);
}

export function denyConnect(code: string, userId: string): Promise<{ status: 'denied' }> {
  return postJson('/api/connect/deny', { code, user_id: userId });
}

export function connectStatus(requestId: string): Promise<ConnectStatus> {
  return request(`/api/connect/requests/${encodeURIComponent(requestId)}`);
}

export function listConnectRequests(since: string): Promise<{ items: ConnectRequestSummary[]; now: string }> {
  return request(`/api/connect/requests?since=${encodeURIComponent(since)}`);
}
