import type { Bulk } from './console-inbox-bulk';
import type { InboxModes } from './console-inbox-modes';
import type { IssueActions, IssueRef } from './console-issue-detail';
import type { KeyBinding } from './keyboard';
import type { StatusKeyHint } from './status-bar';

export interface KeyDeps {
  frame: HTMLElement;
  modes: InboxModes;
  actions: IssueActions;
  bulk: Bulk;
  cursorId(): string | null;
  cursorRef(): IssueRef | null;
  moveCursor(step: 1 | -1): boolean;
  toggleDisplay(): void;
  exportList(): void;
  copyLabel(): string;
}

export function visibleRetry(frame: HTMLElement): HTMLButtonElement | null {
  for (const node of Array.from(frame.querySelectorAll<HTMLButtonElement>('.load-error-retry'))) {
    if (node.closest('[hidden]') || node.disabled || node.getAttribute('aria-disabled') === 'true') continue;
    return node;
  }
  return null;
}

export function openIssueHints(ref: IssueRef | null, retryShown: boolean): StatusKeyHint[] {
  const hints: StatusKeyHint[] = [{ keys: 'j k', label: 'next issue' }];
  if (ref !== null && ref.prUrl) hints.push({ keys: 'p', label: 'pull request' });
  if (ref !== null && ref.fixState === 'proposed') hints.push({ keys: 's', label: 'fix shipped' });
  if (retryShown || ref?.loadFailed === true) hints.push({ keys: 'r', label: 'retry' });
  else if (ref !== null && (ref.status === 'resolved' || ref.status === 'dismissed')) hints.push({ keys: 'r', label: 'reopen' });
  else hints.push({ keys: 'r', label: 'resolve' });
  hints.push({ keys: 'esc', label: 'inbox' });
  return hints;
}

function listShown(modes: InboxModes): boolean {
  const mode = modes.mode();
  return mode !== 'page' && mode !== 'phone';
}

export function inboxBindings(deps: KeyDeps): KeyBinding[] {
  const { modes, actions, bulk } = deps;
  const refOf = (): IssueRef | null => (modes.mode() !== null ? modes.activeRef() : deps.cursorRef());
  const withRef = (act: (ref: IssueRef) => void): boolean => {
    const ref = refOf();
    if (ref === null) return false;
    act(ref);
    return true;
  };
  const step = (by: 1 | -1): boolean => (modes.mode() !== null ? modes.move(by) : deps.moveCursor(by));

  return [
    { id: 'inbox-next', keys: ['j'], group: 'inbox', label: 'next row', caps: ['j', '↓'], run: () => step(1) },
    { id: 'inbox-previous', keys: ['k'], group: 'inbox', label: 'previous row', caps: ['k', '↑'], run: () => step(-1) },
    {
      id: 'inbox-open',
      keys: ['o'],
      group: 'inbox',
      label: 'open the issue',
      caps: ['⏎', 'o'],
      run: () => {
        if (!listShown(modes)) return false;
        const id = deps.cursorId();
        if (id === null) return false;
        modes.open(id, 'list');
        return true;
      }
    },
    {
      id: 'inbox-select',
      keys: ['x'],
      group: 'inbox',
      label: 'select the row',
      run: () => {
        if (!listShown(modes)) return false;
        const id = deps.cursorId();
        if (id === null) return false;
        bulk.toggle(id);
        return true;
      }
    },
    {
      id: 'inbox-display',
      keys: ['v'],
      group: 'inbox',
      label: 'switch issues and reports',
      run: () => {
        if (!listShown(modes)) return false;
        deps.toggleDisplay();
        return true;
      }
    },
    {
      id: 'inbox-export',
      keys: ['e'],
      group: 'inbox',
      label: 'export the list',
      run: () => {
        deps.exportList();
        return true;
      }
    },
    {
      id: 'inbox-copy',
      keys: ['c'],
      group: 'inbox',
      get label() {
        return deps.copyLabel();
      },
      run: () => withRef((ref) => void actions.copyPrompt(ref))
    },
    {
      id: 'inbox-resolve',
      keys: ['r'],
      group: 'inbox',
      label: 'resolve or reopen',
      run: () => {
        const retry = visibleRetry(deps.frame);
        if (retry !== null) {
          retry.click();
          return true;
        }
        if (listShown(modes) && bulk.count() > 0) {
          const cursor = deps.cursorRef();
          if (bulk.busy() || (cursor !== null && (cursor.status === 'resolved' || cursor.status === 'dismissed'))) return false;
          void bulk.run('resolved');
          return true;
        }
        return withRef((ref) => void (ref.status === 'resolved' || ref.status === 'dismissed' ? actions.reopen(ref) : actions.resolve(ref)));
      }
    },
    {
      id: 'inbox-ship',
      keys: ['s'],
      group: 'inbox',
      label: 'mark fix shipped',
      run: () => {
        const ref = refOf();
        if (ref === null || ref.fixState !== 'proposed') return false;
        void actions.markShipped(ref);
        return true;
      }
    },
    {
      id: 'inbox-pull-request',
      keys: ['p'],
      group: 'inbox',
      label: 'open the pull request',
      run: () => {
        const ref = refOf();
        if (ref === null || ref.fixState === null || ref.prUrl === null) return false;
        void actions.openPullRequest(ref);
        return true;
      }
    },
    {
      id: 'inbox-tracker',
      keys: ['t'],
      group: 'inbox',
      label: 'send to GitHub or Linear',
      run: () => {
        if (listShown(modes) && bulk.count() > 0) {
          if (bulk.busy() || !bulk.canSend()) return false;
          void bulk.run('tracker');
          return true;
        }
        return withRef((ref) => void actions.sendToTracker(ref));
      }
    }
  ];
}
