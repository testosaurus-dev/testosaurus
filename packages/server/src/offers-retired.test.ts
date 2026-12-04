import { describe, expect, it } from 'vitest';
import { offerRoutes } from './offers-routes';
import { createTestD1 } from './test-members';
import type { Env } from './types';

describe('retired community discount routes', () => {
  it.each([
    ['POST', '/offers/discount/inspect'],
    ['POST', '/offers/discount/claim']
  ])('answers 404 for %s %s', async (method, path) => {
    const env = { DB: await createTestD1(), APP_BASE_URL: 'https://testosaurus.dev', OPERATOR_USER_IDS: 'op' } as unknown as Env;
    const res = await offerRoutes().request(path, { method, headers: { 'content-type': 'application/json' }, body: '{}' }, env);
    expect(res.status).toBe(404);
  });
});
