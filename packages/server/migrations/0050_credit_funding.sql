CREATE TABLE billing_funding_settings (
  user_id TEXT PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  threshold_micros INTEGER NOT NULL DEFAULT 2000000,
  amount_micros INTEGER NOT NULL DEFAULT 10000000,
  monthly_cap_micros INTEGER NOT NULL DEFAULT 30000000,
  payment_method_id TEXT,
  status TEXT NOT NULL DEFAULT 'disabled',
  version INTEGER NOT NULL DEFAULT 0,
  consent_at TEXT,
  monthly_amount_micros INTEGER NOT NULL DEFAULT 0,
  monthly_item_id TEXT,
  monthly_status TEXT NOT NULL DEFAULT 'disabled',
  next_renewal_at TEXT,
  operation_id TEXT,
  operation_amount_micros INTEGER,
  operation_created_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE billing_funding_purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('automatic', 'monthly')),
  micros INTEGER NOT NULL,
  status TEXT NOT NULL,
  month TEXT NOT NULL,
  settings_version INTEGER,
  payment_method_id TEXT,
  stripe_payment_id TEXT UNIQUE,
  receipt_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX billing_funding_monthly_spend ON billing_funding_purchases (user_id, month, kind, status);
CREATE UNIQUE INDEX billing_funding_one_active_purchase
ON billing_funding_purchases (user_id)
WHERE kind = 'automatic' AND status IN ('claimed', 'processing', 'uncertain');
CREATE TABLE billing_funding_catalog (
  id TEXT PRIMARY KEY,
  stripe_product_id TEXT NOT NULL
);
CREATE TABLE billing_funding_prices (
  stripe_price_id TEXT PRIMARY KEY,
  micros INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE billing_funding_items (
  stripe_item_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  stripe_subscription_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
