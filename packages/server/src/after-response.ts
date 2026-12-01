import type { Context } from 'hono';
import { logError } from './log';

export async function runAfterResponse(c: Context, event: string, fields: Record<string, unknown>, work: () => Promise<void>): Promise<void> {
  const guarded = async (): Promise<void> => {
    try {
      await work();
    } catch (error) {
      logError(event, error, fields);
    }
  };
  let context: Context['executionCtx'] | null = null;
  try {
    context = c.executionCtx;
  } catch {
    context = null;
  }
  if (context) context.waitUntil(guarded());
  else await guarded();
}
