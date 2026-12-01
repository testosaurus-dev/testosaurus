ALTER TABLE coding_runs ADD COLUMN revision_json TEXT;
ALTER TABLE coding_runs ADD COLUMN publication_sha TEXT;
ALTER TABLE coding_runs ADD COLUMN publication_attempted INTEGER NOT NULL DEFAULT 0;
