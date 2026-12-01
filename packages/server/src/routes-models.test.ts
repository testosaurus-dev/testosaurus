import { describe, expect, it, vi } from 'vitest';
import { modelsRoutes } from './routes-models';
import { modelCatalog } from '@testosaurus/shared';
import type { Env } from './types';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;
const noSession = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                return null;
              },
              async all() {
                return { results: [] };
              }
            };
          }
        };
      }
    },
    SCREENSHOTS: {},
    RATE_LIMITER: {},
    LLM_DEFAULT_MODEL: 'google/gemini-2.5-flash',
    ...overrides
  } as unknown as Env;
}

describe('GET /api/models', () => {
  it('returns the server default and the full catalog', async () => {
    const res = await modelsRoutes(auth as never).request('/models', {}, makeEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { default: string; models: Array<{ id: string; label: string; owner: string; inMicrosPerTok: number; outMicrosPerTok: number; vision: boolean; structuredOutput: boolean; free: boolean }> };
    expect(body.default).toBe('google/gemini-2.5-flash');
    expect(body.models).toEqual(modelCatalog());
    const entry = body.models.find((m) => m.id === 'openai/gpt-4o-mini');
    expect(entry).toMatchObject({ id: 'openai/gpt-4o-mini', owner: 'openai', vision: true });
  });

  it('falls back to the catalog default model', async () => {
    const res = await modelsRoutes(auth as never).request('/models', {}, makeEnv({ LLM_DEFAULT_MODEL: undefined }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { default: string };
    expect(body.default).toBe('openai/gpt-4o-mini');
  });

  it('requires a dashboard session', async () => {
    const res = await modelsRoutes(noSession as never).request('/models', {}, makeEnv());
    expect(res.status).toBe(401);
  });
});
