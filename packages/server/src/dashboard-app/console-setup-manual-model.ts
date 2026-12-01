import type { SetupHost } from './console-setup-flow';
import type { Project } from './projects-api';
import { el } from './dom';
import { button } from './ui';

export type ManualStep = 'name' | 'install' | 'verify';

export interface ManualRun {
  readonly host: SetupHost;
  readonly signal: AbortSignal;
  readonly root: HTMLElement;
  project: Project | null;
  hosts: string[];
  go(step: ManualStep): void;
}

export function focusHeading(heading: HTMLElement): void {
  const title = heading.querySelector<HTMLElement>('h1') ?? heading;
  title.focus();
}

export function footerLinks(run: ManualRun, extra: ReadonlyArray<HTMLElement> = []): HTMLElement {
  const later = button({ label: 'finish later', variant: 'link', onClick: () => run.host.finishLater() });
  return el('p', { class: 'cxq-links' }, [...extra, later]);
}

export function stepBody(run: ManualRun, ...children: Node[]): HTMLElement {
  const body = el('div', { class: 'cxq-step' });
  body.append(...children);
  run.root.replaceChildren(body);
  return body;
}

function termStamp(): string {
  return new Date().toISOString();
}

const lastStamp = new WeakMap<object, number>();

export function orderedTime(terminal: object | null | undefined, time: string): string | null {
  if (!terminal) return time;
  const at = Date.parse(time);
  if (Number.isNaN(at)) return time;
  const last = lastStamp.get(terminal) ?? 0;
  if (at < last) return null;
  lastStamp.set(terminal, at);
  return time;
}

export function recordLine(run: ManualRun, glyph: '✓' | '✗' | '●', text: string, time: string | null = termStamp()): void {
  const terminal = run.host.canvas.terminal;
  terminal?.append({ glyph, text, time: time === null ? null : orderedTime(terminal, time) });
}
