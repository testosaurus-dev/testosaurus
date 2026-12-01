import { isAbsolute, relative, resolve, sep } from 'node:path';

const DATABASE_NAME = 'testosaurus';
export const BACKUP_BUCKET = 'testosaurus-backups';

const BOOKMARK = /^[0-9a-f]+(?:-[0-9a-f]+)+$/i;
const OBJECT_NAME = /^[\w.-]+$/;
const URL_IN_LINE = /\b[a-z][a-z0-9+.-]*:\/\/\S/i;

export function parseBookmark(output) {
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start === -1 || end < start) throw new Error('wrangler d1 time-travel info printed no JSON');
  const bookmark = JSON.parse(output.slice(start, end + 1)).bookmark;
  if (typeof bookmark !== 'string' || !BOOKMARK.test(bookmark)) throw new Error(`wrangler d1 time-travel info returned no usable bookmark: ${String(bookmark)}`);
  return bookmark;
}

export function timeTravelInfoCommand() {
  return ['wrangler', 'd1', 'time-travel', 'info', DATABASE_NAME, '--json'];
}

export function backupArtifactName(date, bookmark) {
  if (!BOOKMARK.test(bookmark)) throw new Error(`not a D1 bookmark: ${bookmark}`);
  const stamp = date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
  return `${stamp}-${bookmark}.sql`;
}

function isInside(path, directory) {
  const rel = relative(resolve(directory), resolve(path));
  return rel === '' || !(rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel));
}

export function assertExportPath(path, repoRoot) {
  if (!isAbsolute(path)) throw new Error(`the export path must be absolute: ${path}`);
  if (isInside(path, repoRoot)) throw new Error(`refusing to write a production export inside the repository: ${path}`);
}

export function exportCommand(outputPath, repoRoot) {
  assertExportPath(outputPath, repoRoot);
  return ['wrangler', 'd1', 'export', DATABASE_NAME, '--remote', '--output', outputPath];
}

function objectKey(name) {
  if (!OBJECT_NAME.test(name)) throw new Error(`not a backup object name: ${name}`);
  return `${BACKUP_BUCKET}/${name}`;
}

export function uploadCommand(name, filePath) {
  return ['wrangler', 'r2', 'object', 'put', objectKey(name), '--file', filePath, '--remote'];
}

export function verifyCommand(name) {
  return ['wrangler', 'r2', 'object', 'get', objectKey(name), '--remote', '--pipe'];
}

export function migrateRemoteSteps() {
  return [
    { name: 'preflight', command: ['node', 'scripts/check-app-config.mjs', '--preflight'] },
    { name: 'backup', command: ['node', 'scripts/backup-d1.mjs'] },
    { name: 'apply', command: ['npx', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote'] },
    { name: 'lock', command: ['node', 'scripts/check-app-config.mjs', '--lock'] }
  ];
}

export function runSteps(steps, run) {
  const completed = [];
  for (const step of steps) {
    const status = run(step);
    if (status !== 0) return { status: status || 1, failed: step.name, completed };
    completed.push(step.name);
  }
  return { status: 0, failed: null, completed };
}

export function redactExportOutput(output) {
  return output.split('\n').filter((line) => !URL_IN_LINE.test(line)).join('\n');
}

export function wranglerEnv(env) {
  return { ...env, WRANGLER_WRITE_LOGS: 'false' };
}

export function backupLogEntry(entry) {
  return `${JSON.stringify({ bookmark: entry.bookmark, object: entry.object, gitSha: entry.gitSha, time: entry.time })}\n`;
}

const SEQUENCE_TABLE = 'sqlite_sequence';
const CLOSERS = { "'": "'", '"': '"', '`': '`', '[': ']', '--': '\n', '/*': '*/' };
const BARE_IDENTIFIER = /^[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*$/;

function lineAt(sqlText, offset) {
  return sqlText.slice(0, offset).split('\n').length;
}

function preview(text) {
  const firstLine = text.split('\n', 1)[0];
  return firstLine.length > 100 ? `${firstLine.slice(0, 100)}...` : firstLine;
}

function skipQuotedOrComment(sqlText, index, opener) {
  const closer = CLOSERS[opener];
  let end = sqlText.indexOf(closer, index + opener.length);
  while (end !== -1 && closer === opener && sqlText[end + 1] === closer) end = sqlText.indexOf(closer, end + 2);
  if (end !== -1) return end + closer.length;
  if (opener === '--') return sqlText.length;
  throw new Error(`the export has an unterminated ${opener} on line ${lineAt(sqlText, index)}; it looks truncated`);
}

function firstNonSpace(sqlText, from) {
  const nonSpace = /\S/g;
  nonSpace.lastIndex = from;
  return nonSpace.exec(sqlText)?.index ?? sqlText.length;
}

function splitStatements(sqlText) {
  const boundary = /['"`[;]|--|\/\*/g;
  const statements = [];
  let start = 0;
  for (let match = boundary.exec(sqlText); match !== null; match = boundary.exec(sqlText)) {
    if (match[0] !== ';') {
      boundary.lastIndex = skipQuotedOrComment(sqlText, match.index, match[0]);
      continue;
    }
    const offset = firstNonSpace(sqlText, start);
    statements.push({ text: sqlText.slice(offset, boundary.lastIndex), offset });
    start = boundary.lastIndex;
  }
  const rest = firstNonSpace(sqlText, start);
  if (rest < sqlText.length) throw new Error(`the export ends inside the statement on line ${lineAt(sqlText, rest)}; it looks truncated`);
  return statements;
}

function* sqlTokens(text) {
  const token = /\s+|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|'(?:[^']|'')*'|[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*|[\s\S]/y;
  for (let match = token.exec(text); match !== null; match = token.exec(text)) {
    if (!/^(?:\s|--|\/\*)/.test(match[0])) yield match[0];
  }
}

function headTokens(text, count) {
  const tokens = [];
  for (const token of sqlTokens(text)) {
    tokens.push(token);
    if (tokens.length === count) break;
  }
  return tokens;
}

function identifierName(token) {
  if (token === undefined) return null;
  const quote = token[0];
  if (quote === '"' || quote === '`' || quote === "'") return token.slice(1, -1).replaceAll(`${quote}${quote}`, quote);
  if (quote === '[') return token.slice(1, -1);
  return BARE_IDENTIFIER.test(token) ? token : null;
}

function tableKey(name) {
  return name.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

function readTable(statement, sqlText) {
  const tokens = [...sqlTokens(statement.text)];
  const nameAt = tokens.slice(2, 5).join(' ').toUpperCase() === 'IF NOT EXISTS' ? 5 : 2;
  const name = identifierName(tokens[nameAt]);
  if (name === null) throw new Error(`cannot read the table name on line ${lineAt(sqlText, statement.offset)}: ${preview(statement.text)}`);
  const references = [];
  for (const [index, token] of tokens.entries()) {
    if (token.toUpperCase() !== 'REFERENCES') continue;
    const parent = identifierName(tokens[index + 1]);
    if (parent === null) throw new Error(`cannot read the table after REFERENCES in ${name} on line ${lineAt(sqlText, statement.offset)}`);
    references.push(tableKey(parent));
  }
  return { name, key: tableKey(name), references, text: statement.text };
}

function parseExport(sqlText) {
  const plan = { pragmas: [], tables: new Map(), rows: new Map(), sequence: [], indexes: [] };
  for (const statement of splitStatements(sqlText)) {
    const head = headTokens(statement.text, 6);
    const shape = head.join(' ').toUpperCase();
    const target = identifierName(head[2]);
    if (shape === 'PRAGMA DEFER_FOREIGN_KEYS = TRUE ;') {
      plan.pragmas.push(statement.text);
    } else if (shape.startsWith('CREATE TABLE ')) {
      const table = readTable(statement, sqlText);
      if (plan.tables.has(table.key)) throw new Error(`the export creates table ${table.name} twice (line ${lineAt(sqlText, statement.offset)})`);
      plan.tables.set(table.key, table);
    } else if (shape.startsWith('CREATE INDEX ') || shape.startsWith('CREATE UNIQUE INDEX ')) {
      plan.indexes.push(statement.text);
    } else if (shape === 'DELETE FROM SQLITE_SEQUENCE ;') {
      plan.sequence.push(statement.text);
    } else if (shape.startsWith('INSERT INTO ') && target !== null) {
      const key = tableKey(target);
      if (key === SEQUENCE_TABLE) {
        plan.sequence.push(statement.text);
      } else {
        const rows = plan.rows.get(key) ?? { name: target, offset: statement.offset, statements: [] };
        rows.statements.push(statement.text);
        plan.rows.set(key, rows);
      }
    } else {
      throw new Error(`unrecognised statement on line ${lineAt(sqlText, statement.offset)}: ${preview(statement.text)}`);
    }
  }
  for (const [key, rows] of plan.rows) {
    if (!plan.tables.has(key)) throw new Error(`the export inserts rows into ${rows.name} on line ${lineAt(sqlText, rows.offset)} but never creates that table`);
  }
  return plan;
}

function describeCycle(waiting) {
  const byKey = new Map(waiting.map((entry) => [entry.table.key, entry]));
  const path = [];
  let current = waiting[0];
  while (!path.includes(current)) {
    path.push(current);
    current = byKey.get([...current.parents].find((parent) => byKey.has(parent)));
  }
  return [...path.slice(path.indexOf(current)), current].map((entry) => entry.table.name).join(' -> ');
}

function parentsFirst(tables) {
  const waiting = [...tables.values()].map((table) => ({
    table,
    parents: new Set(table.references.filter((parent) => parent !== table.key && tables.has(parent)))
  }));
  const placed = new Set();
  const order = [];
  while (waiting.length > 0) {
    const ready = waiting.findIndex((entry) => [...entry.parents].every((parent) => placed.has(parent)));
    if (ready === -1) throw new Error(`the export has a foreign-key cycle between tables ${describeCycle(waiting)}, so no parents-first order exists`);
    const [{ table }] = waiting.splice(ready, 1);
    placed.add(table.key);
    order.push(table);
  }
  return order;
}

export function orderExportForImport(sqlText) {
  const plan = parseExport(sqlText);
  const rows = parentsFirst(plan.tables).flatMap((table) => plan.rows.get(table.key)?.statements ?? []);
  const ordered = [...plan.pragmas, ...[...plan.tables.values()].map((table) => table.text), ...rows, ...plan.sequence, ...plan.indexes];
  return ordered.length === 0 ? '' : `${ordered.join('\n')}\n`;
}

export function summarizeExport(sqlText) {
  const plan = parseExport(sqlText);
  const rows = [...plan.rows.values()].reduce((total, table) => total + table.statements.length, 0);
  return { tables: plan.tables.size, rows, indexes: plan.indexes.length };
}
