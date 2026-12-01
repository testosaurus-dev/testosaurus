import { appScreen, pageDescription, fieldsKey, modalFailure, reportFailure, trackDirty } from './console-app-settings-shared';
import { guardedForm } from './console-form';
import { card, scopeLabel } from './console-kit';
import { plural } from './console-issue-model';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { appSlug } from './console-topbar';
import { el } from './dom';
import { openModal } from './modal';
import { archiveProject, deleteProject, renameProject } from './projects-api';
import { purgeProjectSubmissions } from './storage-api';
import type { Project } from './projects-api';
import { button, field, tag } from './ui';
import type { LeaveGuard } from './console-kit';

const EMPTY_NAME = 'Give your app a name.';

function nameCard(ctx: ConsoleScreenContext, app: Project, guard: LeaveGuard): HTMLElement {
  const nameField = field({
    id: 'cxa-app-name',
    label: 'app name',
    value: app.name,
    autocomplete: 'off',
    validate: (value) => (value.trim() === '' ? EMPTY_NAME : null)
  });
  const submit = button({ label: 'save', variant: 'secondary', type: 'submit' });
  const form = guardedForm({
    fields: [nameField],
    submit,
    ariaLabel: 'App name',
    onAuthError: ctx.onAuthError,
    onSubmit: async (values) => {
      const name = values['cxa-app-name'].trim();
      await renameProject(app.id, name);
      if (!ctx.isCurrent()) return;
      app.name = name;
      nameField.input.value = name;
      tracker.saved();
      ctx.appRenamed(app.id, name);
      const scope = ctx.screen.querySelector('.ui-page-scope');
      if (scope) scope.textContent = scopeLabel('app', name);
    }
  });
  const section = card({ heading: 'App name', level: 2, children: [form.root] });
  const tracker = trackDirty(guard, section, 'name', () => fieldsKey([nameField.input]));
  return section;
}

interface LifecycleRow {
  label: string;
  recommended?: boolean;
  note: string;
  action: HTMLButtonElement;
}

function lifecycleRow(row: LifecycleRow): HTMLElement {
  const label = el('p', { class: 'cxa-general-row-label' }, [el('span', { text: row.label })]);
  if (row.recommended) label.append(' ', tag('recommended', ''));
  const text = el('div', { class: 'cxa-general-row-text' }, [label, el('p', { class: 'cxa-general-row-note', text: row.note })]);
  return el('div', { class: 'cxa-general-row' }, [text, row.action]);
}

function dangerCard(ctx: ConsoleScreenContext, app: Project): HTMLElement {
  const section = card({ heading: 'Archive or delete', level: 2, tone: 'danger' });
  const body = el('div', { class: 'cxk-card-body cxa-general-rows' });
  section.append(body);

  const archive = (archived: boolean): void => {
    const trigger = body.querySelector<HTMLButtonElement>('[data-action="archive"]');
    if (trigger?.getAttribute('aria-busy') === 'true') return;
    trigger?.setAttribute('aria-busy', 'true');
    void archiveProject(app.id, archived).then(
      () => {
        if (!ctx.isCurrent()) return;
        app.archived = archived;
        ctx.toast(archived ? `archived ${app.name}` : `restored ${app.name}`, 'done');
        void ctx.appsChanged();
        paint();
      },
      (error: unknown) => {
        if (!ctx.isCurrent()) return;
        trigger?.removeAttribute('aria-busy');
        reportFailure(ctx, error);
      }
    );
  };

  const confirmPurge = (trigger: HTMLElement): void => {
    const count = app.submission_count;
    const known = typeof count === 'number';
    openModal({
      eyebrow: 'delete reports',
      title: `Delete every report in ${app.name}?`,
      body: [el('p', { text: `${known ? `${plural(count, 'report')}` : 'Every report'} and their issues, screenshots and replays are removed. This can't be undone.` })],
      tone: 'danger',
      typeToConfirm: { name: 'delete reports', label: 'type delete reports to confirm' },
      opener: trigger,
      labels: { close: 'Close', cancel: 'cancel', confirm: known ? `delete ${plural(count, 'report')}` : 'delete reports', actionFailed: 'Could not delete the reports.' },
      onConfirm: async () => {
        try {
          const { deleted } = await purgeProjectSubmissions(app.id);
          app.submission_count = 0;
          if (ctx.isCurrent()) {
            ctx.toast(`deleted ${plural(deleted, 'report')}`, 'done');
            void ctx.status.refresh();
          }
        } catch (error) {
          const failure = modalFailure(ctx, error);
          if (failure) throw failure;
        }
      }
    });
  };

  const confirmDelete = (trigger: HTMLElement): void => {
    const slug = appSlug(app.name);
    openModal({
      eyebrow: 'delete app',
      title: `Delete ${app.name}?`,
      body: [el('p', { text: `${app.name}, its reports, tokens and settings are removed. This can't be undone.` })],
      tone: 'danger',
      typeToConfirm: { name: slug, label: `type ${slug} to confirm` },
      opener: trigger,
      labels: { close: 'Close', cancel: 'cancel', confirm: `delete ${slug}`, actionFailed: 'Could not delete the app.' },
      onConfirm: async () => {
        try {
          await deleteProject(app.id);
          if (ctx.isCurrent()) void ctx.appsChanged();
        } catch (error) {
          const failure = modalFailure(ctx, error);
          if (failure) throw failure;
        }
      }
    });
  };

  function paint(): void {
    const archived = app.archived === true;
    const toggle = button({ label: archived ? 'restore' : 'archive', variant: 'secondary', onClick: () => archive(!archived) });
    toggle.dataset.action = 'archive';
    const purge = button({ label: 'delete reports', variant: 'danger' });
    purge.addEventListener('click', () => confirmPurge(purge));
    const remove = button({ label: 'delete app', variant: 'danger' });
    remove.addEventListener('click', () => confirmDelete(remove));
    body.replaceChildren(
      lifecycleRow(archived
        ? { label: 'Restore app', note: 'Accepts reports again and shows the app in the switcher.', action: toggle }
        : { label: 'Archive app', recommended: true, note: 'Stops new reports and hides the app from the switcher. You can restore it.', action: toggle }),
      lifecycleRow({ label: 'Delete all reports', note: 'Removes every report and issue in this app. The app, its tokens and settings stay.', action: purge }),
      lifecycleRow({ label: 'Delete app', note: "Removes the app, its reports, tokens and settings. This can't be undone.", action: remove })
    );
  }

  paint();
  return section;
}

export const generalScreen: ConsoleScreen | null = appScreen({
  className: 'cxa-general',
  title: 'general',
  loadingLabel: 'Loading general settings',
  failureText: "Couldn't load this app's settings.",
  render: ({ ctx, app, body, guard, member }) => {
    body.append(pageDescription('The name shown in the app switcher and the top bar.'), nameCard(ctx, app, guard));
    if (!member) body.append(dangerCard(ctx, app));
  }
});
