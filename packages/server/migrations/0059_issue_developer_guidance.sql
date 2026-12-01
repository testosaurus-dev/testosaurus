CREATE TABLE issue_guidance_revisions (
  issue_id TEXT NOT NULL REFERENCES issue_groups(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  body TEXT NOT NULL CHECK (length(body) <= 4000),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('user', 'agent')),
  actor_id TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (issue_id, revision)
);
CREATE INDEX issue_guidance_history ON issue_guidance_revisions(created_at DESC, issue_id, revision DESC);
ALTER TABLE coding_runs ADD COLUMN guidance_snapshot_json TEXT;
