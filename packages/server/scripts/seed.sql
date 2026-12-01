INSERT OR REPLACE INTO submissions (id, project, client_key, raw, context, distilled, status, created_at) VALUES
('seed-1', 'demo', 'pk_demo', 'The checkout button does nothing',
 '{"url":"https://app.example.com/checkout","title":"Checkout","userAgent":"ua","viewport":{"width":1440,"height":900},"language":"en","console":[{"level":"error","text":"boom","time":"2026-01-01T00:00:00Z"}],"replayRef":"replays/demo/seed-replay.json"}',
 '{"title":"Checkout broken","category":"bug","severity":"high","summary":"Could not pay","suggested_cause":"JS error","steps":["clicked checkout","nothing happened"]}',
 'new', '2026-01-01T00:00:00Z'),
('seed-2', 'demo', 'pk_demo', 'Hard to find the settings',
 '{"url":"https://app.example.com/settings","title":"Settings","userAgent":"ua","viewport":{"width":1440,"height":900},"language":"en","console":[]}',
 '{"title":"Settings confusing","category":"confusing","severity":"low","summary":"Hard to find","steps":[]}',
 'new', '2026-01-02T00:00:00Z'),
('seed-3', 'demo', 'pk_demo', 'LLM failed on this one',
 '{"url":"https://app.example.com/","title":"Home","userAgent":"ua","viewport":{"width":1440,"height":900},"language":"en","console":[]}',
 NULL,
 'new', '2026-01-03T00:00:00Z');
