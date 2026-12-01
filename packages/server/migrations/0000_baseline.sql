CREATE TABLE account (
  id                   TEXT NOT NULL PRIMARY KEY,
  accountId            TEXT NOT NULL,
  providerId           TEXT NOT NULL,
  userId               TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  accessToken          TEXT,
  refreshToken         TEXT,
  idToken              TEXT,
  accessTokenExpiresAt DATE,
  refreshTokenExpiresAt DATE,
  scope                TEXT,
  password             TEXT,
  createdAt            DATE NOT NULL,
  updatedAt            DATE NOT NULL
);

CREATE TABLE activation_events (
  id         TEXT PRIMARY KEY,
  user_id    TEXT,
  project_id TEXT,
  event      TEXT NOT NULL,
  meta_json  TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE allowed_origins (
  origin TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE app_tokens (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  revoked_at TEXT
, name TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL DEFAULT 'passive');

CREATE TABLE billing_audit (
  id         TEXT PRIMARY KEY,
  user_id    TEXT,
  action     TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE billing_state (
  user_id            TEXT PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  plan               TEXT NOT NULL DEFAULT 'free',
  balance_micros     INTEGER NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'active',
  updated_at         TEXT NOT NULL);

CREATE TABLE billing_topups (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  micros      INTEGER NOT NULL,
  stripe_session_id TEXT UNIQUE,
  created_at  TEXT NOT NULL
);

CREATE TABLE bootstrap_tokens (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  intent_json  TEXT,
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  used_at      TEXT
);

CREATE TABLE integrations (
    owner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    config TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (owner_id, kind)
);

CREATE TABLE invites (
  code       TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  used_by    TEXT,
  used_at    TEXT,
  created_at TEXT NOT NULL
, expires_at TEXT);

CREATE TABLE management_audit (
  id           TEXT PRIMARY KEY,
  key_id       TEXT REFERENCES management_keys (id) ON DELETE SET NULL,
  action       TEXT NOT NULL,
  target       TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE management_keys (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  key_hash     TEXT NOT NULL UNIQUE,
  prefix       TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  revoked_at   TEXT,
  last_used_at TEXT
, readonly INTEGER NOT NULL DEFAULT 0);

CREATE TABLE projects (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
, webhook_url TEXT, webhook_secret TEXT, domains TEXT, turnstile_sitekey TEXT, turnstile_secret TEXT, turnstile_source TEXT NOT NULL DEFAULT 'auto', github_repo TEXT, github_labels TEXT, notify_new INTEGER NOT NULL DEFAULT 1, notify_high_severity INTEGER NOT NULL DEFAULT 1, notify_failed_distill INTEGER NOT NULL DEFAULT 1, linear_team_id TEXT, archived INTEGER NOT NULL DEFAULT 0, ai_settings TEXT, distill_enabled INTEGER NOT NULL DEFAULT 1, show_branding INTEGER NOT NULL DEFAULT 1, widget_theme TEXT, turnstile_mode TEXT);

CREATE TABLE rateLimit (
  id          TEXT NOT NULL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  count       INTEGER NOT NULL,
  lastRequest INTEGER NOT NULL
);

CREATE TABLE rate_limit_events (
    id TEXT PRIMARY KEY,
    scope TEXT NOT NULL,
    key TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE resource_samples (
  owner_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  resource TEXT NOT NULL,
  day TEXT NOT NULL,
  units TEXT NOT NULL,
  PRIMARY KEY (owner_id, resource, day)
);

CREATE TABLE resource_settings (
  owner_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  resource TEXT NOT NULL,
  overage_allowed INTEGER NOT NULL DEFAULT 1,
  alert_threshold_pct INTEGER,
  PRIMARY KEY (owner_id, resource)
);

CREATE TABLE resource_usage (
  owner_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  resource TEXT NOT NULL,
  units TEXT NOT NULL DEFAULT '0',
  charged_micros INTEGER NOT NULL DEFAULT 0,
  closed_at TEXT,
  PRIMARY KEY (owner_id, period, resource)
);

CREATE TABLE session (
  id         TEXT NOT NULL PRIMARY KEY,
  expiresAt  DATE NOT NULL,
  token      TEXT NOT NULL UNIQUE,
  createdAt  DATE NOT NULL,
  updatedAt  DATE NOT NULL,
  ipAddress  TEXT,
  userAgent  TEXT,
  userId     TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE
);

CREATE TABLE submissions (
  id         TEXT PRIMARY KEY,
  project    TEXT NOT NULL,
  client_key TEXT NOT NULL,
  raw        TEXT NOT NULL,
  context    TEXT NOT NULL,
  distilled  TEXT,
  status     TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
, distill_state TEXT NOT NULL DEFAULT 'pending', distill_error TEXT, raised_ref TEXT);

CREATE TABLE uploads (
  ref           TEXT PRIMARY KEY,
  project       TEXT NOT NULL,
  kind          TEXT NOT NULL,
  size          INTEGER NOT NULL,
  submission_id TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE usage_events (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  resource TEXT NOT NULL,
  period TEXT NOT NULL,
  units TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE usage_periods (
  user_id      TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  period       TEXT NOT NULL,
  submissions  INTEGER NOT NULL DEFAULT 0,
  overage_submissions INTEGER NOT NULL DEFAULT 0,
  storage_overage_bytes INTEGER NOT NULL DEFAULT 0,
  charged_micros INTEGER NOT NULL DEFAULT 0,
  closed_at    TEXT, plan TEXT NOT NULL DEFAULT 'free',
  PRIMARY KEY (user_id, period)
);

CREATE TABLE user (
  id           TEXT NOT NULL PRIMARY KEY,
  name         TEXT NOT NULL,
  email        TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL,
  image        TEXT,
  createdAt    DATE NOT NULL,
  updatedAt    DATE NOT NULL
, plan TEXT NOT NULL DEFAULT 'free');

CREATE TABLE verification (
  id         TEXT NOT NULL PRIMARY KEY,
  identifier TEXT NOT NULL,
  value      TEXT NOT NULL,
  expiresAt  DATE NOT NULL,
  createdAt  DATE NOT NULL,
  updatedAt  DATE NOT NULL
);

CREATE TABLE workspace_members (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  user_id TEXT UNIQUE REFERENCES user (id),
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'invited',
  invited_at TEXT NOT NULL,
  accepted_at TEXT,
  removed_at TEXT
, invite_token TEXT);

CREATE INDEX account_userId_idx ON account (userId);

CREATE INDEX idx_activation_events_created ON activation_events (created_at);

CREATE UNIQUE INDEX idx_activation_events_first ON activation_events (user_id, event) WHERE event LIKE 'first_%';

CREATE INDEX idx_activation_events_user ON activation_events (user_id, event);

CREATE INDEX idx_app_tokens_project ON app_tokens (project_id);

CREATE INDEX idx_bootstrap_owner ON bootstrap_tokens (owner_id);

CREATE INDEX idx_mgmt_audit_time ON management_audit (created_at);

CREATE INDEX idx_mgmt_keys_owner ON management_keys (owner_id);

CREATE INDEX idx_projects_owner ON projects (owner_id);

CREATE INDEX idx_submissions_project_created ON submissions (project, created_at);

CREATE INDEX idx_uploads_project ON uploads (project);

CREATE INDEX session_userId_idx ON session (userId);

CREATE INDEX usage_events_owner_period ON usage_events (owner_id, period, resource);

CREATE INDEX verification_identifier_idx ON verification (identifier);

CREATE INDEX workspace_members_invite_token ON workspace_members (invite_token);

CREATE INDEX workspace_members_owner ON workspace_members (owner_id, status);
