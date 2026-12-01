import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_MODEL_ID, findModel, modelCatalog } from '@testosaurus/shared';
import { missingRequiredModels, parseModelIdList, priceChanges, selectCatalogEntries } from '../scripts/model-catalog-lib.mjs';
import type { CatalogEntry, GatewayModel } from '../scripts/model-catalog-lib.mjs';

function gatewayModel(overrides: Partial<GatewayModel> = {}): GatewayModel {
  return {
    id: 'acme/chat-1',
    name: 'Chat One',
    owned_by: 'acme',
    type: 'language',
    tags: [],
    modalities: { input: ['text'], output: ['text'] },
    pricing: { input: '0.000001', output: '0.000004' },
    ...overrides
  };
}

function ids(models: GatewayModel[], eurRate = 1): string[] {
  return selectCatalogEntries(models, { eurRate }).map((entry) => entry.id);
}

describe('selectCatalogEntries', () => {
  it('keeps a plain chat model and maps its fields', () => {
    expect(selectCatalogEntries([gatewayModel()], { eurRate: 1 })).toEqual([
      { id: 'acme/chat-1', label: 'Chat One', owner: 'acme', inMicrosPerTok: 1, outMicrosPerTok: 4, vision: false, structuredOutput: false, free: false }
    ]);
  });

  it('converts the per-token dollar price to micro euros with the rate', () => {
    const [entry] = selectCatalogEntries([gatewayModel({ pricing: { input: '0.00000015', output: '0.0000006' } })], { eurRate: 0.92 });
    expect(entry.inMicrosPerTok).toBeCloseTo(0.138, 9);
    expect(entry.outMicrosPerTok).toBeCloseTo(0.552, 9);
  });

  it.each(['embedding', 'video', 'speech', 'reranking', 'image', 'transcription', 'realtime', 'evaluation'])('drops a %s model', (type) => {
    expect(ids([gatewayModel({ id: 'acme/other', type }), gatewayModel()])).toEqual(['acme/chat-1']);
  });

  it('drops a language model tagged for image generation', () => {
    const image = gatewayModel({ id: 'acme/draw', tags: ['image-generation', 'vision'], modalities: { input: ['text', 'image'], output: ['text', 'image'] } });
    expect(ids([image, gatewayModel()])).toEqual(['acme/chat-1']);
  });

  it('drops a model tagged for image generation even when it lists only text output', () => {
    expect(ids([gatewayModel({ id: 'acme/draw', tags: ['image-generation'] })])).toEqual([]);
  });

  it('drops a language model that produces video or audio', () => {
    expect(ids([gatewayModel({ id: 'acme/movie', tags: ['video-generation'], modalities: { input: ['text'], output: ['text', 'video'] } })])).toEqual([]);
    expect(ids([gatewayModel({ id: 'acme/voice', modalities: { input: ['text'], output: ['audio'] } })])).toEqual([]);
  });

  it('drops a model that does not take text input or lists no modalities', () => {
    expect(ids([gatewayModel({ id: 'acme/ears', modalities: { input: ['audio'], output: ['text'] } })])).toEqual([]);
    expect(ids([gatewayModel({ id: 'acme/blank', modalities: undefined })])).toEqual([]);
  });

  it('drops free-tier models', () => {
    expect(ids([gatewayModel({ id: 'acme/chat-free', tags: ['free'], pricing: { input: '0', output: '0' } }), gatewayModel({ id: 'acme/chat-tagged', tags: ['free'] })])).toEqual([]);
  });

  it('drops a model whose price is missing, zero or not a number', () => {
    expect(ids([
      gatewayModel({ id: 'acme/no-pricing', pricing: undefined }),
      gatewayModel({ id: 'acme/no-output', pricing: { input: '0.000001' } }),
      gatewayModel({ id: 'acme/zero', pricing: { input: '0', output: '0' } }),
      gatewayModel({ id: 'acme/junk', pricing: { input: 'abc', output: '0.000001' } })
    ])).toEqual([]);
  });

  it('maps the structured-output tag to structuredOutput', () => {
    const entries = selectCatalogEntries([gatewayModel({ id: 'acme/with', tags: ['structured-output', 'tool-use'] }), gatewayModel({ id: 'acme/without', tags: ['tool-use'] })], { eurRate: 1 });
    expect(entries.map((entry) => [entry.id, entry.structuredOutput])).toEqual([['acme/with', true], ['acme/without', false]]);
  });

  it('maps vision from the tag or from image input', () => {
    const entries = selectCatalogEntries([
      gatewayModel({ id: 'acme/a-tag', tags: ['vision'] }),
      gatewayModel({ id: 'acme/b-input', modalities: { input: ['text', 'image', 'pdf'], output: ['text'] } }),
      gatewayModel({ id: 'acme/c-text' })
    ], { eurRate: 1 });
    expect(entries.map((entry) => entry.vision)).toEqual([true, true, false]);
  });

  it('never marks an entry free', () => {
    expect(selectCatalogEntries([gatewayModel(), gatewayModel({ id: 'acme/two' })], { eurRate: 1 }).every((entry) => entry.free === false)).toBe(true);
  });

  it('sorts by id and falls back for a missing name or owner', () => {
    const entries = selectCatalogEntries([gatewayModel({ id: 'zed/model', name: undefined, owned_by: undefined }), gatewayModel({ id: 'acme/model' })], { eurRate: 1 });
    expect(entries.map((entry) => entry.id)).toEqual(['acme/model', 'zed/model']);
    expect(entries[1]).toMatchObject({ label: 'zed/model', owner: 'unknown' });
  });

  it('skips entries without a string id', () => {
    expect(ids([{ ...gatewayModel(), id: undefined } as unknown as GatewayModel, gatewayModel()])).toEqual(['acme/chat-1']);
  });
});

describe('missingRequiredModels', () => {
  const entries: CatalogEntry[] = selectCatalogEntries([gatewayModel({ id: 'acme/a' }), gatewayModel({ id: 'acme/b' })], { eurRate: 1 });

  it('lists the required ids that the new catalog lacks, once each', () => {
    expect(missingRequiredModels(entries, ['acme/a', 'acme/gone', 'acme/gone', 'acme/b', 'zed/old'])).toEqual(['acme/gone', 'zed/old']);
  });

  it('returns nothing when every required id is present', () => {
    expect(missingRequiredModels(entries, ['acme/a'])).toEqual([]);
  });
});

describe('priceChanges', () => {
  const before = selectCatalogEntries([
    gatewayModel({ id: 'acme/a', pricing: { input: '0.000001', output: '0.000004' } }),
    gatewayModel({ id: 'acme/b', pricing: { input: '0.000002', output: '0.000008' } }),
    gatewayModel({ id: 'acme/c', pricing: { input: '0.000003', output: '0.000012' } })
  ], { eurRate: 1 });

  it('reports a changed price only for the models in use', () => {
    const after = selectCatalogEntries([
      gatewayModel({ id: 'acme/a', pricing: { input: '0.000001', output: '0.000004' } }),
      gatewayModel({ id: 'acme/b', pricing: { input: '0.0000025', output: '0.000008' } }),
      gatewayModel({ id: 'acme/c', pricing: { input: '0.000009', output: '0.000012' } })
    ], { eurRate: 1 });
    expect(priceChanges(before, after, ['acme/a', 'acme/b'])).toEqual([
      { id: 'acme/b', before: { inMicrosPerTok: 2, outMicrosPerTok: 8 }, after: { inMicrosPerTok: 2.5, outMicrosPerTok: 8 } }
    ]);
  });

  it('ignores floating point noise', () => {
    const after = before.map((entry) => ({ ...entry, inMicrosPerTok: entry.inMicrosPerTok * (1 + 1e-12) }));
    expect(priceChanges(before, after, ['acme/a'])).toEqual([]);
  });

  it('skips a model that is missing on either side', () => {
    expect(priceChanges(before, before.slice(0, 1), ['acme/b', 'acme/zzz'])).toEqual([]);
  });
});

describe('parseModelIdList', () => {
  it('reads a JSON array of ids', () => {
    expect(parseModelIdList('["openai/gpt-4o-mini", "google/gemini-2.5-flash"]')).toEqual(['openai/gpt-4o-mini', 'google/gemini-2.5-flash']);
  });

  it('reads one id per line and ignores blanks and duplicates', () => {
    expect(parseModelIdList('openai/gpt-4o-mini\n\n  google/gemini-2.5-flash \nopenai/gpt-4o-mini\n')).toEqual(['openai/gpt-4o-mini', 'google/gemini-2.5-flash']);
  });

  it('refuses a JSON value that is not an array of strings', () => {
    expect(() => parseModelIdList('{"a":1}')).toThrow('model ids');
    expect(() => parseModelIdList('[1,2]')).toThrow('model ids');
  });
});

describe('the regenerated catalog', () => {
  const catalog = modelCatalog();

  it('holds the default model with structured output', () => {
    expect(findModel(DEFAULT_MODEL_ID)).toMatchObject({ id: DEFAULT_MODEL_ID, structuredOutput: true, vision: true, free: false });
  });

  it('holds no free-tier model', () => {
    expect(catalog.filter((entry) => entry.free)).toEqual([]);
  });

  it('flags most chat models as structured output, not a handful of obscure ones', () => {
    expect(catalog.filter((entry) => entry.structuredOutput).length).toBeGreaterThan(catalog.length / 2);
  });

  it('holds priced models with unique ids, sorted by id', () => {
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(catalog.map((entry) => entry.id)).toEqual([...catalog.map((entry) => entry.id)].sort((a, b) => a.localeCompare(b)));
    for (const entry of catalog) {
      expect(entry.inMicrosPerTok).toBeGreaterThan(0);
      expect(entry.outMicrosPerTok).toBeGreaterThan(0);
    }
  });
});

const processEnv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const SERVER_ROOT = fileURLToPath(new URL('..', import.meta.url));
const GENERATOR_PATH = join(SERVER_ROOT, 'scripts', 'generate-model-catalog.mjs');

describe('the catalog generator', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) await cleanups.pop()!();
  });

  async function startGateway(models: GatewayModel[]): Promise<string> {
    const server: Server = createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: models }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  }

  async function writeTemp(name: string, content: unknown): Promise<string> {
    const directory = await mkdtemp(join(tmpdir(), 'catalog-generator-'));
    cleanups.push(() => rm(directory, { recursive: true, force: true }));
    const path = join(directory, name);
    await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
    return path;
  }

  function runGenerator(args: string[], gateway: string): Promise<{ code: number; stdout: string; stderr: string }> {
    const inherited = Object.fromEntries(Object.entries(processEnv).filter(([name]) => !name.startsWith('LLM_') && name !== 'EUR_RATE'));
    const options = { cwd: SERVER_ROOT, env: { ...inherited, LLM_GATEWAY_BASE_URL: gateway, EUR_RATE: '1' } };
    return new Promise((resolve) => {
      execFile(execPath, [GENERATOR_PATH, ...args], options, (error, stdout, stderr) => {
        resolve({ code: error ? Number(error.code ?? 1) : 0, stdout, stderr });
      });
    });
  }

  const gatewayModels = [
    gatewayModel({ id: DEFAULT_MODEL_ID, tags: ['structured-output'], pricing: { input: '0.000002', output: '0.000008' } }),
    gatewayModel({ id: 'acme/in-use', pricing: { input: '0.000003', output: '0.000012' } }),
    gatewayModel({ id: 'acme/fresh', pricing: { input: '0.000001', output: '0.000004' } })
  ];

  function baselineEntry(id: string, inMicrosPerTok: number, outMicrosPerTok: number): CatalogEntry {
    return { id, label: id, owner: 'acme', inMicrosPerTok, outMicrosPerTok, vision: false, structuredOutput: true, free: false };
  }

  it('reports price changes of models in use against the baseline it is given', async () => {
    const gateway = await startGateway(gatewayModels);
    const baseline = await writeTemp('baseline.json', [baselineEntry(DEFAULT_MODEL_ID, 2, 8), baselineEntry('acme/in-use', 1, 4), baselineEntry('acme/retired', 1, 1)]);
    const inUse = await writeTemp('in-use.txt', 'acme/in-use\n');
    const result = await runGenerator(['--in-use', inUse, '--baseline', baseline, '--dry-run'], gateway);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('price changes for models in use (these change billing):');
    expect(result.stdout).toContain('acme/in-use: in 1.0000 / out 4.0000 micro EUR per token -> in 3.0000 / out 12.0000 micro EUR per token');
    expect(result.stdout).not.toContain(`${DEFAULT_MODEL_ID}: in`);
    expect(result.stdout).toContain('dropped: acme/retired');
    expect(result.stdout).toContain('catalog: 3 -> 3 models (1 added, 1 dropped)');
    expect(result.stdout).toContain('dry run: nothing written');
  });

  it('says so when no price of a model in use changed against the baseline', async () => {
    const gateway = await startGateway(gatewayModels);
    const baseline = await writeTemp('baseline.json', [baselineEntry(DEFAULT_MODEL_ID, 2, 8), baselineEntry('acme/in-use', 3, 12)]);
    const inUse = await writeTemp('in-use.txt', 'acme/in-use\n');
    const result = await runGenerator(['--in-use', inUse, '--baseline', baseline, '--dry-run'], gateway);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('price changes for models in use: none');
  });

  it('compares against the catalog on disk when no baseline is given', async () => {
    const onDisk = findModel(DEFAULT_MODEL_ID)!;
    const gateway = await startGateway([
      gatewayModel({
        id: DEFAULT_MODEL_ID,
        tags: ['structured-output'],
        pricing: { input: String((onDisk.inMicrosPerTok * 2) / 1_000_000), output: String(onDisk.outMicrosPerTok / 1_000_000) }
      })
    ]);
    const result = await runGenerator(['--dry-run'], gateway);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('price changes for models in use (these change billing):');
    expect(result.stdout).toContain(`${DEFAULT_MODEL_ID}: in ${onDisk.inMicrosPerTok.toFixed(4)}`);
  });

  it('refuses a baseline that cannot be read', async () => {
    const gateway = await startGateway(gatewayModels);
    const result = await runGenerator(['--baseline', join(tmpdir(), 'catalog-generator-missing', 'nope.json'), '--dry-run'], gateway);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('baseline');
  });

  it('refuses a baseline option without a value and unknown options', async () => {
    const gateway = await startGateway(gatewayModels);
    for (const args of [['--baseline'], ['--nope']]) {
      const result = await runGenerator(args, gateway);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('usage');
    }
  });
});
