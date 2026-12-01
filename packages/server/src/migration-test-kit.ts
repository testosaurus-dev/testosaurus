import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrationPaths = Object.keys(migrationSources).sort();

const instances: Miniflare[] = [];

afterAll(async () => {
  await Promise.all(instances.splice(0).map((mf) => mf.dispose()));
});

async function apply(db: D1Database, path: string): Promise<void> {
  const statements = migrationSources[path].replace(/\r\n/g, '\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
  for (const statement of statements) await db.exec(statement);
}

export async function databaseBefore(migration: string): Promise<{ db: D1Database; migrate: () => Promise<void> }> {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, d1Databases: { DB: 'test' }, script: 'export default { fetch() { return new Response("ok"); } }' }));
  instances.push(mf);
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  const target = migrationPaths.find((path) => path.endsWith(migration));
  if (!target) throw new Error('migration missing');
  for (const path of migrationPaths) if (path < target) await apply(db, path);
  return { db, migrate: () => apply(db, target) };
}
