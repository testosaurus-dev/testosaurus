import { apiFetch } from './http';

export interface StorageObjectRow {
  ref: string;
  project: string;
  projectName: string;
  kind: string;
  size: number;
  submission_id: string | null;
  title: string | null;
  created_at: string;
}

export function fetchStorage(project?: string): Promise<{ usedBytes: number; objectCount: number; quotaBytes: number }> {
  return apiFetch('/api/storage', project ? { project } : undefined);
}

export function fetchStorageTop(project?: string): Promise<{ items: StorageObjectRow[]; orphanUploadHours: number }> {
  return apiFetch('/api/storage/top', project ? { project } : undefined);
}

export function deleteStorageObject(ref: string): Promise<{ ok: boolean }> {
  return apiFetch('/api/storage/objects/' + encodeURIComponent(ref), undefined, { method: 'DELETE' });
}

export function purgeProjectSubmissions(id: string): Promise<{ ok: boolean; deleted: number }> {
  return apiFetch(`/api/projects/${id}/submissions`, undefined, { method: 'DELETE' });
}
