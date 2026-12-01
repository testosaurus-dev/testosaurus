import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const publicRoot = join(serverRoot, 'public');
const marketingPublic = join(serverRoot, '..', 'marketing', 'public');
const dirs: string[] = [];

function runScript(script: string, args: string[] = []): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(execPath, [join(serverRoot, 'scripts', script), ...args], { cwd: serverRoot }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('copy-testo', () => {
  it('ships the finished artwork and skips the *-raw source renders', async () => {
    const root = await mkdtemp(join(tmpdir(), 'copy-testo-'));
    dirs.push(root);
    const src = join(root, 'res');
    const dest = join(root, 'public-testo');
    await mkdir(join(src, 'poses'), { recursive: true });
    await mkdir(join(src, 'props'), { recursive: true });
    await mkdir(join(src, 'dynamic', 'point'), { recursive: true });
    for (const file of ['poses/testo-tennis.png', 'poses/testo-tennis-raw.png', 'poses/testo-raw-sketch.png', 'poses/testo-rawr.png', 'poses/testo-point.xcf', 'props/prop-rock.png', 'dynamic/point/testo-point-arm.png']) {
      await writeFile(join(src, file), file);
    }
    await mkdir(dest, { recursive: true });
    await writeFile(join(dest, 'stale.png'), 'stale');
    const result = await runScript('copy-testo.mjs', [src, dest]);
    expect(result.code).toBe(0);
    expect((await readdir(dest)).sort()).toEqual(['prop-rock.png', 'testo-point-arm.png', 'testo-rawr.png', 'testo-tennis.png']);
  });
});

describe('public artwork', () => {
  it('ships no *-raw renders and no unused clay art', async () => {
    expect((await readdir(join(publicRoot, 'assets', 'testo'))).filter((file) => /-raw(-|\.|$)/.test(file))).toEqual([]);
    expect(await readdir(join(publicRoot, 'assets'))).not.toContain('clay');
  });

  it('keeps the unused clay art out of the marketing assets the build copies into public', async () => {
    expect(await readdir(join(marketingPublic, 'assets'))).not.toContain('clay');
  });

  it('ships a 240px testo-typing variant for the 120px docs slot', async () => {
    const png = await readFile(join(publicRoot, 'assets', 'testo', 'testo-typing-240.png'));
    const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(header.getUint32(16)).toBe(240);
    expect(header.getUint32(20)).toBe(240);
    expect(png.byteLength).toBeLessThan(100_000);
  });

  it('passes the Testo sync check', async () => {
    const result = await runScript('check-testo-synced.mjs');
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });

  it('references every file in public/_astro from a public page or another _astro file', async () => {
    const astroDir = join(publicRoot, '_astro');
    const files = await readdir(astroDir);
    const pages = (await readdir(publicRoot)).filter((file) => file.endsWith('.html'));
    const htmlPages = await Promise.all(pages.map((file) => readFile(join(publicRoot, file), 'utf8')));
    const chunks = await Promise.all(files.map((file) => readFile(join(astroDir, file), 'utf8')));
    files.forEach((file, index) => {
      const others = chunks.filter((_chunk, other) => other !== index);
      expect([...htmlPages, ...others].some((text) => text.includes(file)), file).toBe(true);
    });
  });
});
