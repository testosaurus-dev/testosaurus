import type * as Esbuild from 'esbuild';

export const SDK_ROOT: string;
export const INITIAL_SCRIPT_GZIP_BUDGET_BYTES: number;

export interface ScriptTagBundle {
  versions: Record<string, string>;
  chunks: Array<{ file: string; contents: Uint8Array }>;
  main: { file: string; contents: Uint8Array; metafile: Esbuild.Metafile };
}

export function gzipBytes(contents: Uint8Array): number;
export function chunkVersion(contents: Uint8Array): string;
export function chunkBuildOptions(chunk: { entry: string; file: string }, overrides?: Esbuild.BuildOptions): Esbuild.BuildOptions;
export function scriptBundleOptions(versions: Record<string, string>, overrides?: Esbuild.BuildOptions): Esbuild.BuildOptions;
export function esmBundleOptions(overrides?: Esbuild.BuildOptions): Esbuild.BuildOptions;
export function buildScriptTagBundle(esbuild: typeof Esbuild, overrides?: Esbuild.BuildOptions): Promise<ScriptTagBundle>;
