import { describe, expect, it } from 'vitest';
import { PLANS, enforcedProjectLimit, monthlySubmissions, planFor, planForAccess, projectLimit, storageQuotaBytes } from './plans';
import type { AccountAccess } from './account-access';

const GB_BYTES = 1024 * 1024 * 1024;

describe('plans', () => {
  it('defaults unknown or missing plans to free', () => {
    expect(planFor(null).id).toBe('free');
    expect(planFor(undefined).id).toBe('free');
    expect(planFor('gold').id).toBe('free');
  });

  it('resolves known plans', () => {
    expect(planFor('pro').label).toBe('Pro');
    expect(planFor('free').projectLimit).toBe(1);
    expect(planFor('enterprise').projectLimit).toBe(-1);
  });

  it('defines all three tiers', () => {
    expect(Object.keys(PLANS).sort()).toEqual(['enterprise', 'free', 'pro']);
  });

  it('defines monthly submission allowances per tier', () => {
    expect(planFor('free').monthlySubmissions).toBe(100);
    expect(planFor('pro').monthlySubmissions).toBe(10_000);
    expect(planFor('enterprise').monthlySubmissions).toBe(100_000);
  });

  it('defines storage quotas per tier from the catalog', () => {
    expect(planFor('free').storageQuotaBytes).toBe(GB_BYTES);
    expect(planFor('pro').storageQuotaBytes).toBe(25 * GB_BYTES);
    expect(planFor('enterprise').storageQuotaBytes).toBe(250 * GB_BYTES);
  });

  it('prefers the per-plan env override over the plan allowance', () => {
    const env = { PLAN_SUBMISSION_LIMIT_FREE: '250' };
    expect(monthlySubmissions(env, planFor('free'))).toBe(250);
    expect(monthlySubmissions({}, planFor('free'))).toBe(planFor('free').monthlySubmissions);
    expect(monthlySubmissions(env, planFor('pro'))).toBe(planFor('pro').monthlySubmissions);
    expect(monthlySubmissions({ PLAN_SUBMISSION_LIMIT_FREE: '0' }, planFor('free'))).toBe(100);
    expect(monthlySubmissions({ PLAN_SUBMISSION_LIMIT_FREE: 'nope' }, planFor('free'))).toBe(100);
    expect(monthlySubmissions({ RESOURCE_INCLUDED_SUBMISSIONS_PRO: '500' }, planFor('pro'))).toBe(500);
    expect(monthlySubmissions({ RESOURCE_INCLUDED_SUBMISSIONS_FREE: '500', PLAN_SUBMISSION_LIMIT_FREE: '250' }, planFor('free'))).toBe(500);
  });

  it('prefers the storage env override over the plan quota', () => {
    const env = { RESOURCE_INCLUDED_STORAGE_PRO: '0.0009765625', STORAGE_QUOTA_BYTES: '1024' };
    expect(storageQuotaBytes(env, planFor('pro'))).toBe(1024 * 1024);
    expect(storageQuotaBytes(env, planFor('free'))).toBe(GB_BYTES);
    expect(storageQuotaBytes({}, planFor('pro'))).toBe(planFor('pro').storageQuotaBytes);
    expect(storageQuotaBytes({ RESOURCE_INCLUDED_STORAGE_PRO: '2' }, planFor('pro'))).toBe(2 * GB_BYTES);
  });

  it('reports the enforced app limit the way project creation applies it', () => {
    expect(enforcedProjectLimit({}, planFor('free'))).toBe(1);
    expect(enforcedProjectLimit({}, planFor('pro'))).toBe(10);
    expect(enforcedProjectLimit({ PLAN_PROJECT_LIMIT_FREE: '3' }, planFor('free'))).toBe(3);
    expect(enforcedProjectLimit({ PLAN_PROJECT_LIMIT_FREE: '3' }, planFor('pro'))).toBe(10);
    expect(enforcedProjectLimit({ PLAN_PROJECT_LIMIT_FREE: '0' }, planFor('free'))).toBe(1);
    expect(enforcedProjectLimit({ PLAN_PROJECT_LIMIT_FREE: 'nope' }, planFor('free'))).toBe(1);
    for (const env of [{}, { PLAN_PROJECT_LIMIT_PRO: '4' }]) {
      const plan = planFor('pro');
      expect(enforcedProjectLimit(env, plan)).toBe(projectLimit(env, plan));
    }
  });

  it('reports no enforced app limit for unlimited plans and internal accounts', () => {
    expect(enforcedProjectLimit({}, planFor('enterprise'))).toBeNull();
    expect(enforcedProjectLimit({ PLAN_PROJECT_LIMIT_ENTERPRISE: '7' }, planFor('enterprise'))).toBe(7);
    expect(enforcedProjectLimit({}, { ...planFor('pro'), projectLimit: -1 })).toBeNull();
    const internal = planForAccess({ internal: true, effectivePlan: 'free' } as AccountAccess);
    expect(enforcedProjectLimit({ PLAN_PROJECT_LIMIT_FREE: '3' }, internal)).toBeNull();
  });
});
