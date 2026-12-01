CREATE TABLE coding_runs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  role_slug TEXT NOT NULL,
  role_json TEXT NOT NULL,
  repo TEXT NOT NULL,
  base_sha TEXT NOT NULL,
  period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  max_run_micros INTEGER NOT NULL,
  spent_micros INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER NOT NULL DEFAULT 0,
  token_hash TEXT,
  github_run_id TEXT,
  inflight_request TEXT,
  inflight_micros INTEGER NOT NULL DEFAULT 0,
  pull_request_url TEXT,
  summary TEXT,
  tests_json TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE UNIQUE INDEX coding_runs_active ON coding_runs(submission_id, role_slug) WHERE refunded = 0;
CREATE INDEX coding_runs_submission ON coding_runs(submission_id, created_at);
CREATE INDEX coding_runs_owner_period ON coding_runs(owner_id, period, role_slug);
CREATE TABLE coding_calls (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES coding_runs(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  cost_micros INTEGER NOT NULL,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(run_id, request_id)
);
