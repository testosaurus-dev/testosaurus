import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { collectFiles } from '../scripts/stamp-sdk-version.mjs';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const SOURCE_FOLDERS = ['packages/server/src', 'packages/sdk/src', 'packages/shared/src', 'packages/watchdog/src'];
const SOURCE_EXTENSIONS = ['.ts', '.mjs', '.js', '.css', '.html'];
const EXCLUDED = /(?:\.test\.ts|-kit\.ts|\.d\.ts)$|(?:^|\/)(?:test-env\.ts|test-members\.ts)$|\/fixtures\//;
const PRODUCTION_HOST = 'testosaurus.dev';

const ALLOWED = [
  { file: 'packages/sdk/src/init.ts', line: "const DEFAULT_ENDPOINT = 'https://testosaurus.dev';" },
  {
    file: 'packages/sdk/src/widget-views.ts',
    line: `\${showBranding ? '<a id="branding" href="https://testosaurus.dev" target="_blank" rel="noopener">Powered by Testosaurus</a>' : ''}`
  }
];

interface PackageManifest {
  license?: string;
}

interface Lockfile {
  packages: Record<string, PackageManifest>;
}

async function hostLines(): Promise<Array<{ file: string; line: string }>> {
  const found: Array<{ file: string; line: string }> = [];
  for (const folder of SOURCE_FOLDERS) {
    for (const path of await collectFiles(`${repoRoot}${folder}`, SOURCE_EXTENSIONS)) {
      const file = path.slice(repoRoot.length).split('\\').join('/');
      if (EXCLUDED.test(file)) continue;
      for (const line of (await readFile(path, 'utf8')).split('\n')) {
        if (line.includes(PRODUCTION_HOST)) found.push({ file, line: line.trim() });
      }
    }
  }
  return found.sort((a, b) => a.file.localeCompare(b.file));
}

async function manifest(path: string): Promise<PackageManifest> {
  return JSON.parse(await readFile(`${repoRoot}${path}`, 'utf8')) as PackageManifest;
}

const LICENSES: Array<{ manifest: string; lockEntry: string; license: string }> = [
  { manifest: 'package.json', lockEntry: '', license: 'AGPL-3.0-only' },
  { manifest: 'packages/server/package.json', lockEntry: 'packages/server', license: 'AGPL-3.0-only' },
  { manifest: 'packages/marketing/package.json', lockEntry: 'packages/marketing', license: 'AGPL-3.0-only' },
  { manifest: 'packages/watchdog/package.json', lockEntry: 'packages/watchdog', license: 'AGPL-3.0-only' },
  { manifest: 'packages/shared/package.json', lockEntry: 'packages/shared', license: 'MIT' },
  { manifest: 'packages/sdk/package.json', lockEntry: 'packages/sdk', license: 'MIT' }
];

describe('self-host configuration', () => {
  it('names the production host only as the SDK default endpoint and the branding link', async () => {
    expect(await hostLines()).toEqual(ALLOWED);
  });

  it.each(LICENSES)('declares $license in $manifest and in the lockfile', async ({ manifest: path, lockEntry, license }) => {
    expect((await manifest(path)).license).toBe(license);
    const lock = JSON.parse(await readFile(`${repoRoot}package-lock.json`, 'utf8')) as Lockfile;
    expect(lock.packages[lockEntry].license).toBe(license);
  });
});
