import type { Context } from 'hono';
import type { ScheduledController } from '@cloudflare/workers-types';
import { errorText, logError, logFailure } from './log';
import type { Env } from './types';

export type CronTask = (env: Env, controller: ScheduledController) => Promise<unknown>;

export interface CronSchedule {
  name: string;
  maxAgeMs: number;
  parallel: boolean;
  tasks: Record<string, CronTask>;
}

interface CronRunRow {
  job: string;
  last_success_at: string | null;
}

function jobName(schedule: CronSchedule, task: string): string {
  return `${schedule.name}.${task}`;
}

async function recordCronRun(env: Env, job: string, error: string | null): Promise<void> {
  const now = new Date().toISOString();
  try {
    if (error === null) {
      await env.DB.prepare('INSERT INTO cron_job_runs (job, last_success_at) VALUES (?, ?) ON CONFLICT(job) DO UPDATE SET last_success_at = excluded.last_success_at')
        .bind(job, now)
        .run();
    } else {
      await env.DB.prepare('INSERT INTO cron_job_runs (job, last_error, last_error_at) VALUES (?, ?, ?) ON CONFLICT(job) DO UPDATE SET last_error = excluded.last_error, last_error_at = excluded.last_error_at')
        .bind(job, error, now)
        .run();
    }
  } catch (err) {
    logError('cron.record_failed', err, { job });
  }
}

export async function runCronJob(env: Env, job: string, run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
  } catch (err) {
    logError('cron.job_failed', err, { job });
    await recordCronRun(env, job, errorText(err));
    return false;
  }
  await recordCronRun(env, job, null);
  return true;
}

export async function runCronSchedule(schedule: CronSchedule, env: Env, controller: ScheduledController): Promise<void> {
  const jobs = Object.entries(schedule.tasks).map(([task, run]) => [jobName(schedule, task), () => run(env, controller)] as const);
  const failed: string[] = [];
  if (schedule.parallel) {
    const outcomes = await Promise.all(jobs.map(([job, run]) => runCronJob(env, job, run)));
    outcomes.forEach((ok, index) => {
      if (!ok) failed.push(jobs[index][0]);
    });
  } else {
    for (const [job, run] of jobs) {
      if (!(await runCronJob(env, job, run))) failed.push(job);
    }
  }
  if (failed.length > 0) throw new Error(`Cron jobs failed: ${failed.join(', ')}`);
}

function isStale(row: CronRunRow, maxAgeMs: number, now: number): boolean {
  const lastSuccess = row.last_success_at === null ? Number.NaN : Date.parse(row.last_success_at);
  return !Number.isFinite(lastSuccess) || now - lastSuccess > maxAgeMs;
}

export function cronHealthHandler(schedules: CronSchedule[]) {
  return async function cronHealth(c: Context<{ Bindings: Env }>): Promise<Response> {
    let rows: CronRunRow[];
    try {
      rows = (await c.env.DB.prepare('SELECT job, last_success_at FROM cron_job_runs').all<CronRunRow>()).results;
    } catch (err) {
      logError('cron.health_unavailable', err);
      return c.json({ ok: false }, 503);
    }
    const byJob = new Map(rows.map((row) => [row.job, row]));
    const now = Date.now();
    const stale: string[] = [];
    for (const schedule of schedules) {
      for (const task of Object.keys(schedule.tasks)) {
        const job = jobName(schedule, task);
        const row = byJob.get(job);
        if (row && isStale(row, schedule.maxAgeMs, now)) stale.push(job);
      }
    }
    if (stale.length > 0) logFailure('cron.stale', { jobs: stale });
    return c.json({ ok: stale.length === 0, staleCount: stale.length }, stale.length === 0 ? 200 : 503);
  };
}
