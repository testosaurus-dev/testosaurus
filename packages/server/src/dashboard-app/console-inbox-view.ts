import { briefingSentence, briefingSince, loadBriefingFacts } from './console-briefing';
import type { BriefingFacts } from './console-briefing';
import { consoleFailureText } from './console-form';
import { createBulk } from './console-inbox-bulk';
import type { TrackerLabel } from './console-inbox-bulk';
import { emptyKindOf, emptyState } from './console-inbox-empty';
import type { EmptyKind } from './console-inbox-empty';
import { inboxBindings, openIssueHints, visibleRetry } from './console-inbox-keys';
import { analysisSwitchedOff } from './console-inbox-analysis';
import { createList } from './console-inbox-list';
import type { ListPlacement, ListShow } from './console-inbox-list';
import { createInboxModes } from './console-inbox-modes';
import { startInboxLive } from './console-inbox-live';
import type { InboxLive, InboxLivePort } from './console-inbox-live';
import type { InboxListPort, InboxModes } from './console-inbox-modes';
import {
  changePatch,
  countParams,
  exportParams,
  hasOtherFilters,
  inboxParamsOf,
  listParams,
  normalizeState,
  readInboxState,
  sortPhrase,
  sortSwitch
} from './console-inbox-query';
import type { InboxState } from './console-inbox-query';
import { createToolbar } from './console-inbox-toolbar';
import type { ToolbarCounts } from './console-inbox-toolbar';
import { createIssueActions, refOfRow } from './console-issue-detail';
import type { IssueChange, IssueDetailHost } from './console-issue-detail';
import { downloadBlob } from './console-kit';
import { loadMilestones, milestonesWithAgent } from './console-milestones';
import type { Milestones } from './console-milestones';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { isNarrow, listen } from './console-dom';
import { el } from './dom';
import { serverSideHint } from './console-inbox-failure';
import { AuthError } from './http';
import { fetchIntegrations, fetchProjectGithub, fetchProjectLinear } from './integrations-api';
import type { StatusKeyHint } from './status-bar';
import { DEFAULT_LOAD_HINT, createLoadController } from './skeleton';
import { exportSubmissions, fetchIssues, fetchSubmissions, setSubmissionStatus } from './submissions-api';
import type { IssueListResponse, ListItem } from './submissions-api';
import { pageHeader } from './ui';

const EXPORT_FILE = 'testosaurus-export.ndjson';
const STATUS_WAIT_MS = 1500;
const STATUS_COUNT_KINDS: ReadonlySet<IssueChange['kind']> = new Set(['status', 'raised', 'deleted', 'grouping']);

interface Loaded {
  state: InboxState;
  params: Record<string, string>;
  rows: ListItem[];
  total: number;
  counts: { issues: number; reports: number };
  clampedPage: number | null;
  empty: { kind: EmptyKind; resolved: number } | null;
  milestones: Milestones | null;
}

function mountInbox(ctx: ConsoleScreenContext): ConsoleScreenHandle {
  const { signal } = ctx;
  const projectId = ctx.projectId;
  const narrow = ctx.narrow || isNarrow();
  let state = readInboxState(window.location.search);
  let loaded: Loaded | null = null;
  let lastFailure: unknown = null;
  let counts: ToolbarCounts = { issues: null, reports: null };
  let totals: { total: number; reportTotal: number } | null = null;
  let shownQuery: { display: 'issues' | 'reports'; params: Record<string, string> } = { display: state.display, params: listParams(state, projectId) };
  let appHasReports: boolean | null = null;
  let facts: BriefingFacts | null = null;
  let briefSeq = 0;
  let epoch = 0;
  let quietSeq = 0;
  let quietAbort: AbortController | null = null;
  let pendingPlacement: ListPlacement = {};
  let waiters: Array<() => void> = [];
  let exporting = false;
  let live: InboxLive | null = null;
  let destroyed = false;
  let firstSettled = false;
  let release: () => void = () => undefined;
  const firstLoad = new Promise<void>((resolve) => {
    release = resolve;
  });

  const agentKnownOf = (): boolean => {
    if (ctx.isMember()) return false;
    const agent = ctx.status.snapshot().agent;
    return agent !== null && agent.kind !== 'none';
  };
  let agentKnown = agentKnownOf();
  let statusWaited = false;
  let listSince: string | null = null;
  let allowedHosts: string[] | null = null;
  let shownVisit = JSON.stringify(ctx.status.snapshot().visit ?? null);

  const statusReady = (): Promise<void> =>
    new Promise((resolve) => {
      if (statusWaited || ctx.status.snapshot().ready) {
        resolve();
        return;
      }
      let timer = 0;
      let off: () => void = () => undefined;
      const finish = (): void => {
        window.clearTimeout(timer);
        off();
        resolve();
      };
      off = ctx.status.subscribe((snapshot) => {
        if (snapshot.ready) finish();
      });
      timer = window.setTimeout(finish, STATUS_WAIT_MS);
    });

  const scopeText = (): string => [ctx.appName ? ctx.appName.toLowerCase() : '', sortPhrase(state)].filter(Boolean).join(' · ');
  const wrap = el('div', { class: 'cxi-wrap' });
  const header = pageHeader({ title: 'inbox', scope: scopeText() });
  const briefEl = el('div', { class: 'cxi-brief' });
  const bar = el('div', { class: 'cxi-bar' });
  const moment = el('div', { class: 'cxi-moment' });
  const region = el('div', { class: 'cxi-region' });
  const pageContainer = el('div', { class: 'cxi-page' });
  briefEl.hidden = true;

  const paintScope = (): void => {
    const scope = header.querySelector('.ui-page-scope');
    if (scope) scope.textContent = scopeText();
  };

  const host: IssueDetailHost = {
    projectId: () => ctx.projectId,
    appName: () => ctx.appName,
    isMember: () => ctx.isMember(),
    agent: () => (ctx.isMember() ? null : ctx.status.snapshot().agent),
    onAuthError: () => ctx.onAuthError(),
    toast: (message, tone, options) => ctx.toast(message, tone, options),
    href: (target) => ctx.href(target),
    go: (target) => ctx.go(target),
    issueHref: (id) => new URL(ctx.href({ page: 'inbox', id }), window.location.href).toString(),
    openKeySheet: (opener) => ctx.keys.openSheet(opener),
    onChanged: (change) => handleChanged(change)
  };
  const actions = createIssueActions(host);

  const loadTracker = async (): Promise<TrackerLabel | null> => {
    if (projectId === null) return null;
    try {
      const [integrations, github, linear] = await Promise.all([fetchIntegrations(), fetchProjectGithub(projectId), fetchProjectLinear(projectId)]);
      const githubRaise = Boolean(integrations.github && github.repo);
      const linearRaise = Boolean(integrations.linear) && Boolean(linear.teamId || integrations.linear?.teamId);
      if (integrations.configured === 'linear' && linearRaise) return 'Linear';
      if (githubRaise) return 'GitHub';
      return linearRaise ? 'Linear' : null;
    } catch (error) {
      if (error instanceof AuthError && !signal.aborted) ctx.onAuthError();
      return null;
    }
  };

  const bulk = createBulk({
    rows: () => list.rows(),
    setStatus: (id, status, revision) => setSubmissionStatus(id, status, undefined, revision),
    restoreStatus: (id, status, raisedRef, revision) => setSubmissionStatus(id, status, raisedRef, revision),
    sendToTracker: (ref) => actions.sendToTracker(ref),
    loadTracker,
    onAuthError: () => ctx.onAuthError(),
    toast: (message, tone, options) => ctx.toast(message, tone, options),
    reload: async () => {
      void loadBrief();
      void ctx.status.refresh();
      modes.view()?.reload();
      await quietReload({ keepId: list.cursorId(), index: cursorIndex() });
    },
    onChange: () => {
      list.syncSelection();
      paintBar();
    },
    returnFocus: () => list.focusRow(list.cursorId())
  });

  const list = createList({
    signal,
    frame: ctx.frame,
    region,
    narrow,
    bulk,
    letterKeys: () => ctx.keys.singleKeysEnabled(),
    analysisOff: () => analysisSwitchedOff(ctx.projectId),
    href: (id) => ctx.href({ page: 'inbox', id }),
    onOpen: (id) => modes.open(id, 'list'),
    onMoved: (id) => followCursor(id),
    focusFilter: () => toolbar.input.focus()
  });

  const toolbar = createToolbar({
    onDisplay: (display) => applyChange(display === 'reports' ? { display, page: 1, fix: null } : { display, page: 1 }),
    onSort: (sort) => {
      if (state.display === 'reports') return;
      applyChange({ sort, order: 'desc', page: 1 });
    },
    onSeverity: (severity) => applyChange({ severity, page: 1 }),
    onCategory: (category) => applyChange({ category, page: 1 }),
    onStatus: (status) => applyChange({ status, page: 1 }),
    onQuery: (q) => {
      if (q !== state.q) applyChange({ q, page: 1 }, { replace: true });
    },
    onExport: () => void runExport(),
    onClearFix: () => applyChange({ fix: null, page: 1 })
  });
  bar.append(toolbar.root, bulk.root);
  wrap.append(header, briefEl, bar, moment, region);
  ctx.screen.append(wrap, pageContainer);

  const paintBar = (): void => {
    toolbar.root.hidden = bulk.count() > 0;
    bar.hidden = appHasReports === false;
  };

  const cursorIndex = (): number => {
    const id = list.cursorId();
    return id === null ? -1 : list.rows().findIndex((row) => row.id === id);
  };

  const followCursor = (id: string): void => {
    const open = modes.openId();
    if (open === null) return;
    const rows = list.rows();
    const delta = rows.findIndex((row) => row.id === id) - rows.findIndex((row) => row.id === open);
    if (Math.abs(delta) === 1) modes.move(delta > 0 ? 1 : -1);
    else if (delta !== 0) modes.open(id, 'list');
  };

  const links = (): Record<'install' | 'agent' | 'ai', string> & { report: (id: string) => string } => ({
    install: ctx.href({ page: 'settings', section: 'install' }),
    agent: ctx.href({ page: 'settings', section: 'agent' }),
    ai: ctx.href({ page: 'settings', section: 'ai' }),
    report: (id) => ctx.href({ page: 'inbox', id })
  });

  const settle = (): void => {
    const pending = waiters;
    waiters = [];
    for (const resolve of pending) resolve();
  };

  const paintBrief = (): void => {
    const blockSaysNoOpen = facts !== null && facts.issues === 0 && loaded?.empty?.kind === 'no-open';
    const closedList = loaded !== null && loaded.state.status !== 'open' && loaded.state.status !== 'all';
    if (facts === null || loaded === null || appHasReports === false || blockSaysNoOpen || closedList) {
      briefEl.replaceChildren();
      briefEl.hidden = true;
      return;
    }
    briefEl.hidden = false;
    briefEl.replaceChildren(
      briefingSentence(facts, {
        reports: ctx.inboxHref({ display: 'reports' }),
        issues: ctx.inboxHref({}),
        critical: ctx.inboxHref({ severity: 'critical' }),
        high: ctx.inboxHref({ severity: 'high' }),
        fixes: ctx.inboxHref({ fix: 'proposed' })
      }, briefingSince(ctx.status.snapshot().visit, Date.now()))
    );
  };

  async function loadBrief(): Promise<void> {
    if (projectId === null || signal.aborted) return;
    briefSeq += 1;
    const mine = briefSeq;
    try {
      const next = await loadBriefingFacts(projectId, signal);
      if (mine !== briefSeq || signal.aborted) return;
      facts = next;
      paintBrief();
    } catch (error) {
      if (error instanceof AuthError && !signal.aborted) ctx.onAuthError();
    }
  }

  async function fetchList(fetchSignal: AbortSignal, retried = false): Promise<Loaded> {
    const asked = state;
    const reports = asked.display === 'reports';
    const waiting = statusReady();
    const visitSince = (): string | null => (reports ? null : (ctx.status.snapshot().visit?.since ?? null));
    let since = visitSince();
    listSince = since;
    let params = listParams(asked, projectId);
    const run = (query: Record<string, string>) => (reports ? fetchSubmissions(query) : fetchIssues(since === null ? query : { ...query, newSince: since }, fetchSignal));
    const [first, extra] = await Promise.all([run(params), reports ? fetchIssues(countParams(asked, projectId), fetchSignal) : Promise.resolve(null)]);
    let main = first;
    let clampedPage: number | null = null;
    const lastPage = Math.max(1, Math.ceil(main.total / asked.perPage));
    if (asked.page > lastPage) {
      clampedPage = lastPage;
      params = listParams({ ...asked, page: lastPage }, projectId);
      main = await run(params);
    }
    await waiting;
    statusWaited = true;
    if (visitSince() !== since) {
      since = visitSince();
      listSince = since;
      main = await run(params);
    }
    const issuesTotal = extra !== null ? extra.total : main.total;
    const reportsTotal = extra !== null ? extra.reportTotal : (main as IssueListResponse).reportTotal;
    const result: Loaded = {
      state: clampedPage === null ? asked : { ...asked, page: clampedPage },
      params,
      rows: main.items as ListItem[],
      total: main.total,
      counts: { issues: issuesTotal, reports: reportsTotal },
      clampedPage,
      empty: null,
      milestones: null
    };
    if (main.total > 0) return result;
    let kind = emptyKindOf(asked, hasOtherFilters(asked));
    let resolved = 0;
    if (kind === null) {
      const closed = await fetchIssues({ ...(projectId ? { project: projectId } : {}), status: 'resolved', perPage: '1' }, fetchSignal);
      resolved = reports ? closed.reportTotal : closed.total;
      if (resolved > 0) kind = 'no-open';
      else {
        const everything = await fetchIssues({ ...(projectId ? { project: projectId } : {}), perPage: '1' }, fetchSignal);
        if (everything.total > 0 && !retried) return fetchList(fetchSignal, true);
        kind = everything.total > 0 ? 'no-open' : 'no-reports';
      }
    }
    result.empty = { kind, resolved };
    if (kind === 'no-reports' && !ctx.isMember() && projectId !== null) {
      try {
        result.milestones = await loadMilestones(projectId, ctx.status.snapshot().agent, { owner: true, signal: fetchSignal });
      } catch (error) {
        if (error instanceof AuthError) throw error;
      }
    }
    return result;
  }

  const clearActions = {
    clearFilters: (): void => applyChange({ q: '', category: '', severity: '', url: '', from: '', to: '', fix: null, status: 'open', page: 1 }, { focus: true }),
    clearText: (): void => applyChange({ q: '', page: 1 }, { focus: true }),
    viewResolved: (): void => applyChange({ status: 'resolved', page: 1 }, { focus: true }),
    viewAll: (): void => applyChange({ status: 'all', page: 1 }, { focus: true })
  };

  const paintEmpty = (next: Loaded): void => {
    const keepFocus = region.querySelector('.cxi-blocked-added:focus') !== null;
    region.replaceChildren(emptyState({
      kind: next.empty?.kind ?? 'filters',
      state: next.state,
      resolved: next.empty?.resolved ?? 0,
      member: ctx.isMember(),
      milestones: next.milestones,
      links: links(),
      actions: clearActions,
      signal,
      projectId,
      appName: ctx.appName,
      allowedHosts,
      onAllowed: (hosts) => {
        allowedHosts = hosts;
        if (loaded !== null && loaded.rows.length === 0) {
          paintEmpty(loaded);
          region.querySelector<HTMLElement>('.cxi-blocked-added')?.focus();
        }
      },
      onAuthError: () => ctx.onAuthError()
    }));
    if (keepFocus) region.querySelector<HTMLElement>('.cxi-blocked-added')?.focus();
  };

  const applyLoaded = (next: Loaded, placement: ListPlacement): void => {
    loaded = next;
    agentKnown = agentKnownOf();
    counts = next.counts;
    totals = { total: next.counts.issues, reportTotal: next.counts.reports };
    shownQuery = { display: next.state.display, params: next.params };
    appHasReports = next.empty?.kind === 'no-reports' ? false : true;
    if (next.clampedPage !== null) {
      state = { ...state, page: next.clampedPage };
      ctx.setParams(changePatch({ page: next.clampedPage }), 'replace');
    }
    bulk.prune(new Set(next.rows.map((row) => row.id)));
    if (next.rows.length === 0) {
      list.clear();
      paintEmpty(next);
      region.removeAttribute('data-display');
    } else {
      const show: ListShow = {
        state: next.state,
        rows: next.rows,
        total: next.total,
        agentKnown,
        switchLink: switchLinkOf(next.state),
        onPage: (page) => applyChange({ page }, { focus: true })
      };
      list.show(show, placement);
    }
    toolbar.sync(state, counts);
    paintScope();
    paintBar();
    paintBrief();
    modes.refreshPosition();
    if (placement.focus && next.rows.length === 0) toolbar.input.focus();
    if (!firstSettled) {
      firstSettled = true;
      release();
    }
    settle();
    if (live === null && !destroyed && !signal.aborted) live = startInboxLive({ ctx, list: port, appHasReports: appHasReports !== false, open: (id) => modes.open(id, 'list') });
  };

  const switchLinkOf = (shown: InboxState): ListShow['switchLink'] => {
    const option = sortSwitch(shown);
    return option === null ? null : { lead: option.lead, link: option.link, href: ctx.inboxHref(inboxParamsOf(shown, { sort: option.sort, order: 'desc', page: 1 })) };
  };

  const controller = createLoadController<Loaded>({
    container: region,
    shape: 'inbox',
    rows: 6,
    get loadingLabel() {
      return state.display === 'reports' ? 'Loading reports…' : 'Loading issues…';
    },
    get failureText() {
      return state.display === 'reports' ? "Couldn't load reports." : "Couldn't load issues.";
    },
    get hintText() {
      return serverSideHint(lastFailure) ?? DEFAULT_LOAD_HINT;
    },
    load: (loadSignal) => fetchList(loadSignal),
    render: (next) => applyLoaded(next, pendingPlacement),
    onFailure: (error) => {
      lastFailure = error;
      if (error instanceof AuthError) ctx.onAuthError();
      loaded = null;
      paintBrief();
      list.clear();
      if (!firstSettled) {
        firstSettled = true;
        release();
      }
      settle();
    }
  });

  const visibleLoad = (placement: ListPlacement): Promise<void> => {
    pendingPlacement = placement;
    epoch += 1;
    quietAbort?.abort();
    const done = new Promise<void>((resolve) => waiters.push(resolve));
    void controller.run();
    return done;
  };

  async function quietReload(placement: ListPlacement): Promise<void> {
    if (destroyed || signal.aborted) return;
    if (controller.phase() !== 'done') return visibleLoad(placement);
    quietSeq += 1;
    const mine = quietSeq;
    const startedAt = epoch;
    quietAbort?.abort();
    const abort = new AbortController();
    quietAbort = abort;
    try {
      const next = await fetchList(abort.signal);
      if (mine !== quietSeq || startedAt !== epoch || signal.aborted) return;
      applyLoaded(next, placement);
    } catch (error) {
      if (abort.signal.aborted || signal.aborted) return;
      if (error instanceof AuthError) ctx.onAuthError();
      else ctx.toast(consoleFailureText(error), 'error');
    }
  }

  function applyChange(change: Partial<InboxState>, options: { replace?: boolean; focus?: boolean } = {}): void {
    if (destroyed || signal.aborted) return;
    const patch = changePatch(change);
    state = normalizeState({ ...state, ...change });
    ctx.setParams(patch, options.replace ? 'replace' : 'push');
    bulk.clear();
    toolbar.closeMenus();
    toolbar.sync(state, counts);
    paintScope();
    void visibleLoad(options.focus ? { focus: true } : {});
  }

  async function runExport(): Promise<void> {
    if (exporting) return;
    exporting = true;
    toolbar.setExporting(true);
    try {
      const blob = await exportSubmissions(exportParams(state, projectId));
      downloadBlob(blob, EXPORT_FILE);
      if (!signal.aborted) ctx.toast(`downloaded ${EXPORT_FILE}`, 'done');
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AuthError) ctx.onAuthError();
      else ctx.toast(consoleFailureText(error), 'error');
    } finally {
      exporting = false;
      toolbar.setExporting(false);
    }
  }

  function handleChanged(change: IssueChange): void {
    if (destroyed || signal.aborted) return;
    void loadBrief();
    if (STATUS_COUNT_KINDS.has(change.kind)) void ctx.status.refresh();
    if (change.kind === 'deleted') {
      const neighbour = list.neighbour(change.submissionId, 1) ?? list.neighbour(change.submissionId, -1);
      const index = list.rows().findIndex((row) => row.id === change.submissionId);
      modes.close();
      void quietReload({ keepId: neighbour, index }).then(() => list.focusRow(neighbour));
      return;
    }
    const reloadView = (): void => modes.view()?.reload();
    if (modes.mode() === 'page') {
      void quietReload({ keepId: list.cursorId(), index: cursorIndex() }).then(reloadView);
      return;
    }
    reloadView();
    void quietReload({ keepId: list.cursorId(), index: cursorIndex() });
  }

  const port: InboxListPort & InboxLivePort = {
    rows: () => list.rows(),
    labelOf: (id) => list.labelOf(id),
    position: (id) => list.position(id),
    neighbour: (id, step) => list.neighbour(id, step),
    sortLabel: () => sortPhrase(state),
    setOpenRow: (id) => list.setOpenRow(id),
    focusRow: (id) => list.focusRow(id),
    setHidden: (hidden) => {
      wrap.hidden = hidden;
    },
    loaded: () => firstLoad,
    query: () => shownQuery,
    totals: () => totals,
    reload: async (keepId) => {
      void loadBrief();
      await quietReload({ keepId: keepId ?? list.cursorId(), index: cursorIndex() });
    },
    patchRows: (items) => list.patchRows(items),
    cursorId: () => list.cursorId(),
    momentSlot: moment
  };

  const modes: InboxModes = createInboxModes({ ctx, host, actions, list: port, pageContainer });

  const unregister = ctx.keys.register(
    inboxBindings({
      frame: ctx.frame,
      modes,
      actions,
      bulk,
      cursorId: () => list.cursorId(),
      cursorRef: () => {
        const row = list.cursorRow();
        return row === null ? null : refOfRow(row);
      },
      moveCursor: (step) => list.moveCursor(step),
      toggleDisplay: () => applyChange(state.display === 'issues' ? { display: 'reports', page: 1, fix: null } : { display: 'issues', page: 1 }),
      exportList: () => void runExport(),
      copyLabel: () => (agentKnown ? 'copy for claude code' : 'copy fix prompt')
    })
  );

  listen(window, 'resize', () => list.refold(), signal);
  const frameWatcher = new MutationObserver(() => list.refold());
  frameWatcher.observe(ctx.frame, { attributes: true, attributeFilter: ['data-pane-open'] });
  const offStatus = ctx.status.subscribe((snapshot) => {
    if (loaded !== null && (snapshot.visit?.since ?? null) !== listSince && loaded.state.display === 'issues') {
      void quietReload({ keepId: list.cursorId(), index: cursorIndex() });
    }
    const visitKey = JSON.stringify(snapshot.visit ?? null);
    if (visitKey !== shownVisit) {
      shownVisit = visitKey;
      if (loaded !== null) paintBrief();
    }
    const current = loaded?.milestones ?? null;
    if (loaded !== null && current !== null) {
      const refreshed = milestonesWithAgent(current, snapshot.agent);
      if (refreshed.agent !== current.agent) {
        loaded.milestones = refreshed;
        if (loaded.rows.length === 0 && loaded.empty?.kind === 'no-reports') paintEmpty(loaded);
      }
    }
    const next = agentKnownOf();
    if (next === agentKnown) return;
    agentKnown = next;
    if (loaded !== null && loaded.rows.length > 0) list.repaint({ agentKnown });
  });

  paintScope();
  paintBar();
  toolbar.sync(state, counts);
  if (ctx.location.id) modes.open(ctx.location.id, 'link');
  void loadBrief();
  void visibleLoad({});

  const keyHints = (): StatusKeyHint[] | null => {
    if (!ctx.keys.singleKeysEnabled()) return null;
    if (modes.mode() === null) {
      return [
        { keys: 'j k', label: 'move' },
        { keys: '⏎', label: 'open' },
        { keys: 'c', label: 'copy' },
        { keys: '/', label: 'filter' },
        { keys: '?', label: 'all keys' }
      ];
    }
    return openIssueHints(modes.activeRef(), visibleRetry(ctx.frame) !== null);
  };

  return {
    syncItem: (id) => modes.syncItem(id),
    onEscape: () => {
      if (modes.onEscape()) return true;
      if (bulk.count() === 0) return false;
      bulk.clear();
      return true;
    },
    focusFilter: () => {
      const mode = modes.mode();
      if (mode === 'page' || mode === 'phone') return false;
      toolbar.input.focus();
      toolbar.input.select();
      return true;
    },
    keyHints,
    titleLeaf: () => modes.titleLeaf(),
    exportList: () => void runExport(),
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      live?.destroy();
      live = null;
      modes.destroy();
      unregister();
      offStatus();
      frameWatcher.disconnect();
      quietAbort?.abort();
      toolbar.dispose();
      controller.dispose();
      settle();
    }
  };
}

export const inboxScreen: ConsoleScreen = {
  needsProject: true,
  mount: (ctx) => mountInbox(ctx)
};
