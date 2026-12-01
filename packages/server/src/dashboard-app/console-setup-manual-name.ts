import { authHeading } from './console-canvas';
import { consoleFailureText, guardedForm } from './console-form';
import { CONNECT_DOMAIN_LIMIT, normalizeConnectDomain } from './connect-state';
import { el } from './dom';
import { ApiError } from './http';
import { LOCALHOST_NOTE, saveProjectDomains } from './installation';
import { plural } from './console-issue-model';
import { createProject } from './projects-api';
import type { Project } from './projects-api';
import { focusHeading, footerLinks, recordLine, stepBody } from './console-setup-manual-model';
import type { ManualRun } from './console-setup-manual-model';
import { button, buttonLink, field, setButtonLabel } from './ui';
import type { FieldControl } from './ui';

const ADDRESS_HINT = 'host only, like app.example.com · localhost works on any port';
const LIMIT_CODE = /app limit reached/i;

function isLimit(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && LIMIT_CODE.test(error.message);
}

function limitText(run: ManualRun): string {
  const limit = run.host.ctx.status.snapshot().apps.limit;
  return typeof limit === 'number' && limit > 0 ? `You've reached your plan's limit of ${plural(limit, 'app')}.` : "You've reached your plan's app limit.";
}

function newProject(created: { id: string; name: string }): Project {
  return { ...created, created_at: new Date().toISOString(), turnstile_source: null, notify_new: false, notify_high_severity: false, notify_failed_distill: false, domains: '' };
}

export function renderNameStep(run: ManualRun): void {
  const heading = authHeading('name your app');
  const nameField = field({
    id: 'cxq-name',
    label: 'app name',
    placeholder: 'e.g. My App',
    autocomplete: 'off',
    validate: (value) => (value.trim() === '' ? 'Give your app a name.' : null)
  });
  const fields: FieldControl[] = [nameField];
  const addresses: Array<{ control: FieldControl; note: HTMLElement }> = [];
  const localhostNote = el('p', { class: 'cxq-note', role: 'status', text: LOCALHOST_NOTE, hidden: true });
  const tools = el('div', { class: 'cxq-address-tools' });
  const limitSlot = el('div', { class: 'cxq-limit' });

  const typedHosts = (): string[] => {
    const found: string[] = [];
    for (const { control } of addresses) {
      const host = normalizeConnectDomain(control.value());
      if (host !== null && !found.includes(host)) found.push(host);
    }
    return found;
  };

  const refresh = (): void => {
    for (const { control, note } of addresses) {
      const raw = control.value().trim();
      const host = raw === '' ? null : normalizeConnectDomain(raw);
      note.textContent = host !== null && host !== raw ? `Saved as ${host} (we keep the host only).` : '';
    }
    localhostNote.hidden = !typedHosts().includes('localhost');
  };

  const addButton = button({ label: '+ add another', variant: 'link', onClick: () => addAddress(true) });

  const addAddress = (focus: boolean): void => {
    const first = addresses.length === 0;
    const control = field({
      id: `cxq-host-${addresses.length + 1}`,
      label: first ? 'where it runs' : 'another address',
      hint: first ? ADDRESS_HINT : undefined,
      placeholder: first ? 'app.example.com' : 'localhost',
      autocomplete: 'off',
      validate: (value) => (value.trim() === '' || normalizeConnectDomain(value) !== null ? null : 'Use a host like app.example.com.'),
      onInput: refresh
    });
    const note = el('p', { class: 'cxq-saved', role: 'status' });
    control.root.append(note);
    addresses.push({ control, note });
    fields.push(control);
    if (first) return;
    tools.before(control.root);
    addButton.hidden = addresses.length >= CONNECT_DOMAIN_LIMIT;
    if (focus) control.input.focus();
  };
  addAddress(false);
  tools.append(addButton, localhostNote);

  const submit = button({ label: 'Create app', hint: '⏎', variant: 'primary', type: 'submit' });
  const back = button({ label: 'back', variant: 'link', onClick: () => run.host.choosePath(null) });

  const form = guardedForm({
    fields,
    controls: [tools],
    submit,
    successText: null,
    ariaLabel: 'Name your app',
    onAuthError: () => run.host.ctx.onAuthError(),
    failureText: (error) => {
      if (run.project === null) return isLimit(error) ? limitText(run) : consoleFailureText(error);
      return `Your app is created, but its addresses weren't saved. ${consoleFailureText(error)}`;
    },
    onSubmit: async (values) => {
      limitSlot.replaceChildren();
      const hosts = typedHosts();
      try {
        if (run.project === null) {
          const created = await createProject(values['cxq-name'].trim());
          if (run.signal.aborted) return;
          run.project = newProject(created);
          nameField.input.disabled = true;
          back.remove();
          setButtonLabel(submit, 'continue');
          run.host.appCreated(run.project);
          recordLine(run, '✓', `created ${run.project.name}`);
        }
        if (hosts.length > 0 && hosts.join(', ') !== (run.project.domains ?? '')) {
          const stored = await saveProjectDomains(run.project.id, hosts.join(', '));
          if (run.signal.aborted) return;
          run.hosts = stored;
          run.project.domains = stored.join(', ');
          recordLine(run, '✓', `allowed ${stored.join(', ')}`);
        }
      } catch (error) {
        if (isLimit(error) && run.project === null) {
          limitSlot.append(buttonLink({ label: 'see plans ↗', href: run.host.ctx.href({ page: 'settings', section: 'billing' }), variant: 'link' }));
        }
        throw error;
      }
      if (run.signal.aborted) return;
      run.go('install');
    }
  });
  form.root.append(limitSlot);

  stepBody(run, heading, form.root, footerLinks(run, [back]));
  focusHeading(heading);
}
