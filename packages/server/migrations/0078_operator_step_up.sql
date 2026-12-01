CREATE TABLE operator_step_ups (
  session_id TEXT PRIMARY KEY REFERENCES session (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX operator_step_ups_user_idx ON operator_step_ups (user_id);

CREATE TABLE operator_totp_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_step INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE operator_step_up_attempts (
  user_id TEXT PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  window_started_at TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  day_started_at TEXT NOT NULL,
  day_attempts INTEGER NOT NULL
);
