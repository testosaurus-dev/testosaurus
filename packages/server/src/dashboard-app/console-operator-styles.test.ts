import { describe, expect, it } from 'vitest';
import { consoleOperatorStyles } from './console-operator-styles';
import { consoleClaimStyles } from './console-claim-styles';

function splitTopLevel(prelude: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < prelude.length; index += 1) {
    if (prelude[index] === '(') depth += 1;
    else if (prelude[index] === ')') depth -= 1;
    else if (prelude[index] === ',' && depth === 0) {
      parts.push(prelude.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(prelude.slice(start).trim());
  return parts;
}

function selectorsOf(css: string): string[] {
  const found: string[] = [];
  const walk = (text: string): void => {
    let cursor = 0;
    while (cursor < text.length) {
      const open = text.indexOf('{', cursor);
      if (open < 0) return;
      let depth = 1;
      let close = open + 1;
      while (close < text.length && depth > 0) {
        if (text[close] === '{') depth += 1;
        else if (text[close] === '}') depth -= 1;
        close += 1;
      }
      const prelude = text.slice(cursor, open).trim();
      const inner = text.slice(open + 1, close - 1);
      if (prelude.startsWith('@media')) walk(inner);
      else if (!prelude.startsWith('@')) found.push(...splitTopLevel(prelude));
      cursor = close;
    }
  };
  walk(css);
  return found;
}

function sizesBelowTwelve(css: string): string[] {
  const offenders: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const body = match[2];
    if (!/text-transform:\s*lowercase/.test(body)) continue;
    const size = body.match(/font(?:-size)?:\s*(?:[^;]*?\s)?(\d+(?:\.\d+)?)px/);
    if (size && Number(size[1]) < 12) offenders.push(match[1].trim());
  }
  return offenders;
}

describe('the operator styles', () => {
  it('scopes every selector under .cxy-operator', () => {
    const selectors = selectorsOf(consoleOperatorStyles);
    expect(selectors.length).toBeGreaterThan(20);
    expect(selectors.filter((selector) => !selector.startsWith('.cxy-operator'))).toEqual([]);
  });

  it('uses tokens only: no colour literal, no blur and no green', () => {
    expect(consoleOperatorStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(consoleOperatorStyles).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    expect(consoleOperatorStyles).not.toMatch(/backdrop-filter/);
    expect(consoleOperatorStyles).not.toMatch(/--signal-/);
  });

  it('sets nothing lowercase below 12px', () => {
    expect(sizesBelowTwelve(consoleOperatorStyles)).toEqual([]);
  });

  it('stacks the labels above their fields and lets the confirm form span the row', () => {
    expect(consoleOperatorStyles).toMatch(/\.cxy-operator label \{[^}]*display: grid[^}]*gap: var\(--sp-2\)/);
    expect(consoleOperatorStyles).toMatch(/\.cxy-operator form\.beta-confirm-form \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(consoleOperatorStyles).toMatch(/\.cxy-operator \.beta-inline-fields > label:has\(input\[type="text"\]\) \{ flex-basis: 100%/);
  });

  it('gives the inputs the console field look', () => {
    expect(consoleOperatorStyles).toMatch(/min-height: var\(--h-input\)[^}]*border: 1px solid var\(--field-line\)[^}]*border-radius: var\(--r-sm\)/);
  });
});

describe('the claim styles', () => {
  it('uses tokens only and scopes every selector under the canvas', () => {
    expect(consoleClaimStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(consoleClaimStyles).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    expect(consoleClaimStyles).not.toMatch(/backdrop-filter/);
    expect(consoleClaimStyles).not.toMatch(/--signal-/);
    expect(selectorsOf(consoleClaimStyles).filter((selector) => !selector.startsWith('.cxc-canvas'))).toEqual([]);
  });

  it('prefixes its own classes with cxb-', () => {
    const own = (consoleClaimStyles.match(/\.cxb-[\w-]+/g) ?? []).length;
    expect(own).toBeGreaterThan(10);
  });

  it('sets nothing lowercase below 12px', () => {
    expect(sizesBelowTwelve(consoleClaimStyles)).toEqual([]);
  });
});
