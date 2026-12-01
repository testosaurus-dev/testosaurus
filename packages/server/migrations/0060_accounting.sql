CREATE TABLE accounting_profiles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  profile_json TEXT NOT NULL CHECK (json_valid(profile_json)),
  created_at TEXT NOT NULL,
  UNIQUE(owner_id, version)
);
CREATE INDEX accounting_profiles_effective ON accounting_profiles(owner_id, created_at, version);
CREATE TABLE accounting_attempts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount_micros INTEGER NOT NULL CHECK (amount_micros >= 0),
  profile_snapshot_id TEXT NOT NULL REFERENCES accounting_profiles(id),
  created_at TEXT NOT NULL,
  UNIQUE(owner_id, attempt_id)
);
CREATE TABLE accounting_subscription_origins (
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  subscription_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(account_id, livemode, subscription_id)
);
CREATE TABLE accounting_customer_sync (
  owner_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  stripe_customer_id TEXT NOT NULL,
  target_profile_id TEXT,
  request_id TEXT,
  synced_profile_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('idle', 'pending')),
  lease_token TEXT,
  lease_expires_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(owner_id, account_id, livemode)
);
CREATE TABLE accounting_customer_sync_history (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  profile_id TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  acknowledged_at TEXT NOT NULL
);
CREATE INDEX accounting_customer_sync_history_owner ON accounting_customer_sync_history(owner_id, account_id, livemode, acknowledged_at);
CREATE TABLE accounting_inbox (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  evidence_hash TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'in_flight', 'succeeded', 'blocked')),
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_expires_at TEXT,
  next_attempt_at TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(account_id, livemode, event_id)
);
CREATE INDEX accounting_inbox_due ON accounting_inbox(state, next_attempt_at, lease_expires_at);
CREATE TABLE accounting_evidence (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  period TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  currency TEXT,
  amount_minor INTEGER,
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  evidence_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(account_id, livemode, kind, source_id, evidence_hash)
);
CREATE INDEX accounting_evidence_period ON accounting_evidence(account_id, livemode, period, kind);
CREATE TABLE accounting_sources (
  source_key TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  kind TEXT NOT NULL CHECK (kind IN ('sale', 'refund', 'dispute')),
  source_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  original_source_key TEXT,
  profile_snapshot_id TEXT REFERENCES accounting_profiles(id),
  currency TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  subtotal_minor INTEGER NOT NULL,
  tax_minor INTEGER NOT NULL,
  total_minor INTEGER NOT NULL,
  collected_minor INTEGER NOT NULL,
  credit_micros INTEGER NOT NULL CHECK (credit_micros >= 0),
  lines_json TEXT NOT NULL CHECK (json_valid(lines_json)),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  evidence_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(account_id, livemode, kind, source_id)
);
CREATE INDEX accounting_sources_owner ON accounting_sources(owner_id, occurred_at);
CREATE INDEX accounting_sources_period ON accounting_sources(account_id, livemode, occurred_at);
CREATE INDEX accounting_sources_original ON accounting_sources(original_source_key);
CREATE TABLE accounting_operations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  source_key TEXT NOT NULL REFERENCES accounting_sources(source_key) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('invoice', 'payment', 'correction', 'efactura', 'wallet')),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'in_flight', 'succeeded', 'blocked', 'uncertain')),
  external_mutation INTEGER NOT NULL CHECK (external_mutation IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_expires_at TEXT,
  next_attempt_at TEXT NOT NULL,
  provider_reference TEXT,
  evidence_json TEXT CHECK (evidence_json IS NULL OR json_valid(evidence_json)),
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(source_key, kind)
);
CREATE INDEX accounting_operations_due ON accounting_operations(state, kind, next_attempt_at, lease_expires_at);
CREATE UNIQUE INDEX accounting_operations_provider ON accounting_operations(account_id, livemode, kind, provider_reference) WHERE provider_reference IS NOT NULL;
CREATE TABLE accounting_operation_audit (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL REFERENCES accounting_operations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_version INTEGER NOT NULL,
  provider_reference TEXT NOT NULL,
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  created_at TEXT NOT NULL
);
CREATE TABLE accounting_credit_journal (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'consumption', 'reservation', 'release', 'refund', 'correction')),
  reference TEXT NOT NULL,
  source_key TEXT,
  available_delta_micros INTEGER NOT NULL,
  reserved_delta_micros INTEGER NOT NULL DEFAULT 0,
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  created_at TEXT NOT NULL,
  UNIQUE(owner_id, kind, reference)
);
CREATE INDEX accounting_credit_journal_owner ON accounting_credit_journal(owner_id, created_at);
CREATE TABLE accounting_credit_refunds (
  source_key TEXT PRIMARY KEY REFERENCES accounting_sources(source_key),
  refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  debited_micros INTEGER NOT NULL DEFAULT 0 CHECK (debited_micros >= 0),
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE accounting_cursors (
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  stream TEXT NOT NULL,
  cursor_json TEXT NOT NULL CHECK (json_valid(cursor_json)),
  lease_token TEXT,
  lease_expires_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(account_id, livemode, stream)
);
CREATE TABLE accounting_periods (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  period TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  previous_revision_id TEXT REFERENCES accounting_periods(id),
  status TEXT NOT NULL CHECK (status IN ('open', 'prepared', 'delivered', 'closed', 'blocked')),
  packet_json TEXT NOT NULL CHECK (json_valid(packet_json)),
  packet_hash TEXT NOT NULL,
  handoff_reference TEXT,
  handoff_evidence_json TEXT CHECK (handoff_evidence_json IS NULL OR json_valid(handoff_evidence_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(account_id, livemode, period, revision)
);
CREATE TABLE accounting_notifications (
  fingerprint TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending', 'in_flight', 'sent', 'uncertain', 'resolved')),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  lease_token TEXT,
  lease_expires_at TEXT,
  last_sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
