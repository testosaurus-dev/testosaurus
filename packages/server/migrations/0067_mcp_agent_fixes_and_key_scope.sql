ALTER TABLE management_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full', 'readonly', 'triage'));
UPDATE management_keys SET scope = 'readonly' WHERE readonly = 1;
CREATE TABLE issue_fixes (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issue_groups(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key_id TEXT REFERENCES management_keys(id) ON DELETE SET NULL,
  state TEXT NOT NULL CHECK (state IN ('proposed', 'shipped')),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 2000),
  pr_url TEXT CHECK (pr_url IS NULL OR length(pr_url) <= 2000),
  commit_sha TEXT CHECK (commit_sha IS NULL OR length(commit_sha) BETWEEN 7 AND 40),
  tests_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX issue_fixes_issue ON issue_fixes(issue_id, created_at DESC);
