// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CodingRoleSetting } from './api';

interface SettingsApi {
  buildCodingRoleFields: (role: { kind: 'coding'; instructions?: string; coding?: CodingRoleSetting }, index: number, onChange: () => void) => HTMLElement;
  buildCodingWorkflowCard: (ctx: { projectId: string; isCurrent: () => boolean; onAuthError: () => void }) => HTMLElement;
}

interface Call {
  url: string;
  method: string;
  body: string | undefined;
}

function workflowState(status: string) {
  return { repository: 'owner/repo', defaultBranch: 'main', branch: 'main', path: '.github/workflows/testosaurus-fix.yml', status, workflow: 'name: Testosaurus fix\n', htmlUrl: 'https://github.com/owner/repo/blob/main/.github/workflows/testosaurus-fix.yml' };
}

function stubFetch(handler: (call: Call) => unknown): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const call = { url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined };
    calls.push(call);
    return { ok: true, status: 200, json: async () => handler(call), text: async () => '' } as unknown as Response;
  }) as typeof fetch;
  return calls;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

describe('coding settings', () => {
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

  function mount(node: HTMLElement): HTMLElement {
    const host = document.createElement('div');
    host.dataset.testHost = '';
    host.append(node);
    document.body.append(host);
    return host;
  }

  describe('role fields', () => {
    const fields = () => mount(settings.buildCodingRoleFields({ kind: 'coding', coding: { baseBranch: 'main', allowedPaths: ['src/checkout'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 } }, 0, () => {}));

    it('labels allowed paths as prefixes', () => {
      expect(fields().textContent).toContain('Allowed paths — directory or file prefixes, one per line');
    });

    it('warns inside the auto-start fieldset that automatic runs open a draft PR without review', () => {
      const warning = fields().querySelector('fieldset.coding-auto')?.textContent ?? '';
      expect(warning).toContain('Automatic runs start from anonymous reports and open a draft PR without your review.');
    });

    it('explains the unreviewed-code, skipped-CI and network-setup risks', () => {
      const note = fields().querySelector('.coding-note')?.textContent ?? '';
      expect(note).toMatch(/anonymous visitors and can steer the agent/);
      expect(note).toMatch(/unreviewed AI code/);
      expect(note).toMatch(/\[skip ci\]/);
      expect(note).toMatch(/Vercel previews/);
      expect(note).toMatch(/setup command runs with network access.*lockfile installs/);
      expect(note).toMatch(/install hooks can still run other files.*outside the allowed paths/);
      expect(note).toMatch(/revision runs the setup command on the draft PR.*earlier AI edits/);
      expect(note).not.toMatch(/never merge them\. Each run/);
    });

    it('leaves every automatic category unchecked by default', () => {
      const boxes = Array.from(fields().querySelectorAll<HTMLInputElement>('fieldset.coding-auto input[type="checkbox"]'));
      expect(boxes).toHaveLength(4);
      expect(boxes.every((box) => !box.checked)).toBe(true);
    });
  });

  describe('workflow card', () => {
    function card() {
      const host = mount(settings.buildCodingWorkflowCard({ projectId: 'project-1', isCurrent: () => true, onAuthError: () => {} }));
      return {
        host,
        preview: host.querySelector<HTMLButtonElement>('#coding-workflow-preview')!,
        install: host.querySelector<HTMLButtonElement>('#coding-workflow-install')!,
        update: host.querySelector<HTMLButtonElement>('#coding-workflow-update')!,
        status: host.querySelector<HTMLElement>('#coding-workflow-status')!
      };
    }

    it('shows an outdated workflow with an Update workflow button and no install button', async () => {
      stubFetch(() => workflowState('outdated'));
      const ui = card();
      expect(ui.update.hidden).toBe(true);
      ui.preview.click();
      await settle();
      expect(ui.update.hidden).toBe(false);
      expect(ui.update.textContent).toBe('Update workflow');
      expect(ui.install.hidden).toBe(true);
      expect(ui.status.textContent).toMatch(/older Testosaurus workflow/);
    });

    it('posts the update and reports the workflow as installed', async () => {
      const calls = stubFetch(({ method }) => (method === 'POST' ? workflowState('installed') : workflowState('outdated')));
      const ui = card();
      ui.preview.click();
      await settle();
      ui.update.click();
      await settle();
      const post = calls.find((call) => call.method === 'POST');
      expect(post?.url).toContain('/api/projects/project-1/coding-workflow');
      expect(post?.body).toBe('{}');
      expect(ui.status.textContent).toMatch(/Workflow installed in owner\/repo/);
      expect(ui.update.hidden).toBe(true);
      expect(ui.install.hidden).toBe(true);
    });

    it('does not update a workflow that is not outdated', async () => {
      const calls = stubFetch(() => workflowState('installed'));
      const ui = card();
      ui.preview.click();
      await settle();
      ui.update.click();
      await settle();
      expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
    });

    it('offers installation for a missing workflow only', async () => {
      stubFetch(() => workflowState('missing'));
      const ui = card();
      ui.preview.click();
      await settle();
      expect(ui.install.hidden).toBe(false);
      expect(ui.update.hidden).toBe(true);
    });

    it('offers no write action for a workflow the owner changed', async () => {
      stubFetch(() => workflowState('different'));
      const ui = card();
      ui.preview.click();
      await settle();
      expect(ui.install.hidden).toBe(true);
      expect(ui.update.hidden).toBe(true);
      expect(ui.status.textContent).toMatch(/will not be overwritten/);
    });
  });
});
