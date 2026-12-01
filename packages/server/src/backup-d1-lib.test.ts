import { describe, expect, it, vi } from 'vitest';
import {
  BACKUP_BUCKET,
  assertExportPath,
  backupArtifactName,
  backupLogEntry,
  exportCommand,
  migrateRemoteSteps,
  orderExportForImport,
  parseBookmark,
  redactExportOutput,
  runSteps,
  summarizeExport,
  timeTravelInfoCommand,
  uploadCommand,
  verifyCommand,
  wranglerEnv,
  type MigrateStep
} from '../scripts/backup-d1-lib.mjs';

interface SqliteStatement {
  all(): Record<string, unknown>[];
  get(): Record<string, unknown> | undefined;
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

interface SqliteModule {
  DatabaseSync: new (path: string) => SqliteDatabase;
}

const SQLITE_MODULE = 'node:sqlite';
const sqlite = await import(SQLITE_MODULE).then((module: SqliteModule) => module, () => null);
const NEEDS_SQLITE = sqlite ? '' : ' (skipped: this Node has no node:sqlite; it needs Node 22.13 or later)';

function memoryDatabase(): SqliteDatabase {
  if (!sqlite) throw new Error('node:sqlite is unavailable');
  const database = new sqlite.DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys=ON;');
  return database;
}

const MIGRATION_SOURCES = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });

const REPO = '/home/dev/testosaurus';
const BACKUPS = '/home/dev/testosaurus-backups';
const BOOKMARK = '00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683';
const TIME_TRAVEL_INFO_JSON = `{
  "bookmark": "${BOOKMARK}"
}
`;

describe('parseBookmark', () => {
  it('reads the bookmark from `wrangler d1 time-travel info --json`', () => {
    expect(parseBookmark(TIME_TRAVEL_INFO_JSON)).toBe(BOOKMARK);
  });

  it('ignores a wrangler warning printed before the JSON', () => {
    expect(parseBookmark(`▲ [WARNING] A newer wrangler is available\n${TIME_TRAVEL_INFO_JSON}`)).toBe(BOOKMARK);
  });

  it('rejects output without a usable bookmark', () => {
    expect(() => parseBookmark('')).toThrow();
    expect(() => parseBookmark('{"result": {}}')).toThrow();
    expect(() => parseBookmark('{"bookmark": "../../etc"}')).toThrow();
  });
});

describe('timeTravelInfoCommand', () => {
  it('asks wrangler for the current production bookmark as JSON', () => {
    expect(timeTravelInfoCommand()).toEqual(['wrangler', 'd1', 'time-travel', 'info', 'testosaurus', '--json']);
  });
});

describe('backupArtifactName', () => {
  it('names the export by UTC timestamp and bookmark', () => {
    expect(backupArtifactName(new Date('2026-10-10T03:04:05.678Z'), BOOKMARK)).toBe(`20261010T030405Z-${BOOKMARK}.sql`);
  });

  it('sorts chronologically and always contains the bookmark', () => {
    const dates = ['2026-10-01T10:00:00Z', '2026-09-30T23:59:59Z', '2026-10-01T09:00:00Z', '2027-01-01T00:00:00Z'];
    const names = dates.map((date) => backupArtifactName(new Date(date), BOOKMARK));
    const chronological = [...dates].sort((a, b) => Date.parse(a) - Date.parse(b)).map((date) => backupArtifactName(new Date(date), BOOKMARK));
    expect([...names].sort()).toEqual(chronological);
    for (const name of names) expect(name).toContain(BOOKMARK);
  });

  it('refuses a bookmark that is not a D1 bookmark', () => {
    expect(() => backupArtifactName(new Date(), 'a/b')).toThrow();
  });
});

describe('exportCommand', () => {
  it('always exports the remote database to the given file', () => {
    const output = `${BACKUPS}/20261010T030405Z-${BOOKMARK}.sql`;
    expect(exportCommand(output, REPO)).toEqual(['wrangler', 'd1', 'export', 'testosaurus', '--remote', '--output', output]);
  });

  it('refuses an output path inside the repository', () => {
    expect(() => exportCommand(`${REPO}/packages/server/backup.sql`, REPO)).toThrow(/inside the repository/);
    expect(() => exportCommand(`${REPO}/backup.sql`, REPO)).toThrow(/inside the repository/);
    expect(() => exportCommand(`${BACKUPS}/../testosaurus/backup.sql`, REPO)).toThrow(/inside the repository/);
  });

  it('refuses a relative output path', () => {
    expect(() => exportCommand('backup.sql', REPO)).toThrow();
  });

  it('allows a sibling folder whose name starts with the repository name', () => {
    expect(exportCommand(`${BACKUPS}/x.sql`, REPO)).toContain(`${BACKUPS}/x.sql`);
  });
});

describe('assertExportPath', () => {
  it('refuses a relative path and a path inside the repository', () => {
    expect(() => assertExportPath('restore-check-ordered.sql', REPO)).toThrow(/must be absolute/);
    expect(() => assertExportPath(`${REPO}/packages/server/restore-check-ordered.sql`, REPO)).toThrow(/inside the repository/);
    expect(() => assertExportPath(`${BACKUPS}/../testosaurus/restore-check-ordered.sql`, REPO)).toThrow(/inside the repository/);
  });

  it('accepts an absolute path outside the repository', () => {
    expect(() => assertExportPath(`${BACKUPS}/restore-check-ordered.sql`, REPO)).not.toThrow();
  });
});

describe('uploadCommand and verifyCommand', () => {
  it('uploads to the private backups bucket in remote R2', () => {
    expect(BACKUP_BUCKET).toBe('testosaurus-backups');
    expect(uploadCommand('a.sql', `${BACKUPS}/a.sql`)).toEqual(['wrangler', 'r2', 'object', 'put', 'testosaurus-backups/a.sql', '--file', `${BACKUPS}/a.sql`, '--remote']);
  });

  it('reads the uploaded object back from remote R2 for verification', () => {
    expect(verifyCommand('a.sql')).toEqual(['wrangler', 'r2', 'object', 'get', 'testosaurus-backups/a.sql', '--remote', '--pipe']);
  });

  it('refuses object names with a path', () => {
    expect(() => uploadCommand('x/a.sql', `${BACKUPS}/a.sql`)).toThrow();
  });
});

describe('migrate sequence', () => {
  it('checks git and the migrations folder, then backs up, applies and locks', () => {
    expect(migrateRemoteSteps()).toEqual([
      { name: 'preflight', command: ['node', 'scripts/check-app-config.mjs', '--preflight'] },
      { name: 'backup', command: ['node', 'scripts/backup-d1.mjs'] },
      { name: 'apply', command: ['npx', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote'] },
      { name: 'lock', command: ['node', 'scripts/check-app-config.mjs', '--lock'] }
    ]);
  });

  it('stops before the backup and the apply when the preflight fails', () => {
    const run = vi.fn((step: MigrateStep) => (step.name === 'preflight' ? 1 : 0));
    const result = runSteps(migrateRemoteSteps(), run);
    expect(result).toEqual({ status: 1, failed: 'preflight', completed: [] });
    expect(run.mock.calls.map(([step]) => step.name)).toEqual(['preflight']);
  });

  it('stops with a non-zero exit when the backup fails', () => {
    const run = vi.fn((step: MigrateStep) => (step.name === 'backup' ? 1 : 0));
    const result = runSteps(migrateRemoteSteps(), run);
    expect(result.status).not.toBe(0);
    expect(result.failed).toBe('backup');
    expect(run.mock.calls.map(([step]) => step.name)).toEqual(['preflight', 'backup']);
  });

  it('does not lock when the apply fails', () => {
    const run = vi.fn((step: MigrateStep) => (step.name === 'apply' ? 2 : 0));
    const result = runSteps(migrateRemoteSteps(), run);
    expect(result).toEqual({ status: 2, failed: 'apply', completed: ['preflight', 'backup'] });
    expect(run.mock.calls.map(([step]) => step.name)).toEqual(['preflight', 'backup', 'apply']);
  });

  it('runs every step when each succeeds', () => {
    expect(runSteps(migrateRemoteSteps(), () => 0)).toEqual({ status: 0, failed: null, completed: ['preflight', 'backup', 'apply', 'lock'] });
  });
});

describe('redactExportOutput', () => {
  const SIGNED_URL = 'https://d1-exports.example.r2.cloudflarestorage.com/abc.sql?X-Amz-Signature=deadbeef';
  const EXPORT_OUTPUT = [
    ' ⛅️ wrangler 4.118.0',
    '🌀 Executing on remote database testosaurus (2ff8d367-fbfd-461e-82bd-fffcdb009572):',
    `\u001b[90mYou can also download your export from the following URL manually. This link will be valid for one hour: ${SIGNED_URL}\u001b[39m`,
    '🌀 Downloaded to /home/dev/testosaurus-backups/a.sql successfully!',
    ''
  ].join('\n');

  it('drops the presigned download URL and keeps the progress lines', () => {
    const redacted = redactExportOutput(EXPORT_OUTPUT);
    expect(redacted).not.toContain('X-Amz-Signature');
    expect(redacted).not.toContain('https://');
    expect(redacted).toContain('Executing on remote database testosaurus');
    expect(redacted).toContain('Downloaded to /home/dev/testosaurus-backups/a.sql successfully!');
  });

  it('drops any line that carries a URL', () => {
    expect(redactExportOutput(`a\nsee ${SIGNED_URL} now\nb\n`)).toBe('a\nb\n');
  });
});

describe('wranglerEnv', () => {
  it("stops wrangler from copying its output, including the export URL, into its debug log on disk", () => {
    const env = wranglerEnv({ PATH: '/usr/bin', WRANGLER_WRITE_LOGS: 'true' });
    expect(env).toEqual({ PATH: '/usr/bin', WRANGLER_WRITE_LOGS: 'false' });
  });
});

describe('backupLogEntry', () => {
  it('records bookmark, object, git sha and time as one JSON line', () => {
    const line = backupLogEntry({ bookmark: BOOKMARK, object: `testosaurus-backups/a.sql`, gitSha: 'abc123', time: '2026-10-10T03:04:05.678Z' });
    expect(line.endsWith('\n')).toBe(true);
    expect(JSON.parse(line)).toEqual({ bookmark: BOOKMARK, object: 'testosaurus-backups/a.sql', gitSha: 'abc123', time: '2026-10-10T03:04:05.678Z' });
  });
});

const PRAGMA = 'PRAGMA defer_foreign_keys=TRUE;';
const CREATE_ACCOUNT = `CREATE TABLE account (
  id                   TEXT NOT NULL PRIMARY KEY,
  userId               TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  createdAt            DATE NOT NULL
);`;
const CREATE_MIGRATIONS = `CREATE TABLE IF NOT EXISTS "d1_migrations"(
\t\tid         INTEGER PRIMARY KEY AUTOINCREMENT,
\t\tname       TEXT UNIQUE,
\t\tapplied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);`;
const CREATE_ISSUE_GROUPS = `CREATE TABLE issue_groups (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  merged_into TEXT REFERENCES "issue_groups" (id) ON DELETE SET NULL,
  title TEXT NOT NULL
);`;
const CREATE_ISSUE_LINKS = `CREATE TABLE issue_links (
  issue_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  PRIMARY KEY (issue_id, submission_id),
  FOREIGN KEY (issue_id) REFERENCES issue_groups (id) ON DELETE CASCADE,
  FOREIGN KEY (submission_id) REFERENCES "submissions" (id) ON DELETE CASCADE
);`;
const CREATE_PROJECTS = 'CREATE TABLE projects (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES User (id) ON DELETE CASCADE, name TEXT NOT NULL);';
const CREATE_SUBMISSIONS = `CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL
, issue_id TEXT);`;
const CREATE_USER = `CREATE TABLE user (
  id           TEXT NOT NULL PRIMARY KEY,
  email        TEXT NOT NULL UNIQUE,
  createdAt    DATE NOT NULL
, plan TEXT NOT NULL DEFAULT 'free');`;

const ACCOUNT_ROW = `INSERT INTO "account" ("id","userId","createdAt") VALUES('account-1','user-1','2026-09-12T10:00:00.000Z');`;
const MIGRATION_ROWS = [
  `INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(1,'0000_baseline.sql','2026-09-12 10:00:00');`,
  `INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(2,'0053_issue_groups.sql','2026-10-01 09:30:00');`
];
const ISSUE_GROUP_ROWS = [
  `INSERT INTO "issue_groups" ("id","project_id","merged_into","title") VALUES('issue-1','project-1',NULL,'Checkout button does nothing');`,
  `INSERT INTO "issue_groups" ("id","project_id","merged_into","title") VALUES('issue-2','project-1','issue-1','Pay button; dead on Safari');`
];
const ISSUE_LINK_ROW = `INSERT INTO "issue_links" ("issue_id","submission_id") VALUES('issue-1','submission-1');`;
const PROJECT_ROW = `INSERT INTO "projects" ("id","owner_id","name") VALUES('project-1','user-1','Shop');`;
const SUBMISSION_ROW = `INSERT INTO "submissions" ("id","project","payload_json","issue_id") VALUES('submission-1','project-1',replace('{"note":"it''s broken; again\\nsecond line"}','\\n',char(10)),'issue-1');`;
const USER_ROW = `INSERT INTO "user" ("id","email","createdAt","plan") VALUES('user-1','owner@example.com','2026-09-12T10:00:00.000Z','free');`;
const SEQUENCE = ['DELETE FROM sqlite_sequence;', `INSERT INTO "sqlite_sequence" ("name","seq") VALUES('d1_migrations',2);`];
const INDEXES = [
  'CREATE INDEX account_userId_idx ON account (userId);',
  'CREATE UNIQUE INDEX idx_issue_groups_open_title ON issue_groups (project_id, title) WHERE merged_into IS NULL;',
  'CREATE INDEX idx_submissions_project ON submissions (project);'
];

const RAW_STATEMENTS = [
  PRAGMA,
  CREATE_ACCOUNT, ACCOUNT_ROW,
  CREATE_MIGRATIONS, ...MIGRATION_ROWS,
  CREATE_ISSUE_GROUPS, ...ISSUE_GROUP_ROWS,
  CREATE_ISSUE_LINKS, ISSUE_LINK_ROW,
  CREATE_PROJECTS, PROJECT_ROW,
  CREATE_SUBMISSIONS, SUBMISSION_ROW,
  CREATE_USER, USER_ROW,
  ...SEQUENCE,
  ...INDEXES
];
const RAW_EXPORT = RAW_STATEMENTS.join('\n');
const ORDERED_STATEMENTS = [
  PRAGMA,
  CREATE_ACCOUNT, CREATE_MIGRATIONS, CREATE_ISSUE_GROUPS, CREATE_ISSUE_LINKS, CREATE_PROJECTS, CREATE_SUBMISSIONS, CREATE_USER,
  ...MIGRATION_ROWS, USER_ROW, ACCOUNT_ROW, PROJECT_ROW, ...ISSUE_GROUP_ROWS, SUBMISSION_ROW, ISSUE_LINK_ROW,
  ...SEQUENCE,
  ...INDEXES
];
const LINE_AFTER_RAW_EXPORT = RAW_EXPORT.split('\n').length + 1;

function rowCount(database: SqliteDatabase, table: string): unknown {
  return database.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get()?.count;
}

describe('orderExportForImport', () => {
  it('puts every table first, then the rows parents-first, then sqlite_sequence, then the indexes', () => {
    expect([...ORDERED_STATEMENTS].sort()).toEqual([...RAW_STATEMENTS].sort());
    expect(orderExportForImport(RAW_EXPORT)).toBe(`${ORDERED_STATEMENTS.join('\n')}\n`);
  });

  it('ignores REFERENCES inside comments and string literals', () => {
    const statements = [
      'CREATE TABLE account (id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES user (id));',
      `INSERT INTO "account" ("id","userId") VALUES('account-1','user-1');`,
      `CREATE TABLE user (
  id TEXT PRIMARY KEY, -- account REFERENCES user; user never REFERENCES account
  plan TEXT NOT NULL DEFAULT 'REFERENCES account (id)' /* nor REFERENCES account (id); here */
);`,
      `INSERT INTO "user" ("id","plan") VALUES('user-1','free');`
    ];
    expect(orderExportForImport(statements.join('\n'))).toBe(`${[statements[0], statements[2], statements[3], statements[1]].join('\n')}\n`);
  });

  it.each([
    'CREATE VIEW open_issues AS SELECT * FROM issue_groups WHERE merged_into IS NULL;',
    'CREATE TRIGGER user_touch AFTER UPDATE ON user BEGIN UPDATE user SET plan = plan WHERE id = new.id; END;',
    'ANALYZE sqlite_schema;',
    'PRAGMA foreign_keys=OFF;',
    `UPDATE "user" SET "plan" = 'pro';`
  ])('refuses a statement it does not recognise: %s', (statement) => {
    const exportText = `${RAW_EXPORT}\n${statement}`;
    expect(() => orderExportForImport(exportText)).toThrow(`unrecognised statement on line ${LINE_AFTER_RAW_EXPORT}: ${statement.slice(0, 24)}`);
  });

  it('refuses an export that ends inside a statement or a string', () => {
    expect(() => orderExportForImport(`${RAW_EXPORT}\nINSERT INTO "user" ("id") VALUES('user-2')`)).toThrow(`ends inside the statement on line ${LINE_AFTER_RAW_EXPORT}; it looks truncated`);
    expect(() => orderExportForImport(`${RAW_EXPORT}\nINSERT INTO "user" ("id") VALUES('user-2);`)).toThrow(`unterminated ' on line ${LINE_AFTER_RAW_EXPORT}; it looks truncated`);
  });

  it('refuses rows for a table the export never creates', () => {
    expect(() => orderExportForImport(`${RAW_EXPORT}\nINSERT INTO "ghost" ("id") VALUES(1);`)).toThrow(`ghost on line ${LINE_AFTER_RAW_EXPORT}`);
  });

  it('refuses a table created twice', () => {
    expect(() => orderExportForImport(`${RAW_EXPORT}\n${CREATE_USER}`)).toThrow(`creates table user twice (line ${LINE_AFTER_RAW_EXPORT})`);
  });

  it('refuses a foreign-key cycle between different tables', () => {
    const statements = [
      PRAGMA,
      'CREATE TABLE audit (id TEXT PRIMARY KEY);',
      'CREATE TABLE invoices (id TEXT PRIMARY KEY, latest_payment TEXT REFERENCES payments (id));',
      'CREATE TABLE payments (id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES "invoices" (id));'
    ];
    expect(() => orderExportForImport(statements.join('\n'))).toThrow('foreign-key cycle between tables invoices -> payments -> invoices');
  });

  it.skipIf(!sqlite)(`imports into SQLite with foreign keys enforced, where the raw export fails${NEEDS_SQLITE}`, () => {
    expect(() => memoryDatabase().exec(RAW_EXPORT)).toThrow(/no such table: main\.user/);

    const database = memoryDatabase();
    database.exec(orderExportForImport(RAW_EXPORT));
    const tables = ['account', 'd1_migrations', 'issue_groups', 'issue_links', 'projects', 'submissions', 'user'];
    expect(Object.fromEntries(tables.map((table) => [table, rowCount(database, table)]))).toEqual({
      account: 1,
      d1_migrations: 2,
      issue_groups: 2,
      issue_links: 1,
      projects: 1,
      submissions: 1,
      user: 1
    });
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(database.prepare(`SELECT seq FROM sqlite_sequence WHERE name = 'd1_migrations'`).get()?.seq).toBe(2);
    expect(database.prepare(`SELECT COUNT(*) AS count FROM sqlite_schema WHERE type = 'index' AND sql IS NOT NULL`).get()?.count).toBe(INDEXES.length);
  });

  it.skipIf(!sqlite)(`orders the migrated schema so each table follows every table SQLite says it references${NEEDS_SQLITE}`, () => {
    const database = memoryDatabase();
    database.exec(CREATE_MIGRATIONS);
    for (const path of Object.keys(MIGRATION_SOURCES).sort()) database.exec(MIGRATION_SOURCES[path]);
    const tables = database.prepare(`SELECT name, sql FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite%' ORDER BY name`).all() as { name: string; sql: string }[];
    const indexes = database.prepare(`SELECT sql FROM sqlite_schema WHERE type = 'index' AND sql IS NOT NULL ORDER BY name`).all() as { sql: string }[];
    const rowFor = (table: string) => `INSERT INTO "${table}" ("id") VALUES(1);`;
    const exportText = [
      PRAGMA,
      ...tables.flatMap((table) => [`${table.sql.replace(/^CREATE TABLE (?=["'])/, 'CREATE TABLE IF NOT EXISTS ')};`, rowFor(table.name)]),
      ...indexes.map((index) => `${index.sql};`)
    ].join('\n');

    const lines = orderExportForImport(exportText).split('\n');
    const position = (table: string) => lines.indexOf(rowFor(table));
    expect(position('user')).toBeLessThan(position('account'));
    for (const table of tables) {
      expect(position(table.name), table.name).toBeGreaterThan(-1);
      const references = database.prepare(`PRAGMA foreign_key_list("${table.name}")`).all() as { table: string }[];
      for (const parent of references.map((reference) => reference.table).filter((parent) => parent !== table.name)) {
        expect(position(parent), `${table.name} references ${parent}`).toBeLessThan(position(table.name));
      }
    }
    expect(summarizeExport(exportText)).toEqual({ tables: tables.length, rows: tables.length, indexes: indexes.length });
  });
});

describe('summarizeExport', () => {
  it('counts tables, data rows and indexes, leaving out sqlite_sequence', () => {
    expect(summarizeExport(RAW_EXPORT)).toEqual({ tables: 7, rows: 9, indexes: 3 });
  });
});
