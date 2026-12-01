CREATE TABLE promotional_grants (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  amount_micros INTEGER NOT NULL CHECK (amount_micros > 0),
  balance_micros INTEGER NOT NULL CHECK (balance_micros >= 0),
  reserved_micros INTEGER NOT NULL DEFAULT 0 CHECK (reserved_micros >= 0),
  source TEXT NOT NULL,
  reference TEXT NOT NULL,
  reason TEXT NOT NULL,
  operator_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  CHECK (balance_micros + reserved_micros <= amount_micros)
);
CREATE INDEX promotional_grants_owner_expiry ON promotional_grants(owner_id,expires_at);
ALTER TABLE coding_runs ADD COLUMN funding_allocations_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE coding_calls ADD COLUMN funding_allocations_json TEXT NOT NULL DEFAULT '[]';
