import { describe, expect, it, vi } from 'vitest';

interface NodeFs {
  readdirSync(path: URL): string[];
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const appDir = new URL('./', import.meta.url);
const serverDir = new URL('../../', import.meta.url);

const BUILDER_SERVER_FILES = [
  'src/account.ts',
  'src/beta-expiry-notices.ts',
  'src/connect-notice.ts',
  'src/db/project-lifecycle.ts',
  'src/notify.ts',
  'src/projects.ts',
  'src/provision.ts',
  'src/routes-members.ts'
];

const BUILDER_HTML_FILES = ['public/deleted.html'];

const ALLOWED: ReadonlyArray<{ file: string; pattern: RegExp; reason: string }> = [
  { file: 'src/dashboard-app/settings-connect-agent.ts', pattern: /Report the projects/, reason: 'the pasted agent prompt tells the agent what the API document lists' },
  { file: 'src/dashboard-app/settings-connect-agent.ts', pattern: /Allow the site through the project's domains/, reason: 'the pasted agent prompt describes the API document' },
  { file: 'src/dashboard-app/settings-connect-agent.ts', pattern: /null on a project\\'s domains/, reason: 'the pasted agent prompt describes the API document' },
  { file: 'src/dashboard-app/settings-connect-agent.ts', pattern: /only a project that sets/, reason: 'the pasted agent prompt describes the API document' }
];

const STRING_LITERAL = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const TEMPLATE_HOLE = /\$\{(?:[^{}]|\{[^{}]*\})*\}/g;
const SQL = /^\s*(SELECT|UPDATE|INSERT|DELETE|WITH)\b|\bFROM\b|\bJOIN\b/;
const PROJECT_WORD = /(^|[\s(>[{“])projects?(?=$|[\s,;:!?)<’'"”…]|\.(?:$|[\s'"<)]))/i;
const DISPLAY_NAME = /^projects?$/i;

function builderCopyViolations(source: string): string[] {
  const found: string[] = [];
  for (const literal of source.match(STRING_LITERAL) ?? []) {
    const body = literal.slice(1, -1);
    if (literal[0] === '`') for (const hole of body.match(TEMPLATE_HOLE) ?? []) found.push(...builderCopyViolations(hole.slice(2, -1)));
    const inner = body.replace(TEMPLATE_HOLE, '§');
    if (SQL.test(inner)) continue;
    if (!/\s/.test(inner) && !(DISPLAY_NAME.test(inner) && inner[0] === 'P')) continue;
    if (PROJECT_WORD.test(inner) || DISPLAY_NAME.test(inner)) found.push(inner);
  }
  return found;
}

function unallowed(file: string, strings: string[]): string[] {
  return strings.filter((text) => !ALLOWED.some((entry) => entry.file === file && entry.pattern.test(text)));
}

function dashboardSources(): string[] {
  return fs.readdirSync(appDir).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('-styles.ts'));
}

describe('builder-facing words: app, not project (owner decision D2)', () => {
  it('flags builder copy that says project', () => {
    expect(builderCopyViolations("el('h1', { text: 'Create project' })")).toEqual(['Create project']);
    expect(builderCopyViolations("text: 'Create a project, then install the widget.'")).toHaveLength(1);
    expect(builderCopyViolations('text: `Project: ${name}`')).toEqual(['Project: §']);
    expect(builderCopyViolations("scope: 'Project'")).toEqual(['Project']);
    expect(builderCopyViolations("'No projects yet.'")).toEqual(['No projects yet.']);
    expect(builderCopyViolations("'<label>Project name</label>'")).toEqual(['<label>Project name</label>']);
  });

  it('ignores identifiers, API paths, query parameters, CSS and error codes', () => {
    const source = [
      "fetch(`/api/projects/${id}/export`)",
      "'/api/projects'",
      "'?project=abc'",
      "`?view=settings&project=${id}`",
      "el('div', { id: 'project-picker', class: 'picker-project-icon' })",
      "'#project-search'",
      "'.picker-item, #picker-new-project'",
      "'project_limit'",
      "'testosaurus.activeProject'",
      "import('./settings-project-general')",
      "'project'",
      "`project:${id}`",
      "'SELECT id FROM projects WHERE owner_id = ?'"
    ].join('\n');
    expect(builderCopyViolations(source)).toEqual([]);
  });

  it('keeps the dashboard free of builder-facing "project"', () => {
    const offenders = dashboardSources().flatMap((name) => {
      const file = `src/dashboard-app/${name}`;
      const source = fs.readFileSync(new URL(name, appDir), 'utf8');
      return unallowed(file, builderCopyViolations(source)).map((text) => `${file}: ${text.slice(0, 120)}`);
    });
    expect(offenders).toEqual([]);
  });

  it('keeps builder-facing emails and server errors free of "project"', () => {
    const offenders = BUILDER_SERVER_FILES.flatMap((file) => {
      const source = fs.readFileSync(new URL(file, serverDir), 'utf8');
      return unallowed(file, builderCopyViolations(source)).map((text) => `${file}: ${text.slice(0, 120)}`);
    });
    expect(offenders).toEqual([]);
  });

  it('keeps the account-deleted page free of "project"', () => {
    for (const file of BUILDER_HTML_FILES) {
      const text = fs.readFileSync(new URL(file, serverDir), 'utf8').replace(/<[^>]*>/g, ' ');
      expect(text).not.toMatch(/\bprojects?\b/i);
    }
  });

  it('allows only entries that still match something', () => {
    for (const entry of ALLOWED) {
      const strings = builderCopyViolations(fs.readFileSync(new URL(entry.file, serverDir), 'utf8'));
      expect(strings.some((text) => entry.pattern.test(text)), entry.reason).toBe(true);
    }
  });
});
