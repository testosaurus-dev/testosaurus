CREATE TABLE billing_refund_approvals (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0,1)),
  source_key TEXT NOT NULL REFERENCES accounting_sources(source_key),
  source_hash TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  payment_id TEXT NOT NULL,
  charge_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'approved' CHECK (state IN ('approved','in_flight','pending','succeeded','failed','uncertain','blocked')),
  version INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_expires_at TEXT,
  first_attempt_at TEXT,
  next_attempt_at TEXT NOT NULL,
  stripe_refund_id TEXT,
  provider_status TEXT,
  error TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(account_id, livemode, request_id)
);
CREATE INDEX billing_refund_recovery ON billing_refund_approvals(account_id,livemode,state,next_attempt_at);
CREATE UNIQUE INDEX billing_refund_active_sale ON billing_refund_approvals(account_id,livemode,source_key) WHERE state NOT IN ('succeeded','failed');
CREATE UNIQUE INDEX billing_refund_active_charge ON billing_refund_approvals(account_id,livemode,charge_id) WHERE state NOT IN ('succeeded','failed');
CREATE UNIQUE INDEX billing_refund_provider ON billing_refund_approvals(account_id,livemode,stripe_refund_id) WHERE stripe_refund_id IS NOT NULL;
