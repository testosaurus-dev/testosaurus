CREATE TABLE account_access (
  owner_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('beta', 'internal')),
  starts_at TEXT NOT NULL,
  expires_at TEXT,
  sponsored_balance_micros INTEGER NOT NULL DEFAULT 0 CHECK (sponsored_balance_micros >= 0),
  sponsored_granted_micros INTEGER NOT NULL DEFAULT 0 CHECK (sponsored_granted_micros >= 0),
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((kind = 'beta' AND expires_at IS NOT NULL) OR (kind = 'internal' AND expires_at IS NULL))
);
CREATE TABLE account_access_audit (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  operator_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('internal', 'extend', 'claim')),
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE beta_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  revoked_at TEXT,
  claimed_by TEXT,
  claimed_at TEXT
);
CREATE INDEX beta_invitations_email ON beta_invitations(email, created_at);
CREATE TABLE sponsored_grants (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  operator_id TEXT NOT NULL,
  amount_micros INTEGER NOT NULL CHECK (amount_micros > 0),
  reason TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  invitation_id TEXT,
  created_at TEXT NOT NULL
);
