import { el } from './dom';
import { ARCHIVED_ONLY, APP_NAME_MAX, CREATE_CHOICE, DEFAULT_APP_NAME, appSubLabel, limitSentence, planSentence } from './console-connect-logic';
import type { CardModel } from './console-connect-approval-model';

const PRICING_PATH = '/docs/pricing';
const LEGEND_TEXT = 'Reports and fixes from this app will appear in:';

function choice(radio: HTMLInputElement, name: string, sub: string | null): HTMLLabelElement {
  const body = el('span', { class: 'cxn-choice-body' }, [el('span', { class: 'cxn-choice-name', text: name })]);
  if (sub) body.append(el('span', { class: 'cxn-choice-sub', text: sub }));
  return el('label', { class: 'cxn-choice' }, [radio, body]);
}

function radio(value: string, checked: boolean): HTMLInputElement {
  const node = el('input', { type: 'radio', name: 'cxn-app', value });
  node.checked = checked;
  return node;
}

function legend(): HTMLLegendElement {
  return el('legend', { class: 'cxn-legend' }, [
    el('span', { class: 'cxn-legend-name', 'aria-hidden': 'true', text: 'app' }),
    el('span', { class: 'cxn-legend-text', text: LEGEND_TEXT })
  ]);
}

function singleApp(model: CardModel, box: HTMLElement): void {
  const only = model.lookup.projects[0];
  const picked = radio(only.id, true);
  box.append(choice(picked, only.name, appSubLabel(only, model.lookup)));
  const create = radio(CREATE_CHOICE, false);
  create.disabled = true;
  const blocked = el('div', { class: 'cxn-choice-off' }, [
    el('label', { class: 'cxn-choice' }, [create, el('span', { class: 'cxn-choice-body' }, [el('span', { class: 'cxn-choice-name', text: 'Create a new app' })])]),
    el('p', { class: 'cxn-plan', text: planSentence(model.lookup, model.who, only.name) }),
    el('a', { class: 'cxn-plan-link', href: PRICING_PATH, target: '_blank', rel: 'noopener', text: 'compare plans ↗' })
  ]);
  box.append(blocked);
}

function createOption(model: CardModel, onChange: () => void): HTMLLabelElement {
  const picked = radio(CREATE_CHOICE, model.choice === CREATE_CHOICE);
  const name = el('input', { type: 'text', class: 'cxn-name', id: 'cxn-new-name', value: model.name, maxLength: APP_NAME_MAX, autocomplete: 'off', placeholder: DEFAULT_APP_NAME, 'aria-label': 'New app name' });
  name.addEventListener('input', () => {
    model.name = name.value;
  });
  name.addEventListener('focus', () => {
    picked.checked = true;
    model.choice = CREATE_CHOICE;
    onChange();
  });
  picked.addEventListener('change', () => {
    if (!picked.checked) return;
    model.choice = CREATE_CHOICE;
    onChange();
  });
  const body = el('span', { class: 'cxn-choice-body' }, [el('span', { class: 'cxn-choice-line' }, [el('span', { class: 'cxn-choice-name', text: 'Create a new app named' }), name])]);
  return el('label', { class: 'cxn-choice cxn-choice-create' }, [picked, body]);
}

export function buildApps(model: CardModel, onChange: () => void): HTMLElement {
  const box = el('fieldset', { class: 'cxn-fieldset cxn-app' }, [legend()]);
  if (model.mode === 'single') {
    singleApp(model, box);
    return box;
  }
  if (model.mode === 'blocked') {
    box.append(el('p', { class: 'cxn-note', text: ARCHIVED_ONLY }));
    return box;
  }
  if (!model.lookup.canCreate) box.append(el('p', { class: 'cxn-note', text: limitSentence(model.lookup) }));
  for (const project of model.lookup.projects) {
    const picked = radio(project.id, model.choice === project.id);
    picked.addEventListener('change', () => {
      if (!picked.checked) return;
      model.choice = project.id;
      onChange();
    });
    box.append(choice(picked, project.name, appSubLabel(project, model.lookup)));
  }
  if (model.lookup.canCreate) box.append(createOption(model, onChange));
  return box;
}
