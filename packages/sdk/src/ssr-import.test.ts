// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { build } from 'esbuild';

async function sourcePath(relative: string): Promise<string> {
  const { fileURLToPath } = (await import('node:url' as string)) as { fileURLToPath: (url: URL) => string };
  return fileURLToPath(new URL(relative, import.meta.url));
}

describe('server-side import', () => {
  it('runs without a window', () => {
    expect(typeof globalThis.window).toBe('undefined');
    expect(typeof globalThis.document).toBe('undefined');
  });

  it('imports the SDK source and exposes init and open', async () => {
    const sdk = await import('./index');
    expect(typeof sdk.init).toBe('function');
    expect(typeof sdk.open).toBe('function');
    expect(sdk.open()).toBe(false);
  });

  it('imports the bundled ESM build, html2canvas and rrweb included', async () => {
    const result = await build({
      entryPoints: [await sourcePath('./index.ts')],
      bundle: true,
      format: 'esm',
      target: ['es2020'],
      write: false,
      logLevel: 'silent'
    });
    const code = result.outputFiles[0].text;
    expect(code).toContain('html2canvas');
    expect(code).toContain('rrweb');
    const sdk = (await import(`data:text/javascript,${encodeURIComponent(code)}`).catch((err: unknown) => {
      throw new Error(`bundle import failed: ${err instanceof Error ? err.message : String(err)}`);
    })) as { init?: unknown; open?: unknown };
    expect(Object.keys(sdk).sort()).toEqual(['init', 'open']);
    expect(typeof sdk.init).toBe('function');
    expect(typeof sdk.open).toBe('function');
  });
});
