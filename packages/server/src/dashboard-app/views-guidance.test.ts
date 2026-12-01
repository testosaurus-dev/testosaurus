// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IssueGuidance } from './guidance-api';

interface GuidanceModule {
  clearGuidanceDrafts: () => void;
  buildGuidancePanel: (issueId: string | null, onAuthError: () => void) => { element: HTMLElement; getState: () => { loaded: boolean; dirty: boolean; revision: number | null; issueId: string | null; error: string | null }; subscribe: (listener: () => void) => () => void };
}

function guidance(revision = 0): IssueGuidance {
  return { issueId: 'issue-1', guidance: { issueId: 'issue-1', revision, body: revision ? 'Check the retry handler.' : '', author: null, createdAt: null }, history: [], nextCursor: null, roles: [], viewerId: 'viewer-1', workspaceId: 'workspace-1' };
}

const requests: string[] = [];
let outcomes: Array<'fail' | 'ok'> = [];
let savedRevision = 1;

vi.mock('./guidance-api', () => ({
  fetchIssueGuidance: vi.fn(async (issueId: string) => {
    requests.push(issueId);
    if (outcomes.shift() === 'fail') throw new Error('http 500');
    return guidance(savedRevision);
  }),
  saveIssueGuidance: vi.fn(),
  fetchIssueAgentPrompt: vi.fn()
}));

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

describe('developer guidance panel', () => {
  let views: GuidanceModule;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    views = (await import('./views-guidance')) as unknown as GuidanceModule;
  });

  beforeEach(() => {
    requests.length = 0;
    outcomes = [];
    savedRevision = 1;
    views.clearGuidanceDrafts();
  });

  afterEach(() => {
    document.body.querySelectorAll('[data-test-host]').forEach((node) => node.remove());
  });

  function mount(issueId: string | null) {
    const panel = views.buildGuidancePanel(issueId, () => {});
    const host = document.createElement('div');
    host.dataset.testHost = '';
    host.append(panel.element);
    document.body.append(host);
    const button = (label: string) => Array.from(panel.element.querySelectorAll<HTMLButtonElement>('button')).find((item) => item.textContent === label);
    return { panel, button };
  }

  it('shows a failed first load with a retry button and hides the comparison button', async () => {
    outcomes = ['fail'];
    const { panel, button } = mount('issue-1');
    await settle();
    const failure = panel.element.querySelector<HTMLElement>('.guidance-load-failure')!;
    expect(failure.hidden).toBe(false);
    expect(failure.textContent).toContain('Developer guidance could not be loaded');
    expect(button('Retry loading guidance')?.hidden).toBe(false);
    expect(button('Load latest for comparison')?.hidden).toBe(true);
    expect(panel.getState()).toMatchObject({ loaded: false, error: 'Developer guidance could not be loaded' });
  });

  it('calls the guidance API again when retry is clicked and recovers', async () => {
    outcomes = ['fail', 'ok'];
    const { panel, button } = mount('issue-1');
    await settle();
    expect(requests).toEqual(['issue-1']);
    button('Retry loading guidance')!.click();
    await settle();
    expect(requests).toEqual(['issue-1', 'issue-1']);
    expect(panel.getState()).toMatchObject({ loaded: true, error: null, revision: 1, issueId: 'issue-1' });
    expect(panel.element.querySelector<HTMLElement>('.guidance-load-failure')!.hidden).toBe(true);
    expect(button('Retry loading guidance')?.hidden).toBe(true);
    expect(button('Load latest for comparison')?.hidden).toBe(false);
  });

  it('notifies subscribers when the load error appears and clears', async () => {
    outcomes = ['fail', 'ok'];
    const { panel, button } = mount('issue-1');
    const seen: Array<string | null> = [];
    panel.subscribe(() => seen.push(panel.getState().error));
    await settle();
    button('Retry loading guidance')!.click();
    await settle();
    expect(seen).toContain('Developer guidance could not be loaded');
    expect(seen.at(-1)).toBeNull();
  });

  it('shows neither retry nor error while the first load is still running', async () => {
    outcomes = ['ok'];
    const { panel, button } = mount('issue-1');
    expect(panel.getState().error).toBeNull();
    expect(button('Retry loading guidance')?.hidden).toBe(true);
    await settle();
  });

  it('keeps the comparison button for a loaded panel', async () => {
    outcomes = ['ok'];
    const { button } = mount('issue-1');
    await settle();
    expect(button('Load latest for comparison')?.hidden).toBe(false);
  });

  it('reports no error for a report without a shared issue', () => {
    const { panel } = mount(null);
    expect(panel.getState()).toMatchObject({ loaded: true, error: null });
  });

  it('collapses the editor behind an optional notes summary while no guidance is saved', async () => {
    savedRevision = 0;
    const { panel } = mount('issue-1');
    await settle();
    const notes = panel.element.querySelector<HTMLDetailsElement>('details.guidance-notes')!;
    expect(notes.open).toBe(false);
    expect(notes.querySelector('summary')!.textContent).toBe('Add notes for your agent (optional)');
    expect(notes.querySelector('textarea')).not.toBeNull();
    const status = notes.querySelector('.guidance-status')!.textContent!;
    expect(status).toBe('No notes yet.');
    expect(notes.textContent).not.toContain('Saved ·');
    expect(notes.textContent).not.toContain('No saved guidance yet');
  });

  it('opens the editor when guidance is saved or the owner starts typing', async () => {
    const saved = mount('issue-1');
    await settle();
    const savedNotes = saved.panel.element.querySelector<HTMLDetailsElement>('details.guidance-notes')!;
    expect(savedNotes.open).toBe(true);
    expect(savedNotes.querySelector('summary')!.textContent).toBe('Notes for your agent');
    expect(savedNotes.querySelector('.guidance-status')!.textContent).toContain('Saved ·');
    expect(savedNotes.querySelector('.guidance-author')!.textContent).toContain('Revision 1');
    savedRevision = 0;
    const empty = mount('issue-2');
    await settle();
    const notes = empty.panel.element.querySelector<HTMLDetailsElement>('details.guidance-notes')!;
    expect(notes.open).toBe(false);
    const textarea = notes.querySelector('textarea')!;
    textarea.value = 'Keep the retry handler.';
    textarea.dispatchEvent(new Event('input'));
    expect(notes.open).toBe(true);
    expect(notes.querySelector('.guidance-status')!.textContent).toContain('Unsaved');
  });

  it('puts a primary Copy fix prompt for my agent action ahead of the notes editor', async () => {
    savedRevision = 0;
    const { panel, button } = mount('issue-1');
    await settle();
    const copy = button('Copy fix prompt for my agent')!;
    expect(copy).toBeDefined();
    expect(copy.classList.contains('primary')).toBe(true);
    expect(copy.disabled).toBe(false);
    const notes = panel.element.querySelector('details.guidance-notes')!;
    expect(copy.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button('Copy prompt for my agent')).toBeUndefined();
  });

  it('keeps a failed load and its retry visible outside the collapsed editor', async () => {
    outcomes = ['fail'];
    const { panel } = mount('issue-1');
    await settle();
    const failure = panel.element.querySelector('.guidance-load-failure')!;
    expect(failure.closest('details')).toBeNull();
    expect((failure as HTMLElement).hidden).toBe(false);
  });
});

