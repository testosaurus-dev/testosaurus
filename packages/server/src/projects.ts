import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requireOwner, requirePlatformOperator, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import { requireOperatorStepUp } from './operator-step-up';
import {
  ProjectTurnstileError,
  deleteAutoProjectWidget,
  effectiveTurnstileSitekey,
  findLegacyTurnstileWidgets,
  isTurnstileTestKey,
  platformWidgetsConfigured,
  provisionProjectTurnstile,
  removeLegacyTurnstileWidget,
  swallowRejection
} from './provision';
import { mountGithubRoutes } from './projects-github';
import { mountProjectExportRoutes } from './projects-export';
import { mountWebhookRoutes, webhookHost } from './projects-webhook';
import { mountTokenRoutes } from './projects-tokens';
import { mountReporterSettingsRoutes } from './reporter-routes';
import { InvalidProjectSettingsError, parseProjectSettings, sortingModelLockViolation } from './project-settings';
import type { ProjectSettingsPatch } from './project-settings';
import { widgetThemePatchTouchesProFields } from '@testosaurus/shared';
import { planFor, planForAccess, projectLimit } from './plans';
import { resolveAccountAccess } from './account-access';
import { entitlementFor } from './monetization';
import type { PlanId } from './monetization';
import { mergeWidgetThemePatch, widgetThemeForPlan } from './widget-theme-serve';
import { recordActivationEvent } from './db/activation';
import { clearProjectEvidence } from './db/storage';
import { retryIssueObjectDeletes } from './db/issue-group-lifecycle';
import { IssueGroupError } from './db/issue-groups';
import { checkOwnership, countProjectsByOwner, createProject, deleteProject, findInstallStatus, listProjectsByOwner, updateTurnstileMode } from './db/projects';

async function findOwnerPlan(db: Env['DB'], ownerId: string): Promise<PlanId> {
  return (await resolveAccountAccess(db, ownerId)).effectivePlan;
}

type ProjectCtx = Context<{ Bindings: Env; Variables: SessionVars }>;

async function readJsonBody<T = unknown>(c: ProjectCtx): Promise<T | null> {
  try { return (await c.req.json()) as T; } catch { return null; }
}

async function requireOwnership(c: ProjectCtx): Promise<{ ownerId: string; id: string } | Response> {
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id') ?? '';
  if (!await checkOwnership(c.env.DB, id, ownerId)) return c.json({ error: 'not found' }, 404);
  return { ownerId, id };
}

async function handleProjectCreate(c: ProjectCtx): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const body = await readJsonBody(c);
  const name = (body as { name?: unknown } | null)?.name;
  if (typeof name !== 'string' || name.trim() === '') return c.json({ error: 'name required' }, 400);
  const plan = planForAccess(await resolveAccountAccess(c.env.DB, ownerId));
  const limit = projectLimit(c.env as unknown as Record<string, string | undefined>, plan);
  const count = await countProjectsByOwner(c.env.DB, ownerId);
  if (count >= limit) return c.json({ error: 'app limit reached for your plan' }, 403);
  const project = await createProject(c.env.DB, ownerId, name.trim());
  try {
    await recordActivationEvent(c.env.DB, { userId: c.get('session').user.id, projectId: project.id, event: 'project_created' });
  } catch {
  }
  return c.json(project, 201);
}

async function readStoredWidgetThemeJson(c: ProjectCtx, id: string, ownerId: string): Promise<string | null> {
  const row = (await c.env.DB.prepare('SELECT widget_theme FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first()) as { widget_theme?: string | null } | null;
  return row?.widget_theme ?? null;
}

async function handleProjectList(c: ProjectCtx): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const rows = await listProjectsByOwner(c.env.DB, ownerId);
  const plan = planFor(await findOwnerPlan(c.env.DB, ownerId));
  const items = rows.map(({ widget_theme, show_branding, webhook_url, ...row }) => ({
    ...row,
    turnstile_sitekey: effectiveTurnstileSitekey(c.env, row),
    notify_new: Number(row.notify_new ?? 1) === 1,
    notify_high_severity: Number(row.notify_high_severity ?? 1) === 1,
    notify_failed_distill: Number(row.notify_failed_distill ?? 1) === 1,
    archived: Number(row.archived ?? 0) === 1,
    distill_enabled: Number(row.distill_enabled ?? 1) === 1,
    showBranding: Number(show_branding ?? 1) === 1,
    submission_count: Number(row.submission_count ?? 0),
    first_submission_at: row.first_submission_at ?? null,
    first_insight_at: row.first_insight_at ?? null,
    widgetTheme: widgetThemeForPlan(widget_theme, plan.id as PlanId),
    widget_first_seen_at: row.widget_first_seen_at ?? null,
    widget_first_seen_host: row.widget_first_seen_host ?? null,
    notify_every_report: Number(row.notify_every_report ?? 1),
    reporter_contact_enabled: Number(row.reporter_contact_enabled ?? 0),
    reporter_privacy_url: row.reporter_privacy_url ?? null,
    reporter_fixed_notice: Number(row.reporter_fixed_notice ?? 1),
    webhook_host: webhookHost(webhook_url)
  }));
  return c.json({ items });
}

async function handleInstallStatus(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  c.header('Cache-Control', 'no-store');
  return c.json(await findInstallStatus(c.env.DB, ownership.id));
}

async function deleteAutoWidgetAfterResponse(c: ProjectCtx, source: string | null | undefined, sitekey: string | null | undefined): Promise<void> {
  try {
    c.executionCtx.waitUntil(swallowRejection(deleteAutoProjectWidget(c.env, source, sitekey)));
  } catch {
    await swallowRejection(deleteAutoProjectWidget(c.env, source, sitekey));
  }
}

async function sitekeyUsedByOtherProject(db: Env['DB'], sitekey: string, projectId: string, ownerId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS used FROM projects WHERE turnstile_sitekey = ? AND id != ? AND (owner_id != ? OR turnstile_source != 'byok') LIMIT 1")
    .bind(sitekey, projectId, ownerId)
    .first();
  return row !== null;
}

interface StoredWidget {
  turnstile_sitekey: string | null;
  turnstile_source: string | null;
}

const MEMBER_PATCH_FIELDS: ReadonlySet<string> = new Set(['name', 'archived', 'widgetTheme']);

function patchNeedsOwner(patch: ProjectSettingsPatch): boolean {
  return Object.entries(patch).some(([field, value]) => value !== undefined && !MEMBER_PATCH_FIELDS.has(field));
}

async function handleProjectUpdate(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  const body = await readJsonBody(c);
  let patch: ProjectSettingsPatch;
  try {
    patch = parseProjectSettings(body);
  } catch (err) {
    if (err instanceof InvalidProjectSettingsError) return c.json({ error: err.message }, 400);
    throw err;
  }
  if (c.get('workspaceRole') !== 'owner' && patchNeedsOwner(patch)) return c.json({ error: 'owner role required' }, 403);
  if (patch.aiSettings !== undefined) {
    const locked = await sortingModelLockViolation(c.env, ownerId, patch.aiSettings);
    if (locked) return c.json({ error: locked, code: 'model_locked' }, 422);
  }
  const sets: string[] = [];
  const args: unknown[] = [];
  let themePlanId: PlanId | null = null;
  let nextThemeJson: string | null = null;
  if (patch.widgetTheme !== undefined) {
    themePlanId = planFor(await findOwnerPlan(c.env.DB, ownerId)).id as PlanId;
    if (!entitlementFor(themePlanId, 'branding.removal').enabled && widgetThemePatchTouchesProFields(patch.widgetTheme)) {
      return c.json({ error: 'Full widget customization requires Pro', code: 'upgrade_required' }, 403);
    }
    const storedJson = await readStoredWidgetThemeJson(c, id, ownerId);
    nextThemeJson = JSON.stringify(mergeWidgetThemePatch(storedJson, patch.widgetTheme));
    sets.push('widget_theme = ?');
    args.push(nextThemeJson);
  }
  if (patch.name !== undefined) { sets.push('name = ?'); args.push(patch.name); }
  if (patch.archived !== undefined) { sets.push('archived = ?'); args.push(patch.archived ? 1 : 0); }
  if (patch.aiSettings !== undefined) { sets.push('ai_settings = ?'); args.push(JSON.stringify(patch.aiSettings)); }
  if (patch.distillEnabled !== undefined) { sets.push('distill_enabled = ?'); args.push(patch.distillEnabled ? 1 : 0); }
  if (patch.showBranding !== undefined) { sets.push('show_branding = ?'); args.push(patch.showBranding ? 1 : 0); }
  let replacedWidget: StoredWidget | null = null;
  if (patch.turnstileSiteKey !== undefined && patch.turnstileSecret !== undefined) {
    if (!isTurnstileTestKey(patch.turnstileSiteKey) && await sitekeyUsedByOtherProject(c.env.DB, patch.turnstileSiteKey, id, ownerId)) {
      return c.json({ error: 'This Turnstile sitekey is already used by another app' }, 409);
    }
    replacedWidget = await c.env.DB.prepare('SELECT turnstile_sitekey, turnstile_source FROM projects WHERE id = ? AND owner_id = ?')
      .bind(id, ownerId)
      .first<StoredWidget>();
    sets.push('turnstile_sitekey = ?', 'turnstile_secret = ?', 'turnstile_source = ?');
    args.push(patch.turnstileSiteKey, patch.turnstileSecret, 'byok');
  }
  if (patch.turnstileMode !== undefined) {
    const row = await c.env.DB.prepare('SELECT turnstile_source FROM projects WHERE id = ? AND owner_id = ?')
      .bind(id, ownerId)
      .first<{ turnstile_source: string | null }>();
    if (!row) return c.json({ error: 'not found' }, 404);
    if (row.turnstile_source === 'byok') return c.json({ error: 'BYOK widget mode is managed in your Cloudflare dashboard' }, 400);
  }
  if (patch.domains !== undefined) {
    sets.push('domains = ?');
    args.push(patch.domains.join(', '));
  }
  if (sets.length === 0 && patch.turnstileMode === undefined) return c.json({ error: 'nothing to update' }, 400);
  if (sets.length > 0) {
    args.push(id, ownerId);
    const res = await c.env.DB.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ? AND owner_id = ?`)
      .bind(...args)
      .run();
    if (res.meta.changes === 0) return c.json({ error: 'not found' }, 404);
  }
  if (replacedWidget && replacedWidget.turnstile_sitekey !== patch.turnstileSiteKey) {
    await deleteAutoWidgetAfterResponse(c, replacedWidget.turnstile_source, replacedWidget.turnstile_sitekey);
  }
  if (patch.turnstileMode !== undefined) {
    await updateTurnstileMode(c.env.DB, id, ownerId, patch.turnstileMode);
  }
  const storedJson = nextThemeJson ?? await readStoredWidgetThemeJson(c, id, ownerId);
  const planId = themePlanId ?? (planFor(await findOwnerPlan(c.env.DB, ownerId)).id as PlanId);
  return c.json({ ok: true, widgetTheme: widgetThemeForPlan(storedJson, planId), ...(patch.domains === undefined ? {} : { domains: patch.domains }) });
}

async function handleNotificationsUpdate(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  const body = await readJsonBody(c);
  const { notifyNew, notifyHighSeverity, notifyFailedDistill, notifyEveryReport } = (body ?? {}) as {
    notifyNew?: unknown;
    notifyHighSeverity?: unknown;
    notifyFailedDistill?: unknown;
    notifyEveryReport?: unknown;
  };
  const row = (await c.env.DB.prepare(
    'SELECT notify_new, notify_high_severity, notify_failed_distill, notify_every_report FROM projects WHERE id = ? AND owner_id = ?'
  )
    .bind(id, ownerId)
    .first()) as { notify_new?: number | null; notify_high_severity?: number | null; notify_failed_distill?: number | null; notify_every_report?: number | null } | null;
  if (!row) return c.json({ error: 'not found' }, 404);
  const res = await c.env.DB.prepare(
    'UPDATE projects SET notify_new = ?, notify_high_severity = ?, notify_failed_distill = ?, notify_every_report = ? WHERE id = ? AND owner_id = ?'
  )
    .bind(
      Number(notifyNew ?? row.notify_new ?? 1),
      Number(notifyHighSeverity ?? row.notify_high_severity ?? 1),
      Number(notifyFailedDistill ?? row.notify_failed_distill ?? 1),
      Number(notifyEveryReport ?? row.notify_every_report ?? 1),
      id,
      ownerId
    )
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'not found' }, 404);
  return c.json({ ok: true });
}

async function handleLinearGet(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  const row = (await c.env.DB.prepare('SELECT linear_team_id FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first()) as { linear_team_id?: string | null } | null;
  if (!row) return c.json({ error: 'not found' }, 404);
  return c.json({ teamId: row.linear_team_id ?? '' });
}

async function handleLinearPut(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  const body = await readJsonBody<{ teamId?: unknown }>(c);
  const teamId = typeof body?.teamId === 'string' ? body.teamId.trim() : '';
  if (!teamId) return c.json({ error: 'teamId required' }, 400);
  const res = await c.env.DB.prepare('UPDATE projects SET linear_team_id = ? WHERE id = ? AND owner_id = ?')
    .bind(teamId, id, ownerId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'not found' }, 404);
  return c.json({ ok: true });
}

async function handleLinearDelete(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  await c.env.DB.prepare('UPDATE projects SET linear_team_id = NULL WHERE id = ? AND owner_id = ?').bind(id, ownerId).run();
  return c.json({ ok: true });
}

async function handleProjectDelete(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  const row = await c.env.DB.prepare('SELECT turnstile_sitekey, turnstile_source FROM projects WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first<StoredWidget>();
  try {
    if (!await deleteProject(c.env.DB, id, ownerId)) return c.json({ error: 'not found' }, 404);
  } catch (error) {
    if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status === 404 ? 404 : 409);
    throw error;
  }
  await deleteAutoWidgetAfterResponse(c, row?.turnstile_source, row?.turnstile_sitekey);
  await retryIssueObjectDeletes(c.env.DB, c.env.SCREENSHOTS, { projectId: id });
  return c.json({ ok: true });
}

async function handleProjectPurgeSubmissions(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  try {
    const result = await clearProjectEvidence(c.env.DB, c.env.SCREENSHOTS, ownerId, id);
    return c.json({ ok: true, deleted: result.deletedSubmissions });
  } catch (error) {
    if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status === 404 ? 404 : 409);
    throw error;
  }
}

async function handleProvisionTurnstile(c: ProjectCtx): Promise<Response> {
  const ownership = await requireOwnership(c);
  if (ownership instanceof Response) return ownership;
  const { ownerId, id } = ownership;
  try {
    return c.json({ ok: true, sitekey: await provisionProjectTurnstile(c.env, id, ownerId) });
  } catch (err) {
    if (err instanceof ProjectTurnstileError) return c.json({ error: err.message }, err.code);
    throw err;
  }
}

async function handleTurnstileCleanup(c: ProjectCtx): Promise<Response> {
  const body = await readJsonBody<{ dryRun?: unknown }>(c);
  const dryRun = body?.dryRun !== false;
  if (!c.env.TURNSTILE_API_TOKEN) return c.json({ error: 'The Turnstile API is not configured' }, 503);
  if (!platformWidgetsConfigured(c.env)) return c.json({ error: 'Configure both platform Turnstile widgets before cleaning up legacy widgets' }, 409);
  let widgets: Awaited<ReturnType<typeof findLegacyTurnstileWidgets>>;
  try {
    widgets = await findLegacyTurnstileWidgets(c.env);
  } catch (err) {
    return c.json({ error: 'Could not list Turnstile widgets', detail: err instanceof Error ? err.message : String(err) }, 502);
  }
  if (dryRun) return c.json({ dryRun, widgets });
  const deleted: string[] = [];
  const failed: Array<{ sitekey: string; error: string }> = [];
  for (const widget of widgets) {
    try {
      await removeLegacyTurnstileWidget(c.env, widget.sitekey);
      deleted.push(widget.sitekey);
    } catch (err) {
      failed.push({ sitekey: widget.sitekey, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return c.json({ dryRun, widgets, deleted, failed });
}

export function projectsRouter(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();

  const guard = sessionGuard(auth);

  r.use('/projects/*', guard);
  r.use('/tokens/*', guard);

  r.post('/projects', requireOwner, handleProjectCreate);
  r.get('/projects', handleProjectList);
  r.get('/projects/:id/install-status', handleInstallStatus);
  r.patch('/projects/:id', handleProjectUpdate);
  r.patch('/projects/:id/notifications', handleNotificationsUpdate);
  r.delete('/projects/:id', requireOwner, handleProjectDelete);
  r.delete('/projects/:id/submissions', requireOwner, handleProjectPurgeSubmissions);
  r.get('/projects/:id/linear', handleLinearGet);
  r.put('/projects/:id/linear', requireOwner, handleLinearPut);
  r.delete('/projects/:id/linear', requireOwner, handleLinearDelete);
  r.post('/projects/:id/provision-turnstile', requireOwner, handleProvisionTurnstile);
  r.post('/operator/turnstile/cleanup', guard, requirePlatformOperator, requireOperatorStepUp, handleTurnstileCleanup);
  r.on(['PUT', 'DELETE'], '/projects/:id/github', requireOwner);
  r.get('/projects/:id/webhook', requireOwner);
  r.patch('/projects/:id/webhook', requireOwner);
  r.post('/projects/:id/webhook/test', requireOwner);
  r.post('/projects/:id/tokens', requireOwner);
  r.on(['PATCH', 'DELETE'], '/tokens/:id', requireOwner);
  mountGithubRoutes(r);
  mountProjectExportRoutes(r);
  mountWebhookRoutes(r);
  mountTokenRoutes(r);
  mountReporterSettingsRoutes(r);

  return r;
}
