CREATE TABLE email_request_marks (
  kind TEXT NOT NULL,
  recipient_hash TEXT NOT NULL,
  last_at TEXT NOT NULL,
  PRIMARY KEY (kind, recipient_hash)
);
