ALTER TABLE coding_runs ADD COLUMN funding_source TEXT NOT NULL DEFAULT 'commercial' CHECK (funding_source IN ('commercial','sponsored','internal'));
ALTER TABLE coding_runs ADD COLUMN settlement_token TEXT;
ALTER TABLE coding_calls ADD COLUMN provider_cost_micros INTEGER;
