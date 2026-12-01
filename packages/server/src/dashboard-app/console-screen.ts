import type { AccountAccessResponse } from './access-api';
import type { ConsoleLocation, ConsoleTarget } from './console-routes';
import type { StatusSnapshot } from './console-status';
import type { KeyBinding } from './keyboard';
import type { StatusKeyHint } from './status-bar';

export type ConsoleScreenKey =
  | 'inbox'
  | 'insights'
  | 'overview'
  | 'settings:general'
  | 'settings:install'
  | 'settings:widget'
  | 'settings:ai'
  | 'settings:alerts'
  | 'settings:data'
  | 'settings:agent'
  | 'settings:integrations'
  | 'settings:team'
  | 'settings:billing'
  | 'settings:security'
  | 'setup';

export type ConsoleToastTone = 'done' | 'agent' | 'error';

export interface ConsoleToastAction {
  label: string;
  hint?: string;
  key?: 'u';
  run: () => void;
}

export interface ConsoleToastOptions {
  action?: ConsoleToastAction;
  persistent?: boolean;
}

export interface ConsoleToastHandle {
  dismiss(): void;
  isVisible(): boolean;
}

export type InboxParam = 'q' | 'status' | 'category' | 'severity' | 'url' | 'from' | 'to' | 'display' | 'sort' | 'order' | 'page' | 'perPage' | 'fix';

export type InboxParams = Partial<Record<InboxParam, string>>;

export const INBOX_PARAMS: ReadonlyArray<InboxParam> = ['q', 'status', 'category', 'severity', 'url', 'from', 'to', 'display', 'sort', 'order', 'page', 'perPage', 'fix'];

export interface ConsoleScreenKeys {
  register(bindings: ReadonlyArray<KeyBinding>): () => void;
  singleKeysEnabled(): boolean;
  openSheet(opener?: HTMLElement | null): void;
}

export interface ConsoleScreenStatus {
  snapshot(): StatusSnapshot;
  subscribe(listener: (snapshot: StatusSnapshot) => void): () => void;
  refresh(): Promise<void>;
}

export interface ConsoleScreenContext {
  screen: HTMLElement;
  frame: HTMLElement;
  location: ConsoleLocation;
  projectId: string | null;
  appName: string | null;
  narrow: boolean;
  signal: AbortSignal;
  isCurrent(): boolean;
  session: { id: string; email: string };
  access(): AccountAccessResponse | null;
  isMember(): boolean;
  isOperator(): boolean;
  onAuthError(): void;
  go(target: ConsoleTarget, options?: { replace?: boolean }): void;
  goHref(href: string, options?: { replace?: boolean }): void;
  href(target: ConsoleTarget): string;
  inboxHref(params: InboxParams, project?: string | null): string;
  setParams(patch: Readonly<Record<string, string | null>>, mode: 'push' | 'replace'): void;
  keys: ConsoleScreenKeys;
  status: ConsoleScreenStatus;
  toast(message: string, tone?: ConsoleToastTone, options?: ConsoleToastOptions): ConsoleToastHandle;
  setImmersive(on: boolean): void;
  chromeChanged(): void;
  openCreateApp(opener?: HTMLElement | null): void;
  appRenamed(id: string, name: string): void;
  appsChanged(): Promise<void>;
}

export interface ConsoleScreenHandle {
  syncItem?(id: string | null): void;
  onEscape?(): boolean;
  focusFilter?(): boolean;
  keyHints?(): StatusKeyHint[] | null;
  titleLeaf?(): string | null;
  exportList?(): void;
  destroy?(): void;
}

export interface ConsoleScreen {
  needsProject: boolean;
  mount(ctx: ConsoleScreenContext): ConsoleScreenHandle | void | Promise<ConsoleScreenHandle | void>;
}

export type ConsoleScreenSet = Readonly<Partial<Record<ConsoleScreenKey, ConsoleScreen | null>>>;
