import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const dirs: string[] = [];

const BUILD_SCRIPT = `import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
writeFileSync('dist/testosaurus.js', 'window.Testosaurus = { chunks: true };\\n');
writeFileSync('dist/testosaurus-screenshot.js', 'globalThis.shot = 1;\\n');
writeFileSync('dist/testosaurus-replay.js', 'globalThis.replay = 1;\\n');
writeFileSync('dist/testosaurus.esm.js', 'export {};\\n');
`;

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function run(cwd: string, script: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(execPath, [script], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

async function fixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'copy-sdk-'));
  dirs.push(root);
  const files: Record<string, string> = {
    'packages/server/scripts/copy-sdk.mjs': await readFile(join(serverRoot, 'scripts', 'copy-sdk.mjs'), 'utf8'),
    'packages/server/scripts/stamp-sdk-version.mjs': await readFile(join(serverRoot, 'scripts', 'stamp-sdk-version.mjs'), 'utf8'),
    'packages/sdk/scripts/script-chunks.mjs': await readFile(join(serverRoot, '..', 'sdk', 'scripts', 'script-chunks.mjs'), 'utf8'),
    'packages/sdk/package.json': JSON.stringify({ name: 'fixture-sdk', private: true, type: 'module', scripts: { build: 'node build.mjs' } }),
    'packages/sdk/build.mjs': BUILD_SCRIPT,
    'packages/server/public/integration.html': '<script src="/testosaurus.js?v=@SDK_VERSION@"></script>',
    'packages/server/public/testosaurus-old.js': 'globalThis.old = 1;\n',
    'packages/server/public/robots.txt': 'User-agent: *\n'
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

describe('copy-sdk', () => {
  it('copies the script and each chunk file next to it, and the hash covers the script', async () => {
    const root = await fixture();
    const result = await run(root, join('packages', 'server', 'scripts', 'copy-sdk.mjs'));
    expect(result.code, result.output).toBe(0);
    const pub = join(root, 'packages', 'server', 'public');
    const dist = join(root, 'packages', 'sdk', 'dist');
    for (const file of ['testosaurus.js', 'testosaurus-screenshot.js', 'testosaurus-replay.js']) {
      expect(await readFile(join(pub, file), 'utf8')).toBe(await readFile(join(dist, file), 'utf8'));
    }
    expect(await readFile(join(pub, 'testosaurus.latest.js'), 'utf8')).toBe(await readFile(join(dist, 'testosaurus.js'), 'utf8'));
    const hash = createHash('sha256').update(await readFile(join(dist, 'testosaurus.js'))).digest('hex').slice(0, 12);
    expect(JSON.parse(await readFile(join(pub, 'testosaurus.version.json'), 'utf8'))).toEqual({ hash, url: `/testosaurus.js?v=${hash}` });
    expect(await readFile(join(pub, 'integration.html'), 'utf8')).toBe(`<script src="/testosaurus.js?v=${hash}"></script>`);
  }, 30_000);

  it('does not publish the ESM build and removes a chunk the build no longer produces', async () => {
    const root = await fixture();
    const result = await run(root, join('packages', 'server', 'scripts', 'copy-sdk.mjs'));
    expect(result.code, result.output).toBe(0);
    const published = (await readdir(join(root, 'packages', 'server', 'public'))).sort();
    expect(published).toEqual([
      'integration.html',
      'robots.txt',
      'testosaurus-replay.js',
      'testosaurus-screenshot.js',
      'testosaurus.js',
      'testosaurus.latest.js',
      'testosaurus.version.json'
    ]);
  }, 30_000);
});
