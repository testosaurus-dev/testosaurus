import { describe, expect, it } from 'vitest';
import { createTestD1, seedUser } from './test-env';

const sources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });

function declaredTables(): string[] {
  const tables = new Set<string>();
  const statement = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?(\w+)|\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?["`]?(\w+)|\bALTER\s+TABLE\s+["`]?(\w+)["`]?\s+RENAME\s+TO\s+["`]?(\w+)/gi;
  for (const path of Object.keys(sources).sort()) {
    for (const [, created, dropped, renamedFrom, renamedTo] of sources[path].matchAll(statement)) {
      if (created) tables.add(created);
      if (dropped) tables.delete(dropped);
      if (renamedFrom && renamedTo) {
        tables.delete(renamedFrom);
        tables.add(renamedTo);
      }
    }
  }
  return [...tables].sort();
}

async function emailVerified(userId: string, db: Awaited<ReturnType<typeof createTestD1>>): Promise<number | undefined> {
  const row = await db.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(userId).first<{ emailVerified: number }>();
  return row?.emailVerified;
}

describe('createTestD1', () => {
  it('applies every migration file, so each declared table exists', async () => {
    const db = await createTestD1();
    const rows = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
    const existing = new Set(rows.results.map((row) => row.name));
    const declared = declaredTables();
    expect(declared).toEqual(expect.arrayContaining(['user', 'billing_state', 'accounting_credit_journal']));
    expect(declared.filter((table) => !existing.has(table))).toEqual([]);
  });
});

describe('seedUser', () => {
  it('seeds a verified user by default', async () => {
    const db = await createTestD1();
    const userId = await seedUser(db, 'verified@test.dev', 'password-1234', 'Verified');
    expect(await emailVerified(userId, db)).toBe(1);
  });

  it('seeds an unverified user when asked', async () => {
    const db = await createTestD1();
    const userId = await seedUser(db, 'unverified@test.dev', 'password-1234', 'Unverified', { verified: false });
    expect(await emailVerified(userId, db)).toBe(0);
  });
});
