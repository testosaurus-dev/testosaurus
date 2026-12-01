ALTER TABLE issue_fixes ADD COLUMN user_id TEXT REFERENCES user(id) ON DELETE SET NULL;
CREATE INDEX issue_fixes_user ON issue_fixes(user_id);
