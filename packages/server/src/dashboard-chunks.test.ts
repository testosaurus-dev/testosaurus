import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dashboardDir = fileURLToPath(new URL('../public/dashboard/', import.meta.url));
const headersText = readFileSync(fileURLToPath(new URL('../public/_headers', import.meta.url)), 'utf8');

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"'\s]+)["']/g;

async function filesUnder(dir: string, base = ''): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = base ? `${base}/${entry.name}` : entry.name;
      return entry.isDirectory() ? filesUnder(`${dir}${entry.name}/`, path) : [path];
    })
  );
  return nested.flat();
}

function read(name: string): string {
  return readFileSync(`${dashboardDir}${name}`, 'utf8');
}

function resolveFrom(file: string, specifier: string): string {
  const parts = file.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function specifiersOf(file: string): string[] {
  return [...read(file).matchAll(SPECIFIER)].map((match) => resolveFrom(file, match[1]));
}

function chunkRulePattern(): RegExp {
  const lines = headersText.split(/\r?\n/);
  const at = lines.findIndex((line) => line.trim() === '/dashboard/chunks/*' && !/^\s/.test(line));
  expect(at, 'a /dashboard/chunks/* rule in public/_headers').toBeGreaterThanOrEqual(0);
  const escaped = lines[at].trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

const files = new Set(await filesUnder(dashboardDir));
const chunks = [...files].filter((name) => name.startsWith('chunks/')).sort();

function reachableFromEntry(): Set<string> {
  const seen = new Set(['app.js']);
  const queue = ['app.js'];
  while (queue.length) {
    const name = queue.shift()!;
    if (!files.has(name)) continue;
    for (const target of specifiersOf(name)) {
      if (!target.endsWith('.js') || seen.has(target)) continue;
      seen.add(target);
      queue.push(target);
    }
  }
  return seen;
}

describe('dashboard chunks', () => {
  it('holds only JavaScript files under chunks/, never CSS or anything else', () => {
    expect(chunks.filter((name) => !name.endsWith('.js'))).toEqual([]);
  });

  it('names every chunk after its content as chunks/<name>-<hash>.js, directly under chunks/', () => {
    for (const name of chunks) expect(name, name).toMatch(/^chunks\/[\w.-]+-[A-Za-z0-9_]{8}\.js$/);
  });

  it('matches every chunk URL with the immutable /dashboard/chunks/* header rule', () => {
    const pattern = chunkRulePattern();
    for (const name of chunks) expect(pattern.test(`/dashboard/${name}`), name).toBe(true);
    expect(pattern.test('/dashboard/app.js')).toBe(false);
    expect(pattern.test('/dashboard/base.css')).toBe(false);
    expect(pattern.test('/dashboard/index.html')).toBe(false);
  });

  it('reaches every chunk from app.js through static or dynamic specifiers, so no orphan ships', () => {
    const reachable = reachableFromEntry();
    expect(chunks.filter((name) => !reachable.has(name))).toEqual([]);
  });

  it('has every chunk that app.js or another chunk names', () => {
    const missing: string[] = [];
    for (const name of ['app.js', ...chunks]) {
      for (const target of specifiersOf(name)) {
        if (target.endsWith('.js') && !files.has(target)) missing.push(`${name} -> ${target}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
