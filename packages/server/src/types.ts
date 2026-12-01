import type { D1Database, R2Bucket, RateLimit, SendEmail } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';

export interface DistillMessage {
  id: string;
  raw: string;
  context: ContextSnapshot;
  attempt?: number;
  leaseRetries?: number;
  leaseHolder?: string;
  reason?: 'refresh';
}

export interface Env {
  DB: D1Database;
  SCREENSHOTS: R2Bucket;
  ASSETS: Fetcher;
  RATE_LIMITER: RateLimit;
  MINT_LIMITER: RateLimit;
  BOOTSTRAP_LIMITER: RateLimit;
  API_V1_LIMITER: RateLimit;
  MCP_LIMITER: RateLimit;
  BILLING_LIMITER: RateLimit;
  UPLOAD_LIMITER: RateLimit;
  SUBMIT_LIMITER: RateLimit;
  ALLOWED_ORIGINS?: string;
  LLM_GATEWAY_BASE_URL?: string;
  LLM_GATEWAY_KEY?: string;
  LLM_KEY_VERCEL?: string;
  LLM_DEFAULT_MODEL?: string;
  AI_PRICE_MULTIPLIER?: string;
  AI_DAILY_CAP_MICROS?: string;
  AI_UNBILLED_DAILY_CAP_MICROS?: string;
  AI_CREDIT_FREE_MICROS?: string;
  AI_CREDIT_PRO_MICROS?: string;
  DISTILL_QUEUE: Queue<DistillMessage>;
  DISTILL_JSON_SCHEMA?: string;
  FREE_PROJECT_LIMIT?: string;
  SPAM_BURST_LIMIT?: string;
  SPAM_BURST_WINDOW?: string;
  TOKEN_DAILY_SUBMIT_LIMIT?: string;
  STORAGE_QUOTA_BYTES?: string;
  STORAGE_OBJECT_LIMIT?: string;
  PLAN_SUBMISSION_LIMIT_FREE?: string;
  PLAN_SUBMISSION_LIMIT_PRO?: string;
  PLAN_SUBMISSION_LIMIT_ENTERPRISE?: string;
  OVERAGE_MICROS_PER_SUBMISSION?: string;
  OVERAGE_MICROS_PER_GB?: string;
  BALANCE_WARN_MICROS?: string;
  EMAIL?: SendEmail;
  OPERATOR_EMAIL?: string;
  OPERATOR_USER_IDS?: string;
  OPERATOR_TOTP_SECRET?: string;
  DASHBOARD_FEEDBACK_PROJECT_ID?: string;
  AUTH_SECRET?: string;
  APP_BASE_URL?: string;
  GH_CLIENT_ID?: string;
  GH_CLIENT_SECRET?: string;
  LIN_CLIENT_ID?: string;
  LIN_CLIENT_SECRET?: string;
  TURNSTILE_API_TOKEN?: string;
  TURNSTILE_ACCOUNT_ID?: string;
  BILLING_MODE?: string;
  CONNECT_FLOW?: string;
  BILLING_LIVE_AVAILABLE_AT?: string;
  STRIPE_PRODUCT_PRO?: string;
  STRIPE_PRICE_PRO?: string;
  STRIPE_COMMUNITY_COUPON_ID?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
}

export interface SessionVars {
  auth: {
    api: {
      getSession: (opts: { headers: Headers }) => Promise<{
        user: { id: string; email: string; emailVerified?: boolean };
        session: { id: string; expiresAt: Date };
      } | null>;
    };
  };
  session: { user: { id: string; email: string }; session: { id: string; expiresAt: Date } };
  workspaceId: string;
  workspaceRole: 'owner' | 'member';
}

