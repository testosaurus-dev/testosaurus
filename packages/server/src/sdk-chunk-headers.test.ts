import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SCRIPT_CHUNKS } from '../../sdk/scripts/script-chunks.mjs';

const headersFile = readFileSync(fileURLToPath(new URL('../public/_headers', import.meta.url)), 'utf8');

function rulesFor(path: string): Map<string, string> {
  const merged = new Map<string, string>();
  let matches = false;
  for (const line of headersFile.split(/\r?\n/)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const pattern = new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
      matches = pattern.test(path);
      continue;
    }
    const entry = line.trim();
    if (!matches || entry.startsWith('!')) continue;
    const colon = entry.indexOf(':');
    merged.set(entry.slice(0, colon).trim().toLowerCase(), entry.slice(colon + 1).trim());
  }
  return merged;
}

describe('public/_headers for the SDK chunk files', () => {
  it.each(SCRIPT_CHUNKS.map((chunk) => `/${chunk.file}`))('caches %s for a year and serves it to any origin', (path) => {
    const headers = rulesFor(path);
    expect(headers.get('cache-control')).toBe('public, max-age=31556952, immutable');
    expect(headers.get('access-control-allow-origin')).toBe('*');
    expect(headers.get('cross-origin-resource-policy')).toBe('cross-origin');
  });

  it('leaves the script and its latest copy on their own rules', () => {
    expect(rulesFor('/testosaurus.js').get('cache-control')).toBe('public, max-age=31556952, immutable');
    expect(rulesFor('/testosaurus.latest.js').get('cache-control')).toBe('no-cache');
  });
});
