import { bytesText } from './console-billing-parts';
import { appScreen, modalFailure, pageDescription, reportFailure, routeAuth } from './console-app-settings-shared';
import { plural, shortDate } from './console-issue-model';
import { card, disclosure, downloadBlob, statusLine } from './console-kit';
import type { StatusLine } from './console-kit';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { appSlug } from './console-topbar';
import { el } from './dom';
import { apiFetch } from './http';
import { openModal } from './modal';
import { exportProjectData } from './projects-api';
import type { Project } from './projects-api';
import { deleteStorageObject, fetchStorage, fetchStorageTop } from './storage-api';
import type { StorageObjectRow } from './storage-api';
import { button, meter, setButtonLabel, setButtonLoading, tag } from './ui';

const HOUR_MS = 3600_000;
const DEFAULT_ORPHAN_HOURS = 48;

function kindWord(kind: string): string {
  if (kind === 'replays') return 'replay';
  if (kind === 'shots') return 'screenshot';
  return kind;
}

function fileRow(file: StorageObjectRow, orphanHours: number, reportHref: string | null, onDelete: (file: StorageObjectRow) => void): HTMLElement {
  const kind = kindWord(file.kind);
  const orphaned = !file.submission_id;
  const inFlight = orphaned && Date.parse(file.created_at) > Date.now() - orphanHours * HOUR_MS;
  const title = file.submission_id ? file.title || 'Untitled report' : `Unattached ${kind}`;
  const facts = [kind, bytesText(file.size), ...(Number.isNaN(Date.parse(file.created_at)) ? [] : [shortDate(file.created_at)])].join(' · ');
  const heading = el('p', { class: 'cxa-data-file-title' });
  heading.append(reportHref
    ? el('a', { class: 'cxa-data-file-name', href: reportHref, 'data-cx-nav': '', text: title })
    : el('span', { class: 'cxa-data-file-name', text: title }));
  if (orphaned) heading.append(' ', tag('orphaned', ''));
  const lines = el('div', { class: 'cxa-data-file-text' }, [heading, el('p', { class: 'cxa-data-file-meta', text: facts })]);
  const row = el('li', { class: 'cxa-data-file' }, [lines]);
  if (!inFlight) row.append(button({ label: 'delete', variant: 'danger', size: 'dense', onClick: () => onDelete(file) }));
  return row;
}

function storageCard(ctx: ConsoleScreenContext, app: Project): HTMLElement {
  const body = el('div', { class: 'cxa-data-storage-body' });
  const problem = el('div', { class: 'cxa-data-problem', hidden: true });
  const usage = el('p', { class: 'cxa-data-usage', hidden: true });
  const meterHost = el('div', { class: 'cxa-data-meter', hidden: true });
  const note = el('p', { class: 'cxa-note' });
  const files = el('ul', { class: 'cxa-data-files' });
  let listLoaded = false;
  let orphanHours = DEFAULT_ORPHAN_HOURS;
  const cleanupStatus: StatusLine = statusLine();
  cleanupStatus.element.classList.add('cxa-data-cleanup-status');

  const details = disclosure({
    summary: 'see largest files',
    children: [note, files],
    onToggle: (isOpen) => {
      if (isOpen && !listLoaded) void loadList();
    }
  });
  details.hidden = true;

  const loadUsage = async (): Promise<void> => {
    try {
      const storage = await fetchStorage(app.id);
      if (!ctx.isCurrent()) return;
      problem.hidden = true;
      const quota = storage.quotaBytes;
      const used = bytesText(storage.usedBytes);
      const line = quota > 0 ? `${used} of ${bytesText(quota)}` : used;
      usage.textContent = `${line} · ${plural(storage.objectCount, 'file')}`;
      meterHost.replaceChildren();
      if (quota > 0) {
        const bar = meter({ label: 'storage', value: storage.usedBytes, max: quota, valueText: line, compact: true });
        if (storage.usedBytes > 0) bar.setAttribute('data-nonzero', 'true');
        meterHost.append(bar);
      }
      for (const part of [usage, meterHost, details]) part.hidden = false;
    } catch (error) {
      if (!ctx.isCurrent()) return;
      for (const part of [usage, meterHost, details]) part.hidden = true;
      problem.hidden = false;
      problem.replaceChildren(el('p', { class: 'cxa-note', text: "Couldn't load storage." }), button({ label: 'retry', variant: 'secondary', size: 'dense', onClick: () => void loadUsage() }));
      routeAuth(ctx, error);
    }
  };

  const loadList = async (): Promise<void> => {
    note.textContent = 'Loading the largest files…';
    try {
      const top = await fetchStorageTop(app.id);
      if (!ctx.isCurrent()) return;
      orphanHours = top.orphanUploadHours || DEFAULT_ORPHAN_HOURS;
      listLoaded = true;
      note.textContent = top.items.length === 0 ? 'No files stored for this app.' : '';
      files.replaceChildren(...top.items.map((file) => fileRow(file, orphanHours, file.submission_id ? ctx.href({ page: 'inbox', id: file.submission_id }) : null, confirmDelete)));
    } catch (error) {
      if (!ctx.isCurrent()) return;
      note.textContent = "Couldn't load the largest files.";
      routeAuth(ctx, error);
    }
  };

  function confirmDelete(file: StorageObjectRow): void {
    const what = kindWord(file.kind);
    const sentence = file.submission_id
      ? `The report "${file.title || 'Untitled report'}" keeps its text but loses its ${what}. This can't be undone.`
      : `This ${what} is not attached to a report. This can't be undone.`;
    openModal({
      eyebrow: 'delete file',
      title: `Delete this ${what}?`,
      body: [el('p', { text: sentence })],
      tone: 'danger',
      labels: { close: 'Close', cancel: 'cancel', confirm: 'delete file', actionFailed: 'Could not delete the file.' },
      onConfirm: async () => {
        try {
          await deleteStorageObject(file.ref);
        } catch (error) {
          const failure = modalFailure(ctx, error);
          if (failure) throw failure;
          return;
        }
        if (!ctx.isCurrent()) return;
        await Promise.all([loadUsage(), loadList()]);
      }
    });
  }

  const cleanup = button({ label: 'clean up orphaned files in all apps', variant: 'secondary', onClick: () => confirmCleanup(cleanup) });

  function confirmCleanup(trigger: HTMLElement): void {
    openModal({
      eyebrow: 'clean up',
      title: 'Clean up orphaned files in every app?',
      body: [el('p', { text: "This covers every app in this workspace, not only this one. Files that have not been attached to a report for a while are deleted, and so are files whose report was deleted. Files from reports still being sent are kept. This can't be undone." })],
      tone: 'danger',
      opener: trigger,
      labels: { close: 'Close', cancel: 'cancel', confirm: 'clean up', actionFailed: 'Could not clean up orphaned files.' },
      onConfirm: async () => {
        try {
          const { removed } = await apiFetch<{ removed: number }>('/api/storage/cleanup', undefined, { method: 'POST' });
          if (!ctx.isCurrent()) return;
          cleanupStatus.info(`✓ removed ${plural(removed, 'orphaned file')}`);
        } catch (error) {
          const failure = modalFailure(ctx, error);
          if (failure) throw failure;
          return;
        }
        await Promise.all([loadUsage(), listLoaded ? loadList() : Promise.resolve()]);
      }
    });
  }

  body.append(problem, usage, meterHost, details);
  void loadUsage();
  return card({
    heading: 'Storage',
    level: 2,
    description: 'Screenshots and replays recorded with your reports.',
    children: [body],
    footer: [cleanup, cleanupStatus.element]
  });
}

function filenameFor(app: Project): string {
  const slug = appSlug(app.name).replace(/[\\/:*?"<>|]+/g, '-') || app.id;
  return `testosaurus-${slug}-export.json`;
}

function exportCard(ctx: ConsoleScreenContext, app: Project): HTMLElement {
  const status = statusLine();
  status.element.classList.add('cxa-data-export-status');
  const trigger = button({ label: 'export data', hint: 'E', variant: 'secondary' });
  let running = false;
  trigger.addEventListener('click', () => {
    if (running) return;
    running = true;
    status.clear();
    setButtonLabel(trigger, 'exporting');
    setButtonLoading(trigger, true);
    void exportProjectData(app.id).then(
      (blob) => {
        if (!ctx.isCurrent()) return;
        const name = filenameFor(app);
        downloadBlob(blob, name);
        status.info(`✓ downloaded ${name}`);
      },
      (error: unknown) => reportFailure(ctx, error, status)
    ).finally(() => {
      running = false;
      setButtonLoading(trigger, false);
      setButtonLabel(trigger, 'export data');
    });
  });
  return card({
    heading: 'Export',
    level: 2,
    description: 'Export everything in this app as JSON: reports, issues, AI summaries and recorded fixes.',
    footer: [trigger, status.element]
  });
}

export const dataScreen: ConsoleScreen | null = appScreen({
  className: 'cxa-data',
  title: 'data',
  loadingLabel: 'Loading data settings',
  failureText: "Couldn't load this app's data settings.",
  render: ({ ctx, app, body, member }) => {
    body.append(pageDescription('What this app stores, and how to take it with you.'));
    if (!member) body.append(storageCard(ctx, app));
    body.append(exportCard(ctx, app));
  }
});
