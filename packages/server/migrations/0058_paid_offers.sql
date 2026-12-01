CREATE TABLE community_discount_redemptions (
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'live')),
  redeem_by TEXT,
  activated_at TEXT,
  ends_at TEXT,
  subscription_id TEXT,
  invoice_id TEXT,
  checkout_attempt_id TEXT,
  checkout_created_at TEXT,
  checkout_expires_at TEXT,
  checkout_session_id TEXT,
  PRIMARY KEY (owner_id, environment)
);
CREATE TABLE paid_referral_holds (
  owner_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'live')),
  referrer_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  charge_id TEXT NOT NULL,
  amount_paid INTEGER NOT NULL CHECK (amount_paid > 0),
  paid_at TEXT NOT NULL,
  release_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'awarded', 'cancelled', 'reversed')),
  awarded_at TEXT,
  revoked_at TEXT,
  next_check_at TEXT,
  reason TEXT,
  PRIMARY KEY (owner_id, environment),
  UNIQUE (environment, invoice_id)
);
CREATE INDEX paid_referral_holds_release ON paid_referral_holds(environment, state, release_at);
CREATE INDEX paid_referral_holds_charge ON paid_referral_holds(environment, charge_id);
CREATE TABLE paid_referral_awards (
  owner_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'live')),
  referrer_id TEXT NOT NULL,
  awarded_at TEXT NOT NULL,
  award_month TEXT NOT NULL,
  PRIMARY KEY (owner_id, environment)
);
CREATE INDEX paid_referral_awards_month ON paid_referral_awards(environment, referrer_id, award_month);
