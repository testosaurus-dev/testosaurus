import type { Env } from './types';
import {
  claimFixedNotice,
  clearUnqualifiedFixedSightings,
  eraseReporterContactRows,
  findReporterProject,
  listDueFixedContacts,
  markFixedSightings
} from './db/reporter-contacts';
import { sendToReporter } from './reporter-email';
import { logError } from './log';

export const FIXED_NOTICES_PER_RUN = 50;
export const FIXED_GRACE_MS = 10 * 60_000;

export async function sendReporterFixedNotices(env: Env, now: Date = new Date()): Promise<number> {
  await clearUnqualifiedFixedSightings(env.DB);
  const due = await listDueFixedContacts(env.DB, new Date(now.getTime() - FIXED_GRACE_MS).toISOString(), FIXED_NOTICES_PER_RUN);
  await markFixedSightings(env.DB, now.toISOString());
  let sent = 0;
  for (const contact of due) {
    try {
      if (!(await claimFixedNotice(env.DB, contact.id, now.toISOString()))) continue;
      const project = await findReporterProject(env.DB, contact.project_id);
      if (!project) continue;
      if ((await sendToReporter(env, contact, project.name, { kind: 'fixed' }, crypto.randomUUID())) === 'sent') sent += 1;
    } catch (error) {
      logError('reporter.fixed_notice_failed', error, { contactId: contact.id });
    }
  }
  return sent;
}

export async function eraseReporterContacts(env: Pick<Env, 'DB'>, now: Date = new Date()): Promise<number> {
  return eraseReporterContactRows(env.DB, now);
}
