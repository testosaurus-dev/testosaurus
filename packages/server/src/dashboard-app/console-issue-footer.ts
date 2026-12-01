import { actionButton } from './console-issue-action-block';
import type { Invoke } from './console-issue-action-block';
import { ACTION_TEXT } from './console-issue-state';
import type { StateActionId, StatePlan } from './console-issue-state';
import { actionMenu } from './console-menu';
import type { ActionItem } from './console-menu';
import { el } from './dom';
import { button, kbd } from './ui';

const MORE_ID = 'cxs-more';

export interface FooterOptions {
  plan: StatePlan;
  compact: boolean;
  invoke: Invoke;
  openKeys(opener: HTMLElement): void;
  moreItems(): ActionItem[];
}

export function footerSignature(plan: StatePlan, compact: boolean): string {
  return [plan.kind, plan.primary, plan.cardAction, plan.footer.join(','), plan.prUrl ?? '', compact ? 'compact' : 'wide'].join('|');
}

function secondaryItems(options: FooterOptions, source: () => HTMLElement): ActionItem[] {
  const ids: StateActionId[] = [...(options.plan.cardAction ? [options.plan.cardAction] : []), ...options.plan.footer];
  return ids.map((id) => ({ id, label: ACTION_TEXT[id].label, hint: ACTION_TEXT[id].hint, run: () => options.invoke(id, source()) }));
}

function keysButton(options: FooterOptions): HTMLElement {
  const node = button({ label: 'keys', variant: 'ghost', ariaLabel: 'keyboard shortcuts' });
  node.dataset.action = 'keys';
  node.prepend(kbd('?'), ' ');
  node.addEventListener('click', () => options.openKeys(node));
  return node;
}

export function renderFooterRow(options: FooterOptions): HTMLElement {
  const { plan, compact } = options;
  const row = el('div', { class: 'cxs-footer-row', 'data-compact': String(compact), role: 'group', 'aria-label': 'issue actions' });
  if (compact) {
    const primary = plan.primary ? actionButton(plan.primary, plan, 'primary', options.invoke) : null;
    if (primary) {
      primary.classList.add('cxs-footer-primary');
      row.append(primary);
    }
    const menu = actionMenu({
      id: MORE_ID,
      label: primary ? '⋯' : 'more ⋯',
      ariaLabel: 'more',
      variant: 'secondary',
      items: () => [...secondaryItems(options, () => menu.button), ...options.moreItems()]
    });
    menu.button.dataset.action = 'more';
    menu.root.classList.add(primary ? 'cxs-more-compact' : 'cxs-more-solo');
    row.append(menu.root);
    return row;
  }
  for (const id of plan.footer) row.append(actionButton(id, plan, 'secondary', options.invoke));
  const menu = actionMenu({ id: MORE_ID, label: 'more ⋯', ariaLabel: 'more', items: options.moreItems });
  menu.button.dataset.action = 'more';
  row.append(menu.root, el('span', { class: 'cxs-spacer' }), keysButton(options));
  return row;
}
