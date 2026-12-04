import type { WidgetTheme, WidgetThemePatch } from '@testosaurus/shared';
import { apiFetch, apiUrl, AuthError, readApiError } from './http';

export interface Project {
  id: string;
  name: string;
  created_at: string;
  domains?: string;
  turnstile_sitekey?: string;
  turnstile_source: 'byok' | 'auto' | null;
  turnstile_mode?: 'invisible' | 'managed' | null;
  notify_new: boolean;
  notify_high_severity: boolean;
  notify_failed_distill: boolean;
  notify_every_report?: boolean | number;
  reporter_contact_enabled?: boolean | number;
  reporter_privacy_url?: string | null;
  reporter_fixed_notice?: boolean | number;
  archived?: boolean;
  ai_settings?: string | null;
  distill_enabled?: boolean;
  showBranding?: boolean;
  widgetTheme?: WidgetTheme;
  submission_count?: number;
  first_submission_at?: string | null;
  first_insight_at?: string | null;
  widget_first_seen_at?: string | null;
  widget_first_seen_host?: string | null;
  webhook_host?: string | null;
}

export function fetchProjects(): Promise<{ items: Project[] }> {
  return apiFetch('/api/projects');
}

export async function exportProjectData(id: string): Promise<Blob> {
  const res = await fetch(apiUrl(`/api/projects/${encodeURIComponent(id)}/export`), { credentials: 'same-origin' });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) throw await readApiError(res);
  return res.blob();
}

export function saveProjectNotifications(id: string, prefs: { notifyNew: boolean; notifyHighSeverity: boolean; notifyFailedDistill: boolean; notifyEveryReport: boolean }): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}/notifications`, undefined, { method: 'PATCH', body: JSON.stringify(prefs) });
}

export interface ReporterContactSettings {
  enabled: boolean;
  privacyUrl: string | null;
  fixedNotice: boolean;
}

export function saveReporterContact(id: string, settings: ReporterContactSettings): Promise<ReporterContactSettings> {
  return apiFetch(`/api/projects/${encodeURIComponent(id)}/reporter-contact`, undefined, { method: 'PUT', body: JSON.stringify(settings) });
}

export function createProject(name: string): Promise<{ id: string; name: string }> {
  return apiFetch('/api/projects', undefined, { method: 'POST', body: JSON.stringify({ name }) });
}

export function renameProject(id: string, name: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}`, undefined, { method: 'PATCH', body: JSON.stringify({ name }) });
}

export function archiveProject(id: string, archived: boolean): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}`, undefined, { method: 'PATCH', body: JSON.stringify({ archived }) });
}

export function updateProjectTurnstile(id: string, siteKey: string, secret: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}`, undefined, { method: 'PATCH', body: JSON.stringify({ turnstileSiteKey: siteKey, turnstileSecret: secret }) });
}

export function updateTurnstileMode(id: string, mode: 'invisible' | 'managed'): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}`, undefined, { method: 'PATCH', body: JSON.stringify({ turnstileMode: mode }) });
}

export function retryProvisionTurnstile(id: string): Promise<{ ok: boolean; sitekey: string }> {
  return apiFetch(`/api/projects/${id}/provision-turnstile`, undefined, { method: 'POST' });
}

export function updateProjectWidgetTheme(id: string, patch: WidgetThemePatch, showBranding?: boolean): Promise<{ ok: boolean; widgetTheme: WidgetTheme; showBranding?: boolean }> {
  return apiFetch(`/api/projects/${encodeURIComponent(id)}`, undefined, { method: 'PATCH', body: JSON.stringify({ widgetTheme: patch, ...(showBranding === undefined ? {} : { showBranding }) }) });
}

export function deleteProject(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}`, undefined, { method: 'DELETE' });
}

export function fetchModels(): Promise<ModelCatalogResponse> {
  return apiFetch('/api/models');
}

export interface ModelCatalogModel {
  id: string;
  label: string;
  owner: string;
  inMicrosPerTok: number;
  outMicrosPerTok: number;
  vision: boolean;
  structuredOutput: boolean;
  free: boolean;
}

export interface ModelCatalogResponse {
  default: string;
  models: ModelCatalogModel[];
}

export type CodingWorkflowStatus = 'missing' | 'installed' | 'different';

export interface CodingWorkflowState {
  repository: string;
  defaultBranch: string;
  branch: string;
  path: string;
  status: CodingWorkflowStatus;
  workflow: string;
  htmlUrl: string;
}

export function fetchCodingWorkflow(projectId: string): Promise<CodingWorkflowState> {
  return apiFetch(`/api/projects/${encodeURIComponent(projectId)}/coding-workflow`);
}

export function installCodingWorkflow(projectId: string): Promise<CodingWorkflowState> {
  return apiFetch(`/api/projects/${encodeURIComponent(projectId)}/coding-workflow`, undefined, { method: 'POST', body: '{}' });
}

export type AiCategory = 'bug' | 'confusing' | 'idea' | 'other';

export interface CodingRoleSetting {
  baseBranch: string;
  allowedPaths: string[];
  testCommands: string[];
  setupCommand?: string;
  maxRunMicros: number;
  maxMonthlyMicros: number;
  autoCategories?: AiCategory[];
}

export type AiRoleKind = 'analysis' | 'coding';

export interface AiRoleSetting {
  slug: string;
  label: string;
  model: string;
  kind?: AiRoleKind;
  instructions?: string;
  coding?: CodingRoleSetting;
}

export interface AiSettingsPatch {
  default?: string | null;
  vision?: string | null;
  roles?: AiRoleSetting[];
  categories?: Partial<Record<AiCategory, string>>;
}

export function updateAiSettings(id: string, aiSettings: AiSettingsPatch, distillEnabled: boolean): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${encodeURIComponent(id)}`, undefined, { method: 'PATCH', body: JSON.stringify({ aiSettings, distillEnabled }) });
}
