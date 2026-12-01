// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

interface PanelModule {
  buildCodingPanel: (report: { id: string; projectId: string; distilled: boolean }, onAuthError: () => void, close: () => void, guidance?: GuidanceStub) => HTMLElement;
}

interface GuidanceStub {
  getState: () => { loaded: boolean; dirty: boolean; revision: number | null; issueId: string | null; error: string | null };
  subscribe: (listener: () => void) => () => void;
}

interface IssueState {
  distillState: string;
  evidenceRevision: number;
  analyzedEvidenceRevision: number;
}

let issue: IssueState | null | undefined = null;
let runs: unknown[] = [];
const requests: string[] = [];

const completedRun = {
  id: 'run-1', roleSlug: 'fixer', repo: 'owner/repo', status: 'completed', maxRunMicros: 1_000_000, spentMicros: 120_000, pullRequestUrl: 'https://github.com/owner/repo/pull/7', summary: 'Done.', tests: [], error: null,
  createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:05:00.000Z', expiresAt: '2026-10-01T00:15:00.000Z', githubRunId: null, settlementPending: false, revisionOf: null, reviewFeedback: null, guidance: null
};

function stubFetch(): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    requests.push(url.pathname);
    const respond = (data: unknown, status = 200) => ({ ok: status < 300, status, json: async () => data, text: async () => '' }) as unknown as Response;
    if (url.pathname === '/api/submissions/s1/coding-runs') return respond({ runs, roles: [{ slug: 'fixer', label: 'Fixer', model: 'm/model', baseBranch: 'main', maxRunMicros: 1_000_000 }], canManage: true, ...(issue === undefined ? {} : { analysis: issue }) });
    throw new Error(`unexpected request ${url.pathname}`);
  }) as typeof fetch;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 60; i++) await Promise.resolve();
}

describe('coding panel', () => {
  let views: PanelModule;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    views = (await import('./views-coding-runs')) as unknown as PanelModule;
  });

  beforeEach(() => {
    issue = { distillState: 'done', evidenceRevision: 1, analyzedEvidenceRevision: 1 };
    runs = [];
    requests.length = 0;
    stubFetch();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.querySelectorAll('[data-test-host]').forEach((node) => node.remove());
  });

  async function mount(guidance?: GuidanceStub): Promise<HTMLElement> {
    const panel = views.buildCodingPanel({ id: 's1', projectId: 'project-1', distilled: true }, () => {}, () => {}, guidance);
    const host = document.createElement('div');
    host.dataset.testHost = '';
    host.append(panel);
    document.body.append(host);
    await settle();
    return panel;
  }

  const start = (panel: HTMLElement) => panel.querySelector<HTMLButtonElement>('[data-coding-start]')!;
  const notice = (panel: HTMLElement) => panel.querySelector<HTMLElement>('[data-coding-analysis]');

  describe('analysis currency', () => {
    it('enables Propose fix when the analysis is current', async () => {
      const panel = await mount();
      expect(start(panel).disabled).toBe(false);
      expect(notice(panel)).toBeNull();
    });

    it.each(['pending', 'processing'])('disables Propose fix and waits while the analysis is %s', async (distillState) => {
      issue = { distillState, evidenceRevision: 2, analyzedEvidenceRevision: 1 };
      const panel = await mount();
      expect(start(panel).disabled).toBe(true);
      expect(notice(panel)?.textContent).toBe('Waiting for the updated analysis');
    });

    it('waits when new evidence arrived but the stored state still says done', async () => {
      issue = { distillState: 'done', evidenceRevision: 3, analyzedEvidenceRevision: 2 };
      const panel = await mount();
      expect(start(panel).disabled).toBe(true);
      expect(notice(panel)?.textContent).toBe('Waiting for the updated analysis');
    });

    it.each(['failed', 'skipped'])('disables Propose fix and points to Re-analyze when the analysis %s', async (distillState) => {
      issue = { distillState, evidenceRevision: 2, analyzedEvidenceRevision: 1 };
      const panel = await mount();
      expect(start(panel).disabled).toBe(true);
      expect(notice(panel)?.textContent).toBe('The updated analysis failed. Choose Re-analyze.');
    });

    it('does not block a report without a shared issue', async () => {
      issue = null;
      const panel = await mount();
      expect(start(panel).disabled).toBe(false);
      expect(notice(panel)).toBeNull();
    });

    it('leaves the decision to the server when the response carries no analysis state', async () => {
      issue = undefined;
      const panel = await mount();
      expect(start(panel).disabled).toBe(false);
      expect(notice(panel)).toBeNull();
    });

    it('disables Revise draft PR while the analysis is stale', async () => {
      runs = [completedRun];
      issue = { distillState: 'processing', evidenceRevision: 2, analyzedEvidenceRevision: 1 };
      const panel = await mount();
      expect(panel.querySelector<HTMLButtonElement>('[data-coding-revise]')!.disabled).toBe(true);
    });

    it('enables Revise draft PR when the analysis is current', async () => {
      runs = [completedRun];
      const panel = await mount();
      expect(panel.querySelector<HTMLButtonElement>('[data-coding-revise]')!.disabled).toBe(false);
    });

    it('keeps checking and enables Propose fix once the analysis finishes', async () => {
      vi.useFakeTimers();
      issue = { distillState: 'processing', evidenceRevision: 2, analyzedEvidenceRevision: 1 };
      const panel = await mount();
      expect(start(panel).disabled).toBe(true);
      issue = { distillState: 'done', evidenceRevision: 2, analyzedEvidenceRevision: 2 };
      await vi.advanceTimersByTimeAsync(5000);
      await settle();
      expect(start(panel).disabled).toBe(false);
      expect(notice(panel)).toBeNull();
    });
  });

  describe('cancelling', () => {
    const cancelButton = (panel: HTMLElement) => panel.querySelector<HTMLButtonElement>('[data-coding-focus^="cancel:"]');
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

    it('offers Cancel run for a publishing run whose lease and expiry have passed', async () => {
      runs = [{ ...completedRun, status: 'publishing', pullRequestUrl: null, updatedAt: minutesAgo(30), expiresAt: minutesAgo(10) }];
      expect(cancelButton(await mount())).not.toBeNull();
    });

    it('offers no Cancel run while a publishing run is still inside its lease', async () => {
      runs = [{ ...completedRun, status: 'publishing', pullRequestUrl: null, updatedAt: minutesAgo(1), expiresAt: minutesAgo(10) }];
      expect(cancelButton(await mount())).toBeNull();
    });

    it('offers no Cancel run while a publishing run has not expired', async () => {
      runs = [{ ...completedRun, status: 'publishing', pullRequestUrl: null, updatedAt: minutesAgo(30), expiresAt: new Date(Date.now() + 600_000).toISOString() }];
      expect(cancelButton(await mount())).toBeNull();
    });

    it('still offers Cancel run for an investigating run', async () => {
      runs = [{ ...completedRun, status: 'investigating', pullRequestUrl: null, updatedAt: minutesAgo(1) }];
      expect(cancelButton(await mount())).not.toBeNull();
    });
  });

  describe('developer guidance', () => {
    function guidanceStub(state: Partial<ReturnType<GuidanceStub['getState']>>): GuidanceStub {
      return { getState: () => ({ loaded: false, dirty: false, revision: null, issueId: null, error: null, ...state }), subscribe: () => () => {} };
    }
    const help = (panel: HTMLElement) => Array.from(panel.querySelectorAll('.coding-help')).map((node) => node.textContent);

    it('tells the owner to retry when the guidance failed to load', async () => {
      const panel = await mount(guidanceStub({ error: 'Developer guidance could not be loaded' }));
      expect(help(panel)).toContain('Developer guidance failed to load. Retry it above.');
      expect(start(panel).disabled).toBe(true);
    });

    it('says guidance is loading before it has loaded or failed', async () => {
      const panel = await mount(guidanceStub({}));
      expect(help(panel)).toContain('Loading developer guidance…');
      expect(start(panel).disabled).toBe(true);
    });

    it('asks to save or discard a dirty draft', async () => {
      const panel = await mount(guidanceStub({ loaded: true, dirty: true, revision: 1, issueId: 'issue-1' }));
      expect(help(panel)).toContain('Save or discard developer guidance before proposing or revising a fix.');
    });
  });
});
