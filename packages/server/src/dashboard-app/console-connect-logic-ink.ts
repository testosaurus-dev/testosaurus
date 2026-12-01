import { formatUserCode } from './connect-state';
import type { ConnectClient } from './connect-state';
import type { TerminalLine } from './console-canvas';

export const OPENED_KEY_PREFIX = 'testosaurus.connectOpened.';
export const OPENED_TEXT = 'approval page opened in this browser';

export function openedKey(code: string): string {
  return `${OPENED_KEY_PREFIX}${code}`;
}

export function readOpened(code: string, memory: ReadonlyMap<string, string>): string | null {
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(openedKey(code));
  } catch {
    stored = null;
  }
  if (stored !== null && Number.isFinite(Date.parse(stored))) return stored;
  return memory.get(code) ?? null;
}

export function recordOpened(code: string, memory: Map<string, string>, now: number): string {
  const known = readOpened(code, memory);
  if (known !== null) return known;
  const stamp = new Date(now).toISOString();
  memory.set(code, stamp);
  try {
    sessionStorage.setItem(openedKey(code), stamp);
  } catch {
    return stamp;
  }
  return stamp;
}

export interface RequestInk {
  code: string;
  client: ConnectClient | null;
  createdAt: string | null;
  openedAt: string | null;
}

export function requestLines(ink: RequestInk): TerminalLine[] {
  const lines: TerminalLine[] = [];
  if (ink.createdAt !== null && Number.isFinite(Date.parse(ink.createdAt))) {
    const from = ink.client && ink.client !== 'other' ? ` from ${ink.client}` : '';
    lines.push({ glyph: '●', text: `request ${formatUserCode(ink.code)}${from}`, time: ink.createdAt });
  }
  if (ink.openedAt !== null) lines.push({ glyph: '●', text: OPENED_TEXT, time: ink.openedAt });
  return lines;
}

export function waitingLine(code: string, createdAt: string): TerminalLine {
  return { glyph: '…', text: `waiting for approval: ${formatUserCode(code)}`, live: true, since: createdAt };
}
