ALTER TABLE submissions ADD COLUMN webhook_sent_at TEXT;
UPDATE submissions SET webhook_sent_at = created_at WHERE distill_state IN ('done','failed','skipped');
ALTER TABLE issue_groups ADD COLUMN queued_evidence_revision INTEGER NOT NULL DEFAULT 0;
