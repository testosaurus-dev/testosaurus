ALTER TABLE billing_state ADD COLUMN subscription_status TEXT;
ALTER TABLE billing_state ADD COLUMN subscription_period_end TEXT;
ALTER TABLE billing_state ADD COLUMN subscription_checked_at TEXT;
ALTER TABLE billing_state ADD COLUMN subscription_missing_since TEXT;
CREATE INDEX billing_state_subscription_check ON billing_state (subscription_checked_at) WHERE stripe_subscription_id IS NOT NULL;
