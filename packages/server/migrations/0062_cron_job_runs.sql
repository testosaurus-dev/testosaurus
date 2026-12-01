CREATE TABLE cron_job_runs (
  job TEXT PRIMARY KEY,
  last_success_at TEXT,
  last_error TEXT,
  last_error_at TEXT
);
