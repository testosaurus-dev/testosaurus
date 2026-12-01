import { chmodSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertExportPath, orderExportForImport, summarizeExport } from './backup-d1-lib.mjs';

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = realpathSync(resolve(serverRoot, '..', '..'));
const args = process.argv.slice(2);

if (args.length !== 2) {
  console.error('Usage: node scripts/restore-prep.mjs <export.sql> <out.sql>');
  process.exit(2);
}

const [exportPath, outputPath] = args;
try {
  assertExportPath(outputPath, repoRoot);
  const target = join(realpathSync(dirname(outputPath)), basename(outputPath));
  assertExportPath(target, repoRoot);
  const exportText = readFileSync(exportPath, 'utf8');
  const ordered = orderExportForImport(exportText);
  const summary = summarizeExport(exportText);
  if (summary.tables === 0) throw new Error(`${exportPath} creates no tables, so it is not a D1 export`);
  writeFileSync(target, '', { mode: 0o600 });
  chmodSync(target, 0o600);
  writeFileSync(target, ordered);
  console.log(`Ordered ${summary.tables} tables, ${summary.rows} rows and ${summary.indexes} indexes for import into ${target} (mode 0600).`);
} catch (err) {
  console.error(`restore-prep failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
