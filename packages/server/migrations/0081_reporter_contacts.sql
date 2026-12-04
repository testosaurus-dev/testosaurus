ALTER TABLE projects ADD COLUMN notify_every_report INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN reporter_contact_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN reporter_privacy_url TEXT;
ALTER TABLE projects ADD COLUMN reporter_fixed_notice INTEGER NOT NULL DEFAULT 1;

CREATE TABLE reporter_contacts (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  consent_version INTEGER NOT NULL,
  consented_at TEXT NOT NULL,
  stop_token_hash TEXT NOT NULL UNIQUE,
  ack_sent_at TEXT,
  ack_skipped TEXT,
  fixed_seen_at TEXT,
  fixed_sent_at TEXT,
  unsubscribed_at TEXT
);
CREATE INDEX reporter_contacts_project ON reporter_contacts(project_id);
CREATE INDEX reporter_contacts_open ON reporter_contacts(fixed_sent_at, unsubscribed_at);

CREATE TABLE reporter_messages (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES reporter_contacts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('ack','reply','fixed')),
  body TEXT,
  sent_by_user_id TEXT,
  delivered INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX reporter_messages_contact ON reporter_messages(contact_id);
CREATE INDEX reporter_messages_batch ON reporter_messages(project_id, batch_id);

CREATE TABLE reporter_suppressions (
  email_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
