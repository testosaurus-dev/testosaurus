CREATE TABLE issue_groups (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  representative_submission_id TEXT,
  distilled TEXT,
  distill_state TEXT NOT NULL DEFAULT 'pending',
  distill_error TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  revision INTEGER NOT NULL DEFAULT 1,
  evidence_revision INTEGER NOT NULL DEFAULT 1,
  analyzed_evidence_revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  merged_into_id TEXT
);
CREATE INDEX issue_groups_project_activity ON issue_groups(project_id, last_seen_at DESC, id DESC);
CREATE INDEX issue_groups_merged ON issue_groups(merged_into_id);
CREATE TABLE issue_fingerprints (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  issue_id TEXT NOT NULL REFERENCES issue_groups(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(project_id, fingerprint, issue_id)
);
CREATE TABLE issue_group_calls (
  scope_key TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  issue_id TEXT,
  submission_id TEXT,
  stage TEXT NOT NULL,
  result_json TEXT NOT NULL,
  source_issue_ids_json TEXT NOT NULL DEFAULT '[]',
  model TEXT,
  usage_json TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE issue_group_leases (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  mutation_token TEXT
);
CREATE TABLE issue_links (
  issue_id TEXT NOT NULL REFERENCES issue_groups(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('github','linear')),
  destination TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'creating',
  claim_token TEXT,
  external_id TEXT,
  url TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(issue_id, provider, destination)
);
CREATE TABLE issue_object_deletions (
  ref TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
ALTER TABLE submissions ADD COLUMN issue_id TEXT;
ALTER TABLE submissions ADD COLUMN grouping_locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE submissions ADD COLUMN grouping_reason TEXT;
ALTER TABLE submissions ADD COLUMN grouping_fingerprint TEXT;
ALTER TABLE submissions ADD COLUMN possible_issue_id TEXT;
CREATE INDEX submissions_issue ON submissions(issue_id, created_at DESC, id DESC);
CREATE INDEX submissions_ungrouped ON submissions(project, created_at, id) WHERE issue_id IS NULL;
CREATE INDEX submissions_grouping_fingerprint ON submissions(project, grouping_fingerprint, issue_id);
ALTER TABLE coding_runs ADD COLUMN issue_id TEXT;
CREATE INDEX coding_runs_issue ON coding_runs(issue_id, created_at);
CREATE UNIQUE INDEX coding_runs_active_issue ON coding_runs(issue_id, role_slug) WHERE refunded = 0 AND issue_id IS NOT NULL;
