import { SCRIPT_CHUNKS } from '../../sdk/scripts/script-chunks.mjs';

const REQUIRED = ['dist/testosaurus.js', 'dist/testosaurus.esm.js', ...SCRIPT_CHUNKS.map((chunk) => `dist/${chunk.file}`), 'index.d.ts', 'package.json'];
const ALLOWED = [...REQUIRED, 'LICENSE', 'README.md'];
const SPLIT_CHUNK = /^dist\/chunks\/[A-Za-z0-9._-]+\.js$/;

export function sdkTarballPaths(report) {
  const entries = Array.isArray(report) ? report : report && 'files' in report ? [report] : Object.values(report ?? {});
  return entries.flatMap((entry) => (entry.files ?? []).map((file) => file.path));
}

export function sdkTarballProblems(paths) {
  const problems = REQUIRED.filter((path) => !paths.includes(path)).map((path) => `the tarball lacks ${path}`);
  if (!paths.some((path) => SPLIT_CHUNK.test(path))) problems.push('the tarball has no dist/chunks/*.js, so the npm build cannot load the screenshot and replay libraries');
  for (const path of paths) {
    if (!ALLOWED.includes(path) && !SPLIT_CHUNK.test(path)) problems.push(`the tarball holds ${path}, which the SDK does not publish`);
  }
  return problems;
}
