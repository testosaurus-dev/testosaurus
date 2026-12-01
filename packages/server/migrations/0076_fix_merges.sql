ALTER TABLE projects ADD COLUMN merge_detection INTEGER NOT NULL DEFAULT 1 CHECK (merge_detection IN (0,1));
ALTER TABLE projects ADD COLUMN mark_shipped_on_merge INTEGER NOT NULL DEFAULT 0 CHECK (mark_shipped_on_merge IN (0,1));

ALTER TABLE issue_fixes ADD COLUMN source TEXT CHECK (source IS NULL OR source IN ('coding_run','merge'));
ALTER TABLE issue_fixes ADD COLUMN coding_run_id TEXT REFERENCES coding_runs(id) ON DELETE SET NULL;
ALTER TABLE issue_fixes ADD COLUMN merged_at TEXT;
ALTER TABLE issue_fixes ADD COLUMN merge_commit_sha TEXT CHECK (merge_commit_sha IS NULL OR length(merge_commit_sha) = 40);
CREATE UNIQUE INDEX issue_fixes_run_state ON issue_fixes(coding_run_id, state) WHERE coding_run_id IS NOT NULL;
CREATE UNIQUE INDEX issue_fixes_merge_once ON issue_fixes(issue_id, pr_url) WHERE source = 'merge';

CREATE TABLE fix_merge_checks (
  fix_id TEXT PRIMARY KEY REFERENCES issue_fixes(id) ON DELETE CASCADE,
  issue_id TEXT NOT NULL REFERENCES issue_groups(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  repo TEXT NOT NULL,
  repo_id INTEGER,
  pr_number INTEGER NOT NULL,
  coding_run_id TEXT,
  outcome TEXT NOT NULL DEFAULT 'open' CHECK (outcome IN ('open','merged','closed','gone','unlinked','merged_before_record','wrong_base','stopped')),
  base_ref TEXT,
  merged_at TEXT,
  merge_commit_sha TEXT,
  checks INTEGER NOT NULL DEFAULT 0,
  not_found INTEGER NOT NULL DEFAULT 0,
  etag TEXT,
  last_error TEXT,
  next_check_at TEXT NOT NULL,
  last_checked_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (issue_id, repo, pr_number)
);
CREATE INDEX fix_merge_checks_due ON fix_merge_checks(next_check_at) WHERE outcome = 'open';
CREATE INDEX fix_merge_checks_merged ON fix_merge_checks(project_id, outcome);
