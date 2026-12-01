import { describe, expect, it } from 'vitest';
import { consoleIssueStyles } from './console-issue-styles';

interface Rule {
  selector: string;
  body: string;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  const text = stripComments(css);
  const walk = (from: number, to: number): void => {
    let cursor = from;
    while (cursor < to) {
      const open = text.indexOf('{', cursor);
      if (open < 0 || open >= to) return;
      let depth = 1;
      let close = open + 1;
      while (close < to && depth > 0) {
        if (text[close] === '{') depth += 1;
        else if (text[close] === '}') depth -= 1;
        close += 1;
      }
      const prelude = text.slice(cursor, open).trim();
      if (prelude.startsWith('@media')) walk(open + 1, close - 1);
      else if (!prelude.startsWith('@')) rules.push({ selector: prelude, body: text.slice(open + 1, close - 1) });
      cursor = close;
    }
  };
  walk(0, text.length);
  return rules;
}

const rules = rulesOf(consoleIssueStyles);
const selectors = rules.flatMap((rule) => rule.selector.split(',').map((part) => part.trim()));
const OWN = /\.(cxs-|loop-|fix-)/;
const CLASSIC = /\.(guidance-|btn-small|error|muted|detail-)/;

function bodyOf(selector: string): string {
  return rules.find((rule) => rule.selector.split(',').map((part) => part.trim()).includes(selector))?.body ?? '';
}

describe('console issue styles', () => {
  it('scopes every rule under a class of this lane', () => {
    expect(selectors.length).toBeGreaterThan(60);
    expect(selectors.filter((selector) => !OWN.test(selector))).toEqual([]);
  });

  it('restyles classic classes only under .cxs-notes', () => {
    const classic = selectors.filter((selector) => CLASSIC.test(selector));
    expect(classic.length).toBeGreaterThan(5);
    expect(classic.filter((selector) => !selector.startsWith('.cxs-notes '))).toEqual([]);
  });

  it('hides the classic copy control, its role select and prompt preview inside the notes', () => {
    expect(bodyOf('.cxs-notes .guidance-handoff')).toContain('display: none');
    expect(bodyOf('.cxs-notes .guidance-panel > h3')).toContain('display: none');
    expect(bodyOf('.cxs-notes .guidance-notes > summary')).toContain('display: none');
  });

  it('uses tokens only: no colour literal, no blur', () => {
    expect(consoleIssueStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(consoleIssueStyles).not.toMatch(/\brgba?\(|\bhsla?\(/);
    expect(consoleIssueStyles).not.toContain('backdrop-filter');
  });

  it('puts green only on the agent-loop and fix classes', () => {
    const green = rules.filter((rule) => /var\(--signal-/.test(rule.body)).flatMap((rule) => rule.selector.split(',').map((part) => part.trim()));
    expect(green.length).toBeGreaterThan(3);
    expect(green.filter((selector) => !/\.(loop-|fix-)/.test(selector))).toEqual([]);
  });

  it('draws the agent-loop card with a 2px signal edge on the left', () => {
    const body = bodyOf('.loop-card');
    expect(body).toContain('border-left: 2px solid var(--signal-line)');
    expect(body).toContain('border: 1px solid var(--line)');
    expect(body).toContain('var(--r-sm)');
    expect(body).toContain('background: var(--bg)');
    expect(bodyOf('.loop-log')).toContain('12.5px / 1.75');
  });

  it('shows failed checks in the danger colour and passed marks in the signal colour', () => {
    expect(bodyOf('.fix-checks-failed')).toContain('var(--danger)');
    expect(bodyOf('.fix-glyph')).toContain('var(--signal-text)');
  });

  it('draws critical as a solid chip with its own line token', () => {
    const body = bodyOf('.cxs-meta .cxs-chip');
    expect(body).toContain('background: var(--sev-critical-chip)');
    expect(body).toContain('color: var(--sev-critical-chip-ink)');
    expect(body).toContain('var(--sev-critical-chip-line)');
  });

  it('leaves the footer menu placement to the kit', () => {
    expect(consoleIssueStyles).not.toMatch(/\.cxs-footer-row[^{]*\.cxk-menu\s*\{[^}]*(top|bottom|left|right):/);
  });

  it('keeps the phone controls at 44px and hides the key hints on narrow and touch screens', () => {
    expect(bodyOf('.cxs-bar[data-variant="phone"] .cxs-bar-button')).toContain('min-height: 44px');
    expect(bodyOf('.cxs-bar[data-variant="phone"]')).toContain('min-height: 52px');
    expect(consoleIssueStyles).toMatch(/@media \(max-width: 899px\) \{\s*\.cxs-bar-keys \{ display: none; \}/);
    expect(consoleIssueStyles).toMatch(/@media \(pointer: coarse\) \{\s*\.cxs-bar-keys/);
    expect(bodyOf('.cxs-footer')).toContain('min-height: 56px');
    expect(bodyOf('.cxs-footer')).toContain('border-top: 1px solid var(--line)');
  });

  it('goes to two columns in the full page at 1280px and wider only', () => {
    expect(consoleIssueStyles).toMatch(/@media \(min-width: 1280px\) \{[^@]*\.cxs-page\[data-layout="page"\] \.cxs-page-body \{ display: grid; grid-template-columns: minmax\(0, 1fr\) 560px/);
    expect(bodyOf('.cxs-page[data-layout="page"] .cxs-analysis')).toContain('repeat(2, minmax(0, 1fr))');
  });

  it('writes breakpoints as literal numbers', () => {
    const queries = consoleIssueStyles.match(/@media [^{]+/g) ?? [];
    expect(queries.length).toBeGreaterThan(3);
    expect(queries.filter((query) => /var\(/.test(query))).toEqual([]);
  });

  it('keeps the pull request name on one line and lets it wrap only in a narrow card', () => {
    expect(bodyOf('.cxs-pr')).toContain('white-space: nowrap');
    expect(consoleIssueStyles).toMatch(/\.loop-card \{ container-type: inline-size;/);
    expect(consoleIssueStyles).toMatch(/@container \(max-width: 359px\) \{\s*\.cxs-pr \{ white-space: normal; \}\s*\}/);
  });

  it('writes the buttons in the notes lowercase and hides the classic first paragraph', () => {
    expect(bodyOf('.cxs-notes .btn-small')).toContain('text-transform: lowercase');
    expect(bodyOf('.cxs-notes [hidden]')).toContain('display: none');
    expect(bodyOf('.cxs-notes .guidance-history > summary')).toContain('text-transform: lowercase');
  });

  it('keeps the ring for keyboard focus on the title and hides it for programmatic focus only', () => {
    expect(bodyOf('.cxs-title:focus-visible')).toContain('outline-offset: 4px');
    expect(bodyOf('.cxs-title:focus:not(:focus-visible)')).toContain('outline-color: transparent');
    expect(bodyOf('.cxs-title[data-quiet-focus]:focus')).toContain('outline-color: transparent');
    expect(consoleIssueStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('sets the gap between the title and the meta line to the mockup spacing in the pane and on the page', () => {
    expect(bodyOf('.cxs-title')).toContain('margin: 0 0 var(--sp-3)');
    expect(bodyOf('.cxs-content[data-layout="pane"]')).toContain('margin-top: calc(var(--sp-3) - 2 * var(--sp-4))');
  });
});
