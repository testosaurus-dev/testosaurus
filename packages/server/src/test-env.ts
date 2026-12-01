import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { hashPassword } from 'better-auth/crypto';
import type { Env } from './types';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrations = Object.keys(migrationSources).sort().map((path) => migrationSources[path]);

const workerScript = 'export default { fetch() { return new Response("ok"); } }';

export const SANDBOX_BILLING_ENV = { BILLING_MODE: 'sandbox', STRIPE_SECRET_KEY: 'sk_test_123' } satisfies Partial<Env>;

export interface TestBindings {
  DB: D1Database;
  SCREENSHOTS: R2Bucket;
}

interface BatchableStatement {
  run(): Promise<unknown>;
}

async function applyMigrations(db: D1Database): Promise<void> {
  for (const migration of migrations) {
    const statements = migration.replace(/\r\n/g, '\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
    for (const statement of statements) await db.exec(statement);
  }
}

export async function createTestD1(): Promise<D1Database> {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, d1Databases: { DB: 'test' }, script: workerScript }));
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  await applyMigrations(db);
  return db;
}

export async function createTestBindings(): Promise<TestBindings> {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, d1Databases: { DB: 'test' }, r2Buckets: { SCREENSHOTS: 'test' }, script: workerScript }));
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  await applyMigrations(db);
  return { DB: db, SCREENSHOTS: (await mf.getR2Bucket('SCREENSHOTS')) as unknown as R2Bucket };
}

export function withD1Batch<T extends object>(db: T): T & { batch(statements: BatchableStatement[]): Promise<unknown[]> } {
  return Object.assign(db, {
    async batch(statements: BatchableStatement[]): Promise<unknown[]> {
      const results: unknown[] = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    }
  });
}

export async function seedUser(db: D1Database, email: string, password: string, name: string, options: { verified?: boolean } = {}): Promise<string> {
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(userId, name, email, options.verified === false ? 0 : 1, now, now)
    .run();
  await db.prepare('INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), email, 'credential', userId, passwordHash, now, now)
    .run();
  return userId;
}
