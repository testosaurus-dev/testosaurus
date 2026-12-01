CREATE TABLE offer_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  admission_cap INTEGER NOT NULL DEFAULT 20 CHECK (admission_cap >= 0),
  referral_program TEXT NOT NULL DEFAULT 'beta' CHECK (referral_program IN ('beta','paid')),
  paid_enabled INTEGER NOT NULL DEFAULT 0 CHECK (paid_enabled IN (0,1)),
  paid_budget_micros INTEGER NOT NULL DEFAULT 0 CHECK (paid_budget_micros >= 0)
);
INSERT INTO offer_settings (id) VALUES (1);
CREATE TABLE offer_admissions (
  owner_id TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL CHECK (source IN ('discount','referral')),
  reference TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE offer_audit (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  owner_id TEXT,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE discount_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  terms_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  revoked_at TEXT,
  claimed_by TEXT,
  claimed_at TEXT,
  claim_id TEXT
);
CREATE TABLE community_discount_eligibility (
  owner_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  invitation_id TEXT NOT NULL UNIQUE,
  terms_version TEXT NOT NULL,
  percent_off INTEGER NOT NULL CHECK (percent_off = 30),
  duration_months INTEGER NOT NULL CHECK (duration_months = 12),
  claimed_at TEXT NOT NULL,
  beta_ends_at TEXT
);
CREATE TABLE referral_links (
  owner_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE referral_attributions (
  owner_id TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  signup_email TEXT NOT NULL,
  referrer_id TEXT NOT NULL,
  program TEXT NOT NULL CHECK (program IN ('beta','paid')),
  program_environment TEXT NOT NULL DEFAULT 'beta' CHECK (program_environment IN ('beta','sandbox','live')),
  terms_version TEXT NOT NULL,
  reward_micros INTEGER NOT NULL,
  friend_reward_micros INTEGER NOT NULL,
  hold_days INTEGER NOT NULL,
  promo_expiry_days INTEGER NOT NULL,
  monthly_limit INTEGER NOT NULL,
  budget_reserved_micros INTEGER NOT NULL DEFAULT 0,
  accepted_at TEXT NOT NULL,
  claimed_at TEXT,
  claim_id TEXT,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','review','awarded','denied')),
  qualified_submission_id TEXT,
  qualified_project_id TEXT,
  qualified_at TEXT,
  decision_reason TEXT,
  decided_at TEXT,
  operator_id TEXT,
  award_key TEXT UNIQUE,
  CHECK (owner_id != referrer_id)
);
CREATE INDEX referral_attributions_referrer ON referral_attributions(referrer_id,accepted_at);
CREATE TABLE referral_widget_evidence (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  hostname TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);
