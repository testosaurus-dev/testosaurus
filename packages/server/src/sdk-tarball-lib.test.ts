import { describe, expect, it } from 'vitest';
import { sdkTarballPaths, sdkTarballProblems } from '../scripts/sdk-tarball-lib.mjs';

const WHOLE_TARBALL = [
  'LICENSE',
  'README.md',
  'dist/chunks/chunk-WSFCRVEQ.js',
  'dist/chunks/html2canvas-pro.esm-YXRVZBBR.js',
  'dist/chunks/rrweb-WNJTH7GJ.js',
  'dist/testosaurus-replay.js',
  'dist/testosaurus-screenshot.js',
  'dist/testosaurus.esm.js',
  'dist/testosaurus.js',
  'index.d.ts',
  'package.json'
];

describe('sdkTarballProblems', () => {
  it('accepts the whole tarball, whatever the chunk hashes are', () => {
    expect(sdkTarballProblems(WHOLE_TARBALL)).toEqual([]);
    expect(sdkTarballProblems([...WHOLE_TARBALL.filter((path) => !path.startsWith('dist/chunks/')), 'dist/chunks/other-12345678.js'])).toEqual([]);
  });

  it.each(['dist/testosaurus.js', 'dist/testosaurus.esm.js', 'dist/testosaurus-screenshot.js', 'dist/testosaurus-replay.js', 'index.d.ts', 'package.json'])(
    'names %s when the tarball lacks it',
    (path) => {
      const problems = sdkTarballProblems(WHOLE_TARBALL.filter((entry) => entry !== path));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(path);
    }
  );

  it('asks for at least one split chunk', () => {
    const problems = sdkTarballProblems(WHOLE_TARBALL.filter((path) => !path.startsWith('dist/chunks/')));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('dist/chunks/');
  });

  it('names a file that has no business in the tarball', () => {
    const problems = sdkTarballProblems([...WHOLE_TARBALL, 'src/init.ts', 'dist/testosaurus.js.map']);
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('src/init.ts');
    expect(problems.join('\n')).toContain('dist/testosaurus.js.map');
  });
});

describe('sdkTarballPaths', () => {
  const files = [{ path: 'index.d.ts' }, { path: 'package.json' }];

  it('reads the report npm prints for a workspace, keyed by package name', () => {
    expect(sdkTarballPaths({ 'testosaurus-sdk': { files } })).toEqual(['index.d.ts', 'package.json']);
  });

  it('reads the report npm prints as a list', () => {
    expect(sdkTarballPaths([{ files }])).toEqual(['index.d.ts', 'package.json']);
  });

  it('reads the report of a single package', () => {
    expect(sdkTarballPaths({ files })).toEqual(['index.d.ts', 'package.json']);
  });

  it('finds nothing in an empty report', () => {
    expect(sdkTarballPaths({})).toEqual([]);
    expect(sdkTarballPaths(null)).toEqual([]);
  });
});
