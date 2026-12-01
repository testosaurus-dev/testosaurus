ALTER TABLE offer_settings ADD COLUMN referrals_enabled INTEGER NOT NULL DEFAULT 0 CHECK (referrals_enabled IN (0,1));
CREATE TABLE account_access_audit_next (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  operator_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('internal', 'extend', 'claim', 'end', 'operator_confirm_email')),
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
INSERT INTO account_access_audit_next (id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at) SELECT id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at FROM account_access_audit;
DROP TABLE account_access_audit;
ALTER TABLE account_access_audit_next RENAME TO account_access_audit;
