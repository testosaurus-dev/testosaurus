import { PlanId, RESOURCES_BY_ID, UNLIMITED, includedFor } from './monetization';
import type { AccountAccess } from './account-access';

export interface PlanLimits {
  id: string;
  label: string;
  projectLimit: number;
  storageQuotaBytes: number;
  monthlySubmissions: number;
  internal?: boolean;
}

const GB_BYTES = 1024 * 1024 * 1024;
const PLAN_IDS: PlanId[] = ['free', 'pro', 'enterprise'];

const PLAN_LABELS: Record<PlanId, string> = {
  free: 'Free',
  pro: 'Pro',
  enterprise: 'Enterprise'
};

const PROJECT_LIMITS: Record<PlanId, number> = {
  free: 1,
  pro: 10,
  enterprise: UNLIMITED
};

function planLimits(id: PlanId): PlanLimits {
  return {
    id,
    label: PLAN_LABELS[id],
    projectLimit: PROJECT_LIMITS[id],
    storageQuotaBytes: Math.round(includedFor({}, RESOURCES_BY_ID.storage, id) * GB_BYTES),
    monthlySubmissions: includedFor({}, RESOURCES_BY_ID.submissions, id)
  };
}

export const PLANS: Record<string, PlanLimits> = Object.fromEntries(
  PLAN_IDS.map((id) => [id, planLimits(id)])
);

export const DEFAULT_PLAN_ID = 'free';

export function planFor(id: string | null | undefined): PlanLimits {
  return PLANS[id ?? ''] ?? PLANS[DEFAULT_PLAN_ID];
}

export function planForAccess(access: AccountAccess): PlanLimits {
  const plan = planFor(access.effectivePlan);
  return access.internal ? { ...plan, label: 'Internal', projectLimit: UNLIMITED, storageQuotaBytes: UNLIMITED, monthlySubmissions: UNLIMITED, internal: true } : plan;
}

export function projectLimit(env: Record<string, string | undefined>, plan: PlanLimits): number {
  if (plan.internal) return Number.MAX_SAFE_INTEGER;
  const override = Number(env[`PLAN_PROJECT_LIMIT_${plan.id.toUpperCase()}`]);
  if (Number.isSafeInteger(override) && override > 0) return override;
  return plan.projectLimit < 0 ? Number.MAX_SAFE_INTEGER : plan.projectLimit;
}

export function enforcedProjectLimit(env: Record<string, string | undefined>, plan: PlanLimits): number | null {
  const limit = projectLimit(env, plan);
  return limit >= Number.MAX_SAFE_INTEGER ? null : limit;
}

export function storageQuotaBytes(env: Record<string, string | undefined>, plan: PlanLimits): number {
  if (plan.internal) return UNLIMITED;
  return Math.round(includedFor(env, RESOURCES_BY_ID.storage, plan.id as PlanId) * GB_BYTES);
}

export function monthlySubmissions(env: Record<string, string | undefined>, plan: PlanLimits): number {
  if (plan.internal) return UNLIMITED;
  return includedFor(env, RESOURCES_BY_ID.submissions, plan.id as PlanId);
}
