ALTER TABLE management_keys ADD COLUMN client TEXT CHECK (client IS NULL OR client IN ('claude-code', 'codex', 'cursor', 'other'));
