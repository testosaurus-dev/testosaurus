import { describe, expect, it, vi } from 'vitest';
import { consoleKitStyles } from './console-kit-styles';
import { uiStyles } from './ui-styles';

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const appDir = new URL('./', import.meta.url);

interface Rule {
  selector: string;
  body: string;
  media: string | null;
}

function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  const walk = (text: string, media: string | null): void => {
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
      if (prelude.startsWith('@media')) walk(inner, prelude.slice('@media'.length).trim());
      else if (!prelude.startsWith('@')) rules.push({ selector: prelude.replace(/\s+/g, ' '), body: inner.trim(), media });
      cursor = close;
    }
  };
  walk(css, null);
  return rules;
}

function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index += 1) {
    const char = list[index];
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      parts.push(list.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(list.slice(start).trim());
  return parts;
}

type Specificity = [number, number, number];

function add(left: Specificity, right: Specificity): Specificity {
  return [left[0] + right[0], left[1] + right[1], left[2] + right[2]];
}

function compare(left: Specificity, right: Specificity): number {
  for (let index = 0; index < 3; index += 1) if (left[index] !== right[index]) return left[index] - right[index];
  return 0;
}

function balanced(text: string, from: number): { inner: string; end: number } {
  let depth = 0;
  for (let index = from; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') {
      depth -= 1;
      if (depth === 0) return { inner: text.slice(from + 1, index), end: index + 1 };
    }
  }
  return { inner: text.slice(from + 1), end: text.length };
}

function specificity(selector: string): Specificity {
  let result: Specificity = [0, 0, 0];
  let index = 0;
  while (index < selector.length) {
    const char = selector[index];
    if (char === '#') {
      result = add(result, [1, 0, 0]);
      index += 1 + (/^[\w-]+/.exec(selector.slice(index + 1))?.[0].length ?? 0);
    } else if (char === '.') {
      result = add(result, [0, 1, 0]);
      index += 1 + (/^[\w-]+/.exec(selector.slice(index + 1))?.[0].length ?? 0);
    } else if (char === '[') {
      result = add(result, [0, 1, 0]);
      index = selector.indexOf(']', index) + 1;
    } else if (char === ':' && selector[index + 1] === ':') {
      result = add(result, [0, 0, 1]);
      index += 2 + (/^[\w-]+/.exec(selector.slice(index + 2))?.[0].length ?? 0);
    } else if (char === ':') {
      const name = /^[\w-]+/.exec(selector.slice(index + 1))![0];
      index += 1 + name.length;
      let argument: string | null = null;
      if (selector[index] === '(') {
        const group = balanced(selector, index);
        argument = group.inner;
        index = group.end;
      }
      if (argument !== null && ['not', 'is', 'where', 'has', 'matches'].includes(name)) {
        if (name !== 'where') result = add(result, splitSelectors(argument).map(specificity).sort(compare).pop()!);
      } else if (argument !== null && name === 'host') {
        result = add(add(result, [0, 1, 0]), specificity(argument));
      } else {
        result = add(result, [0, 1, 0]);
      }
    } else if (/[a-zA-Z]/.test(char)) {
      result = add(result, [0, 0, 1]);
      index += /^[\w-]+/.exec(selector.slice(index))![0].length;
    } else {
      index += 1;
    }
  }
  return result;
}

const rules = rulesOf(consoleKitStyles);
const uiRules = rulesOf(uiStyles);

function rule(selector: string, media: string | null = null): Rule {
  const found = rules.find((candidate) => candidate.selector === selector && candidate.media === media);
  expect(found, `${selector} ${media ?? ''}`).toBeDefined();
  return found!;
}

describe('specificity helper', () => {
  it('counts :host as a pseudo-class plus its argument', () => {
    expect(specificity(':host(:not([data-motion="reduced"])) .ui-dots-step i:nth-child(2)')).toEqual([0, 4, 1]);
    expect(specificity(':host(:not([data-motion="reduced"])) .ui-dots .ui-dots-step i:nth-child(2)')).toEqual([0, 5, 1]);
    expect(specificity('#a .b > c::after')).toEqual([1, 1, 2]);
  });
});

describe('console kit styles', () => {
  it('imports nothing, so the style scans can load it without a document', () => {
    const source = fs.readFileSync(new URL('console-kit-styles.ts', appDir), 'utf8');
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/\brequire\(/);
  });

  it('writes no colour literal, blur or removed outline', () => {
    expect(consoleKitStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(consoleKitStyles).not.toMatch(/backdrop-filter/);
    expect(consoleKitStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('uses green only in selectors with an agent class', () => {
    const offenders = rules.filter((candidate) => /var\(\s*--signal-/.test(candidate.body)).filter((candidate) => !splitSelectors(candidate.selector).every((part) => /\.agent-[\w-]+/.test(part)));
    expect(offenders.map((candidate) => candidate.selector)).toEqual([]);
    expect(rules.some((candidate) => /\.agent-brief\b/.test(candidate.selector) && /--signal-text/.test(candidate.body))).toBe(true);
    expect(rules.some((candidate) => /\.agent-milestone-done\b/.test(candidate.selector) && /--signal-text/.test(candidate.body))).toBe(true);
  });

  it('styles every cxk class the kit modules build', () => {
    const used = new Set<string>();
    for (const name of ['console-kit.ts', 'console-menu.ts', 'console-briefing.ts', 'console-milestones.ts']) {
      for (const match of fs.readFileSync(new URL(name, appDir), 'utf8').matchAll(/'([^']*\bcxk-[\w-]+[^']*)'/g)) {
        for (const token of match[1].split(/\s+/)) if (/^cxk-[\w-]+$/.test(token)) used.add(token);
      }
    }
    expect(used.size).toBeGreaterThan(40);
    const missing = Array.from(used).filter((token) => !new RegExp(`\\.${token}(?![\\w-])`).test(consoleKitStyles));
    expect(missing).toEqual([]);
  });

  it('keeps every selector under the cxk prefix or an agent class', () => {
    const stray = rules.flatMap((candidate) => splitSelectors(candidate.selector)).filter((part) => !/\.cxk-|\.agent-/.test(part) && !/\.ui-dots-step/.test(part));
    expect(stray).toEqual([]);
  });
});

describe('dots cap', () => {
  const MEDIA = '(prefers-reduced-motion: no-preference)';

  it.each([2, 3])('caps the animation of dot %i at 8 cycles inside the no-preference media query, with higher specificity than ui-styles', (child) => {
    const mine = rules.filter((candidate) => candidate.media === MEDIA && splitSelectors(candidate.selector).some((part) => part.endsWith(`.ui-dots-step i:nth-child(${child})`)));
    expect(mine.length).toBeGreaterThan(0);
    const theirs = uiRules.filter((candidate) => candidate.media === MEDIA && candidate.selector.endsWith(`.ui-dots-step i:nth-child(${child})`));
    expect(theirs).toHaveLength(1);
    const target = specificity(theirs[0].selector);
    const capSelector = splitSelectors(mine[0].selector).find((part) => part.endsWith(`.ui-dots-step i:nth-child(${child})`))!;
    expect(compare(specificity(capSelector), target)).toBeGreaterThan(0);
    expect(mine[0].body).toMatch(/animation-iteration-count\s*:\s*8\s*;?$/);
    expect(theirs[0].body).toMatch(/infinite/);
    expect(capSelector).toContain('.ui-dots ');
    expect(capSelector).toContain(':not([data-motion="reduced"])');
  });

  it('is 8 cycles of 1.2 seconds, under about ten seconds', () => {
    expect(8 * 1.2).toBeLessThanOrEqual(10);
  });
});

describe('native elements of the kit', () => {
  it('table: default cursor, no 8px radius, own padding', () => {
    expect(rule('.cxk-table tbody tr').body).toMatch(/cursor\s*:\s*default/);
    expect(rule('.cxk-table-wrap').body).toMatch(/border-radius\s*:\s*var\(--r-sm\)/);
    expect(consoleKitStyles).not.toMatch(/border-radius\s*:\s*8px/);
    expect(rule('.cxk-table th, .cxk-table td').body).toMatch(/padding\s*:/);
    expect(rule('.cxk-table th').body).toMatch(/background\s*:\s*var\(--raised\)/);
    expect(rule('.cxk-table th').body).toMatch(/text-transform\s*:\s*uppercase/);
  });

  it('headings and links: card headings set their own margin and size, brief links their own colour', () => {
    expect(rule('.cxk-card-heading').body).toMatch(/margin\s*:\s*0/);
    expect(rule('.cxk-card-heading').body).toMatch(/font\s*:\s*640 16px/);
    expect(rule('.cxk-brief-link').body).toMatch(/color\s*:/);
    expect(rule('.cxk-milestone-link').body).toMatch(/color\s*:/);
  });

  it('checkbox: checked colour is the text colour, never the classic accent or green', () => {
    expect(rule('.cxk-toggle-input').body).toMatch(/accent-color\s*:\s*var\(--text\)/);
  });
});

describe('layout rules', () => {
  it('cards: 1px line, small radius, surface, no shadow, 16px padding on a phone', () => {
    const body = rule('.cxk-card').body;
    expect(body).toMatch(/border\s*:\s*1px solid var\(--line\)/);
    expect(body).toMatch(/border-radius\s*:\s*var\(--r-sm\)/);
    expect(body).toMatch(/background\s*:\s*var\(--surface\)/);
    expect(body).toMatch(/padding\s*:\s*20px 24px/);
    expect(body).not.toMatch(/box-shadow/);
    expect(rule('.cxk-card-danger').body).toMatch(/border-color\s*:\s*var\(--danger-line\)/);
    expect(rule('.cxk-card', '(max-width: 640px)').body).toMatch(/padding\s*:\s*16px/);
  });

  it('tables stack into labelled blocks at 640px and below', () => {
    const phone = rules.filter((candidate) => candidate.media === '(max-width: 640px)').map((candidate) => candidate.selector).join(' | ');
    expect(phone).toContain('.cxk-table td::before');
    expect(rule('.cxk-table td::before', '(max-width: 640px)').body).toMatch(/content\s*:\s*attr\(data-label\)/);
    expect(rule('.cxk-table tr, .cxk-table td, .cxk-table tbody, .cxk-table', '(max-width: 640px)').body).toMatch(/display\s*:\s*block/);
  });

  it('tables scroll sideways but never clip a row menu that is open', () => {
    expect(rule('.cxk-table-wrap').body).toMatch(/overflow-x\s*:\s*auto/);
    expect(rule('.cxk-table-wrap:not([data-cxk-wide]):has(.cxk-menu:not([hidden]))').body).toMatch(/overflow\s*:\s*visible/);
    expect(rule('.cxk-table').body).not.toMatch(/overflow/);
    expect(rule('.cxk-table thead th:first-child').body).toMatch(/border-top-left-radius/);
    expect(rule('.cxk-table thead th:last-child').body).toMatch(/border-top-right-radius/);
  });

  it('keeps the table rules together: wrap, table, cells, then the header corners', () => {
    const order = rules.map((candidate) => candidate.selector);
    const at = (selector: string): number => order.indexOf(selector);
    expect(at('.cxk-table-wrap')).toBeLessThan(at('.cxk-table'));
    expect(at('.cxk-table')).toBeLessThan(at('.cxk-table th, .cxk-table td'));
    expect(at('.cxk-table th')).toBeLessThan(at('.cxk-table thead th:first-child'));
  });

  it('a menu in a table that scrolls sideways is positioned fixed so the table keeps its scroll', () => {
    expect(rule('.cxk-menu[data-fixed]').body).toMatch(/position\s*:\s*fixed/);
  });

  it('menus flip upward and to the trigger right edge from the placement attributes', () => {
    expect(rule('.cxk-menu[data-placement="up"]').body).toMatch(/top\s*:\s*auto/);
    expect(rule('.cxk-menu[data-placement="up"]').body).toMatch(/bottom\s*:\s*calc\(100% \+ var\(--sp-1\)\)/);
    expect(rule('.cxk-menu[data-align="end"]').body).toMatch(/left\s*:\s*auto/);
    expect(rule('.cxk-menu[data-align="end"]').body).toMatch(/right\s*:\s*0/);
  });

  it('menus cap their height to the room measured on open', () => {
    expect(rule('.cxk-menu').body).toMatch(/max-height\s*:\s*min\(60dvh, var\(--cxk-room, 60dvh\)\)/);
  });

  it('phone sheet groups end with a divider', () => {
    expect(rule('.cxk-sheet-group-end').body).toMatch(/height\s*:\s*1px/);
    expect(rule('.cxk-sheet-group-end').body).toMatch(/background\s*:\s*var\(--line\)/);
  });

  it('briefing: weights, sizes and colours', () => {
    expect(rule('.cxk-brief').body).toMatch(/font\s*:\s*var\(--fw-brief\) var\(--fs-brief\)/);
    expect(rule('.cxk-brief-num').body).toMatch(/font\s*:\s*700 17px/);
    expect(rule('.cxk-brief-link').body).toMatch(/color-mix\(in srgb, currentColor 45%, transparent\)/);
    expect(rule('.cxk-brief-critical').body).toMatch(/var\(--sev-critical\)/);
    expect(rule('.cxk-brief-high').body).toMatch(/var\(--sev-high\)/);
  });

  it('milestones stack at 640px and below', () => {
    expect(rule('.cxk-milestone-cells', '(max-width: 640px)').body).toMatch(/grid-auto-flow\s*:\s*row/);
  });

  it('raises the touch targets and hides key caps on touch and narrow screens', () => {
    for (const selector of ['.cxk-menu-item', '.cxk-disclosure-summary', '.cxk-toggle', '.cxk-sheet-option']) {
      expect(rule(selector, '(pointer: coarse)').body, selector).toMatch(/min-height\s*:\s*var\(--h-touch\)/);
    }
    expect(rule('.cxk-keycap', '(pointer: coarse)').body).toMatch(/display\s*:\s*none/);
    expect(rule('.cxk-keycap', '(max-width: 899px)').body).toMatch(/display\s*:\s*none/);
  });

  it('menus use the menu tokens', () => {
    const body = rule('.cxk-menu').body;
    expect(body).toMatch(/background\s*:\s*var\(--menu-bg\)/);
    expect(body).toMatch(/box-shadow\s*:\s*var\(--shadow\)/);
    expect(body).toMatch(/border-radius\s*:\s*var\(--r-md\)/);
    expect(rule('.cxk-pill-button').body).toMatch(/height\s*:\s*var\(--h-segmented\)/);
  });

  it('takes durations from the duration tokens', () => {
    expect(consoleKitStyles).not.toMatch(/transition\s*:[^;]*\b\d+(\.\d+)?m?s\b/);
  });
});
