export const SENDS_KEY = 'testosaurus.verificationSends';

export interface SendLedger {
  day: string;
  count: number;
  resentAt: number | null;
}

const MS_PER_DAY = 86_400_000;

function readStore(): Record<string, unknown> {
  try {
    const raw = sessionStorage.getItem(SENDS_KEY);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function writeStore(value: Record<string, unknown>): void {
  try {
    sessionStorage.setItem(SENDS_KEY, JSON.stringify(value));
  } catch {
    return;
  }
}

function today(now: number): string {
  return String(Math.floor(now / MS_PER_DAY));
}

export function readSends(email: string, now: number = Date.now()): SendLedger {
  const day = today(now);
  const entry = readStore()[email.toLowerCase()] as Partial<SendLedger> | undefined;
  if (entry?.day === day && typeof entry.count === 'number') return { day, count: entry.count, resentAt: typeof entry.resentAt === 'number' ? entry.resentAt : null };
  return { day, count: 0, resentAt: null };
}

export function noteSend(email: string, resend: boolean, now: number = Date.now()): SendLedger {
  const before = readSends(email, now);
  const next: SendLedger = { day: before.day, count: before.count + 1, resentAt: resend ? now : before.resentAt };
  writeStore({ ...readStore(), [email.toLowerCase()]: next });
  return next;
}
