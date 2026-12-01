import type { Canvas, CanvasTerminal, TerminalLine } from './console-canvas';
import { isoTime } from './console-connect-result-model';

export interface InkEntry {
  key: string;
  line: TerminalLine;
}

interface Held {
  id: string;
  signature: string;
}

const trails = new WeakMap<CanvasTerminal, Map<string, Held>>();
const approvals = new WeakMap<Canvas, string | null>();

function present(terminal: CanvasTerminal, id: string): boolean {
  return Array.from(terminal.element.querySelectorAll<HTMLElement>('.cxc-line')).some((node) => node.dataset.id === id);
}

export function syncInk(terminal: CanvasTerminal | null, entries: ReadonlyArray<InkEntry>): void {
  if (!terminal) return;
  let trail = trails.get(terminal);
  if (!trail) {
    trail = new Map();
    trails.set(terminal, trail);
  }
  const wanted = new Set(entries.map((entry) => entry.key));
  for (const [key, held] of Array.from(trail)) {
    if (wanted.has(key)) continue;
    terminal.remove(held.id);
    trail.delete(key);
  }
  let rebuild = false;
  for (const entry of entries) {
    const signature = JSON.stringify(entry.line);
    const held = trail.get(entry.key);
    if (!rebuild && held && held.signature === signature && present(terminal, held.id)) continue;
    rebuild = true;
    if (held) terminal.remove(held.id);
    trail.set(entry.key, { id: terminal.append(entry.line), signature });
  }
}

export function dropApprovalWait(terminal: CanvasTerminal | null): void {
  if (!terminal) return;
  for (const node of Array.from(terminal.element.querySelectorAll<HTMLElement>('.cxc-line'))) {
    const text = node.querySelector('.cxc-text')?.textContent ?? '';
    const id = node.dataset.id;
    if (id && text.startsWith('waiting for approval')) terminal.remove(id);
  }
}

const ENDED_EYEBROW = 'ended · this request';

export function endInk(terminal: CanvasTerminal | null, line: TerminalLine): void {
  if (!terminal) return;
  let trail = trails.get(terminal);
  if (!trail) {
    trail = new Map();
    trails.set(terminal, trail);
  }
  for (const node of Array.from(terminal.element.querySelectorAll<HTMLElement>('.cxc-line'))) {
    const id = node.dataset.id;
    if (id && (node.querySelector('.cxc-text')?.textContent ?? '').startsWith('waiting for')) terminal.remove(id);
  }
  const previous = trail.get('end');
  if (previous) terminal.remove(previous.id);
  trail.set('end', { id: terminal.append(line), signature: JSON.stringify(line) });
  terminal.setTitle(terminal.element.querySelector('.cxc-term-title')?.textContent ?? '', ENDED_EYEBROW, 'ended');
}

export function rememberApproval(canvas: Canvas, approvedAt: string | null): void {
  const recorded = isoTime(approvedAt);
  if (recorded !== null || !approvals.has(canvas)) approvals.set(canvas, recorded);
}

export function recalledApproval(canvas: Canvas): string | null {
  return approvals.get(canvas) ?? null;
}
