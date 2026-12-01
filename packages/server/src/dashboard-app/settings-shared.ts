import { setStatus } from './dom';
import { markSettingsSaved } from './settings-drafts';
import type { InstallationController } from './installation';

export interface SettingsCtx {
  container: HTMLElement;
  isCurrent: () => boolean;
  onAuthError: () => void;
  projectId: string | null;
  onProjectChanged: (id: string, name: string) => void;
  onDeleted: () => void;
  onGoIntegrations: () => void;
  installation?: InstallationController;
}

export function setSavedStatus(status: HTMLElement | null, message: string): void {
  if (!status) return;
  setStatus(status, message, 'success');
  markSettingsSaved(status);
}
