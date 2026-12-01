export type RecentEntry =
  | { kind: 'page'; key: string; label: string; context: string }
  | { kind: 'issue'; id: string; projectId: string | null; title: string; severity: string | null };

export const RECENT_STORAGE_KEY = 'testosaurus.recent';

export function recentKeyFor(userId: string): string {
  return `${RECENT_STORAGE_KEY}:${userId}`;
}

export const RECENT_LIMIT = 5;

function defaultStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isNullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseEntry(value: unknown): RecentEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (entry.kind === 'page' && isText(entry.key) && isText(entry.label) && isText(entry.context)) {
    return { kind: 'page', key: entry.key, label: entry.label, context: entry.context };
  }
  if (entry.kind === 'issue' && isText(entry.id) && isText(entry.title) && isNullableText(entry.projectId ?? null) && isNullableText(entry.severity ?? null)) {
    return { kind: 'issue', id: entry.id, projectId: (entry.projectId ?? null) as string | null, title: entry.title, severity: (entry.severity ?? null) as string | null };
  }
  return null;
}

function sameEntry(a: RecentEntry, b: RecentEntry): boolean {
  if (a.kind === 'page' && b.kind === 'page') return a.key === b.key;
  if (a.kind === 'issue' && b.kind === 'issue') return a.id === b.id;
  return false;
}

export function readRecent(storage: Pick<Storage, 'getItem'> | null | undefined, key: string): RecentEntry[] {
  try {
    const source = storage === undefined ? defaultStorage() : storage;
    const raw = source?.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries: RecentEntry[] = [];
    for (const item of parsed) {
      const entry = parseEntry(item);
      if (entry && !entries.some((kept) => sameEntry(kept, entry))) entries.push(entry);
    }
    return entries.slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

export function recordRecent(entry: RecentEntry, storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined, key: string): void {
  try {
    const target = storage === undefined ? defaultStorage() : storage;
    if (!target) return;
    const kept = readRecent(target, key).filter((existing) => !sameEntry(existing, entry));
    target.setItem(key, JSON.stringify([entry, ...kept].slice(0, RECENT_LIMIT)));
  } catch {
    return;
  }
}
