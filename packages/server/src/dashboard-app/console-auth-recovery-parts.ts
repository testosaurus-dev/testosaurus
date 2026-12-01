import { authHeading } from './console-canvas';
import type { AuthFlow } from './console-auth-flow';
import { el } from './dom';
import { EMAIL_LINK_TTL_SECONDS } from '../auth-limits';
import { clockTime } from './console-issue-model';
import { EMAIL_INVALID, EMAIL_REQUIRED } from './console-auth-fields';
import { field } from './ui';
import type { FieldControl } from './ui';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

export function linkLife(): string {
  if (EMAIL_LINK_TTL_SECONDS === SECONDS_PER_HOUR) return 'one hour';
  if (EMAIL_LINK_TTL_SECONDS % SECONDS_PER_HOUR === 0) return `${EMAIL_LINK_TTL_SECONDS / SECONDS_PER_HOUR} hours`;
  return `${Math.round(EMAIL_LINK_TTL_SECONDS / SECONDS_PER_MINUTE)} minutes`;
}

export function clockOf(ms: number): string {
  return clockTime(new Date(ms).toISOString());
}

export function emailProblem(value: string): string | null {
  const email = value.trim();
  if (email === '') return EMAIL_REQUIRED;
  return EMAIL_SHAPE.test(email) ? null : EMAIL_INVALID;
}

export function emailField(id: string, value: string): FieldControl {
  return field({
    id,
    name: 'email',
    label: 'email',
    type: 'email',
    value,
    autocomplete: 'email',
    required: true,
    size: 'auth',
    validate: emailProblem
  });
}

export function startedEmail(flow: AuthFlow, email: string): string {
  return email !== '' ? email : flow.values().email;
}

export interface Card {
  heading: HTMLElement;
}

export function paintCard(flow: AuthFlow, title: string, prompt: string, nodes: ReadonlyArray<Node>): Card {
  flow.setTitle(title);
  flow.canvas.setSwitchLink(null);
  const wrapper = authHeading(prompt);
  const heading = wrapper.querySelector('h1') as HTMLElement;
  flow.canvas.paper.replaceChildren(wrapper, ...nodes);
  return { heading };
}

export function bodyText(text: string, id?: string): HTMLElement {
  return el('p', { class: 'cxr-body', ...(id ? { id } : {}), text });
}

export function enterActivates(root: HTMLElement, heading: HTMLElement, target: HTMLElement, signal: AbortSignal): void {
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || event.defaultPrevented) return;
      if (event.target !== heading && event.target !== root) return;
      event.preventDefault();
      target.click();
    },
    { signal }
  );
}

export function guarded(flow: AuthFlow, work: () => void): void {
  try {
    work();
  } catch (error) {
    flow.fail(error);
  }
}

export function stillOpen(flow: AuthFlow, signal: AbortSignal): boolean {
  return !signal.aborted && flow.isLive();
}
