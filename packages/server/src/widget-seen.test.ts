import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { createTestBindings } from './test-members';
import type { TestBindings } from './test-members';
import { projectsRouter } from './projects';
import type { Env } from './types';

const PLATFORM = 'https://testosaurus.dev';

const auth = {
  api: {
    getSession: async () => ({ user: { id: 'u1', emailVerified: true }, session: { id: 's1' } })
  }
};

async function seed(bindings: TestBindings, domains: string | null): Promise<void> {
  const now = new Date().toISOString();
  await bindings.DB.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)')
    .bind('u1', 'Owner', 'a@x.test', now, now).run();
  await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)')
    .bind('p1', 'u1', 'Atlas', now, domains).run();
  await bindings.DB.prepare('INSERT INTO app_tokens (id, project_id, token, created_at) VALUES (?, ?, ?, ?)')
    .bind('t1', 'p1', 'tok_p1', now).run();
}

function envFor(bindings: TestBindings, db: D1Database = bindings.DB): Env {
  return { ...bindings, DB: db, ALLOWED_ORIGINS: '', APP_BASE_URL: PLATFORM } as unknown as Env;
}

function watched(db: D1Database, onPrepare: (sql: string) => void): D1Database {
  return new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql: string) => {
          onPrepare(sql);
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}

function loadConfig(bindings: TestBindings, origin: string | null, context?: ExecutionContext, db?: D1Database): Promise<Response> | Response {
  return createApp().request('/api/config', {
    headers: { 'x-api-key': 'tok_p1', ...(origin === null ? {} : { Origin: origin }) }
  }, envFor(bindings, db), context);
}

async function seen(bindings: TestBindings): Promise<{ at: string | null; host: string | null }> {
  return (await bindings.DB.prepare('SELECT widget_first_seen_at AS at, widget_first_seen_host AS host FROM projects WHERE id = ?').bind('p1').first()) as { at: string | null; host: string | null };
}

describe('first accepted widget load', () => {
  it('writes the time and the host once for an allowed origin', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com');
    const res = await loadConfig(bindings, 'https://app.example.com');
    expect(res.status).toBe(200);
    const first = await seen(bindings);
    expect(first.host).toBe('app.example.com');
    expect(Number.isNaN(Date.parse(first.at!))).toBe(false);
    expect((await loadConfig(bindings, 'https://app.example.com')).status).toBe(200);
    expect(await seen(bindings)).toEqual(first);
  });

  it('keeps the first host when a later load comes from another allowed host', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com, www.example.com');
    await loadConfig(bindings, 'https://app.example.com');
    const first = await seen(bindings);
    await loadConfig(bindings, 'https://www.example.com');
    expect(await seen(bindings)).toEqual(first);
  });

  it('writes the port with the host', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'localhost');
    await loadConfig(bindings, 'http://localhost:5173');
    expect((await seen(bindings)).host).toBe('localhost:5173');
  });

  it('does not issue the update once the column is set', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com');
    await loadConfig(bindings, 'https://app.example.com');
    const statements: string[] = [];
    await loadConfig(bindings, 'https://app.example.com', undefined, watched(bindings.DB, (sql) => statements.push(sql)));
    expect(statements.filter((sql) => sql.includes('widget_first_seen_at'))).toHaveLength(1);
    expect(statements.some((sql) => sql.startsWith('UPDATE projects'))).toBe(false);
  });

  it('writes nothing for a disallowed origin, no origin and the platform origin', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com');
    for (const origin of ['https://evil.example', 'https://app.example.com.evil.com', 'null', null, PLATFORM]) {
      await loadConfig(bindings, origin);
      expect(await seen(bindings), String(origin)).toEqual({ at: null, host: null });
    }
  });

  it('writes nothing for the platform origin even when the app allows every host', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, '*');
    await loadConfig(bindings, PLATFORM);
    expect(await seen(bindings)).toEqual({ at: null, host: null });
    await loadConfig(bindings, 'https://anywhere.example');
    expect((await seen(bindings)).host).toBe('anywhere.example');
  });

  it('hands the write to waitUntil and answers without waiting for it', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com');
    const pending: Array<Promise<unknown>> = [];
    const context = { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); }, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const res = await loadConfig(bindings, 'https://app.example.com', context);
    expect(res.status).toBe(200);
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect((await seen(bindings)).host).toBe('app.example.com');
  });

  it('answers the config when the write fails', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com');
    const failing = watched(bindings.DB, (sql) => {
      if (sql.startsWith('UPDATE projects SET widget_first_seen_at')) throw new Error('d1 down');
    });
    const res = await loadConfig(bindings, 'https://app.example.com', undefined, failing);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ turnstileCData: 'p1' });
    expect(await seen(bindings)).toEqual({ at: null, host: null });
  });
});

describe('GET /api/projects widget fields', () => {
  it('lists the first load time and host, null before it happened', async () => {
    const bindings = await createTestBindings();
    await seed(bindings, 'app.example.com');
    const list = async () => ((await (await projectsRouter(auth as never).request('/projects', {}, envFor(bindings))).json()) as { items: Array<Record<string, unknown>> }).items[0];
    expect(await list()).toMatchObject({ widget_first_seen_at: null, widget_first_seen_host: null });
    await loadConfig(bindings, 'https://app.example.com');
    const stored = await seen(bindings);
    expect(await list()).toMatchObject({ widget_first_seen_at: stored.at, widget_first_seen_host: 'app.example.com' });
  });
});
