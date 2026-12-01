import { costMicros } from './distill-pipeline';
import { findModel } from '@testosaurus/shared';
import { aiPriceMultiplier, gatewayApiKey, gatewayBaseUrl } from './config';
import { CodingError, codingRole, loadCodingRun, readBoundedJson, settleCodingRun, sha256 } from './coding-common';
import { billingMode } from './billing-mode';
import { allocatedMicros, fundingSlice } from './ai-funding';
import type { FundingAllocation } from './ai-funding';
import type { Env } from './types';

type GatewayMessageRole = 'system' | 'user' | 'assistant' | 'tool';

interface GatewayMessage {
  role: GatewayMessageRole;
  [key: string]: unknown;
}

interface GatewayRequest {
  requestId: string;
  messages: GatewayMessage[];
  maxTokens: number;
}

interface GatewayTokens {
  prompt: number;
  completion: number;
}

export interface GatewayResponse {
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  choices?: { message?: unknown }[];
  [key: string]: unknown;
}

interface CodingTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
  };
}

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[] = []): CodingTool {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } };
}

const CODING_TOOLS = [
  tool('list_files', 'List repository files within the configured scope.', { path: { type: 'string' } }),
  tool('read_file', 'Read a scoped repository file.', { path: { type: 'string' } }, ['path']),
  tool('edit_file', 'Prefer this tool for small edits: replace exact text in an existing scoped UTF-8 file, preserving all other content. The match must be unique unless replaceAll is true.', { path: { type: 'string' }, oldText: { type: 'string', minLength: 1 }, newText: { type: 'string' }, replaceAll: { type: 'boolean', default: false } }, ['path', 'oldText', 'newText']),
  tool('write_file', 'Replace a scoped repository file with complete text content.', { path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']),
  tool('delete_file', 'Delete a scoped repository file.', { path: { type: 'string' } }, ['path']),
  tool('run_tests', 'Run only the tests configured by the project owner.', {}),
  tool('finish', 'Finish the proposed fix with a concise description of the change.', { summary: { type: 'string' } }, ['summary'])
];

function parseRequest(raw: unknown): GatewayRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CodingError('Invalid gateway request');
  const value = raw as Partial<GatewayRequest>;
  if (Object.keys(value).some((key) => !['requestId', 'messages', 'maxTokens'].includes(key))) throw new CodingError('Unsupported gateway option');
  if (typeof value.requestId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value.requestId)) throw new CodingError('Invalid requestId');
  if (!Array.isArray(value.messages) || value.messages.length < 1 || value.messages.length > 450 || !value.messages.every((message) => message && typeof message === 'object' && ['system', 'user', 'assistant', 'tool'].includes(message.role))) throw new CodingError('Invalid gateway messages');
  if (!Number.isInteger(value.maxTokens) || Number(value.maxTokens) < 1 || Number(value.maxTokens) > 4096) throw new CodingError('maxTokens must be between 1 and 4096');
  if (new TextEncoder().encode(JSON.stringify(value.messages)).byteLength > 131_072) throw new CodingError('Conversation exceeds the size limit', 413);
  return value as GatewayRequest;
}

async function recordCall(env: Env, runId: string, request: GatewayRequest, requestHash: string, cost: number, response: unknown, tokens?: GatewayTokens, providerCost = 0): Promise<void> {
  const now = new Date().toISOString();
  const run = await loadCodingRun(env, runId);
  const allocations = fundingSlice(JSON.parse(run.funding_allocations_json) as FundingAllocation[], run.spent_micros, cost);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO coding_calls(id,run_id,request_id,request_hash,cost_micros,prompt_tokens,completion_tokens,response_json,created_at,provider_cost_micros,funding_allocations_json) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM coding_runs WHERE id = ? AND inflight_request = ?)').bind(crypto.randomUUID(), runId, request.requestId, requestHash, cost, tokens?.prompt ?? null, tokens?.completion ?? null, JSON.stringify(response), now, providerCost, JSON.stringify(allocations), runId, request.requestId),
    env.DB.prepare('UPDATE coding_runs SET spent_micros = spent_micros + ?, inflight_request = NULL, inflight_micros = 0, updated_at = ? WHERE id = ? AND inflight_request = ? AND changes() = 1').bind(cost, now, runId, request.requestId)
  ]);
}

export async function runCodingGatewayCall(env: Env, runId: string, raw: unknown): Promise<GatewayResponse> {
  const request = parseRequest(raw);
  const run = await loadCodingRun(env, runId);
  if (allocatedMicros(JSON.parse(run.funding_allocations_json) as FundingAllocation[], 'commercial') > 0 && billingMode(env) === 'beta') {
    await settleCodingRun(env, runId, 'failed', 'Commercial AI funding is unavailable in beta mode; unused credit was returned to its original balance.');
    throw new CodingError('Commercial AI funding is unavailable during beta.', 403);
  }
  const role = codingRole(run);
  const model = findModel(role.model);
  if (!model || !gatewayApiKey(env)) throw new CodingError('AI Gateway model is not configured', 503);
  const payload = { model: role.model, messages: request.messages, tools: CODING_TOOLS, max_tokens: request.maxTokens, stream: false };
  const requestHash = await sha256(JSON.stringify(payload));
  const existing = await env.DB.prepare('SELECT request_hash,response_json FROM coding_calls WHERE run_id = ? AND request_id = ?').bind(runId, request.requestId).first<{ request_hash: string; response_json: string }>();
  if (existing) {
    if (existing.request_hash !== requestHash) throw new CodingError('requestId has already been used with different input', 409);
    return JSON.parse(existing.response_json) as GatewayResponse;
  }
  const upperInputTokens = new TextEncoder().encode(JSON.stringify(payload)).byteLength + 2048;
  const maxCost = Math.ceil((upperInputTokens * model.inMicrosPerTok + request.maxTokens * model.outMicrosPerTok) * aiPriceMultiplier(env));
  if (!Number.isSafeInteger(maxCost) || maxCost < 0) throw new CodingError('Invalid model pricing', 503);
  const claim = await env.DB.prepare("UPDATE coding_runs SET inflight_request = ?, inflight_micros = ?, updated_at = ? WHERE id = ? AND refunded = 0 AND status IN ('investigating','editing','testing') AND inflight_request IS NULL AND spent_micros + ? <= max_run_micros AND expires_at > ?").bind(request.requestId, maxCost, new Date().toISOString(), runId, maxCost, new Date().toISOString()).run();
  if (claim.meta.changes !== 1) {
    const current = await loadCodingRun(env, runId);
    if (current.refunded || !['investigating', 'editing', 'testing'].includes(current.status) || current.expires_at <= new Date().toISOString()) throw new CodingError('Coding run is no longer active', 409);
    if (current.inflight_request !== null) throw new CodingError('Another AI request is active for this run', 409);
    const remaining = Math.max(0, current.max_run_micros - current.spent_micros);
    if (maxCost > remaining) throw new CodingError(`Run budget has EUR ${(remaining / 1_000_000).toFixed(6)} remaining; the next request requires a maximum reservation of EUR ${(maxCost / 1_000_000).toFixed(6)}. Increase the role’s per-run budget before starting a new run, or reduce the request size.`, 409);
    throw new CodingError('The run budget is exhausted or another request is active', 409);
  }
  let response: GatewayResponse;
  try {
    const upstream = await fetch(`${gatewayBaseUrl(env)}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${gatewayApiKey(env)}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000)
    });
    if (!upstream.ok) {
      await recordCall(env, runId, request, requestHash, 0, { error: `AI Gateway request failed (${upstream.status})` });
      await settleCodingRun(env, runId, 'failed', `AI Gateway request failed (${upstream.status}); no charge for this request`);
      throw new CodingError('AI Gateway request failed', 502);
    }
    response = await readBoundedJson<GatewayResponse>(upstream);
  } catch (error) {
    const current = await loadCodingRun(env, runId);
    if (current.inflight_request === request.requestId) {
      await recordCall(env, runId, request, requestHash, 0, { error: 'AI Gateway usage could not be verified' });
      await settleCodingRun(env, runId, 'failed', 'AI Gateway usage could not be verified; no charge for this request');
    }
    throw error;
  }
  const prompt = response.usage?.prompt_tokens;
  const completion = response.usage?.completion_tokens;
  if (!Number.isSafeInteger(prompt) || !Number.isSafeInteger(completion) || Number(prompt) < 0 || Number(completion) < 0 || Number(prompt) > upperInputTokens || Number(completion) > request.maxTokens || !response.choices?.[0]?.message) {
    await recordCall(env, runId, request, requestHash, 0, { error: 'AI Gateway returned unverifiable usage' });
    await settleCodingRun(env, runId, 'failed', 'AI Gateway returned unverifiable usage; no charge for this request');
    throw new CodingError('AI Gateway returned unverifiable usage', 502);
  }
  const cost = costMicros(role.model, { promptTokens: Number(prompt), completionTokens: Number(completion), estimated: false }, aiPriceMultiplier(env));
  const providerCost = costMicros(role.model, { promptTokens: Number(prompt), completionTokens: Number(completion), estimated: false }, 1);
  await recordCall(env, runId, request, requestHash, cost, response, { prompt: Number(prompt), completion: Number(completion) }, providerCost);
  const latest = await loadCodingRun(env, runId);
  if (latest.status === 'canceled') {
    await settleCodingRun(env, runId, 'canceled');
    throw new CodingError('Coding run canceled', 409);
  }
  if (latest.refunded) throw new CodingError('Coding run is no longer active', 409);
  return response;
}
