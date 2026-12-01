// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootConsole, createFixture, shutdown } from './console-test-kit';
import type { Harness } from './console-test-kit';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const nodeUrl = await vi.importActual<NodeUrl>('node:url');

afterEach(async () => {
  await shutdown();
});

function ruleTexts(sheet: CSSStyleSheet): string[] {
  return Array.from(sheet.cssRules).map((rule) => rule.cssText.replace(/\s+/g, ' '));
}

function allRuleTexts(harness: Harness): string[] {
  return harness.root.adoptedStyleSheets.flatMap(ruleTexts);
}

function sheetWith(harness: Harness, marker: string): CSSStyleSheet | undefined {
  return harness.root.adoptedStyleSheets.find((sheet) => ruleTexts(sheet).some((text) => text.includes(marker)));
}

const PANEL_MARKERS = ['.coding-panel ', '.beta-directory ', '.offer-form ', '.invite-card ', '.status-bar ', '.mdl-overlay '];

describe('console panel css on the front door', () => {
  it('leaves every panel string out of the sheets of the sign-in canvas and keeps the front door rules in the base sheet', async () => {
    const harness = await bootConsole('', createFixture({ signedIn: false }));
    const texts = allRuleTexts(harness);
    for (const marker of PANEL_MARKERS) expect(texts.some((text) => text.includes(marker)), marker).toBe(false);

    const base = sheetWith(harness, '.ui-field ');
    expect(base, 'the base sheet').toBeDefined();
    const baseTexts = ruleTexts(base!);
    expect(baseTexts.some((text) => text.startsWith('.skel '))).toBe(true);
    expect(baseTexts.some((text) => text.includes('.agent-testo .testo-think') && text.includes('agent-testo-think'))).toBe(true);
    expect(baseTexts.some((text) => text.includes('@keyframes agent-testo-think'))).toBe(true);
    expect(baseTexts.some((text) => /^button, input, select, textarea \{ font: inherit;? \}$/.test(text))).toBe(true);
    expect(baseTexts.some((text) => text.startsWith('a {') && text.includes('var(--primary)'))).toBe(true);
    expect(sheetWith(harness, '.cx-topbar ')).toBeUndefined();
  });
});

describe('console panel css in the shell', () => {
  it('places the panel rules first in the console sheet, before the console styles, and the base sheet before both', async () => {
    const harness = await bootConsole('?view=inbox', createFixture());
    const sheets = harness.root.adoptedStyleSheets;
    const consoleSheet = sheetWith(harness, '.cx-topbar ')!;
    const base = sheetWith(harness, '.ui-field ')!;
    expect(consoleSheet).toBeDefined();
    expect(base).toBeDefined();
    expect(base).not.toBe(consoleSheet);
    expect(sheets.indexOf(base)).toBeLessThan(sheets.indexOf(consoleSheet));

    const texts = ruleTexts(consoleSheet);
    const firstOf = (marker: string): number => texts.findIndex((text) => text.includes(marker));
    const firstConsole = firstOf('.cx-shell ');
    expect(firstConsole).toBeGreaterThan(0);
    for (const marker of [...PANEL_MARKERS, '#detail.mdl-overlay ']) {
      expect(firstOf(marker), marker).toBeGreaterThanOrEqual(0);
      expect(firstOf(marker), marker).toBeLessThan(firstConsole);
    }
    expect(texts[0]).toMatch(/^select \{/);
    expect(firstOf('.cx-keys-columns')).toBeGreaterThan(firstConsole);
    expect(firstOf('.cxk-card ')).toBeGreaterThan(firstConsole);
    expect(allRuleTexts(harness).filter((text) => text.includes('.agent-testo .testo-think') && text.includes('agent-testo-think'))).toHaveLength(1);
  });
});

describe('console panel css module', () => {
  const source = fs.readFileSync(nodeUrl.fileURLToPath(import.meta.url).replace(/\.test\.ts$/, '.ts'), 'utf8');

  it('imports nothing but style modules and has no side effect', () => {
    const imports = [...source.matchAll(/^import\s.*from\s+'([^']+)';$/gm)].map((match) => match[1]);
    expect(imports.length).toBeGreaterThan(8);
    for (const specifier of imports) expect(specifier, specifier).toMatch(/^\.\/[a-z-]+-styles$/);
    expect(source.replace(/^import\s.*$/gm, '')).toMatch(/^\s*export const consolePanelCss: string = \[[\s\S]*\]\.join\('\\n'\);\s*$/);
  });

  it('writes no colour literal, no blur and no console host qualifier', () => {
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(source).not.toMatch(/backdrop-filter/);
    expect(source).not.toContain('data-ui="console"');
  });
});
