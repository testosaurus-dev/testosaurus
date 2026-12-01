import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import type { Env } from './types';
import { bearerGuard } from './management-keys';
import type { ManagementKeyInfo } from './db/management-keys';
import { hashKey } from './db/management-keys';
import { recordAudit } from './db/management-audit';
import { applyConfigDocument, ConfigApplyError, readConfigDocument } from './db/management-config';
import type { ConfigDiff, ConfigDocument } from './db/management-config';
import { clearProjectStorage, deleteOwnedObject, getStorageUsage, listOwnerObjects } from './db/storage';
import type { OwnerObject } from './db/storage';
import { IssueGroupError } from './db/issue-groups';
import { planForAccess, projectLimit, storageQuotaBytes } from './plans';
import { resolveAccountAccess } from './account-access';

type ConfigCtx = { Bindings: Env; Variables: { keyInfo: ManagementKeyInfo } };

const apiV1RateLimit: MiddlewareHandler<ConfigCtx> = async (c, next) => {
  const { success } = await c.env.API_V1_LIMITER.limit({ key: c.get('keyInfo').id });
  if (!success) return c.json({ error: 'rate limited' }, 429);
  await next();
};

async function readonlyDenied(c: Context<ConfigCtx>, target: string): Promise<Response | null> {
  const keyInfo = c.get('keyInfo');
  if (!keyInfo.readonly) return null;
  await recordAudit(c.env.DB, keyInfo.id, 'key.readonly_denied', target, {});
  return c.json({ error: 'readonly key' }, 403);
}

export async function resolveOwnerProjectLimit(db: Env['DB'], env: Env, ownerId: string): Promise<number> {
  const plan = planForAccess(await resolveAccountAccess(db, ownerId));
  return projectLimit(env as unknown as Record<string, string | undefined>, plan);
}

export async function readConfigEtag(db: Env['DB'], ownerId: string): Promise<{ doc: ConfigDocument; etag: string }> {
  const doc = await readConfigDocument(db, ownerId);
  return { doc, etag: '"' + (await hashKey(JSON.stringify(doc))) + '"' };
}

const STORAGE_LIST_LIMIT = 500;

export async function storageSnapshot(db: Env['DB'], env: Env, ownerId: string): Promise<{
  usedBytes: number;
  objectCount: number;
  quotaBytes: number;
  objects: OwnerObject[];
  truncated: boolean;
}> {
  const agg = await getStorageUsage(db, ownerId);
  const access = await resolveAccountAccess(db, ownerId);
  const secrets = env as unknown as Record<string, string | undefined>;
  const rows = await listOwnerObjects(db, ownerId, STORAGE_LIST_LIMIT + 1);
  const truncated = rows.length > STORAGE_LIST_LIMIT;
  return {
    usedBytes: agg.used,
    objectCount: agg.objects,
    quotaBytes: storageQuotaBytes(secrets, planForAccess(access)),
    objects: truncated ? rows.slice(0, STORAGE_LIST_LIMIT) : rows,
    truncated
  };
}

export function managementConfigRoutes(): Hono<ConfigCtx> {
  const r = new Hono<ConfigCtx>();
  r.use('/v1/config', bearerGuard());
  r.use('/v1/config', apiV1RateLimit);
  r.use('/v1/storage', bearerGuard());
  r.use('/v1/storage', apiV1RateLimit);
  r.use('/v1/storage/objects/*', bearerGuard());
  r.use('/v1/storage/objects/*', apiV1RateLimit);
  r.use('/v1/storage/clear', bearerGuard());
  r.use('/v1/storage/clear', apiV1RateLimit);

  r.get('/v1/config', async (c) => {
    const { doc, etag } = await readConfigEtag(c.env.DB, c.get('keyInfo').ownerId);
    return c.json(doc, 200, { etag });
  });

  r.put('/v1/config', async (c) => {
    const denied = await readonlyDenied(c, 'config');
    if (denied) return denied;
    const keyInfo = c.get('keyInfo');
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      await recordAudit(c.env.DB, keyInfo.id, 'apply.rejected', 'config', { reason: 'invalid json' });
      return c.json({ error: 'invalid json' }, 422);
    }
    const ifMatch = c.req.header('if-match');
    if (ifMatch && ifMatch !== '*') {
      const current = await readConfigEtag(c.env.DB, keyInfo.ownerId);
      if (ifMatch !== current.etag) {
        await recordAudit(c.env.DB, keyInfo.id, 'apply.rejected', 'config', { reason: 'etag mismatch' });
        return c.json({ error: 'etag mismatch' }, 412);
      }
    }
    const limit = await resolveOwnerProjectLimit(c.env.DB, c.env, keyInfo.ownerId);
    let diff: ConfigDiff;
    try {
      diff = await applyConfigDocument(c.env, keyInfo.ownerId, body as ConfigDocument, keyInfo.id, limit);
    } catch (err) {
      if (err instanceof ConfigApplyError) return c.json({ error: err.message }, err.code);
      throw err;
    }
    const { doc, etag } = await readConfigEtag(c.env.DB, keyInfo.ownerId);
    return c.json({ diff, document: doc }, 200, { etag });
  });

  r.get('/v1/storage', async (c) => {
    const keyInfo = c.get('keyInfo');
    return c.json(await storageSnapshot(c.env.DB, c.env, keyInfo.ownerId));
  });

  r.delete('/v1/storage/objects/:ref', async (c) => {
    const keyInfo = c.get('keyInfo');
    const denied = await readonlyDenied(c, c.req.param('ref') ?? '');
    if (denied) return denied;
    const ref = c.req.param('ref') ?? '';
    let deleted: boolean;
    try {
      deleted = await deleteOwnedObject(c.env.DB, c.env.SCREENSHOTS, keyInfo.ownerId, ref);
    } catch (error) {
      if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status === 404 ? 404 : 409);
      throw error;
    }
    if (!deleted) {
      await recordAudit(c.env.DB, keyInfo.id, 'storage.apply.rejected', ref, { reason: 'not found' });
      return c.json({ error: 'object not found' }, 404);
    }
    await recordAudit(c.env.DB, keyInfo.id, 'storage.object_deleted', ref, {});
    return c.json({ ok: true });
  });

  r.post('/v1/storage/clear', async (c) => {
    const keyInfo = c.get('keyInfo');
    const denied = await readonlyDenied(c, 'clear');
    if (denied) return denied;
    let body: { project?: unknown } = {};
    try {
      body = await c.req.json();
    } catch {
      await recordAudit(c.env.DB, keyInfo.id, 'storage.apply.rejected', 'clear', { reason: 'invalid json' });
      return c.json({ error: 'invalid json' }, 422);
    }
    const project = typeof body.project === 'string' ? body.project.trim() : '';
    if (!project) {
      await recordAudit(c.env.DB, keyInfo.id, 'storage.apply.rejected', 'clear', { reason: 'project required' });
      return c.json({ error: 'project required' }, 422);
    }
    const cleared = await clearProjectStorage(c.env.DB, c.env.SCREENSHOTS, keyInfo.ownerId, project);
    if (cleared.status === 'busy') {
      await recordAudit(c.env.DB, keyInfo.id, 'storage.apply.rejected', project, { reason: 'project busy' });
      return c.json({ error: 'This project is being analyzed or changed. Retry shortly.' }, 409);
    }
    if (cleared.status === 'not-found') {
      await recordAudit(c.env.DB, keyInfo.id, 'storage.apply.rejected', project, { reason: 'project not found' });
      return c.json({ error: 'project not found' }, 404);
    }
    if (cleared.status === 'duplicate-name') {
      await recordAudit(c.env.DB, keyInfo.id, 'storage.apply.rejected', project, { reason: 'duplicate project name' });
      return c.json({ error: 'duplicate project name' }, 409);
    }
    await recordAudit(c.env.DB, keyInfo.id, 'storage.cleared', project, {
      deletedObjects: cleared.deletedObjects,
      deletedSubmissions: cleared.deletedSubmissions
    });
    return c.json({ ok: true, deletedObjects: cleared.deletedObjects, deletedSubmissions: cleared.deletedSubmissions });
  });

  return r;
}
