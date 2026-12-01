import { consoleFailureText } from './console-form';
import type { RecentRejection } from './console-install-status';
import { el } from './dom';
import { AuthError } from './http';
import { saveProjectDomains } from './installation';
import { fetchProjects } from './projects-api';
import { button, notice } from './ui';

export interface BlockedOptions {
  projectId: string;
  appName: string | null;
  rejection: RecentRejection;
  hosts: string[];
  signal: AbortSignal;
  onAllowed(hosts: string[]): void;
  onAuthError(): void;
}

export function blockedMessage(host: string, appName: string | null): string {
  return `We saw reports from ${host} in the last 24 hours. ${appName ?? 'This app'} doesn't allow it yet.`;
}

export function addedNote(): HTMLElement {
  const note = el('p', { class: 'cxi-blocked-added', role: 'status', text: 'Added. Send the report again.' });
  note.setAttribute('tabindex', '-1');
  return note;
}

async function currentHosts(options: BlockedOptions): Promise<string[]> {
  const { items } = await fetchProjects();
  const project = items.find((item) => item.id === options.projectId);
  if (!project) return options.hosts;
  return (project.domains ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
}

export function blockedNotice(options: BlockedOptions): HTMLElement {
  const host = options.rejection.host;
  const root = el('div', { class: 'cxi-blocked' });
  const failure = el('p', { class: 'cxi-blocked-failure', role: 'alert' });
  const allow = button({ label: `allow ${host}`, variant: 'secondary', size: 'dense' });
  allow.addEventListener('click', () => {
    if (allow.getAttribute('aria-disabled') === 'true') return;
    allow.setAttribute('aria-disabled', 'true');
    failure.textContent = '';
    currentHosts(options)
      .then((hosts) => saveProjectDomains(options.projectId, [...hosts.filter((entry) => entry !== host), host].join(', ')))
      .then((saved) => {
        if (options.signal.aborted) return;
        options.onAllowed(saved);
      })
      .catch((error: unknown) => {
        if (options.signal.aborted) return;
        if (error instanceof AuthError) {
          options.onAuthError();
          return;
        }
        failure.textContent = `✗ ${consoleFailureText(error)}`;
      })
      .finally(() => allow.removeAttribute('aria-disabled'));
  });
  root.append(notice({ message: blockedMessage(host, options.appName), action: allow, live: true }), failure);
  return root;
}
