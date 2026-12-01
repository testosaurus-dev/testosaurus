import { apiFetch } from './http';

export interface InstallRejection {
  code: string;
  host: string | null;
  at: string;
}

export interface RecentRejection {
  code: 'domain_mismatch' | 'cors_origin';
  host: string;
  at: string;
}

export interface InstallFirstReport {
  id: string;
  distillState: string;
  distillError: string | null;
}

export interface InstallStatusResponse {
  rejection: InstallRejection | null;
  recentRejection?: RecentRejection | null;
  firstReport: InstallFirstReport | null;
}

export function fetchInstallStatus(projectId: string): Promise<InstallStatusResponse> {
  return apiFetch(`/api/projects/${encodeURIComponent(projectId)}/install-status`);
}
