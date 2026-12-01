import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { collectFiles, replaceVersionRefs, stampHash, VERSION_MARKER } from '../scripts/stamp-sdk-version.mjs';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const dirs: string[] = [];

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'stamp-'));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe('replaceVersionRefs', () => {
  it('replaces the marker with the hash', () => {
    expect(replaceVersionRefs('<script src="/testosaurus.js?v=@SDK_VERSION@"></script>', 'abc123def456')).toBe(
      '<script src="/testosaurus.js?v=abc123def456"></script>'
    );
  });

  it('replaces a stale hash with the current hash', () => {
    expect(replaceVersionRefs('<script src="/testosaurus.js?v=26f7800961cf"></script>', 'abc123def456')).toBe(
      '<script src="/testosaurus.js?v=abc123def456"></script>'
    );
  });

  it('replaces multiple references in one file', () => {
    const html = `<script src="/testosaurus.js?v=@SDK_VERSION@"></script>\n<script src="/testosaurus.js?v=@SDK_VERSION@"></script>`;
    expect(replaceVersionRefs(html, 'abc123def456')).toBe(
      `<script src="/testosaurus.js?v=abc123def456"></script>\n<script src="/testosaurus.js?v=abc123def456"></script>`
    );
  });

  it('keeps the closing parenthesis and punctuation of a Markdown link', () => {
    expect(replaceVersionRefs('See [the bundle](https://testosaurus.dev/testosaurus.js?v=27a499acd3a1).', 'abc123def456')).toBe(
      'See [the bundle](https://testosaurus.dev/testosaurus.js?v=abc123def456).'
    );
  });

  it('keeps the closing backtick of an inline code span', () => {
    expect(replaceVersionRefs('`https://testosaurus.dev/testosaurus.js?v=27a499acd3a1` in prod, `/testosaurus.js?v=@SDK_VERSION@`.', 'abc123def456')).toBe(
      '`https://testosaurus.dev/testosaurus.js?v=abc123def456` in prod, `/testosaurus.js?v=abc123def456`.'
    );
  });

  it('keeps an escaped attribute quote after the hash', () => {
    expect(replaceVersionRefs('&lt;script src="/testosaurus.js?v=27a499acd3a1"&gt;', 'abc123def456')).toBe('&lt;script src="/testosaurus.js?v=abc123def456"&gt;');
    expect(replaceVersionRefs('src=&quot;/testosaurus.js?v=27a499acd3a1&quot;', 'abc123def456')).toBe('src=&quot;/testosaurus.js?v=abc123def456&quot;');
  });

  it('leaves files without the versioned url untouched', () => {
    const html = '<script src="/assets/site.js" defer></script>';
    expect(replaceVersionRefs(html, 'abc123def456')).toBe(html);
  });
});

describe('collectFiles', () => {
  it('returns the html, txt and md files recursively', async () => {
    const root = await makeDir();
    await writeFile(join(root, 'index.html'), '<html></html>');
    await writeFile(join(root, 'llms-full.txt'), 'docs');
    await writeFile(join(root, 'app.js'), 'x');
    await mkdir(join(root, 'docs'), { recursive: true });
    await writeFile(join(root, 'docs', 'quickstart.html'), '<html></html>');
    await writeFile(join(root, 'docs', 'agent-skill.md'), '# Skill');
    await writeFile(join(root, 'docs', 'data.json'), '{}');
    const files = (await collectFiles(root)).map((f) => f.replaceAll('\\', '/'));
    const expected = ['index.html', 'llms-full.txt', 'docs/quickstart.html', 'docs/agent-skill.md'].map((rel) => `${root}/${rel}`.replaceAll('\\', '/'));
    expect(files.sort()).toEqual(expected.sort());
  });

  it('limits the scan to the given extensions', async () => {
    const root = await makeDir();
    await writeFile(join(root, 'index.html'), '<html></html>');
    await writeFile(join(root, 'llms.txt'), 'docs');
    const files = await collectFiles(root, ['.txt']);
    expect(files.map((f) => f.replaceAll('\\', '/'))).toEqual([`${root}/llms.txt`.replaceAll('\\', '/')]);
  });
});

describe('stampHash', () => {
  it('stamps the hash into fixture files', async () => {
    const root = await makeDir();
    const a = join(root, 'a.html');
    const b = join(root, 'b.html');
    await writeFile(a, '<script src="/testosaurus.js?v=@SDK_VERSION@"></script>');
    await writeFile(b, '<p>no sdk here</p>');
    await stampHash([a, b], 'abc123def456');
    expect(await readFile(a, 'utf8')).toBe('<script src="/testosaurus.js?v=abc123def456"></script>');
    expect(await readFile(b, 'utf8')).toBe('<p>no sdk here</p>');
  });

  it('stamps the current hash into llms text and markdown files', async () => {
    const root = await makeDir();
    const llms = join(root, 'llms-full.txt');
    const skill = join(root, 'agent-skill.md');
    await writeFile(llms, 'Script tag:\n<script src="https://testosaurus.dev/testosaurus.js?v=27a499acd3a1"></script>\n');
    await writeFile(skill, '`<script src="/testosaurus.js?v=@SDK_VERSION@">`\n');
    await stampHash(await collectFiles(root), 'abc123def456');
    expect(await readFile(llms, 'utf8')).toBe('Script tag:\n<script src="https://testosaurus.dev/testosaurus.js?v=abc123def456"></script>\n');
    expect(await readFile(skill, 'utf8')).toBe('`<script src="/testosaurus.js?v=abc123def456">`\n');
  });

  it('throws when a marker remains after stamping', async () => {
    const root = await makeDir();
    const a = join(root, 'a.html');
    await writeFile(a, `bare ${VERSION_MARKER} not in a versioned url`);
    await expect(stampHash([a], 'abc123def456')).rejects.toThrow(VERSION_MARKER);
  });
});

const SDK_SOURCE = 'window.Testosaurus = {};\n';
const SCREENSHOT_CHUNK = 'globalThis.shot = 1;\n';
const REPLAY_CHUNK = 'globalThis.replay = 1;\n';

function run(file: string, args: string[], cwd: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

async function committedRepo(): Promise<string> {
  const root = await makeDir();
  const hash = createHash('sha256').update(SDK_SOURCE).digest('hex').slice(0, 12);
  const files: Record<string, string> = {
    'packages/sdk/dist/testosaurus.js': SDK_SOURCE,
    'packages/sdk/dist/testosaurus-screenshot.js': SCREENSHOT_CHUNK,
    'packages/sdk/dist/testosaurus-replay.js': REPLAY_CHUNK,
    'packages/sdk/scripts/script-chunks.mjs': await readFile(join(serverRoot, '..', 'sdk', 'scripts', 'script-chunks.mjs'), 'utf8'),
    'packages/server/scripts/check-sdk-synced.mjs': await readFile(join(serverRoot, 'scripts', 'check-sdk-synced.mjs'), 'utf8'),
    'packages/server/scripts/stamp-sdk-version.mjs': await readFile(join(serverRoot, 'scripts', 'stamp-sdk-version.mjs'), 'utf8'),
    'packages/server/public/testosaurus.js': SDK_SOURCE,
    'packages/server/public/testosaurus.latest.js': SDK_SOURCE,
    'packages/server/public/testosaurus-screenshot.js': SCREENSHOT_CHUNK,
    'packages/server/public/testosaurus-replay.js': REPLAY_CHUNK,
    'packages/server/public/testosaurus.version.json': JSON.stringify({ hash, url: `/testosaurus.js?v=${hash}` }),
    'packages/server/public/docs/quickstart.html': `<script src="/testosaurus.js?v=${hash}"></script>`,
    'packages/server/public/docs/mcp.html': '<p>Connect your agent.</p>',
    'packages/server/public/llms.txt': '# Testosaurus\n',
    'packages/server/public/llms-full.txt': `<script src="https://testosaurus.dev/testosaurus.js?v=${hash}"></script>\n`
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  const identity = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false'];
  for (const args of [['init', '-q'], ['add', '-A'], [...identity, 'commit', '-q', '--no-verify', '-m', 'fixture']]) {
    const result = await run('git', args, root);
    expect(result.code, result.output).toBe(0);
  }
  return root;
}

function checkSynced(root: string): Promise<{ code: number; output: string }> {
  return run(execPath, [join(root, 'packages', 'server', 'scripts', 'check-sdk-synced.mjs')], root);
}

describe('check-sdk-synced', () => {
  it('passes when the committed public files match the fresh build', async () => {
    const result = await checkSynced(await committedRepo());
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('fails when a committed SDK chunk differs from the fresh build', async () => {
    const root = await committedRepo();
    await writeFile(join(root, 'packages', 'sdk', 'dist', 'testosaurus-replay.js'), 'globalThis.replay = 2;\n');
    const result = await checkSynced(root);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('FAIL');
    expect(result.output).toContain('testosaurus-replay.js');
  });

  it('fails when the fresh build produced a chunk the public folder lacks', async () => {
    const root = await committedRepo();
    await rm(join(root, 'packages', 'server', 'public', 'testosaurus-screenshot.js'), { recursive: true, force: true });
    const result = await checkSynced(root);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('testosaurus-screenshot.js');
  });

  it('fails when the SDK build produced no chunk file', async () => {
    const root = await committedRepo();
    await rm(join(root, 'packages', 'sdk', 'dist', 'testosaurus-screenshot.js'), { recursive: true, force: true });
    const result = await checkSynced(root);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('testosaurus-screenshot.js');
    expect(result.output).toContain('packages/sdk/dist');
  });

  it('fails when the public folder keeps a chunk the build no longer produces', async () => {
    const root = await committedRepo();
    await writeFile(join(root, 'packages', 'server', 'public', 'testosaurus-old.js'), 'globalThis.old = 1;\n');
    const result = await checkSynced(root);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('testosaurus-old.js');
  });

  it('fails when a chunk matches the fresh build but git does not track it', async () => {
    const root = await committedRepo();
    const removed = await run('git', ['rm', '-q', '--cached', 'packages/server/public/testosaurus-replay.js'], root);
    expect(removed.code, removed.output).toBe(0);
    const result = await checkSynced(root);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('FAIL');
    expect(result.output).toContain('testosaurus-replay.js');
    expect(result.output).toContain('git');
  });

  it('fails when the build rewrites a committed docs page', async () => {
    const root = await committedRepo();
    await writeFile(join(root, 'packages', 'server', 'public', 'docs', 'mcp.html'), '<p>Connect your agent with the demo key.</p>');
    const result = await checkSynced(root);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('FAIL');
    expect(result.output).toContain('docs');
  });
});
