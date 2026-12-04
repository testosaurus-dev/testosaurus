import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-env';
import { costMicros, runDistillation } from './distill-pipeline';
import { changeIssue } from './issue-surface';
import { getIssueForSubmission } from './db/issue-groups';
import { applyPlanSync } from './db/billing';
import { findModel } from '@testosaurus/shared';
import type { Env } from './types';

const DEFAULT_MODEL = 'openai/gpt-4o-mini';
const DEEP_MODEL = 'google/gemini-2.5-flash';
const GATEWAY = 'https://gw.example.com/v1';
const MATCHING_OPENING = 'Compare a feedback occurrence';
const ROLE_SETTINGS = {
  roles: [{ slug: 'bug-investigator', label: 'Bug investigator', model: DEEP_MODEL }],
  categories: { bug: 'bug-investigator' }
};

const context = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

interface SentRequest {
  model: string;
  messages: Array<{ role: string; content: unknown }>;
}

interface UsageRow {
  key: string;
  units: number;
  meta: Record<string, unknown>;
}

function reportJson(severity: string, summary = 'Could not pay'): string {
  return JSON.stringify({ title: 'Checkout broken', category: 'bug', severity, summary, steps: ['clicked'] });
}

function stubGateway(answer: (request: SentRequest, index: number) => string | { content: string; finishReason: string }): ReturnType<typeof vi.fn> {
  const gateway = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body)) as SentRequest;
    const given = answer(request, gateway.mock.calls.length - 1);
    const { content, finishReason } = typeof given === 'string' ? { content: given, finishReason: 'stop' } : given;
    return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: finishReason }], usage: { prompt_tokens: 1500, completion_tokens: 300 } }), { status: 200 });
  });
  vi.stubGlobal('fetch', gateway);
  return gateway;
}

function sentModels(gateway: ReturnType<typeof vi.fn>): string[] {
  return gateway.mock.calls.map((call) => (JSON.parse(String((call[1] as RequestInit).body)) as SentRequest).model);
}

function pipelineEnv(db: D1Database): Env {
  return {
    DB: db,
    SCREENSHOTS: { get: async () => null },
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: vi.fn().mockResolvedValue(undefined) },
    LLM_GATEWAY_BASE_URL: GATEWAY,
    LLM_GATEWAY_KEY: 'sk-gateway',
    LLM_DEFAULT_MODEL: DEFAULT_MODEL,
    RESOURCE_INCLUDED_AI_FREE: '1000000000',
    RESOURCE_INCLUDED_AI_ENTERPRISE: '1000000000',
    ...SANDBOX_BILLING_ENV
  } as unknown as Env;
}

async function seedProject(db: D1Database, aiSettings: Record<string, unknown> | null = null): Promise<string> {
  const ownerId = await seedUser(db, 'owner@example.com', 'password123', 'Owner');
  if (aiSettings) await applyPlanSync(db, ownerId, 'enterprise', 'sub_pipeline');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, ai_settings) VALUES (?, ?, ?, ?, ?)')
    .bind('p1', ownerId, 'Demo', new Date().toISOString(), aiSettings ? JSON.stringify(aiSettings) : null)
    .run();
  return ownerId;
}

async function seedReport(db: D1Database, id: string, raw: string): Promise<void> {
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, 'p1', 'tok1', ?, ?, 'pending', ?)")
    .bind(id, raw, JSON.stringify(context), new Date().toISOString())
    .run();
}

async function usageRows(db: D1Database): Promise<UsageRow[]> {
  const rows = await db.prepare('SELECT idempotency_key, units, meta_json FROM usage_events WHERE resource = \'ai\' ORDER BY created_at, idempotency_key').all<{ idempotency_key: string; units: string; meta_json: string }>();
  return rows.results.map((row) => ({ key: row.idempotency_key, units: Number(row.units), meta: JSON.parse(row.meta_json) as Record<string, unknown> }));
}

async function storedReport(db: D1Database, id: string): Promise<Record<string, unknown>> {
  const row = await db.prepare('SELECT distilled FROM submissions WHERE id = ?').bind(id).first<{ distilled: string | null }>();
  return row?.distilled ? (JSON.parse(row.distilled) as Record<string, unknown>) : {};
}

async function distillState(db: D1Database, id: string): Promise<{ distill_state: string; distill_error: string | null } | null> {
  return db.prepare('SELECT distill_state, distill_error FROM submissions WHERE id = ?').bind(id).first();
}

function providerCostMicros(): number {
  const entry = findModel(DEFAULT_MODEL)!;
  return Math.round(1500 * entry.inMicrosPerTok + 300 * entry.outMicrosPerTok);
}

const charge = costMicros(DEFAULT_MODEL, { promptTokens: 1500, completionTokens: 300, estimated: false }, 1.05);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('stage-1 retry', () => {
  it('retries an unparseable first answer once, stores the valid analysis and charges both calls', async () => {
    const db = await createTestD1();
    await seedProject(db);
    await seedReport(db, 's1', 'Checkout does nothing');
    const gateway = stubGateway((_request, index) => (index === 0 ? 'Sorry, I cannot answer that.' : reportJson('high')));
    expect(await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db))).toEqual({ action: 'ack' });
    expect(gateway).toHaveBeenCalledTimes(2);
    expect(await distillState(db, 's1')).toEqual({ distill_state: 'done', distill_error: null });
    expect(await storedReport(db, 's1')).toMatchObject({ title: 'Checkout broken', severity: 'high' });
    const rows = await usageRows(db);
    expect(rows.map((row) => row.key)).toEqual(['distill:s1', 'distill:s1:retry']);
    expect(rows[0].units).toBe(charge);
    expect(rows[0].meta).toMatchObject({ stage: 'distillation', parseFailed: true, providerCostMicros: providerCostMicros() });
    expect(rows[0].meta.unbilled).toBeUndefined();
    expect(rows[1].units).toBe(charge);
    expect(rows[1].meta).toMatchObject({ stage: 'distillation-retry', model: DEFAULT_MODEL, providerCostMicros: providerCostMicros() });
    expect(rows[1].meta.parseFailed).toBeUndefined();
  });

  it('tells the retry that the previous answer could not be parsed instead of repeating the request', async () => {
    const db = await createTestD1();
    await seedProject(db);
    await seedReport(db, 's1', 'Checkout does nothing');
    const gateway = stubGateway((_request, index) => (index === 0 ? 'nope' : reportJson('low')));
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db));
    const [first, retry] = gateway.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)) as SentRequest);
    expect(retry.messages[0]).toEqual(first.messages[0]);
    expect(retry.messages[1].content).not.toEqual(first.messages[1].content);
    expect(String(retry.messages[1].content)).toContain('could not be parsed');
    expect(String(first.messages[1].content)).not.toContain('could not be parsed');
    expect(String(retry.messages[1].content)).toContain('Checkout does nothing');
  });

  it('does not retry an answer the token limit cut off', async () => {
    const db = await createTestD1();
    await seedProject(db);
    await seedReport(db, 's1', 'Checkout does nothing');
    const gateway = stubGateway(() => ({ content: '{"title":"Checkout broken","category":"bug","severity":"high","summary":"Could not', finishReason: 'length' }));
    expect(await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db))).toEqual({ action: 'ack' });
    expect(gateway).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toEqual({ distill_state: 'failed', distill_error: 'The AI response did not match the report format' });
    const rows = await usageRows(db);
    expect(rows.map((row) => row.key)).toEqual(['distill:s1']);
    expect(rows[0].units).toBe(charge);
    expect(rows[0].meta).toMatchObject({ truncated: true, parseFailed: true });
  });

  it('fails the analysis after exactly one retry when the second answer is unusable too', async () => {
    const db = await createTestD1();
    await seedProject(db);
    await seedReport(db, 's1', 'Checkout does nothing');
    const gateway = stubGateway(() => 'still not json');
    expect(await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db))).toEqual({ action: 'ack' });
    expect(gateway).toHaveBeenCalledTimes(2);
    expect(await distillState(db, 's1')).toEqual({ distill_state: 'failed', distill_error: 'The AI response did not match the report format' });
    const rows = await usageRows(db);
    expect(rows.map((row) => row.key)).toEqual(['distill:s1', 'distill:s1:retry']);
    expect(rows.map((row) => row.units)).toEqual([charge, charge]);
  });

  it('does not call the gateway again when the same message is delivered twice', async () => {
    const db = await createTestD1();
    await seedProject(db);
    await seedReport(db, 's1', 'Checkout does nothing');
    const gateway = stubGateway((_request, index) => (index === 0 ? 'nope' : reportJson('high')));
    const env = pipelineEnv(db);
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, env);
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, env);
    expect(gateway).toHaveBeenCalledTimes(2);
    expect((await usageRows(db)).map((row) => row.key)).toEqual(['distill:s1', 'distill:s1:retry']);
  });
});

describe('merging the deep stage', () => {
  function stageAnswers(stage1Severity: string, deepSeverity: string): (request: SentRequest) => string {
    return (request) => (request.model === DEEP_MODEL ? reportJson(deepSeverity, 'Deeper analysis') : reportJson(stage1Severity));
  }

  it('never raises the severity above the first stage', async () => {
    const db = await createTestD1();
    await seedProject(db, ROLE_SETTINGS);
    await seedReport(db, 's1', 'Checkout does nothing');
    const gateway = stubGateway(stageAnswers('medium', 'critical'));
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db));
    expect(sentModels(gateway)).toEqual([DEFAULT_MODEL, DEEP_MODEL]);
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'medium', summary: 'Deeper analysis' });
  });

  it('lets the deep stage lower the severity', async () => {
    const db = await createTestD1();
    await seedProject(db, ROLE_SETTINGS);
    await seedReport(db, 's1', 'Checkout does nothing');
    stubGateway(stageAnswers('high', 'low'));
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db));
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'low', summary: 'Deeper analysis' });
  });

  it('keeps the severity when the deep stage agrees', async () => {
    const db = await createTestD1();
    await seedProject(db, ROLE_SETTINGS);
    await seedReport(db, 's1', 'Checkout does nothing');
    stubGateway(stageAnswers('high', 'high'));
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, pipelineEnv(db));
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'high' });
  });
});

describe('deep stage on later analyses', () => {
  function answerAll(request: SentRequest): string {
    const opening = typeof request.messages[0].content === 'string' ? request.messages[0].content : '';
    if (opening.startsWith(MATCHING_OPENING)) {
      const candidates = (JSON.parse(String(request.messages[1].content)) as { candidates: Array<{ id: string }> }).candidates;
      return JSON.stringify({ issueId: candidates[0].id, confidence: 0.99, newEvidence: true, reason: 'Same checkout failure with a new condition' });
    }
    return request.model === DEEP_MODEL ? reportJson('high', 'Deeper analysis') : reportJson('high');
  }

  async function analysedOnce(): Promise<{ db: D1Database; env: Env; ownerId: string; gateway: ReturnType<typeof vi.fn> }> {
    const db = await createTestD1();
    const ownerId = await seedProject(db, ROLE_SETTINGS);
    await seedReport(db, 's1', 'Checkout does nothing');
    await seedReport(db, 's2', 'Pay button stays grey after entering the card');
    const gateway = stubGateway(answerAll);
    const env = pipelineEnv(db);
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context }, env);
    expect(sentModels(gateway)).toEqual([DEFAULT_MODEL, DEEP_MODEL]);
    return { db, env, ownerId, gateway };
  }

  it('runs the deep role again for a refresh and meters it under its own key', async () => {
    const { db, env, ownerId, gateway } = await analysedOnce();
    const issue = (await getIssueForSubmission(db, 's1'))!;
    await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    await runDistillation({ id: 's1', raw: 'Checkout does nothing', context, reason: 'refresh' }, env);
    expect(sentModels(gateway)).toEqual([DEFAULT_MODEL, DEEP_MODEL, DEFAULT_MODEL, DEEP_MODEL]);
    const deepKeys = (await usageRows(db)).map((row) => row.key).filter((key) => key.endsWith(':deep'));
    expect(deepKeys).toHaveLength(2);
    expect(new Set(deepKeys).size).toBe(2);
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'high', summary: 'Deeper analysis' });
  });

  it('does not run the deep role for an automatic evidence merge', async () => {
    const { db, env, gateway } = await analysedOnce();
    await runDistillation({ id: 's2', raw: 'Pay button stays grey after entering the card', context }, env);
    const models = sentModels(gateway);
    expect(models).toHaveLength(4);
    expect(models.filter((model) => model === DEEP_MODEL)).toHaveLength(1);
    const first = (await getIssueForSubmission(db, 's1'))!;
    const second = (await getIssueForSubmission(db, 's2'))!;
    expect(second.id).toBe(first.id);
    expect(second.evidence_revision).toBeGreaterThan(1);
    expect((await usageRows(db)).filter((row) => row.key.endsWith(':deep'))).toHaveLength(1);
  });
});

describe('report cap and model lock', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function seedAiReports(db: D1Database, ownerId: string, count: number): Promise<void> {
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai_reports', ?, ?, ?, '{}', ?)")
      .bind(crypto.randomUUID(), ownerId, new Date().toISOString().slice(0, 7), String(count), `seed:ai_reports:${ownerId}`, new Date().toISOString())
      .run();
  }

  async function stateOf(db: D1Database, id: string): Promise<{ distill_state: string; distill_error: string | null } | null> {
    return db.prepare('SELECT distill_state, distill_error FROM submissions WHERE id = ?').bind(id).first();
  }

  it('groups and stores the report without an AI call once a pro owner has 1,000 AI-sorted reports', async () => {
    const db = await createTestD1();
    const ownerId = await seedProject(db);
    await applyPlanSync(db, ownerId, 'pro', 'sub_cap');
    await seedAiReports(db, ownerId, 1_000);
    await seedReport(db, 's1', 'checkout is broken');
    const gateway = vi.fn();
    vi.stubGlobal('fetch', gateway);
    await runDistillation({ id: 's1', raw: 'checkout is broken', context }, pipelineEnv(db) as never);
    expect(gateway).not.toHaveBeenCalled();
    expect(await stateOf(db, 's1')).toEqual({ distill_state: 'skipped', distill_error: 'ai_report_cap' });
    const grouped = await db.prepare('SELECT issue_id FROM submissions WHERE id = ?').bind('s1').first<{ issue_id: string | null }>();
    expect(grouped?.issue_id).not.toBeNull();
  });

  it('counts one AI-sorted report per submission, never twice for the same one', async () => {
    const db = await createTestD1();
    const ownerId = await seedProject(db);
    await seedReport(db, 's1', 'checkout is broken');
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]}' } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200 })));
    await runDistillation({ id: 's1', raw: 'checkout is broken', context }, pipelineEnv(db) as never);
    await runDistillation({ id: 's1', raw: 'checkout is broken', context }, pipelineEnv(db) as never);
    const row = await db.prepare("SELECT COALESCE(SUM(CAST(units AS INTEGER)),0) AS n FROM usage_events WHERE owner_id = ? AND resource = 'ai_reports'").bind(ownerId).first<{ n: number }>();
    expect(row?.n).toBe(1);
  });

  it('sorts a free or pro owner with the standard model even when a stored choice names another', async () => {
    const db = await createTestD1();
    const ownerId = await seedProject(db);
    await db.prepare("UPDATE projects SET ai_settings = ? WHERE id = 'p1'").bind(JSON.stringify({ default: DEEP_MODEL, vision: DEEP_MODEL })).run();
    await seedReport(db, 's1', 'checkout is broken');
    const gateway = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]}' } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200 }));
    vi.stubGlobal('fetch', gateway);
    await runDistillation({ id: 's1', raw: 'checkout is broken', context }, pipelineEnv(db) as never);
    expect(sentModels(gateway)).toEqual([DEFAULT_MODEL]);
    expect(ownerId).toBeTruthy();
  });
});
