// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import * as esbuild from 'esbuild';
import { INITIAL_SCRIPT_GZIP_BUDGET_BYTES, buildScriptTagBundle, chunkBuildOptions, esmBundleOptions, gzipBytes, scriptBundleOptions, type ScriptTagBundle } from '../scripts/build-config.mjs';
import { SCRIPT_CHUNKS } from '../scripts/script-chunks.mjs';

const LIBRARY_INPUT = /node_modules\/(?:rrweb|@rrweb|html2canvas-pro)\//;

interface VmModule {
  createContext(sandbox: object): object;
  runInContext(code: string, context: object): string;
}

let bundle: ScriptTagBundle;

beforeAll(async () => {
  bundle = await buildScriptTagBundle(esbuild, { logLevel: 'silent' });
}, 60_000);

function text(contents: Uint8Array): string {
  return new TextDecoder().decode(contents);
}

describe('licence comments', () => {
  it('keeps legal comments at the end of every bundle', () => {
    for (const chunk of SCRIPT_CHUNKS) expect(chunkBuildOptions(chunk).legalComments).toBe('eof');
    expect(scriptBundleOptions({}).legalComments).toBe('eof');
    expect(esmBundleOptions().legalComments).toBe('eof');
  });

  it('carries the html2canvas-pro notice in the screenshot chunk', () => {
    const screenshot = text(bundle.chunks.find((chunk) => chunk.file === 'testosaurus-screenshot.js')!.contents);
    expect(screenshot).toMatch(/html2canvas-pro [\d.]+ </);
    expect(screenshot).toContain('Released under MIT License');
  });

  it('lists the bundled licences in the replay chunk', () => {
    const replay = text(bundle.chunks.find((chunk) => chunk.file === 'testosaurus-replay.js')!.contents);
    expect(replay).toContain('Bundled license information');
  });
});

describe('script-tag bundle', () => {
  it('keeps html2canvas-pro and rrweb out of the script a page downloads up front', () => {
    const inputs = Object.keys(bundle.main.metafile.inputs);
    expect(inputs.filter((input) => LIBRARY_INPUT.test(input))).toEqual([]);
    expect(inputs.some((input) => input.endsWith('src/chunk-loader.ts'))).toBe(true);
    expect(inputs.some((input) => input.endsWith('src/vendor.ts'))).toBe(false);
  });

  it('stays within the gzip budget for the initial script', () => {
    expect(gzipBytes(bundle.main.contents)).toBeLessThanOrEqual(INITIAL_SCRIPT_GZIP_BUDGET_BYTES);
  });

  it('is far smaller than the chunks it defers', () => {
    const deferred = bundle.chunks.reduce((total, chunk) => total + gzipBytes(chunk.contents), 0);
    expect(deferred).toBeGreaterThan(100 * 1024);
    expect(gzipBytes(bundle.main.contents)).toBeLessThan(deferred);
  });

  it('emits one file per chunk beside the script, named as the build declares', () => {
    expect(bundle.chunks.map((chunk) => chunk.file)).toEqual(SCRIPT_CHUNKS.map((chunk) => chunk.file));
    expect(SCRIPT_CHUNKS.map((chunk) => chunk.file)).toEqual(['testosaurus-screenshot.js', 'testosaurus-replay.js']);
  });

  it('points the script at each chunk file with the version of that chunk content', () => {
    const main = text(bundle.main.contents);
    for (const chunk of SCRIPT_CHUNKS) {
      expect(bundle.versions[chunk.name]).toMatch(/^[0-9a-f]{12}$/);
      expect(main).toContain(`"${chunk.file}","${bundle.versions[chunk.name]}"`);
    }
  });

  it('gives each chunk its own version', () => {
    expect(new Set(Object.values(bundle.versions)).size).toBe(SCRIPT_CHUNKS.length);
  });

  it('registers html2canvas and rrweb where the loader looks for them', async () => {
    const { createContext, runInContext } = (await import('node:vm' as string)) as VmModule;
    const sandbox: Record<string, unknown> = { document: {}, navigator: { userAgent: 'node' }, location: { href: 'https://example.test/' } };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    const context = createContext(sandbox);
    for (const chunk of bundle.chunks) runInContext(text(chunk.contents), context);
    const registered = (name: string): string => runInContext(`typeof globalThis[Symbol.for('testosaurus.chunks')].${name}`, context);
    expect(registered('html2canvas')).toBe('function');
    expect(registered('rrweb')).toBe('function');
  });
});

describe('npm esm bundle', () => {
  it('imports html2canvas-pro and rrweb through dynamic import into their own chunks', async () => {
    const result = await esbuild.build(esmBundleOptions({ write: false, logLevel: 'silent', metafile: true }));
    const files = result.outputFiles!.map((file) => ({ path: file.path.replaceAll('\\', '/'), text: file.text }));
    const entry = files.find((file) => file.path.endsWith('/dist/testosaurus.esm.js'));
    const chunks = files.filter((file) => file.path.includes('/dist/chunks/'));
    expect(entry).toBeDefined();
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(entry!.text.match(/import\("\.\/chunks\/[^"]+\.js"\)/g)).toHaveLength(2);
    const entryInputs = Object.values(result.metafile!.outputs).find((output) => output.entryPoint)!.inputs;
    expect(Object.keys(entryInputs).filter((input) => LIBRARY_INPUT.test(input))).toEqual([]);
    expect(chunks.some((chunk) => chunk.text.includes('html2canvas'))).toBe(true);
    expect(chunks.some((chunk) => chunk.text.includes('rr_width'))).toBe(true);
  }, 60_000);
});
