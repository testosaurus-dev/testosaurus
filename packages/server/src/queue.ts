import type { DistillMessage } from './types';
import type { Env } from './types';
import { runDistillation } from './distill-pipeline';
import { failDeadLetteredAnalysis } from './db/issue-groups';
import { logError, logFailure } from './log';
import { deliverFailedAnalysisWebhooks, sendDeadLetterAlert } from './notify';
import type { DeadLetterEntry } from './notify';

function isDeadLetterQueue(queue: string): boolean {
  return queue.endsWith('-dlq');
}

async function handleDeadLetters(batch: MessageBatch<DistillMessage>, env: Env): Promise<void> {
  const entries: DeadLetterEntry[] = [];
  for (const message of batch.messages) {
    const id = message.body.id;
    let outcome: string;
    let issueId: string | null = null;
    try {
      const failed = await failDeadLetteredAnalysis(env.DB, id);
      outcome = failed.outcome;
      issueId = failed.issueId;
    } catch (error) {
      outcome = 'error';
      logError('distill.dead_letter_failed', error, { id });
    }
    logFailure('distill.dead_lettered', { queue: batch.queue, id, result: outcome, attempt: message.body.attempt ?? null, deliveries: message.attempts });
    entries.push({ id, result: outcome });
    message.ack();
    if (outcome === 'issue_failed' || outcome === 'report_failed') await deliverFailedAnalysisWebhooks(env, message.body, issueId, true);
  }
  await sendDeadLetterAlert(env, entries);
}

export async function queueHandler(batch: MessageBatch<DistillMessage>, env: Env): Promise<void> {
  if (isDeadLetterQueue(batch.queue)) {
    await handleDeadLetters(batch, env);
    return;
  }
  for (const message of batch.messages) {
    try {
      const outcome = await runDistillation(message.body, env);
      if (outcome.action === 're-enqueue') await env.DISTILL_QUEUE.send({ ...message.body, attempt: outcome.attempt, leaseRetries: outcome.leaseRetries, leaseHolder: outcome.leaseHolder }, { delaySeconds: outcome.delaySeconds });
      message.ack();
    } catch (error) {
      logError('distill.message_failed', error, { id: message.body.id, deliveries: message.attempts });
      message.retry();
    }
  }
}
