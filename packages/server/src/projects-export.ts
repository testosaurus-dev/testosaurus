import type { Context, Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { findProjectForExport, listSubmissionsForExport, listUploadsForExport } from './db/export';
import type { SubmissionExportRow, UploadExportRow } from './db/export';
import { findReporterProject, listReporterContactsForExport, listReporterMessagesForExport } from './db/reporter-contacts';
import { reporterMaskedEmail } from './reporter-email';

function parseJsonOr<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mediaContentType(kind: string): string {
  return kind === 'replays' ? 'application/json' : 'image/png';
}

function mediaFetchPath(kind: string, submissionId: string | null): string | null {
  if (!submissionId) return null;
  return kind === 'replays' ? `/api/replay/${submissionId}` : `/api/screenshot/${submissionId}`;
}

async function buildMediaEntry(env: Env, upload: UploadExportRow) {
  const entry = {
    key: upload.ref,
    kind: upload.kind,
    size: upload.size,
    contentType: mediaContentType(upload.kind),
    createdAt: upload.created_at,
    submissionId: upload.submission_id,
    fetchPath: mediaFetchPath(upload.kind, upload.submission_id),
    available: false
  };
  try {
    const head = await env.SCREENSHOTS.head(upload.ref);
    if (!head) return entry;
    return {
      ...entry,
      size: head.size ?? entry.size,
      contentType: head.httpMetadata?.contentType ?? entry.contentType,
      available: true
    };
  } catch {
    return entry;
  }
}

function exportSubmission(row: SubmissionExportRow) {
  return {
    id: row.id,
    clientKey: row.client_key,
    raw: row.raw,
    context: parseJsonOr(row.context, {}),
    distillation: parseJsonOr<Record<string, unknown> | null>(row.distilled, null),
    distillState: row.distill_state ?? null,
    distillError: row.distill_error ?? null,
    status: row.status,
    raisedRef: row.raised_ref ?? null,
    createdAt: row.created_at
  };
}

async function handleProjectExport(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id') ?? '';
  const project = await findProjectForExport(c.env.DB, id, ownerId);
  if (!project) return c.json({ error: 'not found' }, 404);
  const [submissions, uploads, reporterSettings, reporterContacts, reporterMessages] = await Promise.all([
    listSubmissionsForExport(c.env.DB, id),
    listUploadsForExport(c.env.DB, id),
    findReporterProject(c.env.DB, id),
    listReporterContactsForExport(c.env.DB, id),
    listReporterMessagesForExport(c.env.DB, id)
  ]);
  const media: Array<Awaited<ReturnType<typeof buildMediaEntry>>> = [];
  for (let i = 0; i < uploads.length; i += 50) {
    media.push(...await Promise.all(uploads.slice(i, i + 50).map((u) => buildMediaEntry(c.env, u))));
  }
  const body = {
    version: 1,
    exportedAt: new Date().toISOString(),
    project: {
      id: project.id,
      name: project.name,
      createdAt: project.created_at,
      domains: (project.domains ?? '').split(',').map((d) => d.trim()).filter(Boolean),
      archived: Number(project.archived ?? 0) === 1,
      notifications: {
        notifyNew: Number(project.notify_new ?? 1) === 1,
        notifyHighSeverity: Number(project.notify_high_severity ?? 1) === 1,
        notifyFailedDistill: Number(project.notify_failed_distill ?? 1) === 1,
        notifyEveryReport: Number(reporterSettings?.notify_every_report ?? 1) === 1
      },
      settings: {
        aiSettings: parseJsonOr<Record<string, unknown> | null>(project.ai_settings, null),
        distillEnabled: Number(project.distill_enabled ?? 1) === 1,
        showBranding: Number(project.show_branding ?? 1) === 1,
        widgetTheme: parseJsonOr<Record<string, unknown> | null>(project.widget_theme, null),
        webhookUrl: project.webhook_url ?? null,
        turnstile: {
          sitekey: project.turnstile_sitekey ?? null,
          source: project.turnstile_source ?? 'auto',
          mode: project.turnstile_mode ?? 'invisible'
        },
        githubRepo: project.github_repo ?? null,
        fixMerges: { detect: Number(project.merge_detection ?? 1) === 1, markShipped: Number(project.mark_shipped_on_merge ?? 0) === 1 },
        githubLabels: (project.github_labels ?? '').split(',').map((l) => l.trim()).filter(Boolean),
        linearTeamId: project.linear_team_id ?? null,
        reporterContact: {
          enabled: Number(reporterSettings?.reporter_contact_enabled ?? 0) === 1,
          privacyUrl: reporterSettings?.reporter_privacy_url ?? null,
          fixedNotice: Number(reporterSettings?.reporter_fixed_notice ?? 1) === 1
        }
      }
    },
    submissions: submissions.map(exportSubmission),
    reporterContacts: reporterContacts.map((row) => ({
      submissionId: row.submission_id,
      email: c.get('workspaceRole') === 'owner' ? row.email : reporterMaskedEmail(row.email),
      consentVersion: row.consent_version,
      consentedAt: row.consented_at,
      ackSentAt: row.ack_sent_at,
      fixedSentAt: row.fixed_sent_at,
      unsubscribedAt: row.unsubscribed_at
    })),
    reporterMessages: reporterMessages.map((row) => ({ submissionId: row.submission_id, kind: row.kind, body: row.body, sentAt: row.sent_at })),
    media
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="testosaurus-project-${id}-export.json"`
    }
  });
}

export function mountProjectExportRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/projects/:id/export', handleProjectExport);
}
