import { el } from './dom';
import { NO_CHOICE, addHost, hostSubLabel } from './console-connect-logic';
import { chosenProject } from './console-connect-approval-model';
import type { CardModel } from './console-connect-approval-model';
import { button, field } from './ui';

const HINT = 'Reports are accepted only from these hosts. localhost covers every port.';

export interface HostsView {
  node: HTMLElement;
  refresh(): void;
}

export function buildHosts(model: CardModel, onChange: () => void): HostsView {
  const list = el('ul', { class: 'cxn-host-list' });
  const subs = new Map<string, HTMLElement>();

  const existing = (): readonly string[] | null => (model.choice === NO_CHOICE ? null : chosenProject(model)?.domains ?? []);

  const refresh = (): void => {
    const known = existing();
    for (const entry of model.hosts) {
      const sub = subs.get(entry.host);
      if (sub) sub.textContent = hostSubLabel(entry, known, model.who);
    }
  };

  const draw = (): void => {
    subs.clear();
    list.replaceChildren(...model.hosts.map((entry) => {
      const box = el('input', { type: 'checkbox', name: 'cxn-host', value: entry.host });
      box.checked = entry.checked;
      box.addEventListener('change', () => {
        model.hosts = model.hosts.map((item) => (item.host === entry.host ? { ...item, checked: box.checked } : item));
        onChange();
      });
      const sub = el('span', { class: 'cxn-host-sub' });
      subs.set(entry.host, sub);
      return el('li', { class: 'cxn-host' }, [
        el('label', { class: 'cxn-host-label' }, [box, el('span', { class: 'cxn-host-body' }, [el('span', { class: 'cxn-host-name', text: entry.host }), sub])])
      ]);
    }));
    refresh();
  };

  const add = field({ id: 'cxn-add', label: 'add another address', name: 'address', placeholder: 'app.example.com', autocomplete: 'off' });
  const addNow = (): void => {
    const result = addHost(model.hosts, add.value());
    if (!result.ok) {
      add.setError(result.error);
      return;
    }
    add.setError(null);
    add.input.value = '';
    model.hosts = result.entries;
    draw();
    onChange();
    add.input.focus();
  };
  const addButton = button({ label: 'add', variant: 'secondary', id: 'cxn-add-button', onClick: addNow });
  add.input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    addNow();
  });

  draw();
  const node = el('fieldset', { class: 'cxn-fieldset cxn-hosts' }, [
    el('legend', { class: 'cxn-legend' }, [el('span', { class: 'cxn-legend-name', text: 'allowed addresses' })]),
    list,
    el('div', { class: 'cxn-host-add' }, [add.root, addButton]),
    el('p', { class: 'cxn-hint', text: HINT })
  ]);
  return { node, refresh };
}
