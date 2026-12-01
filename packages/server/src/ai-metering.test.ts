import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-env';
import { costMicros, runDistillation } from './distill-pipeline';
import { buildDeepenPrompt, buildPrompt, ceilingUsage } from './distill';
import { changeIssue } from './issue-surface';
import { getIssueForSubmission } from './db/issue-groups';
import { countUsageEvents, getRollup, setResourceSettings } from './db/metering';
import { getBillingState, applyPlanSync, addTopupCredit } from './db/billing';
import { currentPeriod } from './db/usage';
import { contextSnapshotSchema, distilledReportSchema, findModel } from '@testosaurus/shared';
import type { AiRoleSettings } from './project-settings';

const context = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

const distillOkContent = '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]}';
const GATEWAY = 'https://gw.example.com/v1';
const DEFAULT_MODEL = 'openai/gpt-4o-mini';
const WEBHOOK_URL = 'https://hook.example.com/incoming';

function expectedCostMicros(model: string, promptTokens = 1500, completionTokens = 300, multiplier = 1.05): number {
  const entry = findModel(model);
  if (!entry) throw new Error(`model missing from catalog: ${model}`);
  return Math.round((promptTokens * entry.inMicrosPerTok + completionTokens * entry.outMicrosPerTok) * multiplier);
}

const cost = expectedCostMicros(DEFAULT_MODEL);

function okLlmResponse(withUsage = true) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: distillOkContent } }],
      ...(withUsage ? { usage: { prompt_tokens: 1500, completion_tokens: 300 } } : {})
    }),
    { status: 200 }
  );
}

function stubFetch(llm: ReturnType<typeof vi.fn>, webhook: ReturnType<typeof vi.fn>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request, init?: RequestInit) =>
      String(input).startsWith(WEBHOOK_URL) ? webhook(input, init) : llm(input, init)
    )
  );
}

function distillEnv(db: D1Database, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    DB: db,
    SCREENSHOTS: { get: async () => null },
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: async () => undefined },
    LLM_GATEWAY_BASE_URL: GATEWAY,
    LLM_GATEWAY_KEY: 'sk-gateway',
    LLM_DEFAULT_MODEL: DEFAULT_MODEL,
    ...SANDBOX_BILLING_ENV,
    ...overrides
  };
}

async function seedOwner(db: D1Database, email: string, plan: 'free' | 'pro', balanceMicros = 0, webhook = false, aiSettings: Record<string, unknown> | null = null): Promise<string> {
  const ownerId = await seedUser(db, email, 'password123', 'Owner');
  if (plan === 'pro') await applyPlanSync(db, ownerId, 'pro', 'sub_distill');
  if (balanceMicros > 0) await addTopupCredit(db, ownerId, balanceMicros, `cs_${email}`);
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, webhook_url, webhook_secret, ai_settings) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('p1', ownerId, 'P', new Date().toISOString(), webhook ? WEBHOOK_URL : null, webhook ? 'a2V5' : null, aiSettings ? JSON.stringify(aiSettings) : null)
    .run();
  return ownerId;
}

function targetContext(submissionId: string, extra: { screenshotRef?: string } = {}): typeof context & { screenshotRef?: string } {
  return { ...context, url: `${context.url}/${submissionId}`, ...extra };
}

async function seedDistillTarget(db: D1Database, submissionId: string, extra: { screenshotRef?: string } = {}): Promise<void> {
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(submissionId, 'p1', 'tok1', 'feedback', JSON.stringify(targetContext(submissionId, extra)), 'pending', new Date().toISOString())
    .run();
}

async function distillState(db: D1Database, submissionId: string): Promise<string | null> {
  const row = (await db.prepare('SELECT distill_state FROM submissions WHERE id = ?').bind(submissionId).first()) as { distill_state?: string } | null;
  return row?.distill_state ?? null;
}

async function balanceOf(db: D1Database, ownerId: string): Promise<number> {
  return (await getBillingState(db, ownerId))?.balanceMicros ?? 0;
}

function eventMeta(db: D1Database, submissionId: string): Promise<Record<string, unknown>> {
  return (async () => {
    const row = (await db.prepare('SELECT meta_json FROM usage_events WHERE idempotency_key = ?').bind(`distill:${submissionId}`).first()) as { meta_json: string } | null;
    return row ? (JSON.parse(row.meta_json) as Record<string, unknown>) : {};
  })();
}

const DEEP_MODEL = 'google/gemini-2.5-flash';
const NON_VISION_MODEL = 'alibaba/qwen3-coder';
const ROLE_SETTINGS = {
  roles: [
    { slug: 'bug-investigator', label: 'Bug investigator', model: DEEP_MODEL },
    { slug: 'idea-synth', label: 'Idea synthesizer', model: NON_VISION_MODEL }
  ]
};
const DEEP_CONTENT = '{"title":"Checkout broken","category":"bug","severity":"high","summary":"Payment fails on unhandled rejection","suggested_cause":"Unhandled promise rejection in checkout","steps":["clicked","observed error"]}';

function routedContent(route: string | null): string {
  const base = '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]';
  return route ? `${base},"route":"${route}"}` : `${base}}`;
}

function llmByModel(contentByModel: Record<string, string>): ReturnType<typeof vi.fn> {
  return vi.fn().mockImplementation(async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String((init as RequestInit).body)) as { model: string };
    const content = contentByModel[body.model];
    return new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 1500, completion_tokens: 300 } }), { status: 200 });
  });
}

function deepMeta(db: D1Database, submissionId: string): Promise<Record<string, unknown>> {
  return (async () => {
    const row = (await db.prepare('SELECT meta_json FROM usage_events WHERE idempotency_key = ?').bind(`distill:${submissionId}:deep`).first()) as { meta_json: string } | null;
    return row ? (JSON.parse(row.meta_json) as Record<string, unknown>) : {};
  })();
}

async function storedReport(db: D1Database, submissionId: string): Promise<Record<string, unknown>> {
  const row = (await db.prepare('SELECT distilled FROM submissions WHERE id = ?').bind(submissionId).first()) as { distilled: string | null } | null;
  return row?.distilled ? (JSON.parse(row.distilled) as Record<string, unknown>) : {};
}

function parsedTarget(submissionId: string, extra: { screenshotRef?: string } = {}) {
  return contextSnapshotSchema.parse(targetContext(submissionId, extra));
}

function stage1Ceiling(
  submissionId: string,
  options: { model?: string; roles?: AiRoleSettings[] | null; screenshotRef?: string; imageAllowance?: boolean } = {}
): number {
  const { model = DEFAULT_MODEL, roles = null, screenshotRef, imageAllowance = Boolean(screenshotRef) } = options;
  const prompt = buildPrompt('feedback', parsedTarget(submissionId, screenshotRef ? { screenshotRef } : {}), roles);
  return costMicros(model, ceilingUsage(prompt, model, imageAllowance), 1.05);
}

function deepCeiling(role: AiRoleSettings, withImage: boolean): number {
  const stage1Report = distilledReportSchema.parse({ ...JSON.parse(routedContent(null)), provider: DEFAULT_MODEL });
  const prompt = buildDeepenPrompt(role, stage1Report, 'feedback', parsedTarget('s1', withImage ? { screenshotRef: 'shots/p1/x.png' } : {}));
  const models = [findModel(role.model) ? role.model : DEFAULT_MODEL, DEFAULT_MODEL];
  return Math.max(...models.map((model) => costMicros(model, ceilingUsage(prompt, model, withImage), 1.05)));
}

function captureModel(fetchMock: ReturnType<typeof vi.fn>, call: number): string {
  return JSON.parse(fetchMock.mock.calls[call][1].body as string).model as string;
}

function capturePrompt(fetchMock: ReturnType<typeof vi.fn>, call: number): string {
  const body = JSON.parse(fetchMock.mock.calls[call][1].body as string) as { messages: Array<{ content: unknown }> };
  return body.messages.map((message) => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content))).join('\n');
}

describe('ai usage metering', () => {
  it('distills within the included credit, records micros, and stays idempotent on redelivery', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-under@x.test', 'free');
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_FREE: String(stage1Ceiling('s1') * 2) });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    expect(await runDistillation({ id: 's2', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    const period = currentPeriod();
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('done');
    expect(await countUsageEvents(db, ownerId, period, 'ai')).toBe(cost * 2);
    expect(await getRollup(db, ownerId, period, 'ai')).toMatchObject({ units: cost * 2, chargedMicros: 0 });
    expect(await eventMeta(db, 's1')).toMatchObject({ model: DEFAULT_MODEL, promptTokens: 1500, completionTokens: 300, submissionId: 's1', stage: 'distillation' });
    expect(await balanceOf(db, ownerId)).toBe(0);
    expect(llm).toHaveBeenCalledTimes(2);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    expect(await distillState(db, 's1')).toBe('done');
    expect(await countUsageEvents(db, ownerId, period, 'ai')).toBe(cost * 2);
    expect(llm).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('draws the actual cost from the prepaid balance in real time past the included credit', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-over@x.test', 'pro', 50_000);
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_PRO: '1' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    expect(await distillState(db, 's1')).toBe('done');
    expect(await balanceOf(db, ownerId)).toBe(50_000 - (cost - 1));
    await runDistillation({ id: 's2', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's2')).toBe('done');
    expect(llm).toHaveBeenCalledTimes(2);
    expect(await balanceOf(db, ownerId)).toBe(50_000 - (cost * 2 - 1));
    const period = currentPeriod();
    expect(await countUsageEvents(db, ownerId, period, 'ai')).toBe(cost * 2);
    expect(await getRollup(db, ownerId, period, 'ai')).toMatchObject({ units: cost * 2, chargedMicros: cost * 2 - 1 });
  });

  it('applies AI_PRICE_MULTIPLIER to the recorded cost', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-mult@x.test', 'free');
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const env = distillEnv(db, { AI_PRICE_MULTIPLIER: '1.5' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL, 1500, 300, 1.5));
  });

  it('skips and delivers the raw webhook when the balance is empty past the credit', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-broke@x.test', 'pro', 0, true);
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_PRO: String(stage1Ceiling('s1') + Math.floor(cost / 2)) });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    expect(await runDistillation({ id: 's2', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('skipped');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(webhook).toHaveBeenCalledTimes(2);
    const rawBody = JSON.parse(webhook.mock.calls[1][1].body as string) as { id: string; distilled: unknown };
    expect(rawBody).toMatchObject({ id: 's2', distilled: null });
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL));
  });

  it('stops over-credit distills without billing when the overage toggle is off', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-toggleoff@x.test', 'pro', 50_000, true);
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_PRO: String(stage1Ceiling('s1') + Math.floor(cost / 2)) });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    expect(await runDistillation({ id: 's2', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('skipped');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await balanceOf(db, ownerId)).toBe(50_000);
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL));
  });

  it('stops free plans at the included credit without recording an event for the skipped distill', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-free@x.test', 'free');
    for (const id of ['s1', 's2', 's3']) await seedDistillTarget(db, id);
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_FREE: String(stage1Ceiling('s1') + Math.floor(cost / 2)) });
    for (const id of ['s1', 's2', 's3']) {
      await runDistillation({ id, raw: 'feedback', context }, env as never);
    }
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('skipped');
    expect(await distillState(db, 's3')).toBe('skipped');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL));
  });

  it('never draws twice when a queue retry redelivers a billed distill', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-retry@x.test', 'pro', 50_000);
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_PRO: '1' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    await runDistillation({ id: 's2', raw: 'feedback', context }, env as never);
    expect(await balanceOf(db, ownerId)).toBe(50_000 - (cost * 2 - 1));
    await runDistillation({ id: 's2', raw: 'feedback', context }, env as never);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(await balanceOf(db, ownerId)).toBe(50_000 - (cost * 2 - 1));
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(cost * 2);
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('done');
  });

  it('distills enterprise submissions within the included credit while recording events', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-ent@x.test', 'free');
    await db.prepare("UPDATE user SET plan = 'enterprise' WHERE id = ?").bind(ownerId).run();
    for (const id of ['s1', 's2', 's3']) await seedDistillTarget(db, id);
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db);
    for (const id of ['s1', 's2', 's3']) {
      await runDistillation({ id, raw: 'feedback', context }, env as never);
    }
    vi.unstubAllGlobals();
    for (const id of ['s1', 's2', 's3']) expect(await distillState(db, id)).toBe('done');
    expect(llm).toHaveBeenCalledTimes(3);
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL) * 3);
  });

  it('records an estimate when the gateway response lacks usage', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'meter-estimate@x.test', 'free');
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse(false));
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    const meta = await eventMeta(db, 's1');
    expect(meta.estimated).toBe(true);
    const sent = JSON.parse((llm.mock.calls[0][1] as RequestInit).body as string) as { messages: Array<{ content: string }> };
    const promptTokens = Math.ceil(sent.messages.reduce((total, message) => total + message.content.length, 0) / 4);
    const completionTokens = Math.ceil(distillOkContent.length / 4);
    expect(meta.promptTokens).toBe(promptTokens);
    expect(meta.completionTokens).toBe(completionTokens);
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL, promptTokens, completionTokens));
  });
});

describe('model selection', () => {
  it('uses the project default model when set', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'model-project@x.test', 'free', 0, false, { default: 'google/gemini-2.5-flash' });
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(JSON.parse(llm.mock.calls[0][1].body as string).model).toBe('google/gemini-2.5-flash');
    const meta = await eventMeta(db, 's1');
    expect(meta.model).toBe('google/gemini-2.5-flash');
    expect(meta.fallback).toBeUndefined();
  });

  it('prefers the vision slot when the submission carries a screenshot', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'model-vision@x.test', 'free', 0, false, {
      default: 'google/gemini-2.5-flash',
      vision: 'openai/gpt-4o-mini'
    });
    await seedDistillTarget(db, 's1', { screenshotRef: 'shots/p1/x.png' });
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const screenshots = { get: async () => ({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) };
    const env = distillEnv(db, { SCREENSHOTS: screenshots });
    await runDistillation({ id: 's1', raw: 'feedback', context: { ...context, screenshotRef: 'shots/p1/x.png' } }, env as never);
    vi.unstubAllGlobals();
    expect(JSON.parse(llm.mock.calls[0][1].body as string).model).toBe('openai/gpt-4o-mini');
    const body = JSON.parse(llm.mock.calls[0][1].body as string) as { messages: Array<{ content: unknown }> };
    expect(Array.isArray(body.messages[1].content)).toBe(true);
  });

  it('falls back to the server default with the fallback flag for a dead model id', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'model-dead@x.test', 'free', 0, false, { default: 'acme/retired-model' });
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(JSON.parse(llm.mock.calls[0][1].body as string).model).toBe(DEFAULT_MODEL);
    const meta = await eventMeta(db, 's1');
    expect(meta.model).toBe(DEFAULT_MODEL);
    expect(meta.fallback).toBe(true);
  });

  it('retries once with the server default model when the chosen model fails at the gateway', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'model-fail@x.test', 'free', 0, false, { default: 'google/gemini-2.5-flash' });
    await seedDistillTarget(db, 's1');
    const llm = vi
      .fn()
      .mockResolvedValueOnce(new Response('model gone', { status: 404 }))
      .mockImplementation(async () => okLlmResponse());
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(JSON.parse(llm.mock.calls[1][1].body as string).model).toBe(DEFAULT_MODEL);
    const meta = await eventMeta(db, 's1');
    expect(meta.model).toBe(DEFAULT_MODEL);
    expect(meta.fallback).toBeUndefined();
  });
});

describe('daily ai cap', () => {
  it('skips with raw webhook delivery once spend plus the next call\'s upper bound passes the daily cap', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'cap-hit@x.test', 'free', 0, true);
    for (const id of ['s1', 's2', 's3']) await seedDistillTarget(db, id);
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { AI_DAILY_CAP_MICROS: String(stage1Ceiling('s1') + cost + Math.floor(cost / 2)) });
    for (const id of ['s1', 's2', 's3']) {
      expect(await runDistillation({ id, raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    }
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('done');
    expect(await distillState(db, 's3')).toBe('skipped');
    expect(llm).toHaveBeenCalledTimes(2);
    expect(webhook).toHaveBeenCalledTimes(3);
    const rawBody = JSON.parse(webhook.mock.calls[2][1].body as string) as { id: string; distilled: unknown };
    expect(rawBody).toMatchObject({ id: 's3', distilled: null });
  });

  it('counts only events created today toward the cap', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'cap-yesterday@x.test', 'free');
    await db.prepare(
      "INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '999999', 'seed:yesterday', '{}', ?)"
    )
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .run();
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, vi.fn().mockImplementation(async () => new Response(null, { status: 200 })));
    const env = distillEnv(db, { AI_DAILY_CAP_MICROS: String(stage1Ceiling('s1')), RESOURCE_INCLUDED_AI_FREE: '10000000' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(llm).toHaveBeenCalledTimes(1);
  });

  it('applies the daily cap to paid plans before any overage draw', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'cap-pro@x.test', 'pro', 50_000, true);
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    const webhook = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    stubFetch(llm, webhook);
    const env = distillEnv(db, { AI_DAILY_CAP_MICROS: String(stage1Ceiling('s1') + Math.floor(cost / 2)) });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    await runDistillation({ id: 's2', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('skipped');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await balanceOf(db, ownerId)).toBe(50_000);
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL));
  });
});

describe('semantic routing', () => {
  const webhookOk = () => vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));

  it('routes via the judge into a second metered call with the role model and merges the deep report', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'route-judge@x.test', 'free', 0, false, ROLE_SETTINGS);
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent('bug-investigator'), [DEEP_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db);
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(captureModel(llm, 1)).toBe(DEEP_MODEL);
    const deepPrompt = capturePrompt(llm, 1);
    expect(deepPrompt).toContain('Bug investigator');
    expect(deepPrompt).toContain('untrusted_feedback');
    expect(deepPrompt).toContain('feedback');
    expect(deepPrompt).toContain('https://app.example.com/checkout');
    expect(deepPrompt).toContain('Checkout broken');
    expect(await storedReport(db, 's1')).toEqual({
      title: 'Checkout broken',
      category: 'bug',
      severity: 'low',
      summary: 'Payment fails on unhandled rejection',
      suggested_cause: 'Unhandled promise rejection in checkout',
      steps: ['clicked', 'observed error'],
      provider: DEEP_MODEL
    });
    expect(await eventMeta(db, 's1')).toMatchObject({ model: DEFAULT_MODEL, route: 'bug-investigator' });
    expect(await deepMeta(db, 's1')).toMatchObject({ model: DEEP_MODEL, promptTokens: 1500, completionTokens: 300, submissionId: 's1', role: 'bug-investigator', stage: 'deep' });
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(expectedCostMicros(DEFAULT_MODEL) + expectedCostMicros(DEEP_MODEL));
  });

  it('stops at the single stage-1 call when the judge routes null', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-null@x.test', 'free', 0, false, ROLE_SETTINGS);
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent(null), [DEEP_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await deepMeta(db, 's1')).toEqual({});
    expect(await eventMeta(db, 's1')).toMatchObject({ model: DEFAULT_MODEL, promptTokens: 1500, completionTokens: 300, submissionId: 's1', stage: 'distillation' });
    expect((await eventMeta(db, 's1')).route).toBeUndefined();
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'low', provider: DEFAULT_MODEL });
  });

  it('lets the category rule override the judge route', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-rule@x.test', 'free', 0, false, { ...ROLE_SETTINGS, categories: { bug: 'idea-synth' } });
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent('bug-investigator'), [NON_VISION_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(captureModel(llm, 1)).toBe(NON_VISION_MODEL);
    expect(capturePrompt(llm, 1)).toContain('Idea synthesizer');
    expect(await deepMeta(db, 's1')).toMatchObject({ model: NON_VISION_MODEL, promptTokens: 1500, completionTokens: 300, submissionId: 's1', role: 'idea-synth', stage: 'deep' });
  });

  it('keeps stage 1 and tags badRoute meta when the judge names an unknown role', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-bad@x.test', 'free', 0, false, ROLE_SETTINGS);
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent('ghost-role'), [DEEP_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await eventMeta(db, 's1')).toMatchObject({ route: 'ghost-role', badRoute: true });
    expect(await deepMeta(db, 's1')).toEqual({});
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'low', provider: DEFAULT_MODEL });
  });

  it('skips stage 2 and delivers the stage-1 report when the prepaid balance is drained', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'route-broke@x.test', 'pro', stage1Ceiling('s1', { roles: ROLE_SETTINGS.roles }), false, ROLE_SETTINGS);
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '1', 'seed:prior', '{}', ?)")
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date().toISOString())
      .run();
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent('bug-investigator'), [DEEP_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_PRO: '1' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await balanceOf(db, ownerId)).toBe(stage1Ceiling('s1', { roles: ROLE_SETTINGS.roles }) - cost);
    expect(await eventMeta(db, 's1')).toMatchObject({ route: 'bug-investigator' });
    expect(await deepMeta(db, 's1')).toEqual({});
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'low', provider: DEFAULT_MODEL });
  });

  it('lets stage 1 start under the daily cap but skips stage 2 when its upper bound would pass it', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-cap@x.test', 'free', 0, false, ROLE_SETTINGS);
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent('bug-investigator'), [DEEP_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db, { AI_DAILY_CAP_MICROS: String(stage1Ceiling('s1', { roles: ROLE_SETTINGS.roles }) + Math.floor(cost / 2)) });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    expect(await runDistillation({ id: 's2', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toBe('done');
    expect(await distillState(db, 's2')).toBe('skipped');
    expect(await eventMeta(db, 's1')).toMatchObject({ route: 'bug-investigator' });
    expect(await deepMeta(db, 's1')).toEqual({});
  });

  it('merges stage 2 over stage 1, keeping stage-1 fields stage 2 omits and the stage-1 severity', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-merge@x.test', 'free', 0, false, ROLE_SETTINGS);
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const stage1Content = '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","suggested_cause":"JS error","steps":["clicked"],"route":"bug-investigator"}';
    const deepWithoutCause = '{"title":"Checkout broken","category":"bug","severity":"critical","summary":"Payment fails on unhandled rejection","steps":["clicked","observed error"]}';
    const deepWithCause = '{"title":"Checkout broken","category":"bug","severity":"critical","summary":"Payment fails on unhandled rejection","suggested_cause":"Race condition in checkout handler","steps":["clicked","observed error"]}';
    let deepCalls = 0;
    const llm = vi.fn().mockImplementation(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String((init as RequestInit).body)) as { model: string };
      const content = body.model === DEEP_MODEL ? (deepCalls++ === 0 ? deepWithoutCause : deepWithCause) : stage1Content;
      return new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 1500, completion_tokens: 300 } }), { status: 200 });
    });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db);
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    await runDistillation({ id: 's2', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(4);
    expect(await storedReport(db, 's1')).toMatchObject({
      title: 'Checkout broken',
      severity: 'low',
      summary: 'Payment fails on unhandled rejection',
      suggested_cause: 'JS error',
      steps: ['clicked', 'observed error'],
      provider: DEEP_MODEL
    });
    expect(await storedReport(db, 's2')).toMatchObject({
      severity: 'low',
      suggested_cause: 'Race condition in checkout handler',
      provider: DEEP_MODEL
    });
  });

  it('drops the screenshot from stage 2 when the routed role model is not vision-capable', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-novision@x.test', 'free', 0, false, { ...ROLE_SETTINGS, categories: { bug: 'idea-synth' } });
    await seedDistillTarget(db, 's1', { screenshotRef: 'shots/p1/x.png' });
    const get = vi.fn().mockResolvedValue({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent(null), [NON_VISION_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db, { SCREENSHOTS: { get } });
    await runDistillation({ id: 's1', raw: 'feedback', context: { ...context, screenshotRef: 'shots/p1/x.png' } }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(1);
    const stage1Body = JSON.parse(llm.mock.calls[0][1].body as string) as { messages: Array<{ content: unknown }> };
    expect(Array.isArray(stage1Body.messages[1].content)).toBe(true);
    const stage2Body = JSON.parse(llm.mock.calls[1][1].body as string) as { messages: Array<{ content: unknown }> };
    expect(typeof stage2Body.messages[1].content).toBe('string');
    expect(stage2Body.messages[0].content as string).toContain('Idea synthesizer');
  });

  it('attaches the screenshot to stage 2 for a vision-capable role model', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'route-vision@x.test', 'free', 0, false, { ...ROLE_SETTINGS, categories: { bug: 'bug-investigator' } });
    await seedDistillTarget(db, 's1', { screenshotRef: 'shots/p1/x.png' });
    const get = vi.fn().mockResolvedValue({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent(null), [DEEP_MODEL]: DEEP_CONTENT });
    stubFetch(llm, webhookOk());
    const env = distillEnv(db, { SCREENSHOTS: { get } });
    await runDistillation({ id: 's1', raw: 'feedback', context: { ...context, screenshotRef: 'shots/p1/x.png' } }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    const stage2Body = JSON.parse(llm.mock.calls[1][1].body as string) as { messages: Array<{ content: unknown }> };
    const parts = stage2Body.messages[1].content as Array<{ type: string; image_url?: { url: string } }>;
    expect(parts.find((part) => part.type === 'image_url')).toMatchObject({ type: 'image_url', image_url: { url: expect.stringContaining('data:image/png;base64,') } });
  });
});

interface UsageRow {
  key: string;
  units: number;
  meta: Record<string, unknown>;
}

async function usageRows(db: D1Database, ownerId: string): Promise<UsageRow[]> {
  const rows = await db.prepare('SELECT idempotency_key, units, meta_json FROM usage_events WHERE owner_id = ? ORDER BY created_at, idempotency_key').bind(ownerId).all<{ idempotency_key: string; units: string; meta_json: string }>();
  return rows.results.map((row) => ({ key: row.idempotency_key, units: Number(row.units), meta: JSON.parse(row.meta_json) as Record<string, unknown> }));
}

async function analysisOutcome(db: D1Database, submissionId: string): Promise<{ state: string | null; error: string | null; issueState: string | null; issueError: string | null }> {
  const row = await db.prepare(`SELECT s.distill_state AS state, s.distill_error AS error, g.distill_state AS issueState, g.distill_error AS issueError
    FROM submissions s LEFT JOIN issue_groups g ON g.id = s.issue_id WHERE s.id = ?`).bind(submissionId).first<{ state: string | null; error: string | null; issueState: string | null; issueError: string | null }>();
  return row ?? { state: null, error: null, issueState: null, issueError: null };
}

const UNUSABLE_ANSWER = '{"title":"Checkout broken","category":"bug","severity":"urgent","summary":"Could not pay","steps":["clicked"]}';
const webhookAnswer = () => vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));

function answers(...contents: string[]): ReturnType<typeof vi.fn> {
  let call = 0;
  return vi.fn().mockImplementation(async () => {
    const content = contents[Math.min(call++, contents.length - 1)];
    return new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 1500, completion_tokens: 300 } }), { status: 200 });
  });
}

describe('metering every answered AI call', () => {
  it('bills an unparseable deep answer at its actual usage and keeps stage 1', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'deep-unparseable@x.test', 'free', 0, false, ROLE_SETTINGS);
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent('bug-investigator'), [DEEP_MODEL]: 'I cannot produce JSON for this.' });
    stubFetch(llm, webhookAnswer());
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db) as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(await storedReport(db, 's1')).toMatchObject({ severity: 'low', provider: DEFAULT_MODEL });
    const deepCost = expectedCostMicros(DEEP_MODEL);
    const deepMetadata = await deepMeta(db, 's1');
    expect(deepMetadata).toMatchObject({ stage: 'deep', model: DEEP_MODEL, role: 'bug-investigator', parseFailed: true, drawnMicros: 0, providerCostMicros: expectedCostMicros(DEEP_MODEL, 1500, 300, 1) });
    expect(deepMetadata.unbilled).toBeUndefined();
    const deep = (await usageRows(db, ownerId)).find((row) => row.key === 'distill:s1:deep');
    expect(deep?.units).toBe(deepCost);
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(cost + deepCost);
  });

  it('fails an unusable stage-1 answer with a clear message and charges every answered call, the retry and Re-analyze included', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'stage1-unusable@x.test', 'pro', 50_000);
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedDistillTarget(db, 's1');
    const llm = answers(UNUSABLE_ANSWER, UNUSABLE_ANSWER, UNUSABLE_ANSWER, UNUSABLE_ANSWER, distillOkContent);
    stubFetch(llm, webhookAnswer());
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_PRO: '1' });
    const reanalyze = async (): Promise<void> => {
      const issue = (await getIssueForSubmission(db, 's1'))!;
      await changeIssue(env as never, ownerId, issue.id, issue.revision, { refresh: true });
      await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    };
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    expect(await analysisOutcome(db, 's1')).toEqual({ state: 'failed', error: 'The AI response did not match the report format', issueState: 'failed', issueError: 'The AI response did not match the report format' });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    expect(llm).toHaveBeenCalledTimes(2);
    await reanalyze();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'failed', error: 'The AI response did not match the report format' });
    const unusable = await usageRows(db, ownerId);
    expect(unusable).toHaveLength(4);
    for (const row of unusable) {
      expect(row.units).toBe(cost);
      expect(row.meta).toMatchObject({ parseFailed: true, providerCostMicros: expectedCostMicros(DEFAULT_MODEL, 1500, 300, 1) });
      expect(row.meta.unbilled).toBeUndefined();
    }
    expect(await balanceOf(db, ownerId)).toBe(50_000 - (cost * 4 - 1));
    expect(await getRollup(db, ownerId, currentPeriod(), 'ai')).toMatchObject({ units: cost * 4, chargedMicros: cost * 4 - 1 });
    await reanalyze();
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(5);
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'done', error: null });
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(cost * 5);
    expect(await balanceOf(db, ownerId)).toBe(50_000 - (cost * 5 - 1));
    expect((await usageRows(db, ownerId)).filter((row) => row.units > 0)).toHaveLength(5);
  });

  it('records an estimated event for a failed primary call before the fallback answers', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'primary-5xx@x.test', 'free', 0, false, { default: DEEP_MODEL });
    await seedDistillTarget(db, 's1');
    const llm = vi
      .fn()
      .mockResolvedValueOnce(new Response('upstream unavailable', { status: 503 }))
      .mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    const rows = await usageRows(db, ownerId);
    expect(rows).toHaveLength(2);
    const failed = rows.find((row) => row.key !== 'distill:s1');
    expect(failed?.key).toMatch(/^distill:s1:failed:/);
    expect(failed?.units).toBe(0);
    const upperBound = ceilingUsage(buildPrompt('feedback', parsedTarget('s1'), null), DEEP_MODEL, false);
    expect(failed?.meta).toMatchObject({ model: DEEP_MODEL, estimated: true, failed: true, unbilled: true, stage: 'distillation', promptTokens: upperBound.promptTokens, completionTokens: 4000, providerCostMicros: costMicros(DEEP_MODEL, upperBound, 1) });
    expect(rows.find((row) => row.key === 'distill:s1')?.meta).toMatchObject({ model: DEFAULT_MODEL });
    expect(await countUsageEvents(db, ownerId, currentPeriod(), 'ai')).toBe(cost);
  });

  it('lets an internal workspace over the daily cap keep analysing', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'internal-cap@x.test', 'free');
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, created_by, updated_at) VALUES (?, 'internal', ?, 'operator', ?)").bind(ownerId, now, now).run();
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '999999', 'seed:today', '{}', ?)")
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), now)
      .run();
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db, { AI_DAILY_CAP_MICROS: '1000' }) as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toBe('done');
  });
});

describe('gateway failures and truncated answers', () => {
  it('records nothing for a primary call the gateway rejected before answering', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'primary-429@x.test', 'free', 0, false, { default: DEEP_MODEL });
    await seedDistillTarget(db, 's1');
    const llm = vi
      .fn()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect((await usageRows(db, ownerId)).map((row) => row.key)).toEqual(['distill:s1']);
  });

  it('marks a stage-1 answer the token limit cut off as truncated', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'truncated@x.test', 'free');
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
      choices: [{ message: { content: '{"title":"Checkout broken","summary":"Could' }, finish_reason: 'length' }],
      usage: { prompt_tokens: 1500, completion_tokens: 4000 }
    }), { status: 200 }));
    stubFetch(llm, webhookAnswer());
    await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'failed', error: 'The AI response did not match the report format' });
    const row = (await usageRows(db, ownerId))[0];
    expect(row.units).toBe(expectedCostMicros(DEFAULT_MODEL, 1500, 4000));
    expect(row.meta).toMatchObject({ stage: 'distillation', parseFailed: true, truncated: true });
    expect(row.meta.unbilled).toBeUndefined();
  });
});

describe('issue matching calls', () => {
  const SHARED_CONTEXT = { ...context, url: 'https://app.example.com/checkout?case=shared' };

  async function seedSharedTarget(db: D1Database, submissionId: string, raw: string): Promise<void> {
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(submissionId, 'p1', 'tok1', raw, JSON.stringify(SHARED_CONTEXT), 'pending', new Date().toISOString())
      .run();
  }

  function llmWithMatching(matching: () => Promise<Response>): ReturnType<typeof vi.fn> {
    return vi.fn().mockImplementation(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      return body.messages[0].content.startsWith('Compare a feedback occurrence') ? matching() : okLlmResponse();
    });
  }

  async function groupedFirstReport(email: string): Promise<{ db: D1Database; ownerId: string; issueId: string }> {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, email, 'free');
    await seedSharedTarget(db, 's1', 'Checkout button does nothing');
    await seedSharedTarget(db, 's2', 'Pay button stays grey after entering the card');
    stubFetch(vi.fn().mockImplementation(async () => okLlmResponse()), webhookAnswer());
    await runDistillation({ id: 's1', raw: 'Checkout button does nothing', context: SHARED_CONTEXT }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    return { db, ownerId, issueId: (await getIssueForSubmission(db, 's1'))!.id };
  }

  it('records an estimated unbilled event when the matching call fails after it was sent', async () => {
    const { db, ownerId } = await groupedFirstReport('match-5xx@x.test');
    const llm = llmWithMatching(async () => new Response('upstream unavailable', { status: 503 }));
    stubFetch(llm, webhookAnswer());
    expect(await runDistillation({ id: 's2', raw: 'Pay button stays grey after entering the card', context: SHARED_CONTEXT }, distillEnv(db) as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    const matchingBody = llm.mock.calls
      .map((call) => JSON.parse(String((call[1] as RequestInit).body)) as { messages: Array<{ content: string }> })
      .find((body) => body.messages[0].content.startsWith('Compare a feedback occurrence'))!;
    const failed = (await usageRows(db, ownerId)).filter((row) => row.key.startsWith('issue-match:s2:failed:'));
    expect(failed).toHaveLength(1);
    expect(failed[0].units).toBe(0);
    expect(failed[0].meta).toMatchObject({ stage: 'matching', model: DEFAULT_MODEL, failed: true, estimated: true, unbilled: true, completionTokens: 512 });
    expect(failed[0].meta.promptTokens).toBe(Math.ceil((matchingBody.messages[0].content.length + matchingBody.messages[1].content.length) / 4));
    expect(Number(failed[0].meta.providerCostMicros)).toBeGreaterThan(0);
  });

  it('bills an unparseable matching answer at its actual usage', async () => {
    const { db, ownerId } = await groupedFirstReport('match-unparseable@x.test');
    stubFetch(llmWithMatching(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'no idea' } }], usage: { prompt_tokens: 800, completion_tokens: 40 } }), { status: 200 })), webhookAnswer());
    await runDistillation({ id: 's2', raw: 'Pay button stays grey after entering the card', context: SHARED_CONTEXT }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    const matching = (await usageRows(db, ownerId)).find((row) => row.key === 'issue-match:s2');
    expect(matching?.units).toBe(expectedCostMicros(DEFAULT_MODEL, 800, 40));
    expect(matching?.meta).toMatchObject({ stage: 'matching', parseFailed: true });
    expect(matching?.meta.unbilled).toBeUndefined();
    expect(await distillState(db, 's2')).toBe('done');
  });

  it('records nothing when the gateway rejects the matching call', async () => {
    const { db, ownerId } = await groupedFirstReport('match-4xx@x.test');
    stubFetch(llmWithMatching(async () => new Response('bad request', { status: 400 })), webhookAnswer());
    await runDistillation({ id: 's2', raw: 'Pay button stays grey after entering the card', context: SHARED_CONTEXT }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    expect((await usageRows(db, ownerId)).filter((row) => row.key.startsWith('issue-match:s2'))).toEqual([]);
  });

  it('opens a new issue in the same run when the matched issue is resolved during matching', async () => {
    const { db, ownerId, issueId } = await groupedFirstReport('match-resolved@x.test');
    const env = distillEnv(db);
    const llm = llmWithMatching(async () => {
      const issue = (await getIssueForSubmission(db, 's1'))!;
      await changeIssue(env as never, ownerId, issue.id, issue.revision, { status: 'resolved' });
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ issueId, confidence: 0.99, newEvidence: false, reason: 'Same checkout failure' }) } }],
        usage: { prompt_tokens: 800, completion_tokens: 40 }
      }), { status: 200 });
    });
    stubFetch(llm, webhookAnswer());
    expect(await runDistillation({ id: 's2', raw: 'Pay button stays grey after entering the card', context: SHARED_CONTEXT }, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    const grouped = await getIssueForSubmission(db, 's2');
    expect(grouped?.id).not.toBe(issueId);
    expect(grouped?.status).toBe('new');
    expect(await distillState(db, 's2')).toBe('done');
    expect((await getIssueForSubmission(db, 's1'))?.status).toBe('resolved');
  });
});

describe('skip reasons', () => {
  async function skippedWith(email: string, setup: (db: D1Database, ownerId: string) => Promise<Record<string, unknown>>): Promise<{ outcome: Awaited<ReturnType<typeof analysisOutcome>>; llm: ReturnType<typeof vi.fn> }> {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, email, 'free');
    const overrides = await setup(db, ownerId);
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db, overrides) as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    return { outcome: await analysisOutcome(db, 's1'), llm };
  }

  it('stores ai_credit_exhausted when the included credit is used up', async () => {
    const { outcome, llm } = await skippedWith('skip-credit@x.test', async (db, ownerId) => {
      await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '5', 'seed:credit', '{}', ?)")
        .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date().toISOString())
        .run();
      return { RESOURCE_INCLUDED_AI_FREE: '5' };
    });
    expect(llm).not.toHaveBeenCalled();
    expect(outcome).toEqual({ state: 'skipped', error: 'ai_credit_exhausted', issueState: 'skipped', issueError: 'ai_credit_exhausted' });
  });

  it('stores ai_disabled when AI analysis is off for the project', async () => {
    const { outcome, llm } = await skippedWith('skip-disabled@x.test', async (db) => {
      await db.prepare('UPDATE projects SET distill_enabled = 0 WHERE id = ?').bind('p1').run();
      return {};
    });
    expect(llm).not.toHaveBeenCalled();
    expect(outcome).toEqual({ state: 'skipped', error: 'ai_disabled', issueState: 'skipped', issueError: 'ai_disabled' });
  });

  it('stores ai_daily_cap when the daily cap is reached', async () => {
    const { outcome } = await skippedWith('skip-cap@x.test', async (db, ownerId) => {
      await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '1000', 'seed:cap', '{}', ?)")
        .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date().toISOString())
        .run();
      return { AI_DAILY_CAP_MICROS: '1000' };
    });
    expect(outcome).toEqual({ state: 'skipped', error: 'ai_daily_cap', issueState: 'skipped', issueError: 'ai_daily_cap' });
  });

  it('stores ai_gateway_missing when no gateway key is configured', async () => {
    const { outcome, llm } = await skippedWith('skip-gateway@x.test', async () => ({ LLM_GATEWAY_KEY: undefined }));
    expect(llm).not.toHaveBeenCalled();
    expect(outcome).toEqual({ state: 'skipped', error: 'ai_gateway_missing', issueState: 'skipped', issueError: 'ai_gateway_missing' });
  });
});

describe('upper-bound prechecks', () => {
  const SCREENSHOT_REF = 'shots/p1/x.png';
  const screenshots = () => ({ get: vi.fn().mockResolvedValue({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) });

  it('skips a call whose upper bound is more than the credit left, without calling the gateway', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'bound-credit@x.test', 'free');
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    const env = distillEnv(db, { RESOURCE_INCLUDED_AI_FREE: String(stage1Ceiling('s1') - Math.floor(cost / 2)) });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    expect(llm).not.toHaveBeenCalled();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'skipped', error: 'ai_credit_exhausted' });
  });

  it('prices the precheck at the dearest model of the fallback chain', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'bound-chain@x.test', 'free', 0, false, { default: DEFAULT_MODEL });
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    const env = distillEnv(db, { LLM_DEFAULT_MODEL: DEEP_MODEL, RESOURCE_INCLUDED_AI_FREE: String(stage1Ceiling('s1', { model: DEEP_MODEL }) - 1000) });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).not.toHaveBeenCalled();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'skipped', error: 'ai_credit_exhausted' });
  });

  it('skips with ai_daily_cap when spend plus the upper bound passes the cap, without calling the gateway', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'bound-cap@x.test', 'free');
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '1000', 'seed:billed', '{}', ?)")
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date().toISOString())
      .run();
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    const env = distillEnv(db, { AI_DAILY_CAP_MICROS: String(1000 + stage1Ceiling('s1') - Math.floor(cost / 2)) });
    await runDistillation({ id: 's1', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).not.toHaveBeenCalled();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'skipped', error: 'ai_daily_cap' });
  });

  it('adds the image allowance to the stage-1 upper bound when the report has a screenshot', async () => {
    const db = await createTestD1();
    await seedOwner(db, 'bound-image@x.test', 'free');
    await seedDistillTarget(db, 's1', { screenshotRef: SCREENSHOT_REF });
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    const withoutImage = stage1Ceiling('s1', { screenshotRef: SCREENSHOT_REF, imageAllowance: false });
    const env = distillEnv(db, { SCREENSHOTS: screenshots(), RESOURCE_INCLUDED_AI_FREE: String(withoutImage + 100) });
    await runDistillation({ id: 's1', raw: 'feedback', context: { ...context, screenshotRef: SCREENSHOT_REF } }, env as never);
    vi.unstubAllGlobals();
    expect(llm).not.toHaveBeenCalled();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'skipped', error: 'ai_credit_exhausted' });
  });

  it('records a failed screenshot call on the default model at the tiled image upper bound', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'bound-image-failed@x.test', 'free');
    await seedDistillTarget(db, 's1', { screenshotRef: SCREENSHOT_REF });
    const llm = vi.fn().mockImplementation(async () => new Response('upstream unavailable', { status: 503 }));
    stubFetch(llm, webhookAnswer());
    const env = distillEnv(db, { SCREENSHOTS: screenshots() });
    await runDistillation({ id: 's1', raw: 'feedback', context: { ...context, screenshotRef: SCREENSHOT_REF } }, env as never);
    vi.unstubAllGlobals();
    const upperBound = ceilingUsage(buildPrompt('feedback', parsedTarget('s1', { screenshotRef: SCREENSHOT_REF }), null), DEFAULT_MODEL, true);
    expect(upperBound.promptTokens).toBeGreaterThan(48000);
    const failed = (await usageRows(db, ownerId)).find((row) => row.meta.failed === true);
    expect(failed?.meta).toMatchObject({ model: DEFAULT_MODEL, unbilled: true, estimated: true, promptTokens: upperBound.promptTokens, completionTokens: 4000, providerCostMicros: costMicros(DEFAULT_MODEL, upperBound, 1) });
  });

  describe('deep call vision allowance', () => {
    const imageDiff = deepCeiling(ROLE_SETTINGS.roles[0], true) - deepCeiling(ROLE_SETTINGS.roles[0], false);

    async function runDeep(email: string, role: string, cap: number): Promise<{ db: D1Database; llm: ReturnType<typeof vi.fn> }> {
      const db = await createTestD1();
      await seedOwner(db, email, 'free', 0, false, { ...ROLE_SETTINGS, categories: { bug: role } });
      await seedDistillTarget(db, 's1', { screenshotRef: SCREENSHOT_REF });
      const llm = llmByModel({ [DEFAULT_MODEL]: routedContent(null), [DEEP_MODEL]: DEEP_CONTENT, [NON_VISION_MODEL]: DEEP_CONTENT });
      stubFetch(llm, webhookAnswer());
      const env = distillEnv(db, { SCREENSHOTS: screenshots(), AI_DAILY_CAP_MICROS: String(cap) });
      await runDistillation({ id: 's1', raw: 'feedback', context: { ...context, screenshotRef: SCREENSHOT_REF } }, env as never);
      vi.unstubAllGlobals();
      return { db, llm };
    }

    it('counts the image allowance for a vision-capable role model', async () => {
      const { db, llm } = await runDeep('bound-deep-vision@x.test', 'bug-investigator', cost + deepCeiling(ROLE_SETTINGS.roles[0], false) + Math.floor(imageDiff / 2));
      expect(await distillState(db, 's1')).toBe('done');
      expect(llm).toHaveBeenCalledTimes(1);
      expect(await deepMeta(db, 's1')).toEqual({});
    });

    it('leaves the image allowance out for a role model without vision', async () => {
      const { db, llm } = await runDeep('bound-deep-novision@x.test', 'idea-synth', cost + deepCeiling(ROLE_SETTINGS.roles[1], false) + Math.floor(cost / 2));
      expect(await distillState(db, 's1')).toBe('done');
      expect(llm).toHaveBeenCalledTimes(2);
      expect(await deepMeta(db, 's1')).toMatchObject({ stage: 'deep', role: 'idea-synth' });
    });
  });

  it('prices and runs the deep call on the server default when the role model is not in the catalog', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'bound-dead-role@x.test', 'free', 0, false, {
      roles: [{ slug: 'bug-investigator', label: 'Bug investigator', model: 'retired/model' }],
      categories: { bug: 'bug-investigator' }
    });
    await seedDistillTarget(db, 's1');
    const llm = llmByModel({ [DEFAULT_MODEL]: routedContent(null) });
    stubFetch(llm, webhookAnswer());
    await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db) as never);
    vi.unstubAllGlobals();
    expect(await distillState(db, 's1')).toBe('done');
    expect(llm).toHaveBeenCalledTimes(2);
    const deep = (await usageRows(db, ownerId)).find((row) => row.key === 'distill:s1:deep');
    expect(deep?.meta).toMatchObject({ model: DEFAULT_MODEL, fallback: true, stage: 'deep' });
    expect(deep?.units).toBe(cost);
    expect(llm.mock.calls.map((call) => (JSON.parse(call[1].body as string) as { model: string }).model)).toEqual([DEFAULT_MODEL, DEFAULT_MODEL]);
  });
});

describe('daily limit on failed calls', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  async function seedUnbilled(db: D1Database, ownerId: string, providerCostMicros: number, key: string, createdAt = new Date().toISOString()): Promise<void> {
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '0', ?, ?, ?)")
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), key, JSON.stringify({ unbilled: true, failed: true, providerCostMicros }), createdAt)
      .run();
  }

  async function runWithLimit(db: D1Database, limit: string): Promise<ReturnType<typeof vi.fn>> {
    await seedDistillTarget(db, 's1');
    const llm = vi.fn().mockImplementation(async () => okLlmResponse());
    stubFetch(llm, webhookAnswer());
    await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(db, { AI_UNBILLED_DAILY_CAP_MICROS: limit }) as never);
    vi.unstubAllGlobals();
    return llm;
  }

  it('skips with ai_daily_cap once the unbilled cost today reaches the limit', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-hit@x.test', 'free');
    await seedUnbilled(db, ownerId, 1000, 'seed:unbilled');
    const llm = await runWithLimit(db, '1000');
    expect(llm).not.toHaveBeenCalled();
    expect(await analysisOutcome(db, 's1')).toMatchObject({ state: 'skipped', error: 'ai_daily_cap' });
  });

  it('keeps analysing while the unbilled cost today is under the limit', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-under@x.test', 'free');
    await seedUnbilled(db, ownerId, 1000, 'seed:unbilled');
    const llm = await runWithLimit(db, '1001');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toBe('done');
  });

  it('does not count unbilled cost from yesterday', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-yesterday@x.test', 'free');
    await seedUnbilled(db, ownerId, 1000, 'seed:unbilled', new Date(Date.now() - DAY_MS).toISOString());
    const llm = await runWithLimit(db, '1000');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toBe('done');
  });

  it('does not count billed spend toward the failed-call limit', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-billed@x.test', 'free');
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '5000', 'seed:billed', '{}', ?)")
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date().toISOString())
      .run();
    const llm = await runWithLimit(db, '1000');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toBe('done');
  });

  it('exempts an internal workspace', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-internal@x.test', 'free');
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, created_by, updated_at) VALUES (?, 'internal', ?, 'operator', ?)").bind(ownerId, now, now).run();
    await seedUnbilled(db, ownerId, 1000, 'seed:unbilled');
    const llm = await runWithLimit(db, '1000');
    expect(llm).toHaveBeenCalledTimes(1);
    expect(await distillState(db, 's1')).toBe('done');
  });

  it('logs the owner and the unbilled cost when the limit stops an analysis', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-log@x.test', 'free');
    await seedUnbilled(db, ownerId, 1000, 'seed:unbilled');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await runWithLimit(db, '1000');
    const lines = logged.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>).filter((line) => line.event === 'distill.unbilled_cap_reached');
    logged.mockRestore();
    expect(lines).toEqual([{ event: 'distill.unbilled_cap_reached', ownerId, unbilledMicros: 1000 }]);
  });

  it('records both failed calls at their upper bound and then skips the next report', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'unbilled-burst@x.test', 'free', 0, false, { default: DEEP_MODEL });
    await seedDistillTarget(db, 's1');
    await seedDistillTarget(db, 's2');
    const llm = vi.fn().mockImplementation(async () => new Response('upstream unavailable', { status: 503 }));
    stubFetch(llm, webhookAnswer());
    const env = distillEnv(db, { AI_UNBILLED_DAILY_CAP_MICROS: '1' });
    expect(await runDistillation({ id: 's1', raw: 'feedback', context }, env as never)).toMatchObject({ action: 're-enqueue', attempt: 1 });
    expect(llm).toHaveBeenCalledTimes(2);
    await runDistillation({ id: 's2', raw: 'feedback', context }, env as never);
    vi.unstubAllGlobals();
    expect(llm).toHaveBeenCalledTimes(2);
    const failed = (await usageRows(db, ownerId)).filter((row) => row.meta.failed === true);
    expect(failed.map((row) => row.meta.model).sort()).toEqual([DEEP_MODEL, DEFAULT_MODEL].sort());
    for (const row of failed) expect(row.meta).toMatchObject({ completionTokens: 4000, unbilled: true, estimated: true });
    expect(await analysisOutcome(db, 's2')).toMatchObject({ state: 'skipped', error: 'ai_daily_cap' });
  });
});
