import { AuthError, fetchModels, fetchProjects, fetchUsage, updateAiSettings } from './api';
import type { AiCategory, ModelCatalogModel, ModelCatalogResponse, Project, UsageDocument } from './api';
import { buildCodingRoleFields, buildCodingWorkflowCard, defaultCodingSettings } from './coding-settings';
import { guardedForm } from './console-form';
import { card, createLeaveGuard, disclosure, scopeLabel, toggleRow } from './console-kit';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { costLine, DEFAULT_MODEL_LABEL, lockedSortingLine, memberModelText, modelLabel, modelSelect, setSelectValue, sortingLocked, uniqueRoleSlug, usageLine } from './console-settings-ai-models';
import type { RoleDraft, RoutingDraft } from './console-settings-ai-models';
import { el } from './dom';
import { createLoadController } from './skeleton';
import { button, pageHeader } from './ui';
import { autoAssignDraft, buildAiSettingsPayload, parseAiSettings, roleSlugList } from './views-ai';

const CATEGORIES: AiCategory[] = ['bug', 'confusing', 'idea', 'other'];
const FIXES_INTRO = "Only needed if you want Testosaurus to open fixes through GitHub Actions. Your own coding agent over MCP doesn't need this.";
const ANALYSIS_HINT = 'Testosaurus writes the AI summary, steps and suggested cause for each new report.';
const ANALYSIS_OFF_NOTE = 'New reports are kept as they arrive, without an AI summary.';
const CATEGORIES_INTRO = 'Give a category of reports its own deeper analysis, with its own model and instructions.';
const OWNER_MANAGED = 'AI models and fixes are managed by the workspace owner.';

interface PageDraft extends RoutingDraft {
  distillEnabled: boolean;
}

interface Loaded {
  project: Project;
  catalog: ModelCatalogResponse | null;
  usage: UsageDocument | null;
}

function paragraph(className: string, text: string, id?: string): HTMLElement {
  const node = el('p', { class: className, text });
  if (id) node.id = id;
  return node;
}

function textInput(label: string, value: string, className: string, onInput: (value: string) => void): HTMLInputElement {
  const input = el('input', { type: 'text', class: className, value, 'aria-label': label, autocomplete: 'off' });
  input.addEventListener('input', () => onInput(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });
  return input;
}

function smallButton(label: string, id?: string): HTMLButtonElement {
  return button({ label, variant: 'secondary', size: 'dense', id });
}

function modelLine(task: string, id: string, models: ModelCatalogModel[] | null): string {
  const model = memberModelText(id, models);
  return model === null ? task : `${task} · ${model}`;
}

function renderMember(loaded: Loaded): HTMLElement[] {
  const { project, catalog } = loaded;
  const parsed = parseAiSettings(project.ai_settings);
  const models = catalog?.models ?? null;
  const enabled = project.distill_enabled !== false;
  return [
    card({
      heading: 'Analysis',
      level: 2,
      children: [paragraph('cxa-ai-line', enabled ? 'AI analysis is on for this app.' : 'AI analysis is off for this app.')]
    }),
    card({
      heading: 'AI models by task',
      level: 2,
      children: [
        paragraph('cxa-ai-line', modelLine('Summarize reports', parsed.default, models)),
        paragraph('cxa-ai-line', modelLine('Read screenshots', parsed.vision, models)),
        paragraph('cxa-ai-note', OWNER_MANAGED)
      ]
    })
  ];
}

function renderOwner(ctx: ConsoleScreenContext, loaded: Loaded): HTMLElement[] {
  const { project, usage } = loaded;
  const catalog = loaded.catalog as ModelCatalogResponse;
  const models = Array.isArray(catalog.models) ? catalog.models : [];
  const parsed = parseAiSettings(project.ai_settings);
  const locked = sortingLocked(usage);
  const draft: PageDraft = {
    distillEnabled: project.distill_enabled !== false,
    defaultModel: locked ? '' : parsed.default,
    visionModel: locked ? '' : parsed.vision,
    roles: parsed.roles.filter((role) => !locked || role.kind === 'coding').map((role) => structuredClone(role)),
    categories: locked ? { bug: '', confusing: '', idea: '', other: '' } : { bug: '', confusing: '', idea: '', other: '', ...parsed.categories }
  };
  let saved = JSON.stringify(draft);
  const guard = createLeaveGuard(ctx.signal);
  const markDirty = (): void => guard.setDirty('ai', JSON.stringify(draft) !== saved);

  const distill = toggleRow({
    id: 'cxa-ai-distill',
    label: 'Analyse new reports with AI',
    hint: ANALYSIS_HINT,
    checked: draft.distillEnabled,
    onChange: (checked) => {
      draft.distillEnabled = checked;
      offNote.hidden = checked;
      markDirty();
    }
  });
  const offNote = paragraph('cxa-ai-note', ANALYSIS_OFF_NOTE, 'cxa-ai-off-note');
  offNote.hidden = draft.distillEnabled;
  const analysisCard = card({ heading: 'Analysis', level: 2, children: [distill.root, offNote] });

  const costNode = paragraph('cxa-ai-note', '', 'cxa-ai-cost');
  const syncCost = (): void => {
    const line = costLine(draft, catalog.default, models);
    costNode.textContent = line ?? '';
    costNode.hidden = line === null;
  };

  const currentModel = (): string => draft.defaultModel || catalog.default;
  const defaultCurrent = paragraph('cxa-ai-current', '', 'cxa-ai-default-current');
  const visionCurrent = paragraph('cxa-ai-current', '', 'cxa-ai-vision-current');
  const syncCurrent = (): void => {
    const label = modelLabel(currentModel(), models);
    defaultCurrent.textContent = label === null ? '' : `currently ${label}`;
    defaultCurrent.hidden = label === null || draft.defaultModel !== '';
    visionCurrent.textContent = label === null ? '' : `currently ${label}`;
    visionCurrent.hidden = label === null || draft.visionModel !== '';
  };

  const defaultSelect = modelSelect({
    id: 'cxa-ai-default',
    models,
    value: draft.defaultModel,
    firstLabel: DEFAULT_MODEL_LABEL,
    onChange: (value) => {
      draft.defaultModel = value;
      syncCurrent();
      syncCost();
      markDirty();
    }
  });
  const visionSelect = modelSelect({
    id: 'cxa-ai-vision',
    models: models.filter((model) => model.vision),
    knownModels: models,
    value: draft.visionModel,
    firstLabel: DEFAULT_MODEL_LABEL,
    onChange: (value) => {
      draft.visionModel = value;
      syncCurrent();
      syncCost();
      markDirty();
    }
  });
  const taskRow = (id: string, label: string, select: HTMLSelectElement, current: HTMLElement): HTMLElement => {
    const labelNode = el('label', { class: 'cxa-ai-label', text: label });
    labelNode.setAttribute('for', id);
    return el('div', { class: 'cxa-ai-row' }, [labelNode, el('div', { class: 'cxa-ai-control' }, [select, current])]);
  };

  const usageText = usageLine(usage);
  const usageNode = usageText === null ? null : paragraph('cxa-ai-note', '', 'cxa-ai-usage');
  if (usageNode && usageText !== null) {
    const link = el('a', { class: 'cxa-link', href: ctx.href({ page: 'settings', section: 'billing' }), text: 'billing & usage' });
    link.setAttribute('data-cx-nav', '');
    usageNode.append(document.createTextNode(`${usageText} · `), link);
  }
  const modelsCard = locked
    ? card({
      heading: 'AI sorting',
      level: 2,
      id: 'cxa-ai-models-card',
      children: [paragraph('cxa-ai-line', lockedSortingLine(modelLabel(catalog.default, models)), 'cxa-ai-locked'), ...(usageNode ? [usageNode] : [])]
    })
    : card({
      heading: 'AI models by task',
      level: 2,
      id: 'cxa-ai-models-card',
      children: [
        taskRow('cxa-ai-default', 'Summarize reports', defaultSelect, defaultCurrent),
        taskRow('cxa-ai-vision', 'Read screenshots', visionSelect, visionCurrent),
        costNode,
        ...(usageNode ? [usageNode] : [])
      ]
    });

  const categoryRoles = el('div', { class: 'cxa-ai-list', id: 'cxa-ai-category-roles' });
  const routing = el('div', { class: 'cxa-ai-routing', id: 'cxa-ai-routing' });
  const fixRoles = el('div', { class: 'cxa-ai-list', id: 'cxa-ai-fix-roles' });

  const addInputs: Partial<Record<'analysis' | 'coding', HTMLInputElement>> = {};

  const removeRole = (role: RoleDraft): void => {
    const slug = roleSlugList({ ...draft, roles: [role] })[0]?.slug ?? role.slug;
    draft.roles = draft.roles.filter((item) => item !== role);
    for (const category of CATEGORIES) if (slug && draft.categories[category] === slug) draft.categories[category] = '';
    renderLists();
    syncCost();
    markDirty();
    addInputs[role.kind === 'coding' ? 'coding' : 'analysis']?.focus();
  };

  const roleHead = (role: RoleDraft, label: string, nameLabel: string, modelLabel: string): HTMLElement => {
    const name = textInput(nameLabel, role.label, 'cxa-ai-name', (value) => {
      role.label = value;
      renderRouting();
      markDirty();
    });
    const model = modelSelect({
      ariaLabel: modelLabel,
      models,
      value: role.model,
      onChange: (value) => {
        role.model = value;
        renderRouting();
        syncCost();
        markDirty();
      }
    });
    const remove = smallButton('remove');
    remove.classList.add('cxa-ai-remove');
    remove.setAttribute('aria-label', `Remove ${label}`);
    remove.addEventListener('click', () => removeRole(role));
    return el('div', { class: 'cxa-ai-role-head' }, [name, model, remove]);
  };

  const renderRouting = (): void => {
    const analysis = roleSlugList(draft).filter((role) => role.kind !== 'coding');
    const rows = CATEGORIES.map((category) => {
      const id = `cxa-ai-route-${category}`;
      const select = el('select', { class: 'cxa-select', id });
      select.append(el('option', { value: '', text: 'none' }), ...analysis.map((role) => el('option', { value: role.slug, text: role.label })));
      setSelectValue(select, draft.categories[category] ?? '');
      select.addEventListener('change', () => {
        draft.categories[category] = select.value;
        markDirty();
      });
      const label = el('label', { class: 'cxa-ai-label cxa-ai-mono', text: category });
      label.setAttribute('for', id);
      return el('div', { class: 'cxa-ai-row' }, [label, el('div', { class: 'cxa-ai-control' }, [select])]);
    });
    routing.replaceChildren(...rows);
  };

  const renderLists = (): void => {
    const analysis = draft.roles.filter((role) => role.kind !== 'coding');
    categoryRoles.replaceChildren(...analysis.map((role, index) => {
      const instructions = el('textarea', { class: 'cxa-ai-instructions', rows: 3, value: role.instructions ?? '', 'aria-label': `Instructions for category analysis ${index + 1}` });
      instructions.addEventListener('input', () => {
        if (instructions.value === '') delete role.instructions;
        else role.instructions = instructions.value;
        markDirty();
      });
      const instructionsLabel = el('label', { class: 'cxa-ai-field' }, [el('span', { class: 'cxa-ai-field-label', text: 'instructions' }), instructions]);
      return el('div', { class: 'cxa-ai-category-role' }, [roleHead(role, `category analysis ${index + 1}`, `Name of category analysis ${index + 1}`, `Model for category analysis ${index + 1}`), instructionsLabel]);
    }));
    const fixes = draft.roles.filter((role) => role.kind === 'coding');
    fixRoles.replaceChildren(...fixes.map((role, index) => el('div', { class: 'cxa-ai-fix-role' }, [
      roleHead(role, `fix setup ${index + 1}`, `Name of fix setup ${index + 1}`, `Model for fix setup ${index + 1}`),
      buildCodingRoleFields(role, index, markDirty)
    ])));
    renderRouting();
  };

  const addRoleRow = (inputId: string, buttonId: string, buttonLabel: string, ariaLabel: string, placeholder: string, kind: 'analysis' | 'coding', extra: HTMLElement[] = []): HTMLElement => {
    const input = el('input', { type: 'text', id: inputId, class: 'cxa-ai-name', 'aria-label': ariaLabel, placeholder, autocomplete: 'off' });
    addInputs[kind] = input;
    const add = smallButton(buttonLabel, buttonId);
    const run = (): void => {
      const label = input.value.trim();
      if (!label) return;
      const slug = uniqueRoleSlug(label, draft.roles);
      draft.roles = [...draft.roles, kind === 'coding' ? { slug, label, model: '', kind: 'coding', coding: defaultCodingSettings() } : { slug, label, model: '' }];
      input.value = '';
      renderLists();
      markDirty();
    };
    add.addEventListener('click', run);
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      run();
    });
    return el('div', { class: 'cxa-ai-add' }, [input, add, ...extra]);
  };

  const autoAssign = smallButton('auto-assign', 'cxa-ai-auto-assign');
  autoAssign.addEventListener('click', () => {
    autoAssignDraft(draft, catalog.default, models);
    setSelectValue(defaultSelect, draft.defaultModel);
    setSelectValue(visionSelect, draft.visionModel);
    renderLists();
    syncCurrent();
    syncCost();
    markDirty();
  });

  const categoriesDisclosure = disclosure({
    summary: 'custom categories',
    tag: 'advanced',
    id: 'cxa-ai-categories',
    children: [
      paragraph('cxa-ai-note', CATEGORIES_INTRO),
      categoryRoles,
      addRoleRow('cxa-ai-new-category-role', 'cxa-ai-add-category-role', 'add a category role', 'Name of the category role to add', 'name of the new category role', 'analysis', [autoAssign]),
      el('h3', { class: 'cxa-ai-subheading', text: 'Send each category to' }),
      routing
    ]
  });

  fixRoles.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  });

  const workflow = buildCodingWorkflowCard({ projectId: project.id, isCurrent: ctx.isCurrent, onAuthError: ctx.onAuthError });
  const fixesDisclosure = disclosure({
    summary: 'testosaurus-run fixes',
    tag: 'advanced',
    id: 'cxa-ai-fixes',
    children: [
      el('div', { class: 'cxa-ai-fixes' }, [
        paragraph('cxa-ai-note', FIXES_INTRO, 'cxa-ai-fixes-intro'),
        fixRoles,
        addRoleRow('cxa-ai-new-fix-role', 'cxa-ai-add-fix-role', 'add a fix setup', 'Name of the fix setup to add', 'name of the new fix setup', 'coding'),
        workflow
      ])
    ]
  });

  const advanced = el('div', { class: 'cxa-ai-advanced' }, locked ? [fixesDisclosure] : [categoriesDisclosure, fixesDisclosure]);

  const submit = button({ label: 'save', variant: 'primary', id: 'cxa-ai-save', type: 'submit' });
  const form = guardedForm({
    fields: [],
    controls: [analysisCard, modelsCard, advanced],
    submit,
    onAuthError: ctx.onAuthError,
    ariaLabel: 'AI analysis',
    onSubmit: async () => {
      const payload = buildAiSettingsPayload(draft);
      const snapshot = JSON.stringify(draft);
      await updateAiSettings(project.id, payload, draft.distillEnabled);
      if (!ctx.isCurrent()) return;
      saved = snapshot;
      markDirty();
    }
  });

  renderLists();
  syncCurrent();
  syncCost();
  return [form.root];
}

export const aiScreen: ConsoleScreen | null = {
  needsProject: true,
  mount(ctx: ConsoleScreenContext): ConsoleScreenHandle {
    const root = el('div', { class: 'cx-page cxa-ai' });
    const body = el('div', { class: 'cxa-ai-body' });
    root.append(pageHeader({ title: 'ai analysis', scope: scopeLabel('app', ctx.appName) }), body);
    ctx.screen.append(root);

    const owner = !ctx.isMember();
    const controller = createLoadController<Loaded>({
      container: body,
      shape: 'settings',
      loadingLabel: 'Loading AI analysis',
      failureText: "Couldn't load AI analysis.",
      onFailure: (error) => {
        if (error instanceof AuthError) ctx.onAuthError();
      },
      load: async () => {
        const [projects, catalog, usage] = await Promise.all([
          fetchProjects(),
          fetchModels().catch((error: unknown) => {
            if (owner || error instanceof AuthError) throw error;
            return null;
          }),
          owner ? fetchUsage().catch((error: unknown) => {
            if (error instanceof AuthError) throw error;
            return null;
          }) : Promise.resolve(null)
        ]);
        const project = projects.items.find((item) => item.id === ctx.projectId);
        if (!project) throw new Error('App not found');
        return { project, catalog, usage };
      },
      render: (loaded) => {
        if (!ctx.isCurrent()) return;
        body.replaceChildren(...(owner ? renderOwner(ctx, loaded) : renderMember(loaded)));
      }
    });
    void controller.run();
    ctx.signal.addEventListener('abort', controller.dispose, { once: true });
    return { destroy: controller.dispose };
  }
};
