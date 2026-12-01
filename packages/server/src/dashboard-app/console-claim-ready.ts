import { AuthError } from './http';
import type { ConsoleSignedInHost } from './console-front';
import { fetchManagementKeys } from './keys-api';
import { fetchProjects } from './projects-api';
import type { ReadyTarget } from './console-claim-views';

export async function chooseReadyTarget(host: ConsoleSignedInHost): Promise<ReadyTarget> {
  if (host.access?.workspaceRole === 'member') return 'inbox';
  try {
    const apps = await fetchProjects();
    if (apps.items.length === 0) return 'setup';
    const keys = await fetchManagementKeys();
    return keys.items.some((key) => !key.revokedAt && key.lastUsedAt) ? 'inbox' : 'connect';
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return 'inbox';
  }
}
