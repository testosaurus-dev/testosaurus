CREATE TABLE user_visits (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  previous_at TEXT,
  last_at TEXT NOT NULL
);
