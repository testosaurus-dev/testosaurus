import { getProjectsCache } from './state';

export function analysisSwitchedOff(projectId: string | null): boolean {
  if (projectId === null) return false;
  return getProjectsCache().find((project) => project.id === projectId)?.distill_enabled === false;
}
