import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';
import { runDistillation } from './distill-pipeline';
import type { DistillOutcome } from './distill-pipeline';
import { changeIssue } from './issue-surface';
import { queueHandler } from './queue';
import { acquireProjectIssueLease, createIssueForSubmission, getIssueForSubmission, getIssueGroup, releaseProjectIssueLease } from './db/issue-groups';
import { createTestD1, seedUser } from './test-env';
import type { DistillMessage, Env } from './types';

const DEAD_LETTER_ERROR = 'Analysis could not finish. Use Re-analyze.';
const OK_REPORT = '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]}';
const HOOK_URL = 'https://hook.example.com/in';
const context: ContextSnapshot = {
  url: 'https://x.test/',
  title: 't',
  userAgent: 'ua',
  viewport: { width: 800, height: 600 },
  language: 'en',
  console: []
};

type Retry = Extract<DistillOutcome, { action: 're-enqueue' }>;

interface World {
  db: D1Database;
  env: Env;
  ownerId: string;
  send: ReturnType<typeof vi.fn>;
  hook: ReturnType<typeof vi.fn>;
}

let world: World;
let logs: ReturnType<typeof vi.spyOn>;

function loggedEvents(): string[] {
  return logs.mock.calls.flatMap((call: unknown[]) => {
    try {
      return [String((JSON.parse(String(call[0])) as { event: string }).event)];
    } catch {
      return [];
    }
  });
}

async function createWorld(): Promise<World> {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, webhook_url, webhook_secret) VALUES (?, ?, ?, ?, ?, ?)').bind('p1', ownerId, 'Web app', new Date().toISOString(), HOOK_URL, 'a2V5').run();
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES ('s1', 'p1', 'token', 'feedback', ?, 'pending', ?)")
    .bind(JSON.stringify(context), new Date().toISOString())
    .run();
  const send = vi.fn(async () => undefined);
  const hook = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).startsWith('https://hook.example.com')) return hook(input, init);
    return new Response(JSON.stringify({ choices: [{ message: { content: OK_REPORT } }] }), { status: 200 });
  }));
  const env = {
    DB: db,
    SCREENSHOTS: { get: async () => null },
    DISTILL_QUEUE: { send },
    LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1',
    LLM_GATEWAY_KEY: 'sk-test',
    LLM_DEFAULT_MODEL: 'openai/gpt-4o-mini'
  } as unknown as Env;
  return { db, env, ownerId, send, hook };
}

async function drive(start: DistillMessage, limit = 60): Promise<{ retries: Retry[]; final: DistillOutcome | null; messages: DistillMessage[] }> {
  const retries: Retry[] = [];
  const messages: DistillMessage[] = [];
  let message = start;
  for (let run = 0; run < limit; run += 1) {
    messages.push(message);
    const outcome = await runDistillation(message, world.env);
    if (outcome.action !== 're-enqueue') return { retries, final: outcome, messages };
    retries.push(outcome);
    message = { ...message, attempt: outcome.attempt, leaseRetries: outcome.leaseRetries, leaseHolder: outcome.leaseHolder };
  }
  return { retries, final: null, messages };
}

async function passLeaseToNewHolder(): Promise<string> {
  await world.db.prepare("DELETE FROM issue_group_leases WHERE project_id = 'p1'").run();
  return (await acquireProjectIssueLease(world.db, 'p1'))!.token;
}

async function issueBeingAnalyzed(): Promise<string> {
  const lease = (await acquireProjectIssueLease(world.db, 'p1'))!;
  const issue = await createIssueForSubmission(world.db, { lease, submissionId: 's1', fingerprint: 'fp-s1', reason: 'No confident match to an open issue' });
  await releaseProjectIssueLease(world.db, lease);
  await world.db.prepare("UPDATE issue_groups SET distill_state = 'processing' WHERE id = ?").bind(issue.id).run();
  await world.db.prepare("UPDATE submissions SET distill_state = 'processing' WHERE id = 's1'").run();
  return issue.id;
}

function hookEvents(): string[] {
  return world.hook.mock.calls.map((call) => (JSON.parse(String((call[1] as RequestInit).body)) as { event: string }).event);
}

beforeEach(async () => {
  logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  world = await createWorld();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a project lease that stays busy', () => {
  it('retries with growing delays at the same attempt and then stops', async () => {
    expect(await acquireProjectIssueLease(world.db, 'p1')).not.toBeNull();
    const { retries, final } = await drive({ id: 's1', raw: 'feedback', context });
    expect(final).toEqual({ action: 'ack' });
    expect(retries.length).toBeGreaterThan(0);
    expect(retries.length).toBeLessThanOrEqual(15);
    expect(retries.every((retry) => retry.attempt === 0)).toBe(true);
    expect(retries[0].delaySeconds).toBe(5);
    const delays = retries.map((retry) => retry.delaySeconds);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(Math.max(...delays)).toBeLessThanOrEqual(60);
    expect(retries.map((retry) => retry.leaseRetries)).toEqual(retries.map((_, index) => index + 1));
    expect(delays.reduce((sum, delay) => sum + delay, 0)).toBeGreaterThanOrEqual(300);
  });

  it('leaves the report failed with the Re-analyze message, logs once and announces the failure once', async () => {
    expect(await acquireProjectIssueLease(world.db, 'p1')).not.toBeNull();
    await drive({ id: 's1', raw: 'feedback', context });
    expect(await world.db.prepare('SELECT distill_state, distill_error FROM submissions WHERE id = ?').bind('s1').first()).toEqual({ distill_state: 'failed', distill_error: DEAD_LETTER_ERROR });
    expect(loggedEvents().filter((event) => event === 'distill.lease_retries_exhausted')).toHaveLength(1);
    expect(hookEvents()).toEqual(['submission.distill_failed', 'submission.new']);
  });

  it('analyzes normally once the lease is free, whatever the retry count says', async () => {
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, leaseRetries: 99 }, world.env)).toEqual({ action: 'ack' });
    expect(await world.db.prepare('SELECT distill_state FROM submissions WHERE id = ?').bind('s1').first()).toEqual({ distill_state: 'done' });
    expect(loggedEvents()).not.toContain('distill.lease_retries_exhausted');
  });

  it('carries the retry count and the holder it waits for through the queue and starts the budget over after a real failure', async () => {
    const lease = await acquireProjectIssueLease(world.db, 'p1');
    const message = { id: 'm1', timestamp: new Date(), body: { id: 's1', raw: 'feedback', context, leaseRetries: 2, leaseHolder: lease!.token }, attempts: 1, ack: vi.fn(), retry: vi.fn() };
    await queueHandler({ queue: 'testosaurus-distill', messages: [message], ackAll: vi.fn(), retryAll: vi.fn() } as never, world.env);
    expect(world.send).toHaveBeenCalledWith({ id: 's1', raw: 'feedback', context, attempt: 0, leaseRetries: 3, leaseHolder: lease!.token }, { delaySeconds: 20 });
    expect(message.ack).toHaveBeenCalled();
    await world.db.prepare('DELETE FROM issue_group_leases WHERE token = ?').bind(lease!.token).run();
    world.send.mockClear();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('gateway down');
    }));
    await queueHandler({ queue: 'testosaurus-distill', messages: [{ ...message, body: { ...message.body, leaseRetries: 3 } }], ackAll: vi.fn(), retryAll: vi.fn() } as never, world.env);
    const [sent] = world.send.mock.calls[0] as unknown as [DistillMessage];
    expect(sent.attempt).toBe(1);
    expect(sent.leaseRetries ?? 0).toBe(0);
    expect(sent.leaseHolder).toBeUndefined();
  });
});

describe('a project lease passed from one analysis to the next', () => {
  it('keeps waiting while other analyses make progress, however long the queue ahead is, and then analyzes the report', async () => {
    let message: DistillMessage = { id: 's1', raw: 'feedback', context };
    const holders = new Set<string>();
    for (let turn = 0; turn < 30; turn += 1) {
      holders.add(await passLeaseToNewHolder());
      const outcome = await runDistillation(message, world.env);
      expect(outcome.action).toBe('re-enqueue');
      const retry = outcome as Retry;
      expect(retry.attempt).toBe(0);
      expect(retry.leaseRetries).toBe(1);
      expect(retry.delaySeconds).toBe(5);
      message = { ...message, attempt: retry.attempt, leaseRetries: retry.leaseRetries, leaseHolder: retry.leaseHolder };
    }
    expect(holders.size).toBe(30);
    await world.db.prepare('DELETE FROM issue_group_leases').run();
    expect(await runDistillation(message, world.env)).toEqual({ action: 'ack' });
    expect(await world.db.prepare('SELECT distill_state, distill_error FROM submissions WHERE id = ?').bind('s1').first()).toEqual({ distill_state: 'done', distill_error: null });
    expect(loggedEvents()).not.toContain('distill.lease_retries_exhausted');
    expect(hookEvents()).toEqual(['submission.new']);
  });

  it('starts the wait over when a different holder has the lease than the one seen last time', async () => {
    const holder = await passLeaseToNewHolder();
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, leaseRetries: 7, leaseHolder: 'earlier-holder' }, world.env)).toEqual({ action: 're-enqueue', attempt: 0, delaySeconds: 5, leaseRetries: 1, leaseHolder: holder });
  });

  it('keeps counting while the same holder keeps the lease', async () => {
    const holder = await passLeaseToNewHolder();
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, leaseRetries: 7, leaseHolder: holder }, world.env)).toEqual({ action: 're-enqueue', attempt: 0, delaySeconds: 60, leaseRetries: 8, leaseHolder: holder });
  });

  it('does not fail an analysis that the lease holder is running on the same issue', async () => {
    const issueId = await issueBeingAnalyzed();
    const holder = await passLeaseToNewHolder();
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, leaseRetries: 99, leaseHolder: holder }, world.env)).toEqual({ action: 'ack' });
    expect(await getIssueGroup(world.db, issueId)).toMatchObject({ distill_state: 'processing', distill_error: null });
    expect(await world.db.prepare('SELECT distill_state FROM submissions WHERE id = ?').bind('s1').first()).toEqual({ distill_state: 'processing' });
    expect(hookEvents()).toEqual([]);
    expect(loggedEvents().filter((event) => event === 'distill.lease_retries_exhausted')).toHaveLength(1);
  });
});

describe('a project lease lost during the analysis', () => {
  function expireLeaseDuringAnalysis(): void {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith('https://hook.example.com')) return world.hook(input, init);
      await world.db.prepare('UPDATE issue_group_leases SET expires_at = 0').run();
      return new Response(JSON.stringify({ choices: [{ message: { content: OK_REPORT } }] }), { status: 200 });
    }));
  }

  it('stops retrying after the same bounded budget and leaves the issue failed and re-analyzable', async () => {
    expireLeaseDuringAnalysis();
    const { retries, final } = await drive({ id: 's1', raw: 'feedback', context });
    expect(final).toEqual({ action: 'ack' });
    expect(retries.length).toBeGreaterThan(0);
    expect(retries.length).toBeLessThanOrEqual(15);
    expect(retries.every((retry) => retry.attempt === 0)).toBe(true);
    expect(loggedEvents().filter((event) => event === 'distill.lease_retries_exhausted')).toHaveLength(1);
    const issue = (await getIssueForSubmission(world.db, 's1'))!;
    expect(issue).toMatchObject({ distill_state: 'failed', distill_error: DEAD_LETTER_ERROR });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: OK_REPORT } }] }), { status: 200 })));
    await changeIssue(world.env, world.ownerId, issue.id, issue.revision, { refresh: true });
    expect(world.send).toHaveBeenCalledTimes(1);
    expect((await getIssueForSubmission(world.db, 's1'))!.distill_state).toBe('pending');
  });
});
