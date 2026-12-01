import { el, formatDate } from './dom';
import { createPixelTesto, type PixelTesto } from './pixel-testo';
import { formatAge } from './ui';

export type StatusDateInput = string | number | Date;

export type StatusHeartbeat =
  | { state: 'live'; lastCheckAt?: StatusDateInput; popover?: string }
  | { state: 'paused'; lastCheckAt?: StatusDateInput; popover?: string }
  | { state: 'stale'; updatedAt: StatusDateInput; lastCheckAt?: StatusDateInput; popover?: string }
  | { state: 'offline'; retryInSeconds: number; lastCheckAt?: StatusDateInput; popover?: string };

export interface StatusPlan {
  plan: 'free' | 'pro' | 'beta';
  used: number;
  limit: number;
  resetsOn: StatusDateInput;
  proUntil?: StatusDateInput;
  href: string;
}

export interface StatusKeyHint {
  keys: string;
  label: string;
}

export interface StatusBarData {
  heartbeat: StatusHeartbeat;
  agent: { content: Node; href: string } | null;
  plan: StatusPlan | null;
  apps: { count: number; limit?: number | null };
  keys: StatusKeyHint[];
  now?: StatusDateInput;
}

export interface StatusBarHandlers {
  onOpenApps(trigger: HTMLButtonElement): void;
  onOpenKeys(trigger: HTMLButtonElement): void;
}

export interface StatusBar {
  element: HTMLElement;
  testo: PixelTesto;
  update(data: StatusBarData): void;
  pollStarted(): void;
  pollFinished(succeeded: boolean): void;
  closePopover(): void;
  destroy(): void;
}

const POLL_SECONDS = 30;

let popoverSequence = 0;

const toMs = (value: StatusDateInput): number => (value instanceof Date ? value.getTime() : new Date(value).getTime());

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function shortDate(value: StatusDateInput): string {
  return formatDate(new Date(toMs(value)).toISOString(), { utc: true, short: true });
}

export function formatClockSeconds(value: StatusDateInput): string {
  const date = new Date(toMs(value));
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, '0')).join(':');
}

function heartbeatLabel(heartbeat: StatusHeartbeat, now: StatusDateInput): { text: string; className: string } {
  switch (heartbeat.state) {
    case 'live':
      return { text: 'live', className: 'status-text live' };
    case 'paused':
      return { text: 'paused', className: 'status-text' };
    case 'stale': {
      return { text: `updated ${formatAge(toMs(now) - toMs(heartbeat.updatedAt))} ago`, className: 'status-text' };
    }
    case 'offline':
      return { text: `offline · retrying in ${heartbeat.retryInSeconds} s`, className: 'status-text status-danger' };
  }
}

function popoverText(heartbeat: StatusHeartbeat): string {
  if (heartbeat.popover) return heartbeat.popover;
  const base = `Checks for new reports every ${POLL_SECONDS} seconds while this tab is open.`;
  return heartbeat.lastCheckAt === undefined ? base : `${base} Last check ${formatClockSeconds(heartbeat.lastCheckAt)}.`;
}

export function planParts(plan: StatusPlan): { state: 'free' | 'pro' | 'beta' | 'limit'; nodes: Node[] } {
  const limitReached = plan.limit > 0 && plan.used >= plan.limit;
  const meter = (): HTMLElement => {
    const percent = plan.limit > 0 ? Math.min(100, Math.max(0, (plan.used / plan.limit) * 100)) : 0;
    return el('span', { class: 'status-meter', 'aria-hidden': 'true' }, [el('span', { class: 'status-meter-fill', style: `width:${Math.round(percent * 10) / 10}%` })]);
  };
  const text = (value: string): HTMLElement => el('span', { class: 'status-text', text: value });
  if (limitReached) {
    const nodes: Node[] = plan.plan === 'free' ? [meter()] : [];
    nodes.push(text(`limit reached · resets ${shortDate(plan.resetsOn)}`));
    return { state: 'limit', nodes };
  }
  if (plan.plan === 'beta') return { state: 'beta', nodes: [text(`beta · pro until ${shortDate(plan.proUntil ?? plan.resetsOn)}`)] };
  const unlimited = plan.limit < 0;
  if (plan.plan === 'pro') return { state: 'pro', nodes: [text(unlimited ? `pro · ${formatCount(plan.used)} reports` : `pro · ${formatCount(plan.used)}/${formatCount(plan.limit)} reports`)] };
  if (unlimited) return { state: 'free', nodes: [text(`free · ${formatCount(plan.used)} reports this month`)] };
  return { state: 'free', nodes: [text('free · '), meter(), text(`${formatCount(plan.used)}/${formatCount(plan.limit)} reports this month`)] };
}

function appsText(apps: StatusBarData['apps']): string {
  if (apps.limit !== undefined && apps.limit !== null && apps.limit > 1) return `${formatCount(apps.count)} of ${formatCount(apps.limit)} apps`;
  return `${formatCount(apps.count)} ${apps.count === 1 ? 'app' : 'apps'}`;
}

function keyNodes(keys: StatusKeyHint[]): Node[] {
  const nodes: Node[] = [];
  keys.forEach((hint, index) => {
    if (index > 0) nodes.push(document.createTextNode(' · '));
    nodes.push(el('b', { class: 'status-key', text: hint.keys }), document.createTextNode(` ${hint.label}`));
  });
  return nodes;
}

export function statusBar(initial: StatusBarData, handlers: StatusBarHandlers): StatusBar {
  const testo = createPixelTesto({ size: 32 });
  const popoverId = `status-popover-${++popoverSequence}`;

  const heartbeatButton = el('button', { type: 'button', class: 'status-segment status-heartbeat', 'aria-expanded': 'false', 'aria-controls': popoverId });
  const popover = el('div', { class: 'status-popover', id: popoverId, hidden: true });
  const heartbeatWrap = el('div', { class: 'status-heartbeat-wrap' }, [heartbeatButton, popover]);
  const agentLink = el('a', { class: 'status-segment status-agent', 'data-cx-nav': '' });
  const planLink = el('a', { class: 'status-segment status-plan', 'data-cx-nav': '' });
  const appsButton = el('button', { type: 'button', class: 'status-segment status-apps', 'aria-haspopup': 'menu' });
  const keysButton = el('button', { type: 'button', class: 'status-segment status-keys', 'aria-keyshortcuts': '?' });
  const element = el('footer', { class: 'status-bar', 'aria-label': 'Status' }, [heartbeatWrap, agentLink, planLink, appsButton, keysButton]);

  let state: StatusBarData['heartbeat']['state'] = initial.heartbeat.state;

  const isOpen = (): boolean => !popover.hidden;

  const closeOnOutsidePointer = (event: Event): void => {
    if (!event.composedPath().includes(heartbeatWrap)) closePopover();
  };

  function closePopover(): void {
    if (!isOpen()) return;
    popover.hidden = true;
    heartbeatButton.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
  }

  function openPopover(): void {
    popover.hidden = false;
    heartbeatButton.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
  }

  heartbeatButton.addEventListener('click', () => (isOpen() ? closePopover() : openPopover()));
  heartbeatWrap.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    closePopover();
    heartbeatButton.focus();
  });
  heartbeatWrap.addEventListener('focusout', (event) => {
    const next = (event as FocusEvent).relatedTarget as Node | null;
    if (next && heartbeatWrap.contains(next)) return;
    closePopover();
  });
  appsButton.addEventListener('click', () => handlers.onOpenApps(appsButton));
  keysButton.addEventListener('click', () => handlers.onOpenKeys(keysButton));

  function update(data: StatusBarData): void {
    const now = data.now ?? Date.now();
    state = data.heartbeat.state;
    const label = heartbeatLabel(data.heartbeat, now);
    heartbeatButton.setAttribute('data-state', data.heartbeat.state);
    heartbeatButton.replaceChildren(testo.element, el('span', { class: label.className, text: label.text }));
    popover.textContent = popoverText(data.heartbeat);
    if (data.heartbeat.state !== 'live') testo.stop();

    agentLink.hidden = data.agent === null;
    if (data.agent) {
      agentLink.setAttribute('href', data.agent.href);
      agentLink.replaceChildren(data.agent.content);
      agentLink.title = agentLink.textContent ?? '';
    } else {
      agentLink.removeAttribute('title');
    }

    planLink.hidden = data.plan === null;
    if (data.plan) {
      const plan = planParts(data.plan);
      planLink.setAttribute('href', data.plan.href);
      planLink.setAttribute('data-state', plan.state);
      planLink.replaceChildren(...plan.nodes);
    }

    appsButton.replaceChildren(el('span', { class: 'status-text', text: appsText(data.apps) }));

    keysButton.replaceChildren(...keyNodes(data.keys));
    keysButton.hidden = data.keys.length === 0;
  }

  update(initial);

  return {
    element,
    testo,
    update,
    pollStarted() {
      if (state === 'live') testo.start();
    },
    pollFinished(succeeded) {
      if (succeeded && state === 'live') testo.pulse();
      else testo.stop();
    },
    closePopover,
    destroy() {
      closePopover();
      testo.destroy();
    }
  };
}
