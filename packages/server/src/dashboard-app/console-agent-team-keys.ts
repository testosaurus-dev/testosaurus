import { el } from './dom';
import { dataTable } from './console-kit';
import { agentLabel } from './console-agent-label';
import { shortDate } from './console-issue-model';
import { agentConnectionState, button } from './ui';
import type { ManagementKey, ManagementKeyScope } from './keys-api';

export interface KeyKind {
  scope: ManagementKeyScope;
  label: string;
  hint: string;
}

export const KEY_KINDS: ReadonlyArray<KeyKind> = [
  { scope: 'triage', label: 'triage key', hint: "Reads issues and records fixes. It can't change settings, delete data or start paid runs." },
  { scope: 'readonly', label: 'read-only key', hint: 'Reads reports and issues. Every change is refused.' },
  { scope: 'full', label: 'full-access key', hint: 'Can change settings and data like you can.' }
];

export function keyKindOf(key: Pick<ManagementKey, 'scope' | 'readonly'>): KeyKind {
  const scope: ManagementKeyScope = key.scope ?? (key.readonly ? 'readonly' : 'full');
  return KEY_KINDS.find((kind) => kind.scope === scope) ?? KEY_KINDS[2];
}

export function lastActiveCell(key: Pick<ManagementKey, 'name' | 'lastUsedAt'>, nowMs: number): HTMLElement {
  const state = agentConnectionState({
    hasKey: true,
    agent: key.name,
    lastUsedMs: key.lastUsedAt ? Date.parse(key.lastUsedAt) : null,
    nowMs
  });
  const kind = state.kind === 'active' ? 'active' : state.kind === 'idle' ? 'idle' : 'ready';
  const label = state.kind === 'active' ? `active ${state.ago} ago` : state.kind === 'idle' ? `last active ${state.ago} ago` : 'not used yet';
  return el('span', { class: `agent-connection agent-connection-${kind}` }, [
    el('span', { class: 'agent-dot', 'aria-hidden': 'true', text: kind === 'active' ? '●' : '○' }),
    el('span', { text: ` ${label}` })
  ]);
}

const CONNECTED_SEPARATOR = ' · ';

function splitConnectedName(key: Pick<ManagementKey, 'name' | 'client'>, appNames: ReadonlyArray<string>): { head: string; app: string | null } {
  if (!key.client) return { head: key.name, app: null };
  const known = appNames
    .filter((app) => app !== '' && key.name.length > app.length + CONNECTED_SEPARATOR.length && key.name.endsWith(`${CONNECTED_SEPARATOR}${app}`))
    .sort((a, b) => b.length - a.length)[0];
  if (known === undefined) return { head: key.name, app: null };
  return { head: key.name.slice(0, key.name.length - known.length - CONNECTED_SEPARATOR.length), app: known };
}

function nameCell(key: ManagementKey, appNames: ReadonlyArray<string>): HTMLElement {
  const slug = key.client ? agentLabel(key.client, null) : null;
  const { head, app } = splitConnectedName(key, appNames);
  const children: HTMLElement[] = [el('span', { class: 'cxu-key-name', text: head || 'untitled key' })];
  if (slug) children.push(el('span', { class: 'cxu-key-client', text: slug }));
  if (app) children.push(el('span', { class: 'cxu-key-origin', text: `connected from ${app}` }));
  return el('span', { class: 'cxu-key-cell' }, children);
}

export interface KeysTableOptions {
  keys: ManagementKey[];
  appNames: ReadonlyArray<string>;
  nowMs: number;
  onRevoke: (key: ManagementKey, opener: HTMLButtonElement) => void;
}

export function keysTable(options: KeysTableOptions): HTMLElement {
  return dataTable<ManagementKey>({
    label: 'access keys',
    rows: options.keys.filter((key) => key.revokedAt === null),
    rowKey: (key) => key.id,
    empty: 'No access keys yet. Connect an agent above and its key appears here.',
    columns: [
      { key: 'name', label: 'name', cell: (key) => nameCell(key, options.appNames) },
      { key: 'kind', label: 'kind', cell: (key) => keyKindOf(key).label },
      { key: 'app', label: 'app', cell: () => 'all apps' },
      { key: 'last', label: 'last active', cell: (key) => lastActiveCell(key, options.nowMs) },
      { key: 'created', label: 'created', cell: (key) => shortDate(key.createdAt) },
      {
        key: 'action',
        label: '',
        align: 'end',
        cell: (key) => {
          const revoke = button({ label: 'revoke', variant: 'danger', size: 'dense' });
          revoke.setAttribute('aria-label', `revoke ${key.name || 'untitled key'}`);
          revoke.addEventListener('click', () => options.onRevoke(key, revoke));
          return revoke;
        }
      }
    ]
  });
}
