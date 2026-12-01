import { describe, expect, it, vi } from 'vitest';
import { consoleIssuePartsStyles } from './console-issue-parts-styles';

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');

function selectors(css: string): string[] {
  const found: string[] = [];
  for (const match of css.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) found.push(...match[1].split(',').map((part) => part.trim()));
  return found;
}

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(consoleIssuePartsStyles);
  expect(match, selector).not.toBeNull();
  return match![1];
}

describe('console issue parts styles', () => {
  it('imports nothing, so the style scans can load it without a document', () => {
    expect(fs.readFileSync(new URL('console-issue-parts-styles.ts', import.meta.url), 'utf8')).not.toMatch(/^\s*import\s/m);
  });

  it('uses tokens only, no blur and no signal green', () => {
    expect(consoleIssuePartsStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(consoleIssuePartsStyles).not.toMatch(/backdrop-filter/);
    expect(consoleIssuePartsStyles).not.toMatch(/var\(\s*--signal-/);
    expect(consoleIssuePartsStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('keeps the console block on the ink tokens, which do not change with the theme', () => {
    const body = ruleBody('.cxe-console');
    expect(body).toContain('position: relative');
    expect(body).toContain('background: var(--ink-2)');
    expect(body).toContain('color: var(--ink-text)');
    expect(body).toContain('font: 12px / 1.7 var(--font-mono)');
    expect(ruleBody('.cxe-time')).toContain('color: var(--ink-muted)');
    expect(ruleBody('.cxe-line-warn .cxe-text')).toContain('color: var(--ink-medium)');
    expect(ruleBody('.cxe-line-error .cxe-text')).toContain('color: var(--ink-critical)');
  });

  it('prefixes every selector with cxe, or the classic panels only under the sheet and the player under the replay frame', () => {
    for (const selector of selectors(consoleIssuePartsStyles)) {
      if (/^(?:from|to|\d+%)$/.test(selector)) continue;
      expect(selector, selector).toMatch(/^\.cxe-/);
      if (/\.(?:rr-|coding-|detail-section|btn-small)/.test(selector)) expect(selector, selector).toMatch(/^\.cxe-(?:replay|sheet)\b/);
    }
  });

  it('writes breakpoints as literal numbers and lifts controls to touch size on coarse pointers', () => {
    expect(consoleIssuePartsStyles).toMatch(/@media \(max-width: 640px\)/);
    expect(consoleIssuePartsStyles).toMatch(/@media \(pointer: coarse\)/);
    expect(consoleIssuePartsStyles).toMatch(/\.cxe-replay \.rr-controller__btns button \{ min-width: var\(--h-touch\); min-height: var\(--h-touch\); \}/);
  });

  it('styles the native grouping sheet under its own classes with a touch-size checkbox target', () => {
    const own = selectors(consoleIssuePartsStyles).filter((selector) => selector.startsWith('.cxe-grouping'));
    expect(own.length).toBeGreaterThan(25);
    expect(ruleBody('.cxe-grouping-report')).toContain('border-bottom: 1px solid var(--line)');
    expect(ruleBody('.cxe-grouping-check')).toContain('accent-color: var(--text)');
    expect(consoleIssuePartsStyles).toMatch(/\.cxe-grouping-select \{ min-width: var\(--h-touch\); min-height: var\(--h-touch\); \}/);
    expect(consoleIssuePartsStyles).toMatch(/\.cxe-grouping-sheet \.cxs-link \{[^}]*min-height: var\(--h-touch\)/);
    expect(consoleIssuePartsStyles).not.toMatch(/\.issue-grouping|\.issue-occurrence/);
  });
});
