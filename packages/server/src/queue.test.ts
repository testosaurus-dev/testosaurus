import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';
import { processMessage, runDistillation } from './distill-pipeline';
import { changeIssue } from './issue-surface';
import { IssueWorkflowBusyError } from './issue-workflows';
import { signPayload } from './notify';
import { queueHandler } from './queue';
import { createTestD1, seedUser } from './test-env';
import { acquireProjectIssueLease, createIssueForSubmission, getIssueForSubmission, getIssueGroup, markIssueAnalyzing, releaseProjectIssueLease } from './db/issue-groups';
import type { Env } from './types';

const codingStart = vi.hoisted(() => vi.fn());

vi.mock('./coding-runs', () => ({ startAutomaticCodingRuns: codingStart }));

const context: ContextSnapshot = {
  url: 'https://x.test/',
  title: 't',
  userAgent: 'ua',
  viewport: { width: 800, height: 600 },
  language: 'en',
  console: []
};

const HOOK_URL = 'https://hook.example.com/in';
const HOOK_SECRET = 'a2V5';
const DEAD_LETTER_ERROR = 'Analysis could not finish. Use Re-analyze.';
const DEEP_MODEL = 'google/gemini-2.5-flash';

function reportContent(severity: string, route: string | null = null): string {
  return `{"title":"Checkout broken","category":"bug","severity":"${severity}","summary":"Could not pay","steps":["clicked"]${route ? `,"route":"${route}"` : ''}}`;
}

const okContent = reportContent('high');
const deepContent = '{"title":"Checkout broken","category":"bug","severity":"high","summary":"Payment fails","suggested_cause":"Unhandled rejection","steps":["clicked","observed"]}';

interface SeedOptions {
  submissionId?: string;
  projectId?: string;
  context?: ContextSnapshot;
  webhookUrl?: string;
  webhookSecret?: string;
  notifyFailedDistill?: number;
  notifyEveryReport?: number;
  distillError?: string;
  aiSettings?: Record<string, unknown>;
}

interface SubmissionState {
  distill_state: string;
  distill_error: string | null;
  distilled: string | null;
}

async function seedSubmission(db: D1Database, options: SeedOptions = {}): Promise<string> {
  const submissionId = options.submissionId ?? 's1';
  const projectId = options.projectId ?? 'p1';
  const ownerId = await seedUser(db, `owner-${projectId}@example.com`, 'password123', 'Owner');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, webhook_url, webhook_secret, notify_failed_distill, ai_settings, notify_every_report) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(projectId, ownerId, 'Demo', now, options.webhookUrl ?? null, options.webhookSecret ?? null, options.notifyFailedDistill ?? 1, options.aiSettings ? JSON.stringify(options.aiSettings) : null, options.notifyEveryReport ?? 0)
    .run();
  await seedReport(db, { submissionId, projectId, context: options.context, distillError: options.distillError });
  return ownerId;
}

async function seedReport(db: D1Database, options: { submissionId: string; projectId?: string; context?: ContextSnapshot; distillError?: string }): Promise<void> {
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, distill_error, created_at) VALUES (?, ?, 'tok-1', ?, ?, 'pending', ?, ?)")
    .bind(options.submissionId, options.projectId ?? 'p1', `feedback ${options.submissionId}`, JSON.stringify(options.context ?? context), options.distillError ?? null, new Date().toISOString())
    .run();
}

async function submissionState(db: D1Database, id = 's1'): Promise<SubmissionState | null> {
  return db.prepare('SELECT distill_state, distill_error, distilled FROM submissions WHERE id = ?').bind(id).first<SubmissionState>();
}

async function issueState(db: D1Database, submissionId = 's1'): Promise<{ distill_state: string; distill_error: string | null } | null> {
  return db.prepare('SELECT g.distill_state, g.distill_error FROM issue_groups g JOIN submissions s ON s.issue_id = g.id WHERE s.id = ?').bind(submissionId).first();
}

function makeEnv(db: D1Database | null, overrides: Partial<Env> & Record<string, unknown> = {}): Env {
  return {
    DB: db,
    SCREENSHOTS: { get: vi.fn().mockResolvedValue(null) },
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: vi.fn().mockResolvedValue(undefined) },
    LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1',
    LLM_GATEWAY_KEY: 'sk-test',
    LLM_DEFAULT_MODEL: 'openai/gpt-4o-mini',
    ...overrides
  } as unknown as Env;
}

function llmResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}

function okFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockImplementation(async () => llmResponse(okContent));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function failFetch(): void {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('llm down')));
}

interface Network {
  llm: ReturnType<typeof vi.fn>;
  hook: ReturnType<typeof vi.fn>;
  answer(content: string): void;
}

function stubNetwork(options: { content?: string; hookStatus?: number; llmError?: boolean } = {}): Network {
  let content = options.content ?? okContent;
  const llm = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
    if (options.llmError) throw new Error('llm down');
    return llmResponse(content);
  });
  const hook = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(null, { status: options.hookStatus ?? 200 }));
  vi.stubGlobal('fetch', vi.fn((input: string | URL | Request, init?: RequestInit) => (String(input).startsWith('https://hook.example.com') ? hook(input, init) : llm(input, init))));
  return { llm, hook, answer: (next) => { content = next; } };
}

function postedEvents(hook: ReturnType<typeof vi.fn>): Array<Record<string, unknown>> {
  return hook.mock.calls.map((call) => JSON.parse((call[1] as RequestInit).body as string) as Record<string, unknown>);
}

function queueMessage(body: { id: string; raw: string; context: ContextSnapshot; attempt?: number }) {
  return { id: 'm1', timestamp: new Date(), body, attempts: 1, ack: vi.fn(), retry: vi.fn() };
}

function deadLetter(id: string) {
  return queueMessage({ id, raw: 'feedback', context });
}

function flakyDb(db: D1Database): { db: D1Database; failWhen(predicate: (sql: string) => boolean): void } {
  let failing: (sql: string) => boolean = () => false;
  const proxy = new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql: string) => {
          if (failing(sql)) throw new Error('d1 down');
          return target.prepare(sql);
        };
      }
      if (property === 'batch') {
        return (statements: Parameters<D1Database['batch']>[0]) => (failing('batch') ? Promise.reject(new Error('d1 down')) : target.batch(statements));
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
  return { db: proxy, failWhen: (predicate) => { failing = predicate; } };
}

function loggedEvents(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return spy.mock.calls.flatMap((call) => {
    try {
      return [JSON.parse(String(call[0])) as Record<string, unknown>];
    } catch {
      return [];
    }
  });
}

beforeEach(() => {
  codingStart.mockReset();
  codingStart.mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('processMessage', () => {
  it('returns a report without a screenshot', async () => {
    okFetch();
    const result = await processMessage({ id: 's1', raw: 'feedback', context }, makeEnv(null), 'openai/gpt-4o-mini');
    expect(result.report?.category).toBe('bug');
    expect(result.model).toBe('openai/gpt-4o-mini');
  });

  it('fetches the screenshot and passes a dataUrl when screenshotRef is present', async () => {
    const get = vi.fn().mockResolvedValue({ arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer });
    const fetchMock = okFetch();
    const env = makeEnv(null, { SCREENSHOTS: { get } as unknown as Env['SCREENSHOTS'] });
    const result = await processMessage(
      { id: 's1', raw: 'feedback', context: { ...context, screenshotRef: 'shots/demo/x.png' } },
      env,
      'openai/gpt-4o-mini'
    );
    expect(get).toHaveBeenCalledWith('shots/demo/x.png');
    expect(result.report?.category).toBe('bug');
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as { messages: Array<{ content: Array<{ image_url?: { url: string } }> }> };
    expect(body.messages[1].content.find((part) => part.image_url)?.image_url?.url).toContain('data:image/png;base64,');
  });
});

describe('runDistillation', () => {
  it('acks without calling the llm when the submission row is gone', async () => {
    const db = await createTestD1();
    const fetchMock = okFetch();
    expect(await runDistillation({ id: 'missing', raw: 'feedback', context }, makeEnv(db))).toEqual({ action: 'ack' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('acks and updates distilled on success', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    okFetch();
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    expect(outcome).toEqual({ action: 'ack' });
    const state = await submissionState(db);
    expect(JSON.parse(state?.distilled ?? 'null')).toMatchObject({ title: 'Checkout broken', category: 'bug' });
  });

  it('acks and marks failed when distill returns null', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => llmResponse('garbage')));
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    expect(outcome).toEqual({ action: 'ack' });
    const state = await submissionState(db);
    expect(state?.distill_state).toBe('failed');
    expect(state?.distill_error).toBe('The AI response did not match the report format');
  });

  it('writes done state and clears error on success', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { distillError: 'previous failure' });
    okFetch();
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    const state = await submissionState(db);
    expect(state?.distill_state).toBe('done');
    expect(state?.distill_error).toBeNull();
  });

  it('sends a high-severity email alert to the project owner', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    okFetch();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] }));
    expect(send).toHaveBeenCalledTimes(1);
    const [input] = send.mock.calls[0] as [{ to: string; subject: string }];
    expect(input.to).toBe('owner-p1@example.com');
    expect(input.subject).toContain('[High]');
  });

  it('sends the new-report email instead of the high-severity one when every-report is on', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { notifyEveryReport: 1 });
    okFetch();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] }));
    expect(send).toHaveBeenCalledTimes(1);
    const [input] = send.mock.calls[0] as [{ to: string; subject: string }];
    expect(input.to).toBe('owner-p1@example.com');
    expect(input.subject).toMatch(/^\[high\] New report on Demo: /);
  });
});

describe('analysis side effects', () => {
  it('acks, alerts once, starts coding runs and posts once when the customer endpoint answers 400', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork({ content: reportContent('critical'), hookStatus: 400 });
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] }));
    expect(outcome).toEqual({ action: 'ack' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(codingStart).toHaveBeenCalledWith(expect.anything(), 's1');
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('sends the alert, then starts coding runs, then delivers the webhook', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const order: string[] = [];
    const { hook } = stubNetwork();
    hook.mockImplementation(async () => {
      order.push('webhook');
      return new Response(null, { status: 200 });
    });
    codingStart.mockImplementation(async () => {
      order.push('coding');
    });
    const send = vi.fn().mockImplementation(async () => {
      order.push('alert');
      return { messageId: 'm1' };
    });
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] }));
    expect(order).toEqual(['alert', 'coding', 'webhook']);
  });

  it('gives the webhook request an abort signal', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork();
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    expect((hook.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it('posts the webhook once when the same message runs twice and never calls the llm again', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { llm, hook } = stubNetwork();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env)).toEqual({ action: 'ack' });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env)).toEqual({ action: 'ack' });
    expect(llm).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the outcome and the logs when the webhook endpoint is unreachable', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork();
    hook.mockRejectedValue(new Error('connect refused'));
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db))).toEqual({ action: 'ack' });
    expect(loggedEvents(logs).filter((event) => event.event === 'webhook.delivery_failed')).toHaveLength(1);
    expect((await submissionState(db))?.distill_state).toBe('done');
  });

  it('posts the webhook once when the coding start is busy and the message is re-enqueued, then skips the alert and the post', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork();
    codingStart.mockRejectedValueOnce(new IssueWorkflowBusyError());
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env)).toEqual({ action: 're-enqueue', attempt: 1, delaySeconds: 5 });
    expect(hook).toHaveBeenCalledTimes(1);
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 1 }, env)).toEqual({ action: 'ack' });
    expect(hook).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('stops re-enqueuing a busy coding start after a bounded number of attempts and still posts the webhook', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork();
    codingStart.mockRejectedValue(new IssueWorkflowBusyError());
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = makeEnv(db);
    let message: { id: string; raw: string; context: ContextSnapshot; attempt?: number } = { id: 's1', raw: 'feedback', context };
    const attempts: number[] = [];
    for (let run = 0; run < 100; run++) {
      const outcome = await runDistillation(message, env);
      if (outcome.action !== 're-enqueue') {
        expect(outcome).toEqual({ action: 'ack' });
        break;
      }
      expect(outcome.attempt).toBe((message.attempt ?? 0) + 1);
      attempts.push(outcome.attempt);
      message = { ...message, attempt: outcome.attempt };
    }
    expect(attempts.length).toBeGreaterThan(0);
    expect(attempts.length).toBeLessThan(100);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(loggedEvents(logs).some((event) => event.event === 'coding.auto_start_busy_exhausted')).toBe(true);
  });

  it('sends one email for a first critical analysis', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    stubNetwork({ content: reportContent('critical') });
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] }));
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0][0] as { subject: string }).subject).toContain('[Critical]');
  });

  it('does not email again when a re-analysis stays high, and emails once when it rises to critical', async () => {
    const db = await createTestD1();
    const ownerId = await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const network = stubNetwork({ content: reportContent('high') });
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env);
    expect(send).toHaveBeenCalledTimes(1);
    const reanalyze = async (): Promise<void> => {
      const issue = (await getIssueForSubmission(db, 's1'))!;
      await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
      await runDistillation({ id: 's1', raw: 'feedback', context, reason: 'refresh' }, env);
    };
    await reanalyze();
    expect(send).toHaveBeenCalledTimes(1);
    network.answer(reportContent('critical'));
    await reanalyze();
    expect(send).toHaveBeenCalledTimes(2);
    expect((send.mock.calls[1][0] as { subject: string }).subject).toContain('[Critical]');
    expect(network.hook).toHaveBeenCalledTimes(1);
  });
});

describe('failed analysis webhook', () => {
  it('posts a signed submission.distill_failed without error text, then submission.new with a null report, on the final failed attempt', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork({ llmError: true });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(db))).toEqual({ action: 'ack' });
    expect(postedEvents(hook).map((payload) => payload.event)).toEqual(['submission.distill_failed', 'submission.new']);
    const issueId = (await getIssueForSubmission(db, 's1'))!.id;
    const [url, init] = hook.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(HOOK_URL);
    const body = init.body as string;
    const payload = JSON.parse(body) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['event', 'id', 'issue_id', 'ts']);
    expect(payload).toMatchObject({ event: 'submission.distill_failed', id: 's1', issue_id: issueId });
    expect(body).not.toContain('llm down');
    expect((init.headers as Record<string, string>)['x-testosaurus-signature']).toBe(await signPayload(HOOK_SECRET, body));
    expect(postedEvents(hook)[1]).toMatchObject({ event: 'submission.new', id: 's1', issue_id: issueId, distilled: null });
  });

  it('posts only submission.new when notify_failed_distill is off and never reads DISTILL_FAILURE_WEBHOOK', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET, notifyFailedDistill: 0 });
    const { hook } = stubNetwork({ llmError: true });
    const env = makeEnv(db, { DISTILL_FAILURE_WEBHOOK: 'https://hook.example.com/operator' });
    await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, env);
    expect((await submissionState(db))?.distill_state).toBe('failed');
    expect(postedEvents(hook).map((payload) => payload.event)).toEqual(['submission.new']);
  });

  it('posts to the project webhook and not to DISTILL_FAILURE_WEBHOOK when the toggle is on', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork({ llmError: true });
    await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(db, { DISTILL_FAILURE_WEBHOOK: 'https://hook.example.com/operator' }));
    expect(new Set(hook.mock.calls.map((call) => String(call[0])))).toEqual(new Set([HOOK_URL]));
  });

  it('does not post again when the issue is already failed', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork({ llmError: true });
    const env = makeEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, env);
    await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, env);
    expect((await submissionState(db))?.distill_state).toBe('failed');
    expect(postedEvents(hook).map((payload) => payload.event)).toEqual(['submission.distill_failed', 'submission.new']);
  });

  it('posts the failure event and then submission.new with a null report and a null issue for a report that never reached grouping', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork();
    const flaky = flakyDb(db);
    flaky.failWhen((sql) => sql.includes('issue_fingerprints'));
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(flaky.db))).toEqual({ action: 'ack' });
    expect(postedEvents(hook).map((payload) => [payload.event, payload.issue_id])).toEqual([['submission.distill_failed', null], ['submission.new', null]]);
  });

  it('posts only the failure event when a Re-analyze fails for good', async () => {
    const db = await createTestD1();
    const ownerId = await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const network = stubNetwork();
    const env = makeEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env);
    const issue = (await getIssueForSubmission(db, 's1'))!;
    await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    vi.stubGlobal('fetch', vi.fn((input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith('https://hook.example.com')) return network.hook(input, init);
      throw new Error('llm down');
    }));
    await runDistillation({ id: 's1', raw: 'feedback', context, reason: 'refresh', attempt: 2 }, env);
    expect(postedEvents(network.hook).map((payload) => payload.event)).toEqual(['submission.new', 'submission.distill_failed']);
    expect((await issueState(db))?.distill_state).toBe('failed');
  });

  it('posts the failure event and then submission.new with a null report for an unusable answer', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork({ content: 'garbage' });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db))).toEqual({ action: 'ack' });
    expect(postedEvents(hook).map((payload) => payload.event)).toEqual(['submission.distill_failed', 'submission.new']);
    expect(postedEvents(hook)[1].distilled).toBeNull();
  });

  it('starts coding runs before it posts the failure event of an unusable re-analysis', async () => {
    const db = await createTestD1();
    const ownerId = await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const network = stubNetwork();
    const env = makeEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env);
    const issue = (await getIssueForSubmission(db, 's1'))!;
    await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    network.answer('garbage');
    const order: string[] = [];
    codingStart.mockImplementation(async () => {
      order.push('coding');
    });
    network.hook.mockImplementation(async () => {
      order.push('webhook');
      return new Response(null, { status: 200 });
    });
    await runDistillation({ id: 's1', raw: 'feedback', context, reason: 'refresh' }, env);
    expect(order).toEqual(['coding', 'webhook']);
  });

  it('fails the issue and its reports on the last attempt even when the project lease expired during the analysis', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const hook = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith('https://hook.example.com')) return hook(input, init);
      await db.prepare('UPDATE issue_group_leases SET expires_at = 0').run();
      throw new Error('gateway timeout');
    }));
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(db))).toEqual({ action: 'ack' });
    expect(await issueState(db)).toEqual({ distill_state: 'failed', distill_error: 'gateway timeout' });
    expect(await submissionState(db)).toMatchObject({ distill_state: 'failed', distill_error: 'gateway timeout' });
    expect(postedEvents(hook).map((payload) => payload.event)).toEqual(['submission.distill_failed', 'submission.new']);
  });

  it('fails the issue of a report that was grouped before the failure was recorded', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    const { hook } = stubNetwork();
    const flaky = flakyDb(db);
    let committed = false;
    let lookupsToFail = 1;
    flaky.failWhen((sql) => {
      if (sql === 'batch') committed = true;
      if (committed && lookupsToFail > 0 && sql.includes('FROM issue_groups origin')) {
        lookupsToFail--;
        return true;
      }
      return false;
    });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(flaky.db))).toEqual({ action: 'ack' });
    expect(lookupsToFail).toBe(0);
    expect(await issueState(db)).toMatchObject({ distill_state: 'failed' });
    expect(await submissionState(db)).toMatchObject({ distill_state: 'failed' });
    expect(postedEvents(hook).map((payload) => payload.event)).toEqual(['submission.distill_failed', 'submission.new']);
  });
});

describe('analysis recovery', () => {
  it('analyzes text-only and drops the dead reference when the screenshot object is missing', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { context: { ...context, screenshotRef: 'shots/p1/x.png' } });
    const { llm } = stubNetwork();
    const get = vi.fn().mockResolvedValue(null);
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { SCREENSHOTS: { get } as unknown as Env['SCREENSHOTS'] }));
    expect(outcome).toEqual({ action: 'ack' });
    expect(get).toHaveBeenCalledWith('shots/p1/x.png');
    expect((await submissionState(db))?.distill_state).toBe('done');
    expect(String((llm.mock.calls[0] as [string, RequestInit])[1].body)).not.toContain('image_url');
    const stored = await db.prepare("SELECT json_extract(context, '$.screenshotRef') AS ref, json_extract(context, '$.url') AS url FROM submissions WHERE id = 's1'").first<{ ref: string | null; url: string }>();
    expect(stored).toEqual({ ref: null, url: 'https://x.test/' });
  });

  it('drops only the reference that is missing', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { context: { ...context, screenshotRef: 'shots/p1/x.png' } });
    await seedReport(db, { submissionId: 's2', context: { ...context, url: 'https://x.test/other', screenshotRef: 'shots/p1/other.png' } });
    stubNetwork();
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    const other = await db.prepare("SELECT json_extract(context, '$.screenshotRef') AS ref FROM submissions WHERE id = 's2'").first<{ ref: string | null }>();
    expect(other?.ref).toBe('shots/p1/other.png');
  });

  it('re-enqueues and keeps the screenshot reference when the R2 fetch throws instead of dropping it', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { context: { ...context, screenshotRef: 'shots/p1/x.png' } });
    okFetch();
    const get = vi.fn().mockRejectedValue(new Error('r2 down'));
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { SCREENSHOTS: { get } as unknown as Env['SCREENSHOTS'] }));
    expect(outcome).toEqual({ action: 're-enqueue', attempt: 1, delaySeconds: 300 });
    expect(get).toHaveBeenCalledWith('shots/p1/x.png');
    expect(await submissionState(db)).toMatchObject({ distill_state: 'pending', distill_error: 'r2 down' });
    const stored = await db.prepare("SELECT json_extract(context, '$.screenshotRef') AS ref FROM submissions WHERE id = 's1'").first<{ ref: string | null }>();
    expect(stored?.ref).toBe('shots/p1/x.png');
  });

  it('encodes the screenshot exactly as btoa does and reads it from R2 once for both stages', async () => {
    const db = await createTestD1();
    await seedSubmission(db, {
      context: { ...context, screenshotRef: 'shots/p1/big.png' },
      aiSettings: { roles: [{ slug: 'bug-investigator', label: 'Bug investigator', model: DEEP_MODEL }], categories: { bug: 'bug-investigator' } }
    });
    const bytes = new Uint8Array(2 * 1024 * 1024).map((_, index) => (index * 31 + 7) % 256);
    let reference = '';
    for (const byte of bytes) reference += String.fromCharCode(byte);
    const expectedUrl = `data:image/png;base64,${btoa(reference)}`;
    const get = vi.fn().mockResolvedValue({ arrayBuffer: async () => bytes.buffer });
    const llm = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const model = (JSON.parse(String(init?.body)) as { model: string }).model;
      return llmResponse(model === DEEP_MODEL ? deepContent : reportContent('high'));
    });
    vi.stubGlobal('fetch', vi.fn((input: string | URL | Request, init?: RequestInit) => llm(input, init)));
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db, { SCREENSHOTS: { get } as unknown as Env['SCREENSHOTS'] }))).toEqual({ action: 'ack' });
    expect(llm).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(1);
    for (const call of llm.mock.calls) {
      const body = JSON.parse(String(call[1]?.body)) as { messages: Array<{ content: Array<{ image_url?: { url: string } }> }> };
      expect(body.messages[1].content.find((part) => part.image_url)?.image_url?.url).toBe(expectedUrl);
    }
  });

  it('keeps the report and its issue pending with the error after a first-attempt throw', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    failFetch();
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    expect(outcome).toEqual({ action: 're-enqueue', attempt: 1, delaySeconds: 300 });
    expect(await submissionState(db)).toMatchObject({ distill_state: 'pending', distill_error: 'llm down' });
    expect(await issueState(db)).toEqual({ distill_state: 'pending', distill_error: 'llm down' });
  });

  it('waits longer before the last attempt', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    failFetch();
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 1 }, makeEnv(db));
    expect(outcome).toEqual({ action: 're-enqueue', attempt: 2, delaySeconds: 900 });
    expect((await submissionState(db))?.distill_state).toBe('pending');
  });

  it('fails the report and its issue and acks on the last attempt', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    failFetch();
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(db));
    expect(outcome).toEqual({ action: 'ack' });
    expect(await submissionState(db)).toMatchObject({ distill_state: 'failed', distill_error: 'llm down' });
    expect(await issueState(db)).toEqual({ distill_state: 'failed', distill_error: 'llm down' });
  });

  it('fails a report that never reached grouping on the last attempt', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    stubNetwork();
    const flaky = flakyDb(db);
    flaky.failWhen((sql) => sql.includes('issue_fingerprints'));
    expect(await runDistillation({ id: 's1', raw: 'feedback', context, attempt: 2 }, makeEnv(flaky.db))).toEqual({ action: 'ack' });
    expect(await submissionState(db)).toMatchObject({ distill_state: 'failed', distill_error: 'd1 down' });
  });

  it('contains throws from the failure bookkeeping and the lease release', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    const flaky = flakyDb(db);
    vi.stubGlobal('fetch', vi.fn(async () => {
      flaky.failWhen(() => true);
      throw new Error('llm down');
    }));
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(flaky.db))).resolves.toEqual({ action: 're-enqueue', attempt: 1, delaySeconds: 300 });
    expect(loggedEvents(logs).some((event) => event.event === 'distill.attempt_failed')).toBe(true);
  });
});

describe('queueHandler', () => {
  it('acks on an ack outcome', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    okFetch();
    const msg = queueMessage({ id: 's1', raw: 'feedback', context });
    await queueHandler({ queue: 'q', messages: [msg], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db));
    expect(msg.ack).toHaveBeenCalled();
    expect(msg.retry).not.toHaveBeenCalled();
  });

  it('re-enqueues and acks on a re-enqueue outcome', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    failFetch();
    const send = vi.fn().mockResolvedValue(undefined);
    const msg = queueMessage({ id: 's1', raw: 'feedback', context });
    await queueHandler({ queue: 'q', messages: [msg], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db, { DISTILL_QUEUE: { send } as unknown as Env['DISTILL_QUEUE'] }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ id: 's1', raw: 'feedback', context, attempt: 1 }, { delaySeconds: 300 });
    expect(msg.ack).toHaveBeenCalled();
    expect(msg.retry).not.toHaveBeenCalled();
  });

  it('retries the message that throws and still processes the next one', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    await seedReport(db, { submissionId: 's2', context: { ...context, url: 'https://x.test/second' } });
    const llm = vi.fn().mockRejectedValueOnce(new Error('llm down')).mockImplementation(async () => llmResponse(okContent));
    vi.stubGlobal('fetch', llm);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.fn().mockRejectedValueOnce(new Error('queue down'));
    const first = queueMessage({ id: 's1', raw: 'feedback', context });
    const second = queueMessage({ id: 's2', raw: 'feedback', context: { ...context, url: 'https://x.test/second' } });
    await queueHandler({ queue: 'q', messages: [first, second], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db, { DISTILL_QUEUE: { send } as unknown as Env['DISTILL_QUEUE'] }));
    expect(first.retry).toHaveBeenCalled();
    expect(first.ack).not.toHaveBeenCalled();
    expect(second.ack).toHaveBeenCalled();
    expect((await submissionState(db, 's2'))?.distill_state).toBe('done');
  });
});

describe('queueHandler dead letters', () => {
  const dlq = 'testosaurus-distill-dlq';

  async function stuckIssue(db: D1Database, submissionId: string): Promise<string> {
    const lease = await acquireProjectIssueLease(db, 'p1');
    const issue = await createIssueForSubmission(db, { lease: lease!, submissionId, fingerprint: `fp-${submissionId}`, reason: 'No confident match to an open issue' });
    await markIssueAnalyzing(db, { lease: lease!, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision });
    await releaseProjectIssueLease(db, lease!);
    return issue.id;
  }

  it('fails a stuck issue and an ungrouped report with the Re-analyze message, acks both and emails the operator once', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    await seedReport(db, { submissionId: 's2', context: { ...context, url: 'https://x.test/second' } });
    const issueId = await stuckIssue(db, 's1');
    expect((await issueState(db))?.distill_state).toBe('processing');
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const first = deadLetter('s1');
    const second = deadLetter('s2');
    await queueHandler({ queue: dlq, messages: [first, second], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'], OPERATOR_EMAIL: 'ops@x.test' }));
    expect(await issueState(db)).toEqual({ distill_state: 'failed', distill_error: DEAD_LETTER_ERROR });
    expect(await submissionState(db, 's1')).toMatchObject({ distill_state: 'failed', distill_error: DEAD_LETTER_ERROR });
    expect(await submissionState(db, 's2')).toMatchObject({ distill_state: 'failed', distill_error: DEAD_LETTER_ERROR });
    expect((await getIssueForSubmission(db, 's1'))?.id).toBe(issueId);
    expect(first.ack).toHaveBeenCalled();
    expect(second.ack).toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0][0] as { to: string }).to).toBe('ops@x.test');
    expect(loggedEvents(logs).filter((event) => event.event === 'distill.dead_lettered').map((event) => event.id)).toEqual(['s1', 's2']);
  });

  it('fails a stuck issue even while another worker holds a live project lease', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    await stuckIssue(db, 's1');
    const worker = await acquireProjectIssueLease(db, 'p1');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const msg = deadLetter('s1');
    await queueHandler({ queue: dlq, messages: [msg], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db));
    expect(await issueState(db)).toEqual({ distill_state: 'failed', distill_error: DEAD_LETTER_ERROR });
    expect(msg.ack).toHaveBeenCalled();
    await releaseProjectIssueLease(db, worker!);
  });

  it('posts the failure event and a null submission.new for each analysis it fails, and nothing for a finished one', async () => {
    const db = await createTestD1();
    await seedSubmission(db, { webhookUrl: HOOK_URL, webhookSecret: HOOK_SECRET });
    await seedReport(db, { submissionId: 's2', context: { ...context, url: 'https://x.test/second' } });
    await seedReport(db, { submissionId: 's3', context: { ...context, url: 'https://x.test/third' } });
    const issueId = await stuckIssue(db, 's1');
    await db.prepare("UPDATE submissions SET distill_state = 'done' WHERE id = 's3'").run();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { hook } = stubNetwork();
    const refresh = { ...deadLetter('s2'), body: { id: 's2', raw: 'feedback', context, reason: 'refresh' as const } };
    await queueHandler({ queue: dlq, messages: [deadLetter('s1'), refresh, deadLetter('s3')], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db));
    expect(postedEvents(hook).map((payload) => [payload.event, payload.id, payload.issue_id])).toEqual([
      ['submission.distill_failed', 's1', issueId],
      ['submission.new', 's1', issueId],
      ['submission.distill_failed', 's2', null]
    ]);
  });

  it('leaves a finished analysis alone and does not email without an operator address', async () => {
    const db = await createTestD1();
    await seedSubmission(db);
    okFetch();
    await runDistillation({ id: 's1', raw: 'feedback', context }, makeEnv(db));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const msg = deadLetter('s1');
    await queueHandler({ queue: dlq, messages: [msg], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db, { EMAIL: { send } as unknown as Env['EMAIL'] }));
    expect((await submissionState(db))?.distill_state).toBe('done');
    expect(msg.ack).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('acks a message whose report is gone', async () => {
    const db = await createTestD1();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const msg = deadLetter('missing');
    await queueHandler({ queue: dlq, messages: [msg], ackAll: vi.fn(), retryAll: vi.fn() } as never, makeEnv(db));
    expect(msg.ack).toHaveBeenCalled();
  });
});
