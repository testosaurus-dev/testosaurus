export interface Filters {
  clauses: string[];
  args: unknown[];
}

export function buildFilters(q: URLSearchParams, ownerId: string): Filters {
  const clauses: string[] = ['projects.owner_id = ?'];
  const args: unknown[] = [ownerId];
  const project = q.get('project');
  if (project) {
    clauses.push('submissions.project = ?');
    args.push(project);
  }
  const category = q.get('category');
  if (category === 'undistilled') {
    clauses.push(`json_extract(distilled, '$.category') IS NULL`);
  } else if (category) {
    clauses.push(`json_extract(distilled, '$.category') = ?`);
    args.push(category);
  }
  const severity = q.get('severity');
  if (severity === 'undistilled') {
    clauses.push(`json_extract(distilled, '$.severity') IS NULL`);
  } else if (severity) {
    clauses.push(`json_extract(distilled, '$.severity') = ?`);
    args.push(severity);
  }
  const status = q.get('status');
  if (status === 'failed') {
    clauses.push("distill_state = 'failed'");
  } else if (status === 'pending') {
    clauses.push("distill_state = 'pending'");
  } else if (status === 'undistilled') {
    clauses.push('distilled IS NULL');
  } else if (status === 'open') {
    clauses.push("status IN ('new','raised')");
  } else if (status) {
    clauses.push('status = ?');
    args.push(status);
  }
  const processing = q.get('processing');
  if (processing === 'undistilled') {
    clauses.push('distilled IS NULL');
  } else if (processing === 'pending') {
    clauses.push("distill_state IN ('pending','processing')");
  } else if (processing) {
    clauses.push('distill_state = ?');
    args.push(processing);
  }
  const url = q.get('url');
  if (url) {
    clauses.push(`json_extract(submissions.context, '$.url') = ?`);
    args.push(url);
  }
  const term = q.get('q');
  if (term) {
    clauses.push(`(instr(lower(submissions.raw),lower(?)) > 0 OR instr(lower(json_extract(distilled, '$.title')),lower(?)) > 0 OR instr(lower(json_extract(distilled, '$.summary')),lower(?)) > 0)`);
    args.push(term, term, term);
  }
  const from = q.get('from');
  if (from) {
    clauses.push('submissions.created_at >= ?');
    args.push(`${from}T00:00:00.000Z`);
  }
  const to = q.get('to');
  if (to) {
    clauses.push('submissions.created_at <= ?');
    args.push(`${to}T23:59:59.999Z`);
  }
  const sort = q.get('sort');
  if (sort === 'created') {
    clauses.push('1 = 1');
  }
  return { clauses, args };
}

export const SORT_COLUMNS: Record<string, string> = {
  created: 'submissions.created_at',
  project: 'projects.name',
  category: `json_extract(distilled, '$.category')`,
  severity: `CASE json_extract(distilled, '$.severity') WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END`,
  title: `json_extract(distilled, '$.title')`,
  status: 'submissions.status'
};

export const ISSUE_SORT_COLUMNS: Record<string, string[]> = {
  ...Object.fromEntries(Object.entries(SORT_COLUMNS).map(([name, column]) => [name, [column]])),
  first: ['first_seen'],
  reports: ['report_count'],
  impact: [SORT_COLUMNS.severity, 'report_count']
};
