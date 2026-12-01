CREATE TABLE email_sends (
  kind TEXT NOT NULL,
  recipient_hash TEXT NOT NULL,
  bucket TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, recipient_hash, bucket)
);
