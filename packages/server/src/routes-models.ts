import { Hono } from 'hono';
import type { Env, SessionVars } from './types';
import type { Auth } from './auth';
import { sessionGuard } from './dashboard';
import { defaultModelId } from './config';
import { modelCatalog } from '@testosaurus/shared';

export function modelsRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);

  r.use('/models', guard);
  r.get('/models', (c) => c.json({ default: defaultModelId(c.env), models: modelCatalog() }));

  return r;
}
