import { vi } from 'vitest';
import type { InboxLiveOptions } from './console-inbox-live';
import type { InboxModes, InboxModesOptions, InboxOpenMode } from './console-inbox-modes';
import type { IssueActions, IssueDetailHost, IssueRef, IssueView } from './console-issue-detail';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest, ScreenTestOptions } from './console-screen-test-kit';
import { createFixture, issue as baseIssue, settle } from './console-test-kit';
import type { Fixture, FixtureRequest } from './console-test-kit';

export const DAY_MS = 86_400_000;

export interface ActionCall {
  name: keyof IssueActions;
  ref: IssueRef;
}

export interface FakeView extends IssueView {
  reloads: number;
}

export interface Fakes {
  host: IssueDetailHost | null;
  modesOptions: InboxModesOptions | null;
  liveOptions: InboxLiveOptions | null;
  modesCalls: Array<{ name: string; args: unknown[] }>;
  liveStarts: number;
  liveDestroys: number;
  modesDestroys: number;
  positionRefreshes: number;
  actionCalls: ActionCall[];
  actionResults: Partial<Record<keyof IssueActions, boolean | Promise<boolean>>>;
  actionHooks: Partial<Record<keyof IssueActions, (ref: IssueRef) => void>>;
  mode: InboxOpenMode | null;
  openId: string | null;
  activeRef: IssueRef | null;
  view: FakeView | null;
  moveResult: boolean;
  escapeResult: boolean;
  leaf: string | null;
  exportCalls: Array<Record<string, string> | undefined>;
  exportError: Error | null;
  exportGate: Promise<void> | null;
  downloads: Array<{ blob: Blob; name: string }>;
}

export function createFakes(): Fakes {
  return {
    host: null,
    modesOptions: null,
    liveOptions: null,
    modesCalls: [],
    liveStarts: 0,
    liveDestroys: 0,
    modesDestroys: 0,
    positionRefreshes: 0,
    actionCalls: [],
    actionResults: {},
    actionHooks: {},
    mode: null,
    openId: null,
    activeRef: null,
    view: null,
    moveResult: true,
    escapeResult: false,
    leaf: null,
    exportCalls: [],
    exportError: null,
    exportGate: null,
    downloads: []
  };
}

export function fakeView(ref: IssueRef | null = null): FakeView {
  const view: FakeView = {
    reloads: 0,
    ref: () => ref,
    displayId: () => 'ISS-FAKE00',
    title: () => 'Fake',
    reload: () => {
      view.reloads += 1;
    },
    focusHeading: () => undefined,
    destroy: () => undefined
  };
  return view;
}

export function installFakes(fakes: Fakes): void {
  vi.doMock('./console-inbox-modes', () => ({
    createInboxModes: (options: InboxModesOptions): InboxModes => {
      fakes.modesOptions = options;
      const record = (name: string, args: unknown[]): void => {
        fakes.modesCalls.push({ name, args });
      };
      return {
        open: (id, from) => record('open', [id, from]),
        close: () => record('close', []),
        move: (step) => {
          record('move', [step]);
          return fakes.moveResult;
        },
        syncItem: (id) => record('syncItem', [id]),
        refreshPosition: () => {
          fakes.positionRefreshes += 1;
        },
        mode: () => fakes.mode,
        openId: () => fakes.openId,
        view: () => fakes.view,
        activeRef: () => fakes.activeRef,
        onEscape: () => {
          record('onEscape', []);
          return fakes.escapeResult;
        },
        titleLeaf: () => fakes.leaf,
        destroy: () => {
          fakes.modesDestroys += 1;
        }
      };
    }
  }));
  vi.doMock('./console-inbox-live', () => ({
    startInboxLive: (options: InboxLiveOptions) => {
      fakes.liveOptions = options;
      fakes.liveStarts += 1;
      return {
        destroy: () => {
          fakes.liveDestroys += 1;
        }
      };
    }
  }));
  vi.doMock('./submissions-api', async () => {
    const actual = await vi.importActual<typeof import('./submissions-api')>('./submissions-api');
    return {
      ...actual,
      exportSubmissions: async (params?: Record<string, string>): Promise<Blob> => {
        fakes.exportCalls.push(params);
        if (fakes.exportGate) await fakes.exportGate;
        if (fakes.exportError) throw fakes.exportError;
        return new Blob(['{}\n']);
      }
    };
  });
  vi.doMock('./console-kit', async () => {
    const actual = await vi.importActual<typeof import('./console-kit')>('./console-kit');
    return {
      ...actual,
      downloadBlob: (blob: Blob, name: string): void => {
        fakes.downloads.push({ blob, name });
      }
    };
  });
  vi.doMock('./console-issue-detail', async () => {
    const actual = await vi.importActual<typeof import('./console-issue-detail')>('./console-issue-detail');
    const act = (name: keyof IssueActions) => async (ref: IssueRef): Promise<boolean> => {
      fakes.actionCalls.push({ name, ref });
      fakes.actionHooks[name]?.(ref);
      const result = fakes.actionResults[name];
      return result === undefined ? true : result;
    };
    return {
      ...actual,
      createIssueActions: (host: IssueDetailHost): IssueActions => {
        fakes.host = host;
        return {
          resolve: act('resolve'),
          reopen: act('reopen'),
          dismiss: act('dismiss'),
          copyPrompt: act('copyPrompt'),
          markShipped: act('markShipped'),
          openPullRequest: act('openPullRequest'),
          sendToTracker: act('sendToTracker'),
          copyLink: act('copyLink')
        };
      }
    };
  });
}

export function resetFakes(): void {
  vi.doUnmock('./console-inbox-modes');
  vi.doUnmock('./console-inbox-live');
  vi.doUnmock('./console-issue-detail');
  vi.doUnmock('./submissions-api');
  vi.doUnmock('./console-kit');
}

export function item(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...baseIssue(id, `Title ${id}`),
    url: `https://app.example.com/recipes/${id}`,
    created_at: new Date(Date.now() - 2 * DAY_MS).toISOString(),
    distill_state: 'done',
    report_count: 3,
    ...overrides
  };
}

export function listBody(items: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}): { status: number; data: unknown } {
  const total = typeof extra.total === 'number' ? extra.total : items.length;
  return {
    status: 200,
    data: {
      items,
      ids: items.map((row) => row.id),
      total,
      reportTotal: typeof extra.reportTotal === 'number' ? extra.reportTotal : total,
      page: 1,
      perPage: 25,
      stats: { total, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} },
      ...extra
    }
  };
}

export function listRequests(fixture: Fixture, path: '/api/issues' | '/api/submissions' = '/api/issues'): URL[] {
  return fixture.requests.filter((request) => request.method === 'GET' && request.url.startsWith(path)).map((request) => new URL(request.url, 'http://localhost'));
}

export function mainListRequests(fixture: Fixture, path: '/api/issues' | '/api/submissions' = '/api/issues'): URL[] {
  return listRequests(fixture, path).filter((url) => url.searchParams.get('perPage') !== '1' && url.searchParams.get('perPage') !== '100');
}

export function lastMainList(fixture: Fixture, path: '/api/issues' | '/api/submissions' = '/api/issues'): URL {
  const all = mainListRequests(fixture, path);
  return all[all.length - 1];
}

export function requestsWith(fixture: Fixture, method: string, fragment: string): Array<{ url: string; body: unknown }> {
  return fixture.requests.filter((request) => request.method === method && request.url.includes(fragment)).map((request) => ({ url: request.url, body: request.body }));
}

export interface InboxMount {
  test: ScreenTest;
  fixture: Fixture;
  fakes: Fakes;
}

export interface InboxMountOptions extends ScreenTestOptions {
  items?: Array<Record<string, unknown>>;
  route?: (request: FixtureRequest) => { status: number; data: unknown } | undefined;
}

export async function mountInbox(fakes: Fakes, options: InboxMountOptions = {}): Promise<InboxMount> {
  const fixture = options.fixture ?? createFixture();
  if (options.items) fixture.issues = options.items;
  if (options.route) fixture.route = options.route;
  const test = await mountScreenForTest(async () => (await import('./console-inbox-view')).inboxScreen, { search: '?ui=console&view=inbox&project=p1', width: 1280, ...options, fixture });
  await settle();
  return { test, fixture, fakes };
}

export function rowsOf(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.cxi-row'));
}

export function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}
