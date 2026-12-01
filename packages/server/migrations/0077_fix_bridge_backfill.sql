INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id)
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  COALESCE(g.merged_into_id, g.id),
  r.owner_id,
  r.project_id,
  NULL,
  NULL,
  'proposed',
  'Testosaurus opened a draft pull request for this issue.',
  r.pull_request_url,
  NULL,
  (SELECT json_group_array(json_object('command', substr(json_extract(t.value, '$.command'), 1, 200), 'passed', json(CASE WHEN json_extract(t.value, '$.exitCode') = 0 THEN 'true' ELSE 'false' END)))
    FROM json_each(CASE WHEN json_valid(r.tests_json) THEN CASE WHEN json_type(r.tests_json) = 'array' THEN r.tests_json ELSE '[]' END ELSE '[]' END) t
    WHERE t.key < 5 AND t.type = 'object' AND json_type(t.value, '$.command') = 'text'),
  r.updated_at,
  'coding_run',
  r.id
FROM coding_runs r
JOIN issue_groups g ON g.id = r.issue_id AND g.project_id = r.project_id
JOIN projects p ON p.id = r.project_id
JOIN user u ON u.id = r.owner_id
WHERE r.status = 'completed'
  AND r.pull_request_url IS NOT NULL
  AND r.revision_json IS NULL
  AND NOT EXISTS (SELECT 1 FROM coding_runs o WHERE o.pull_request_url = r.pull_request_url AND (o.created_at < r.created_at OR (o.created_at = r.created_at AND o.id < r.id)))
  AND NOT EXISTS (SELECT 1 FROM issue_fixes f WHERE f.coding_run_id = r.id AND f.state = 'proposed')
ORDER BY r.updated_at, r.id;
