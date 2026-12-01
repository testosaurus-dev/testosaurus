import { card, dataTable } from './console-kit';
import { consoleFailureText, guardedForm } from './console-form';
import { confirmAction, focusHeading, mutedLine, pageLoad } from './console-agent-team-parts';
import type { ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { ApiError } from './http';
import { addOrigin, fetchOrigins, removeOrigin } from './misc-api';
import { button, field } from './ui';
import { isStepUpRequired, promptOperatorStepUp, withOperatorStepUp } from './console-operator-step-up';

const FIELD_ID = 'cxu-origin';
const ORIGIN_HELP = 'Enter an origin like https://app.example.com.';
const LOCKED = 'Platform origins need your authenticator code.';

function looksLikeOrigin(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname !== '';
  } catch {
    return false;
  }
}

function originsTable(origins: string[], onRemove: (origin: string, opener: HTMLButtonElement) => void): HTMLElement {
  return dataTable<string>({
    label: 'platform origins',
    rows: origins,
    rowKey: (origin) => origin,
    empty: 'No platform origins added.',
    columns: [
      { key: 'origin', label: 'origin', cell: (origin) => el('span', { class: 'cxu-mono', text: origin }) },
      {
        key: 'action',
        label: '',
        align: 'end',
        cell: (origin) => {
          const remove = button({ label: 'remove', variant: 'danger', size: 'dense' });
          remove.setAttribute('aria-label', `remove ${origin}`);
          remove.addEventListener('click', () => onRemove(origin, remove));
          return remove;
        }
      }
    ]
  });
}

export function operatorOriginsCard(ctx: ConsoleScreenContext): HTMLElement {
  const list = el('div', { class: 'cxu-origins-list' });
  const remove = (origin: string, opener: HTMLButtonElement): void => {
    confirmAction({
      ctx,
      opener,
      eyebrow: 'remove origin',
      title: `Remove ${origin}?`,
      body: 'It stops being allowed over CORS for the whole platform.',
      confirm: 'remove origin',
      failure: "Couldn't remove this origin. Try again.",
      run: () => withOperatorStepUp(() => removeOrigin(origin)),
      then: async () => {
        await load.reload();
        if (ctx.isCurrent()) focusHeading(list.closest('.cxk-card'));
      }
    });
  };
  const unlock = async (): Promise<void> => {
    const outcome = await promptOperatorStepUp();
    if (outcome === 'verified') await load.reload();
    else if (outcome === 'signed-out') ctx.onAuthError();
  };
  const locked = (): HTMLElement[] => {
    const enter = button({ label: 'enter code', variant: 'secondary' });
    enter.addEventListener('click', () => void unlock());
    return [mutedLine(LOCKED), enter];
  };
  const load = pageLoad<string[] | null>({
    ctx,
    container: list,
    loadingLabel: 'Loading platform origins',
    failureText: "Couldn't load platform origins.",
    rows: 2,
    load: async () => {
      try {
        return (await fetchOrigins()).items;
      } catch (error) {
        if (isStepUpRequired(error)) return null;
        throw error;
      }
    },
    render: (origins) => list.replaceChildren(...(origins === null ? locked() : [originsTable(origins, remove)]))
  });
  void load.controller.run();

  const origin = field({
    id: FIELD_ID,
    label: 'origin',
    placeholder: 'https://app.example.com',
    validate: (value) => (looksLikeOrigin(value.trim()) ? null : ORIGIN_HELP)
  });
  const add = button({ label: 'add origin', variant: 'secondary', type: 'submit' });
  const form = guardedForm({
    fields: [origin],
    submit: add,
    successText: '✓ added',
    onAuthError: () => ctx.onAuthError(),
    ariaLabel: 'add a platform origin',
    failureText: (error) => (error instanceof ApiError && error.status === 400 ? ORIGIN_HELP : consoleFailureText(error)),
    onSubmit: async (values) => {
      await withOperatorStepUp(() => addOrigin(values[FIELD_ID].trim()));
      if (!ctx.isCurrent()) return;
      origin.input.value = '';
      await load.reload();
    }
  });
  const body = el('div', { class: 'cxu-agent-operator' }, [mutedLine(`Allowed over CORS for the whole platform, in addition to ${window.location.host}.`), list, el('div', { class: 'cxu-origins-add' }, [form.root])]);
  return card({ heading: 'Platform origins (operators)', level: 2, id: 'cxu-agent-operator', children: [body] });
}
