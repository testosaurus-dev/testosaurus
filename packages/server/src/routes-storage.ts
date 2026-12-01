import type { Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './types';
import { ORPHAN_UPLOAD_HOURS, findOrphanedUploads, findTopUploads, getStorageUsage, deleteOwnedObject, orphanUploadCutoff } from './db/storage';
import { IssueGroupError } from './db/issue-groups';
import { planForAccess, storageQuotaBytes } from './plans';
import { resolveAccountAccess } from './account-access';

export function mountStorageRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.post('/storage/cleanup', async (c) => {
    const ownerId = c.get('workspaceId');
    const orphans = await findOrphanedUploads(c.env.DB, ownerId, orphanUploadCutoff());
    let removed = 0;
    for (const row of orphans) {
      try {
        if (await deleteOwnedObject(c.env.DB, c.env.SCREENSHOTS, ownerId, row.ref, true)) removed += 1;
      } catch {
      }
    }
    return c.json({ removed });
  });

  r.get('/storage/top', async (c) => {
    const ownerId = c.get('workspaceId');
    const project = new URL(c.req.url).searchParams.get('project') ?? undefined;
    const items = await findTopUploads(c.env.DB, ownerId, project);
    return c.json({ items, orphanUploadHours: ORPHAN_UPLOAD_HOURS });
  });

  r.delete('/storage/objects/:ref', async (c) => {
    const ownerId = c.get('workspaceId');
    const ref = c.req.param('ref') ?? '';
    try {
      const deleted = await deleteOwnedObject(c.env.DB, c.env.SCREENSHOTS, ownerId, ref);
      if (!deleted) return c.json({ error: 'object not found' }, 404);
      return c.json({ ok: true });
    } catch (error) {
      if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status === 404 ? 404 : 409);
      throw error;
    }
  });

  r.get('/storage', async (c) => {
    const ownerId = c.get('workspaceId');
    const project = new URL(c.req.url).searchParams.get('project') ?? undefined;
    const agg = await getStorageUsage(c.env.DB, ownerId, project);
    const access = await resolveAccountAccess(c.env.DB, ownerId);
    const secrets = c.env as unknown as Record<string, string | undefined>;
    const quotaBytes = storageQuotaBytes(secrets, planForAccess(access));
    return c.json({
      usedBytes: agg.used,
      objectCount: agg.objects,
      quotaBytes
    });
  });
}
