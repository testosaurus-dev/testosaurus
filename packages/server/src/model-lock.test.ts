import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { applyPlanSync } from './db/billing';
import { SORTING_MODEL_LOCK_MESSAGE, choosesNonStandardSortingModel, sortingModelLockViolation, standardSortingSettings } from './project-settings';
import type { Env } from './types';

const STANDARD = 'openai/gpt-4o-mini';
const OTHER = 'anthropic/claude-sonnet-4.6';

function envFor(db: D1Database): Env {
  return { DB: db, LLM_DEFAULT_MODEL: STANDARD } as unknown as Env;
}

async function owner(db: D1Database, plan: 'free' | 'pro' | 'enterprise' | 'internal', email: string): Promise<string> {
  const id = await seedUser(db, email, 'password123', 'Owner');
  if (plan === 'internal') {
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, created_by, updated_at) VALUES (?, 'internal', ?, 'operator', ?)").bind(id, now, now).run();
  } else if (plan !== 'free') {
    await applyPlanSync(db, id, plan, `sub_${email}`);
  }
  return id;
}

describe('AI sorting model lock', () => {
  it('rejects a non-standard sorting model for free and pro owners with the exact message', async () => {
    const db = await createTestD1();
    for (const plan of ['free', 'pro'] as const) {
      const id = await owner(db, plan, `${plan}@lock.test`);
      expect(await sortingModelLockViolation(envFor(db), id, { default: OTHER })).toBe('AI sorting uses the standard model on Free and Pro.');
      expect(await sortingModelLockViolation(envFor(db), id, { vision: OTHER })).toBe(SORTING_MODEL_LOCK_MESSAGE);
      expect(await sortingModelLockViolation(envFor(db), id, { roles: [{ slug: 'investigator', label: 'Investigator', model: OTHER }] })).toBe(SORTING_MODEL_LOCK_MESSAGE);
    }
  });

  it('accepts the standard model, empty choices and coding roles on free and pro', async () => {
    const db = await createTestD1();
    const id = await owner(db, 'pro', 'pro-ok@lock.test');
    expect(await sortingModelLockViolation(envFor(db), id, { default: STANDARD, vision: null })).toBeNull();
    expect(await sortingModelLockViolation(envFor(db), id, null)).toBeNull();
    expect(await sortingModelLockViolation(envFor(db), id, { roles: [{ slug: 'fixer', label: 'Fixer', model: OTHER, kind: 'coding' }] })).toBeNull();
  });

  it('lets an internal owner and an enterprise owner choose any model', async () => {
    const db = await createTestD1();
    for (const plan of ['internal', 'enterprise'] as const) {
      const id = await owner(db, plan, `${plan}@lock.test`);
      expect(await sortingModelLockViolation(envFor(db), id, { default: OTHER })).toBeNull();
    }
  });

  it('ignores stored non-standard choices at sort time while keeping coding roles', () => {
    const env = envFor({} as D1Database);
    const stored = {
      default: OTHER,
      vision: OTHER,
      categories: { bug: 'investigator' as const },
      roles: [
        { slug: 'investigator', label: 'Investigator', model: OTHER },
        { slug: 'fixer', label: 'Fixer', model: OTHER, kind: 'coding' as const }
      ]
    };
    expect(choosesNonStandardSortingModel(env, stored)).toBe(true);
    const sorted = standardSortingSettings(env, stored);
    expect(sorted?.default).toBeUndefined();
    expect(sorted?.vision).toBeUndefined();
    expect(sorted?.roles?.[0].model).toBe(STANDARD);
    expect(sorted?.roles?.[1].model).toBe(OTHER);
    expect(sorted?.categories).toEqual({ bug: 'investigator' });
    expect(choosesNonStandardSortingModel(env, sorted)).toBe(false);
  });
});
