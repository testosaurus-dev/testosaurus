CREATE TABLE connect_requests (
  id TEXT PRIMARY KEY,
  device_code_hash TEXT NOT NULL UNIQUE,
  user_code_hash TEXT NOT NULL UNIQUE,
  client TEXT NOT NULL CHECK (client IN ('claude-code', 'codex', 'cursor', 'other')),
  device_name TEXT CHECK (device_name IS NULL OR length(device_name) BETWEEN 1 AND 40),
  app_name TEXT CHECK (app_name IS NULL OR length(app_name) BETWEEN 1 AND 60),
  framework TEXT CHECK (framework IS NULL OR framework IN ('next-app', 'next-pages', 'vite', 'html', 'other')),
  domains_json TEXT NOT NULL DEFAULT '[]',
  requester_country TEXT CHECK (requester_country IS NULL OR length(requester_country) = 2),
  requester_city TEXT CHECK (requester_city IS NULL OR length(requester_city) <= 80),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'consumed')),
  owner_id TEXT REFERENCES user (id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects (id) ON DELETE SET NULL,
  app_token_id TEXT REFERENCES app_tokens (id) ON DELETE SET NULL,
  key_id TEXT REFERENCES management_keys (id) ON DELETE SET NULL,
  project_created INTEGER NOT NULL DEFAULT 0 CHECK (project_created IN (0, 1)),
  approved_domains_json TEXT,
  approver_country TEXT CHECK (approver_country IS NULL OR length(approver_country) = 2),
  approver_city TEXT CHECK (approver_city IS NULL OR length(approver_city) <= 80),
  consumer_country TEXT CHECK (consumer_country IS NULL OR length(consumer_country) = 2),
  consumer_city TEXT CHECK (consumer_city IS NULL OR length(consumer_city) <= 80),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_at TEXT,
  consumed_at TEXT
);
CREATE INDEX connect_requests_live ON connect_requests (status, expires_at);
CREATE INDEX connect_requests_owner ON connect_requests (owner_id);
