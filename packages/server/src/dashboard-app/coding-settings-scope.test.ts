// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

interface SettingsApi {
  buildCodingWorkflowCard: (ctx: { projectId: string; isCurrent: () => boolean; onAuthError: () => void }) => HTMLElement;
}

const missingWorkflow = { repository: 'owner/repo', defaultBranch: 'main', branch: 'main', path: '.github/workflows/testosaurus-fix.yml', status: 'missing', workflow: 'name: Testosaurus fix\n', htmlUrl: 'https://github.com/owner/repo/blob/main/.github/workflows/testosaurus-fix.yml' };

function stubFetch(handler: (method: string) => { status: number; body: unknown }): void {
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { status, body } = handler(init?.method ?? 'GET');
    return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => '' } as unknown as Response;
  }) as typeof fetch;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

describe('coding workflow card without the workflow permission', () => {
  let settings: SettingsApi;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    settings = (await import('./coding-settings')) as unknown as SettingsApi;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.querySelectorAll('[data-test-host]').forEach((node) => node.remove());
  });

  function mount(): HTMLElement {
    const host = document.createElement('div');
    host.dataset.testHost = '';
    host.append(settings.buildCodingWorkflowCard({ projectId: 'p1', isCurrent: () => true, onAuthError: () => {} }));
    document.body.append(host);
    return host;
  }

  it('links to the coding reconnection when the install answers github_workflow_scope', async () => {
    stubFetch((method) => method === 'POST'
      ? { status: 409, body: { ...missingWorkflow, error: 'GitHub was connected without the workflow permission.', code: 'github_workflow_scope', reconnectUrl: 'https://testosaurus.dev/api/integrations/github/connect?coding=1' } }
      : { status: 200, body: missingWorkflow });
    const host = mount();
    (host.querySelector('#coding-workflow-preview') as HTMLButtonElement).click();
    await settle();
    (host.querySelector('#coding-workflow-install') as HTMLButtonElement).click();
    await settle();
    const link = host.querySelector('#coding-workflow-status a') as HTMLAnchorElement;
    expect(link.textContent).toBe('Reconnect GitHub to allow workflow install');
    expect(link.getAttribute('href')).toBe('/api/integrations/github/connect?coding=1');
  });

  it('shows other install failures as plain text', async () => {
    stubFetch((method) => method === 'POST'
      ? { status: 502, body: { error: 'Could not install the GitHub workflow' } }
      : { status: 200, body: missingWorkflow });
    const host = mount();
    (host.querySelector('#coding-workflow-preview') as HTMLButtonElement).click();
    await settle();
    (host.querySelector('#coding-workflow-install') as HTMLButtonElement).click();
    await settle();
    const status = host.querySelector('#coding-workflow-status') as HTMLElement;
    expect(status.textContent).toBe('Could not install the GitHub workflow');
    expect(status.querySelector('a')).toBeNull();
  });
});
