ALTER TABLE submissions ADD COLUMN client_submission_id TEXT;

CREATE UNIQUE INDEX idx_submissions_client_submission ON submissions(project, client_submission_id) WHERE client_submission_id IS NOT NULL;

CREATE INDEX idx_submissions_client_created ON submissions(client_key, created_at);

CREATE INDEX idx_rate_limit_events_scope_key_created ON rate_limit_events(scope, key, created_at);

CREATE INDEX idx_rate_limit_events_created ON rate_limit_events(created_at);

ALTER TABLE app_tokens ADD COLUMN last_rejection_code TEXT;

ALTER TABLE app_tokens ADD COLUMN last_rejection_host TEXT;

ALTER TABLE app_tokens ADD COLUMN last_rejection_at TEXT;

ALTER TABLE uploads ADD COLUMN visitor_key TEXT;

CREATE INDEX idx_uploads_unattached ON uploads(project, created_at) WHERE submission_id IS NULL;
