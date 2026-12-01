// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROMPT_STYLE_KEY } from './console-issue-more-style';
import { detailOf, fakeActions, fakeHost, occurrence, refOf, submissionOf } from './console-issue-parts-fixtures';

vi.mock('./console-replay', () => ({ mountConsoleReplay: vi.fn(), stopConsoleReplay: vi.fn() }));
vi.mock('./views-coding-runs', () => ({ buildCodingPanel: vi.fn() }));

type Parts = typeof import('./console-issue-parts');

let parts: Parts;
let store: Record<string, string>;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  parts = await import('./console-issue-parts');
});

beforeEach(() => {
  store = {};
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    }
  });
});

describe('console-issue-parts API', () => {
  it('exports exactly the agreed names', () => {
    expect(Object.keys(parts).sort()).toEqual(['moreMenuItems', 'mountEvidence', 'mountReports', 'readPromptStyle']);
    expect(PROMPT_STYLE_KEY).toBe('testosaurus.promptStyle');
  });

  it('reads the stored prompt style and treats nothing stored as null', () => {
    expect(parts.readPromptStyle()).toBeNull();
    store[PROMPT_STYLE_KEY] = 'strict';
    expect(parts.readPromptStyle()).toBe('strict');
    store[PROMPT_STYLE_KEY] = '';
    expect(parts.readPromptStyle()).toBeNull();
  });

  it('builds the three parts from plain data', () => {
    const controller = new AbortController();
    const root = (document.getElementById('root') as HTMLElement).shadowRoot!;
    const detail = detailOf([occurrence('r1')]);
    const submission = submissionOf({ id: 'r1', issue: detail.issue });
    const evidence = parts.mountEvidence({ data: { submission, detail }, root, signal: controller.signal, onAuthError: () => undefined });
    const reports = parts.mountReports({ detail, signal: controller.signal, onShowEvidence: () => undefined, onAuthError: () => undefined });
    const items = parts.moreMenuItems({ ref: refOf(), data: { submission, detail }, trackers: { github: false, linear: false }, codingWorkflow: false, roles: [], guidance: null, analysisRunning: false, signal: new AbortController().signal }, fakeHost(), fakeActions());
    expect(evidence.element.getAttribute('aria-label')).toBe('evidence');
    expect(reports.element.getAttribute('aria-label')).toBe('reports in this issue');
    expect(items.map((item) => item.id)).toContain('copy-link');
    controller.abort();
  });
});
