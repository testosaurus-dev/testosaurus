import { describe, expect, it, vi } from 'vitest';

interface NodeFs {
  readdirSync(path: URL): string[];
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const appDir = new URL('./', import.meta.url);

const CONSOLE_FILE = /^(console-.*|keyboard|split-pane|roving-list|search-palette)\.ts$/;

function consoleSources(): Array<{ name: string; source: string }> {
  return fs
    .readdirSync(appDir)
    .filter((name) => CONSOLE_FILE.test(name) && !name.endsWith('.test.ts') && !name.includes('test-kit'))
    .map((name) => ({ name, source: fs.readFileSync(new URL(name, appDir), 'utf8') }));
}

describe('console dead code', () => {
  it('imports no classic module that wave B replaced', () => {
    const banned = /from '\.\/(widget-section|settings-drafts|onboarding|views-auth)(-styles)?'/;
    const offenders = consoleSources().filter(({ source }) => banned.test(source)).map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('keeps no rule for the classic widget editor in any console style', () => {
    const offenders = consoleSources()
      .filter(({ source }) => /cxa-widget|#widget-section|\.widget-(segment|preview-pane|swatch)/.test(source))
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('keeps no tabindex passed as an element property, which sets no attribute', () => {
    const offenders = consoleSources().filter(({ source }) => /\btabindex\s*:\s*['"]/.test(source)).map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('names no classic place in any kept module', () => {
    const classicPlace = /Workspace settings|App settings|Feedback inbox|Usage & billing|AI & routing|Management keys|Allowed domains|Open Usage|Install step/;
    const offenders = fs
      .readdirSync(appDir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('-styles.ts'))
      .filter((name) => classicPlace.test(fs.readFileSync(new URL(name, appDir), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
