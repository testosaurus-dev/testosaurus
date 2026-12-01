import type { Project } from './api';

export const shadow = (document.getElementById('root') as HTMLElement).attachShadow({ mode: 'open' });

export type View = 'home' | 'submissions' | 'insights' | 'usage' | 'settings' | 'integrations' | 'workspace' | 'invite' | 'beta' | 'referrals';

let viewGenValue = 0;

export function nextViewGen(): number {
  viewGenValue += 1;
  return viewGenValue;
}

export function getViewGen(): number {
  return viewGenValue;
}

let switchViewRef: (v: View) => void = () => {};

export function switchView(v: View): void {
  switchViewRef(v);
}

export function setSwitchView(fn: (v: View) => void): void {
  switchViewRef = fn;
}

let activeProjectIdValue: string | null = null;

export function getActiveProjectId(): string | null {
  return activeProjectIdValue;
}

export function setActiveProject(id: string | null): void {
  activeProjectIdValue = id;
  if (id) {
    try {
      localStorage.setItem('testosaurus.activeProject', id);
    } catch { console.error('Failed to read localStorage'); }
  } else {
    try {
      localStorage.removeItem('testosaurus.activeProject');
    } catch { console.error('Failed to read localStorage'); }
  }
}

export function resolveActiveProject(projects: Project[]): string | null {
  const remembered = activeProjectIdValue;
  if (remembered && projects.some((p) => p.id === remembered)) return remembered;
  const newest = [...projects].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
  return newest ? newest.id : null;
}

let projectsCacheValue: Project[] = [];

export function getProjectsCache(): Project[] {
  return projectsCacheValue;
}

export function setProjectsCache(items: Project[]): void {
  projectsCacheValue = items;
}

export function addProject(p: Project): void {
  projectsCacheValue = [...projectsCacheValue, p];
}

let navigationGuard: ((proceed: () => void) => void) | null = null;

export function setNavigationGuard(guard: ((proceed: () => void) => void) | null): void {
  navigationGuard = guard;
}

export function guardNavigation(proceed: () => void): void {
  if (navigationGuard) navigationGuard(proceed);
  else proceed();
}

let ghOAuthResultValue: { connected: boolean; error?: string } | null = null;

export function getGhOAuthResult(): { connected: boolean; error?: string } | null {
  return ghOAuthResultValue;
}

export function setGhOAuthResult(v: { connected: boolean; error?: string } | null): void {
  ghOAuthResultValue = v;
}

export function takeGhOAuthResult(): { connected: boolean; error?: string } | null {
  const v = ghOAuthResultValue;
  ghOAuthResultValue = null;
  return v;
}

let linOAuthResultValue: { connected: boolean; error?: string } | null = null;

export function getLinOAuthResult(): { connected: boolean; error?: string } | null {
  return linOAuthResultValue;
}

export function setLinOAuthResult(v: { connected: boolean; error?: string } | null): void {
  linOAuthResultValue = v;
}

export function takeLinOAuthResult(): { connected: boolean; error?: string } | null {
  const v = linOAuthResultValue;
  linOAuthResultValue = null;
  return v;
}

const INVITE_KEY = 'testosaurus_invite_token';

export function getInviteToken(): string | null {
  try {
    return sessionStorage.getItem(INVITE_KEY);
  } catch {
    return null;
  }
}

export function setInviteToken(token: string): void {
  try {
    sessionStorage.setItem(INVITE_KEY, token);
  } catch { }
}

export function clearInviteToken(): void {
  try {
    sessionStorage.removeItem(INVITE_KEY);
  } catch { }
}
