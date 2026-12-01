import { ApiError, AuthError, apiFetch, fetchCodingWorkflow, installCodingWorkflow } from './api';
import type { AiCategory, AiRoleSetting, CodingRoleSetting, CodingWorkflowState } from './api';
import { el } from './dom';
import type { El } from './dom';

export interface CodingWorkflowContext {
  projectId: string;
  isCurrent: () => boolean;
  onAuthError: () => void;
}

type WorkflowCardState = Omit<CodingWorkflowState, 'status'> & { status: CodingWorkflowState['status'] | 'outdated' };

type WorkflowAction = 'preview' | 'install' | 'update';

const CODING_CATEGORIES: AiCategory[] = ['bug', 'confusing', 'idea', 'other'];

const WORKFLOW_SCOPE_CODE = 'github_workflow_scope';
const CODING_RECONNECT_URL = '/api/integrations/github/connect?coding=1';

function updateCodingWorkflow(projectId: string): Promise<WorkflowCardState> {
  return apiFetch(`/api/projects/${encodeURIComponent(projectId)}/coding-workflow`, undefined, { method: 'POST', body: '{}' });
}

export function defaultCodingSettings(): CodingRoleSetting {
  return { baseBranch: '', allowedPaths: [], testCommands: [], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000, autoCategories: [] };
}

function codingField(label: string, value: string, ariaLabel: string, onInput: (value: string) => void, multiline = false, type = 'text'): El {
  const input = multiline ? el('textarea', { 'aria-label': ariaLabel, rows: 3 }) : el('input', { type, 'aria-label': ariaLabel });
  input.value = value;
  if (type === 'number') {
    input.setAttribute('min', '0.000001');
    input.setAttribute('step', '0.000001');
  }
  input.addEventListener('input', () => onInput(input.value));
  return el('label', { class: 'coding-field' }, [el('span', { text: label }), input]);
}

export function buildCodingRoleFields(role: Pick<AiRoleSetting, 'kind' | 'instructions' | 'coding'>, index: number, onChange: () => void): El {
  if (role.kind !== 'coding') return el('div');
  const name = `Role ${index + 1}`;
  const instructions = codingField('Instructions', role.instructions ?? '', `${name} instructions`, (value) => {
    role.instructions = value;
    onChange();
  }, true);
  instructions.classList.add('coding-wide');
  const fields = el('div', { class: 'coding-fields' }, [instructions]);
  const coding = role.coding ??= defaultCodingSettings();
  const lines = (value: string): string[] => value.split('\n').map((line) => line.trim()).filter(Boolean);
  fields.append(
    codingField('Base branch', coding.baseBranch, `${name} base branch`, (value) => {
      coding.baseBranch = value;
      onChange();
    }),
    codingField('Allowed paths — directory or file prefixes, one per line', coding.allowedPaths.join('\n'), `${name} allowed paths`, (value) => {
      coding.allowedPaths = lines(value);
      onChange();
    }, true),
    codingField('Test commands — one per line', coding.testCommands.join('\n'), `${name} test commands`, (value) => {
      coding.testCommands = lines(value);
      onChange();
    }, true),
    codingField('Dependency setup command — optional', coding.setupCommand ?? '', `${name} setup command`, (value) => {
      coding.setupCommand = value;
      onChange();
    }),
    codingField('AI budget per run (€)', String(coding.maxRunMicros / 1_000_000), `${name} run budget EUR`, (value) => {
      coding.maxRunMicros = Math.round(Number(value) * 1_000_000);
      onChange();
    }, false, 'number'),
    codingField('AI budget per month (€)', String(coding.maxMonthlyMicros / 1_000_000), `${name} monthly budget EUR`, (value) => {
      coding.maxMonthlyMicros = Math.round(Number(value) * 1_000_000);
      onChange();
    }, false, 'number')
  );
  const auto = el('fieldset', { class: 'coding-auto coding-wide' }, [
    el('legend', { text: 'Automatically start for new reports — optional' }),
    el('p', { class: 'coding-auto-warning', text: 'Automatic runs start from anonymous reports and open a draft PR without your review.' })
  ]);
  for (const category of CODING_CATEGORIES) {
    const box = el('input', { type: 'checkbox', 'aria-label': `Automatically run role ${index + 1} for ${category}` });
    box.checked = coding.autoCategories?.includes(category) ?? false;
    box.addEventListener('change', () => {
      const selected = new Set(coding.autoCategories ?? []);
      if (box.checked) selected.add(category);
      else selected.delete(category);
      coding.autoCategories = CODING_CATEGORIES.filter((item) => selected.has(item));
      onChange();
    });
    auto.append(el('label', {}, [box, el('span', { text: category })]));
  }
  fields.append(auto, el('p', { class: 'coding-note coding-wide', text: 'Coding roles propose draft pull requests and never merge them. Report text comes from anonymous visitors and can steer the agent, so every draft PR contains unreviewed AI code. Agent commits skip CI, but services that ignore [skip ci] (for example Vercel previews) may still build the branch with your secrets. Tests run in Node.js 22 containers without network access; the optional setup command runs with network access, so keep it to lockfile installs such as npm ci. While it is set the agent cannot edit package manifests, lockfiles or install configuration, but install hooks can still run other files, so keep any script that setup runs outside the allowed paths. A revision runs the setup command on the draft PR, which already contains earlier AI edits, so review the draft PR before requesting one. Each run reserves funds from your prepaid balance within these budgets; coding usage is separate from included AI credit and does not require an overage toggle. GitHub Actions usage is billed by GitHub.' }));
  return fields;
}

export function buildCodingWorkflowCard(ctx: CodingWorkflowContext): El {
  const preview = el('button', { type: 'button', class: 'btn-small', id: 'coding-workflow-preview', text: 'Preview GitHub workflow' });
  const install = el('button', { type: 'button', class: 'btn-small accent', id: 'coding-workflow-install', text: 'Install workflow on GitHub' });
  const update = el('button', { type: 'button', class: 'btn-small accent', id: 'coding-workflow-update', text: 'Update workflow' });
  install.hidden = true;
  update.hidden = true;
  const status = el('p', { id: 'coding-workflow-status', 'aria-live': 'polite' });
  const source = el('pre', { id: 'coding-workflow-source', tabindex: '0', 'aria-label': 'Proposed GitHub workflow' });
  source.hidden = true;
  const link = el('a', { text: 'View workflow in GitHub', target: '_blank', rel: 'noopener noreferrer' });
  link.hidden = true;
  let current: WorkflowCardState | undefined;
  const show = (state: WorkflowCardState): void => {
    current = state;
    source.textContent = state.workflow;
    source.hidden = false;
    link.href = state.htmlUrl;
    link.hidden = state.status === 'missing';
    install.hidden = state.status !== 'missing';
    update.hidden = state.status !== 'outdated';
    status.textContent = state.status === 'installed'
      ? `Workflow installed in ${state.repository} on ${state.defaultBranch}. Each coding role's base branch must also contain this workflow.`
      : state.status === 'different'
        ? 'The existing workflow differs. Review it in GitHub; it will not be overwritten.'
        : state.status === 'outdated'
          ? `${state.repository} has an older Testosaurus workflow on ${state.defaultBranch}. It still works. Update replaces it with the version below, which runs a pinned, checksum-verified runner.`
          : `Review the workflow below. Install adds it to ${state.repository} on ${state.defaultBranch}.`;
  };
  const request = (action: WorkflowAction): Promise<WorkflowCardState> => action === 'install' ? installCodingWorkflow(ctx.projectId) : action === 'update' ? updateCodingWorkflow(ctx.projectId) : fetchCodingWorkflow(ctx.projectId);
  const load = async (action: WorkflowAction): Promise<void> => {
    if (action === 'install' && current?.status !== 'missing') return;
    if (action === 'update' && current?.status !== 'outdated') return;
    preview.disabled = true;
    install.disabled = true;
    update.disabled = true;
    status.textContent = action === 'install' ? 'Installing workflow…' : action === 'update' ? 'Updating workflow…' : 'Loading workflow preview…';
    try {
      const state = await request(action);
      if (ctx.isCurrent()) show(state);
    } catch (err) {
      if (!ctx.isCurrent()) return;
      if (err instanceof AuthError) ctx.onAuthError();
      else if (err instanceof ApiError && err.code === WORKFLOW_SCOPE_CODE) status.replaceChildren(el('a', { href: CODING_RECONNECT_URL, text: 'Reconnect GitHub to allow workflow install' }));
      else status.textContent = err instanceof Error ? err.message : 'Could not configure the coding workflow.';
    } finally {
      preview.disabled = false;
      install.disabled = false;
      update.disabled = false;
    }
  };
  preview.addEventListener('click', () => {
    void load('preview');
  });
  install.addEventListener('click', () => {
    void load('install');
  });
  update.addEventListener('click', () => {
    void load('update');
  });
  return el('section', { class: 'coding-workflow' }, [
    el('h4', { text: 'Coding with GitHub Actions' }),
    el('p', { text: 'Connect this app to a GitHub repository, then review and install its coding workflow. Installation creates a commit on the default branch. GitHub Actions minutes and runner usage are charged by GitHub separately from AI usage.' }),
    el('div', { class: 'coding-workflow-actions' }, [preview, install, update, link]),
    status,
    source
  ]);
}
