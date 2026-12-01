import { describe, expect, it } from 'vitest';
import { consoleInboxStyles } from './console-inbox-styles';

function blockOf(css: string, opener: string): string {
  const start = css.indexOf(opener);
  expect(start, opener).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(css.indexOf('{', start) + 1, index);
    }
  }
  return '';
}

describe('the inbox styles', () => {
  it('uses tokens only: no colour literal, no blur and no green outside the agent classes', () => {
    expect(consoleInboxStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(consoleInboxStyles).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    expect(consoleInboxStyles).not.toMatch(/backdrop-filter/);
    expect(consoleInboxStyles).not.toMatch(/--signal-/);
  });

  it('prefixes every class with cxi- apart from the classic cx-workspace hook', () => {
    const selectors = consoleInboxStyles.replace(/\{[^{}]*\}/g, '{}').match(/\.[A-Za-z][\w-]*/g) ?? [];
    const foreign = selectors.filter((name) => !name.startsWith('.cxi-') && !['.cx-workspace', '.cxk-milestones', '.agent-chip', '.agent-sub', '.agent-failed', '.agent-chip-proposed', '.agent-state', '.agent-line', '.agent-name', '.skel', '.ui-segmented', '.agent-testo-walker', '.ui-notice', '.ui-notice-text', '.ui-notice-action', '.ui-btn'].includes(name));
    expect(foreign).toEqual([]);
  });

  it('lets the chip wrap onto a second line with the full agent name, as the overview does, and keeps the fix word whole', () => {
    expect(consoleInboxStyles).toMatch(/--cxi-agent: 2\d\dpx;/);
    expect(consoleInboxStyles).toMatch(/\.cxi-region \.agent-chip \.agent-line \{[^}]*flex-wrap: wrap/);
    expect(consoleInboxStyles).toMatch(/\.cxi-region \.agent-state \{[^}]*white-space: nowrap/);
    expect(consoleInboxStyles).not.toMatch(/\.agent-name \{[^}]*text-overflow/);
  });

  it('separates the meta line chip from the time with the same dot', () => {
    expect(consoleInboxStyles).toMatch(/\.cxi-agent-meta::before \{[^}]*content: "·"[^}]*right: calc\(100% \+ /);
  });

  it('folds the agent column only with the pane open between 1024 and 1439 px', () => {
    const fold = blockOf(consoleInboxStyles, '@media (min-width: 1024px) and (max-width: 1439px)');
    expect(fold).toContain('.cx-workspace[data-pane-open] .cxi-region');
    expect(fold).not.toContain('var(--cxi-agent)');
  });

  it('draws the separators of a wrapping meta line outside the segment and clips them at the line start', () => {
    expect(consoleInboxStyles).toMatch(/\.cxi-issue:not\(\.cxi-report\) \.cxi-ago::before \{[^}]*position: absolute[^}]*right: calc\(100% \+ /);
    expect(consoleInboxStyles).toMatch(/\.cxi-issue \.cxi-meta \{[^}]*overflow-x: clip/);
    expect(consoleInboxStyles).toMatch(/\.agent-sub:not\(\.agent-failed\)::before[^{]*\{[^}]*position: absolute[^}]*right: calc\(100% \+ /);
    expect(consoleInboxStyles).toMatch(/\.cxi-meta \.agent-chip, \.cxi-line3 \.agent-chip \{[^}]*overflow-x: clip/);
    expect(consoleInboxStyles).not.toMatch(/margin-right: var\(--sp-2\); \}/);
  });

  it('gives each separator dot a full space on both sides, by widening the gap before the segment it leads', () => {
    expect(consoleInboxStyles).toMatch(/\.cxi-region \{[^}]*--cxi-dot-gap: 3ch/);
    expect(consoleInboxStyles).toMatch(/\.cxi-meta > :has\(\+ \.cxi-ago\) \{[^}]*margin-right: calc\(var\(--cxi-dot-gap\) - var\(--sp-3\)\)/);
    expect(consoleInboxStyles).toMatch(/\.cxi-ago::before \{[^}]*right: calc\(100% \+ \(var\(--cxi-dot-gap\) - 1ch\) \/ 2\)/);
    expect(consoleInboxStyles).toMatch(/\.agent-chip > :has\(\+ \.agent-sub:not\(\.agent-failed\)\)[^{]*\{[^}]*margin-right: calc\(var\(--cxi-dot-gap\) - var\(--sp-2\)\)/);
    expect(consoleInboxStyles).toMatch(/\.agent-sub:not\(\.agent-failed\)::before[^{]*\{[^}]*right: calc\(100% \+ \(var\(--cxi-dot-gap\) - 1ch\) \/ 2\)/);
  });

  it('gives the agent cell of a folded row a line of its own in the meta line', () => {
    expect(consoleInboxStyles).toMatch(/\.cxi-meta \.cxi-agent \{[^}]*flex: 0 0 100%/);
  });

  it('keeps the toolbar in one row that scrolls inside itself at 640 px and below', () => {
    const phone = blockOf(consoleInboxStyles, '@media (max-width: 640px)');
    expect(phone).toMatch(/\.cxi-toolbar \{[^}]*flex-wrap: nowrap[^}]*overflow-x: auto/);
  });

  it('gives touch targets 44 px under coarse pointers', () => {
    const coarse = blockOf(consoleInboxStyles, '@media (pointer: coarse)');
    expect(coarse).toContain('.cxi-pager-button');
    expect(coarse).toContain('var(--h-touch)');
    expect(consoleInboxStyles).toMatch(/\.cxi-check \{[^}]*width: 44px/);
  });

  it('sets nothing in the monospace face for titles and keeps the filter at the control height', () => {
    expect(consoleInboxStyles).toMatch(/\.cxi-title \{[^}]*var\(--font-sans\)/);
    expect(consoleInboxStyles).toMatch(/\.cxi-filter-input\[type="search"\] \{[^}]*height: var\(--h-control\)/);
    expect(consoleInboxStyles).toMatch(/\.cxi-filter-input\[type="search"\] \{[^}]*font: var\(--fs-input\)/);
  });

  it('sets its own link colour and checkbox accent on its own elements', () => {
    expect(consoleInboxStyles).toMatch(/\.cxi-link \{[^}]*color: var\(--text\)[^}]*text-decoration: none/);
    expect(consoleInboxStyles).toMatch(/\.cxi-check-input \{[^}]*accent-color: var\(--text\)/);
  });
});
