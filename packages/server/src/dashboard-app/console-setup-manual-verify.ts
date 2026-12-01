import { authHeading } from './console-canvas';
import { consoleFailureText } from './console-form';
import { fetchInstallStatus } from './console-install-status';
import type { InstallStatusResponse } from './console-install-status';
import { clockTime, shortDate } from './console-issue-model';
import { el } from './dom';
import { AuthError } from './http';
import { explainRejection, saveProjectDomains } from './installation';
import { fetchProjects } from './projects-api';
import type { Project } from './projects-api';
import { createPixelTesto } from './pixel-testo';
import { focusHeading, footerLinks, recordLine, stepBody } from './console-setup-manual-model';
import { manualAnalysisNotice } from './console-setup-manual-notice';
import type { ManualRun } from './console-setup-manual-model';
import { SETUP_POLL_MS, elapsedText, startPoll, startTicker } from './console-setup-manual-poll';
import { fetchIssues } from './submissions-api';
import { button, notice, setButtonDisabled } from './ui';

const STILL_NOTHING_MS = 120_000;
const DAY_MS = 86_400_000;
const SHOWN_HOSTS = 3;
const ORIGIN_CODES: ReadonlySet<string> = new Set(['domain_mismatch', 'cors_origin']);
const STILL_NOTHING = 'Still nothing? Check that the page loads testosaurus.js (DevTools → Network), or ask your agent: “Check that the Testosaurus widget loads and send a test report.”';
const FAILURE = "Couldn't check just now. Trying again.";

type LineMode = 'listening' | 'seen' | 'received';

export function renderVerifyStep(run: ManualRun, signal: AbortSignal): void {
  const project = run.project;
  if (project === null) {
    run.go('name');
    return;
  }
  const { host } = run;
  const terminal = host.canvas.terminal;
  const openedAt = Date.now();
  const life = new AbortController();
  signal.addEventListener('abort', () => life.abort(), { once: true });

  let app: Project = project;
  let status: InstallStatusResponse | null = null;
  let allowedHost: string | null = null;
  let mode: LineMode | null = null;
  let modeKey = '';
  let slotKey = '';
  let liveId: string | null = null;
  let seenRecorded = false;
  let blockedRecorded = '';
  let otherRecorded = '';
  let rejectionAtAllow: string | null = null;
  let fetchingReport = false;
  let finished = false;
  let sprite: ReturnType<typeof createPixelTesto> | null = null;

  const heading = authHeading('send a test report');
  const body = el('p', { class: 'cxq-body' });
  const liveLine = el('p', { class: 'cxq-live-line', role: 'status' });
  const elapsedNode = el('span', { class: 'cxq-elapsed', 'aria-hidden': 'true' });
  const blockedSlot = el('div', { class: 'cxq-blocked' });
  const diagSlot = el('div', { class: 'cxq-diag' });
  const hintSlot = el('p', { class: 'cxq-hint', role: 'status' });
  const analysisSlot = el('div', { class: 'cxq-analysis' });
  const failure = el('p', { class: 'cxq-failure', role: 'status' });
  stepBody(run, heading, body, liveLine, blockedSlot, diagSlot, hintSlot, analysisSlot, failure, footerLinks(run));
  focusHeading(heading);

  life.signal.addEventListener('abort', () => {
    dropLive();
    sprite?.destroy();
    sprite = null;
  }, { once: true });

  const showLive = (): void => {
    if (finished || !terminal) return;
    liveId = terminal.append({ glyph: '…', text: 'listening for your first report', live: true, since: new Date(openedAt).toISOString() });
  };
  const dropLive = (): void => {
    if (liveId !== null) terminal?.remove(liveId);
    liveId = null;
  };
  const record = (glyph: '✓' | '✗', text: string, time: string): void => {
    if (!terminal) return;
    dropLive();
    recordLine(run, glyph, text, time);
    showLive();
  };
  showLive();

  const paintBody = (): void => {
    const shown = run.hosts.slice(0, SHOWN_HOSTS);
    const more = run.hosts.length - shown.length;
    const addresses = more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
    body.textContent = shown.length > 0
      ? `Open ${app.name} at one of its addresses (${addresses}), click the feedback button and send anything.`
      : `Open ${app.name}, click the feedback button and send anything.`;
  };

  const paintElapsed = (): void => {
    elapsedNode.textContent = ` · ${elapsedText(Date.now() - openedAt)}`;
  };

  const paintLine = (): void => {
    const seenHost = app.widget_first_seen_host ?? null;
    const next: LineMode = app.first_submission_at ? 'received' : seenHost ? 'seen' : 'listening';
    const key = `${next}|${seenHost ?? ''}`;
    if (key === modeKey) return;
    modeKey = key;
    mode = next;
    sprite?.destroy();
    sprite = null;
    liveLine.classList.remove('live');
    if (next === 'listening') {
      sprite = createPixelTesto({ size: 16 });
      sprite.start();
      const wrapper = el('span', { class: 'cxq-sprite', 'aria-hidden': 'true' });
      wrapper.append(sprite.element);
      paintElapsed();
      liveLine.replaceChildren(wrapper, el('span', { class: 'cxq-live-text', text: '… listening for your first report' }), elapsedNode);
      return;
    }
    liveLine.classList.add('live');
    liveLine.replaceChildren(el('span', { class: 'cxq-live-text', text: next === 'received' ? '✓ first report in' : `✓ widget seen on ${seenHost} · waiting for the first report` }));
  };

  const recentOrigin = (): { host: string; at: string } | null => {
    const found = status?.recentRejection ?? null;
    if (!found || app.first_submission_at || run.hosts.includes(found.host)) return null;
    return { host: found.host, at: found.at };
  };

  const otherRejection = (): { code: string; host: string | null; at: string } | null => {
    const found = status?.rejection ?? null;
    if (!found || app.first_submission_at || ORIGIN_CODES.has(found.code)) return null;
    const age = Date.now() - Date.parse(found.at);
    return Number.isNaN(age) || age >= DAY_MS ? null : { code: found.code, host: found.host, at: found.at };
  };

  const supersededAllow = (): boolean => {
    const found = status?.rejection ?? null;
    return found !== null && found.at !== rejectionAtAllow;
  };

  const mergedHosts = (blockedHost: string): string[] => {
    const current = (app.domains ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
    return Array.from(new Set([...current, ...run.hosts, blockedHost]));
  };

  const allow = async (blockedHost: string, trigger: HTMLElement, problem: HTMLElement): Promise<void> => {
    if (trigger.getAttribute('aria-disabled') === 'true') return;
    setButtonDisabled(trigger, true);
    problem.textContent = '';
    try {
      const stored = await saveProjectDomains(project.id, mergedHosts(blockedHost).join(', '));
      if (life.signal.aborted) return;
      run.hosts = stored;
      project.domains = stored.join(', ');
      allowedHost = blockedHost;
      rejectionAtAllow = status?.rejection?.at ?? null;
      record('✓', `allowed ${blockedHost}`, new Date().toISOString());
      paintBody();
      paintSlots();
      blockedSlot.querySelector<HTMLElement>('.cxq-added')?.focus();
    } catch (error) {
      if (life.signal.aborted) return;
      if (error instanceof AuthError) {
        host.ctx.onAuthError();
        return;
      }
      setButtonDisabled(trigger, false);
      problem.textContent = consoleFailureText(error);
    }
  };

  const paintSlots = (): void => {
    const blocked = recentOrigin();
    const key = blocked ? `blocked|${blocked.host}` : allowedHost && !supersededAllow() ? `added|${allowedHost}` : 'none';
    if (key !== slotKey) {
      slotKey = key;
      if (blocked) {
        const problem = el('p', { class: 'cxq-failure', role: 'alert' });
        const trigger = button({ label: `allow ${blocked.host}`, variant: 'secondary', size: 'dense' });
        trigger.addEventListener('click', () => void allow(blocked.host, trigger, problem));
        blockedSlot.replaceChildren(notice({ message: `We saw the widget on ${blocked.host}, which ${app.name} doesn't allow yet.`, action: trigger, live: true }), problem);
      } else if (allowedHost && !supersededAllow()) {
        const added = el('p', { class: 'cxq-added', role: 'status', text: 'Added. Send the report again.' });
        added.setAttribute('tabindex', '-1');
        blockedSlot.replaceChildren(added);
      } else {
        blockedSlot.replaceChildren();
      }
    }
    const events: Array<{ glyph: '✓' | '✗'; text: string; at: string }> = [];
    if (blocked && blockedRecorded !== `${blocked.host}|${blocked.at}`) {
      blockedRecorded = `${blocked.host}|${blocked.at}`;
      events.push({ glyph: '✗', text: `${blocked.host} is not allowed yet`, at: blocked.at });
    }
    const other = otherRejection();
    if (other) {
      const explanation = explainRejection(other.code, other.host);
      diagSlot.replaceChildren(
        el('p', { class: 'cxq-diag-reason', role: 'status', text: `The last attempt from ${other.host ?? 'an unknown host'} (${shortDate(other.at)}, ${clockTime(other.at)}) was rejected: ${explanation.reason}` }),
        el('p', { class: 'cxq-diag-fix', text: explanation.fix })
      );
      if (otherRecorded !== `${other.code}|${other.at}`) {
        otherRecorded = `${other.code}|${other.at}`;
        events.push({ glyph: '✗', text: `report rejected · ${explanation.reason.replace(/\.$/, '')}`, at: other.at });
      }
    } else {
      diagSlot.replaceChildren();
    }
    const report = status?.firstReport ?? null;
    const skipped = app.first_submission_at && report ? manualAnalysisNotice(report) : null;
    analysisSlot.replaceChildren(...(skipped ? [notice({ message: `${skipped.title}. ${skipped.message}`, live: true })] : []));
    if (!seenRecorded && app.widget_first_seen_host) {
      seenRecorded = true;
      events.push({ glyph: '✓', text: `widget seen on ${app.widget_first_seen_host}`, at: app.widget_first_seen_at ?? new Date().toISOString() });
    }
    const instant = (at: string): number => (Number.isNaN(Date.parse(at)) ? Date.now() : Date.parse(at));
    for (const event of events.sort((left, right) => instant(left.at) - instant(right.at))) record(event.glyph, event.text, event.at);
  };

  const paintHint = (): void => {
    const quiet = !app.first_submission_at && !app.widget_first_seen_host && recentOrigin() === null && otherRejection() === null;
    hintSlot.textContent = quiet && Date.now() - openedAt >= STILL_NOTHING_MS ? STILL_NOTHING : '';
  };

  const paintAll = (): void => {
    paintBody();
    paintLine();
    paintSlots();
    paintHint();
  };

  const complete = async (): Promise<void> => {
    if (finished || fetchingReport) return;
    fetchingReport = true;
    try {
      const listed = await fetchIssues({ project: project.id, sort: 'created', dir: 'asc', perPage: '1' }, life.signal);
      const first = listed.items[0];
      if (!first || life.signal.aborted) return;
      finished = true;
      dropLive();
      life.abort();
      host.firstReport({
        submissionId: first.id,
        issueId: first.issue_id ?? null,
        title: first.title ?? null,
        severity: first.severity ?? null,
        category: first.category ?? null
      });
    } catch (error) {
      if (error instanceof AuthError && !life.signal.aborted) {
        host.ctx.onAuthError();
        life.abort();
      }
    } finally {
      fetchingReport = false;
    }
  };

  const poll = async (): Promise<void> => {
    const [loaded, checked] = await Promise.allSettled([fetchProjects(), fetchInstallStatus(project.id)]);
    if (life.signal.aborted) return;
    for (const result of [loaded, checked]) {
      if (result.status === 'rejected' && result.reason instanceof AuthError) {
        host.ctx.onAuthError();
        life.abort();
        return;
      }
    }
    if (loaded.status === 'rejected') {
      failure.textContent = FAILURE;
      return;
    }
    failure.textContent = '';
    const latest = loaded.value.items.find((item) => item.id === project.id);
    if (latest) app = latest;
    if (checked.status === 'fulfilled') status = checked.value;
    paintAll();
    if (app.first_submission_at) await complete();
  };

  paintAll();
  startPoll(life.signal, SETUP_POLL_MS, poll);
  startTicker(life.signal, () => {
    if (mode === 'listening') paintElapsed();
    paintHint();
  });
}
