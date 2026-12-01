import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { uiStyles } from './dashboard-app/ui-styles';

const baseCss = readFileSync(fileURLToPath(new URL('../public/dashboard/base.css', import.meta.url)), 'utf8');

const tokenBlock = baseCss.slice(baseCss.indexOf('/* tokens:start'), baseCss.indexOf('/* tokens:end */'));
const definedTokens = new Set([...tokenBlock.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]));
const LOCAL_PROPERTIES = new Set(['--meter-fill', '--rail-color']);

function blocks(css: string): Array<{ selector: string; body: string }> {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2].trim() }));
}

function bodyOf(selector: string): string {
  const found = blocks(uiStyles).find((block) => block.selector === selector);
  expect(found, selector).toBeDefined();
  return found!.body;
}

describe('ui styles use tokens only', () => {
  it('references only custom properties that the token block defines', () => {
    const used = [...uiStyles.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(100);
    const unknown = [...new Set(used)].filter((name) => !definedTokens.has(name) && !LOCAL_PROPERTIES.has(name));
    expect(unknown).toEqual([]);
  });

  it('never removes a focus ring', () => {
    expect(uiStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
    expect(uiStyles).not.toMatch(/outline-style\s*:\s*none/);
  });

  it('routes every transition and animation duration through the motion tokens', () => {
    const declarations = [...uiStyles.matchAll(/(?:^|[;{\s])(transition|animation)\s*:\s*([^;}]+)/g)].map((match) => match[2]);
    expect(declarations.length).toBeGreaterThanOrEqual(6);
    for (const value of declarations) {
      expect(value, value).toMatch(/var\(--dur-/);
      expect(value, value).not.toMatch(/\b\d+(?:\.\d+)?m?s\b/);
    }
  });

  it('draws no blur, no gradients and no box-shadow of its own', () => {
    expect(uiStyles).not.toMatch(/backdrop-filter|blur\(|gradient\(|box-shadow/);
  });

  it('leaves the legacy class names alone', () => {
    const selectors = blocks(uiStyles).map((block) => block.selector).join(' ');
    for (const legacy of ['.btn-small', '.btn-link', '.tab ', '.segmented ', '.meter ', '.empty-state', '.chip']) expect(selectors).not.toContain(legacy);
  });

  it('beats the legacy bare input rule by always scoping field styles under .ui-field', () => {
    for (const block of blocks(uiStyles)) {
      if (block.selector.includes('.ui-field-input') || block.selector.includes('.field-error') || block.selector.includes('.ui-field-toggle')) {
        expect(block.selector, block.selector).toMatch(/\.ui-field/);
      }
    }
    expect(bodyOf('.ui-field .ui-field-input')).toContain('border: 1px solid var(--field-line)');
  });
});

describe('ui styles follow the spec tables', () => {
  it('hides key hints under a coarse pointer and below 900px', () => {
    expect(uiStyles).toMatch(/@media \(pointer: coarse\) \{[^@]*\.ui-btn \.hint \{ display: none; \}/);
    expect(uiStyles).toMatch(/@media \(max-width: 899px\) \{\s*\.ui-btn \.hint \{ display: none; \}/);
  });

  it('keeps every control at least 44px under a coarse pointer', () => {
    expect(uiStyles).toMatch(/@media \(pointer: coarse\) \{[^@]*\.ui-btn \{ min-height: var\(--h-touch\); \}/);
    expect(bodyOf('.ui-btn')).toContain('min-height: var(--h-control)');
    expect(bodyOf('.ui-btn-dense')).toContain('var(--h-control-sm)');
    expect(bodyOf('.ui-btn-large')).toContain('var(--h-auth)');
  });

  it('colours the variants by the 2.1 table', () => {
    expect(bodyOf('.ui-btn-primary')).toMatch(/background: var\(--primary\).*color: var\(--primary-ink\)/);
    expect(bodyOf('.ui-btn-primary:hover')).toContain('var(--primary-hover)');
    expect(bodyOf('.ui-btn-secondary')).toMatch(/background: var\(--surface\); border-color: var\(--field-line\)/);
    expect(bodyOf('.ui-btn-secondary:hover')).toContain('border-color: var(--text)');
    expect(bodyOf('.ui-btn-ghost')).toContain('color: var(--text-muted)');
    expect(bodyOf('.ui-btn-ghost:hover')).toContain('color: var(--text)');
    expect(bodyOf('.ui-btn-danger')).toMatch(/border-color: var\(--danger\); color: var\(--danger\)/);
    expect(bodyOf('.ui-btn-danger:hover')).toContain('var(--danger-soft)');
    expect(bodyOf('.ui-btn-danger .hint')).toContain('color: var(--danger)');
    expect(bodyOf('.ui-btn-danger-solid')).toMatch(/background: var\(--danger\).*color: var\(--danger-ink\)/);
    expect(bodyOf('.ui-btn-link')).toMatch(/text-decoration-color: var\(--line-strong\).*text-underline-offset: 4px/);
    expect(bodyOf('.ui-btn-ink-primary')).toMatch(/background: var\(--ink-paper\).*color: var\(--ink\)/);
    expect(bodyOf('.ui-btn-ink-secondary')).toMatch(/border-color: var\(--ink-line\); color: var\(--ink-text\)/);
    expect(bodyOf('.ui-btn-ink-primary:focus-visible, .ui-btn-ink-secondary:focus-visible')).toContain('outline-color: var(--ink-focus)');
  });

  it('gives the hint a 10px left padding and a hairline, and the primary hint a 40% border', () => {
    const hint = bodyOf('.ui-btn .hint');
    expect(hint).toContain('padding-left: 10px');
    expect(hint).toContain('border-left: 1px solid var(--line)');
    expect(bodyOf('.ui-btn-primary .hint')).toMatch(/color-mix\(in srgb, var\(--primary-hint\) 40%, transparent\)/);
  });

  it('presses by 1px, fills a pressed toggle with --sel and --text, and shows the disabled treatment', () => {
    expect(bodyOf('.ui-btn:active')).toContain('translateY(1px)');
    expect(bodyOf('.ui-btn.ui-btn[aria-pressed="true"]')).toMatch(/background: var\(--sel\); border-color: var\(--text\)/);
    const disabled = bodyOf('.ui-btn[aria-disabled="true"], .ui-btn[aria-disabled="true"]:hover, .ui-btn:disabled');
    expect(disabled).toContain('color: var(--text-faint)');
    expect(disabled).toContain('border-color: var(--line)');
    expect(disabled).toContain('cursor: not-allowed');
    expect(bodyOf('.ui-btn[aria-disabled="true"] .hint')).toContain('display: none');
  });

  it('hides the hint while loading', () => {
    expect(bodyOf('.ui-btn[aria-busy="true"] .hint')).toContain('display: none');
  });

  it('steps the loading dots only when motion is allowed, and shows a static ellipsis otherwise', () => {
    expect(bodyOf('.ui-dots-step')).toContain('display: none');
    expect(uiStyles).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?:host\(:not\(\[data-motion="reduced"\]\)\) \.ui-dots-static \{ display: none; \}/);
    expect(uiStyles).toMatch(/animation: ui-dot-second calc\(var\(--dur-caret\) \* 1\.2\) steps\(1, end\) infinite/);
  });

  it('draws inputs at 40px with the field line, danger when invalid, and a visible hover and focus border', () => {
    const input = bodyOf('.ui-field .ui-field-input');
    expect(input).toContain('min-height: var(--h-input)');
    expect(input).toContain('background: var(--surface)');
    expect(input).toContain('border-radius: var(--r-sm)');
    expect(bodyOf('.ui-field .ui-field-input:hover')).toContain('var(--text-muted)');
    expect(bodyOf('.ui-field .ui-field-input:focus')).toContain('var(--text)');
    expect(bodyOf('.ui-field .ui-field-input[aria-invalid="true"]')).toContain('border-color: var(--danger)');
    expect(bodyOf('.ui-field .ui-field-input:disabled')).toMatch(/background: var\(--raised\); border-color: var\(--line\); color: var\(--text-muted\)/);
    expect(bodyOf('.ui-field-auth .ui-field-input')).toContain('var(--h-auth)');
    expect(bodyOf('.ui-field-readonly .ui-field-input')).toMatch(/background: var\(--raised\).*font-family: var\(--font-mono\)/);
  });

  it('collapses an empty message slot, alert and status line so they take no space', () => {
    expect(bodyOf('.ui-field .field-error:empty')).toContain('display: none');
    expect(bodyOf('.ui-form .form-alert:empty, .ui-form .form-status:empty')).toContain('display: none');
  });

  it('draws the active tab with a 2px text underline in --text, never green, and insets the focus ring', () => {
    expect(bodyOf('.ui-tabs .ui-tab[aria-current="page"], .ui-tabs .ui-tab[aria-selected="true"]')).toMatch(/border-bottom-color: var\(--text\); color: var\(--text\); font-weight: var\(--fw-tab-on\)/);
    expect(bodyOf('.ui-tabs .ui-tab')).toContain('border-bottom: 2px solid transparent');
    expect(bodyOf('.ui-tabs .ui-tab')).toContain('min-height: var(--h-touch)');
    expect(bodyOf('.ui-tabs-bar .ui-tab')).toContain('min-height: var(--h-topbar)');
    expect(bodyOf('.ui-tabs .ui-tab:focus-visible')).toContain('outline-offset: -2px');
  });

  it('draws the segmented thumb with a surface fill and a field-line ring in both themes', () => {
    expect(bodyOf('.ui-segmented')).toMatch(/border: 1px solid var\(--line\).*background: var\(--raised\)/);
    expect(bodyOf('.ui-segmented')).toContain('min-height: var(--h-segmented)');
    expect(bodyOf('.ui-segmented .ui-seg[aria-pressed="true"]')).toMatch(/border-color: var\(--field-line\); background: var\(--surface\); color: var\(--text\); font-weight: 600/);
  });

  it('colours the severity word and rail from the severity tokens, with no rail for low', () => {
    expect(bodyOf('.ui-sev-critical')).toContain('var(--sev-critical)');
    expect(bodyOf('.ui-sev-high')).toContain('var(--sev-high)');
    expect(bodyOf('.ui-sev-medium')).toContain('var(--sev-medium)');
    expect(bodyOf('.ui-sev-low')).toMatch(/var\(--sev-low\).*font-weight: 400/);
    expect(bodyOf('.ui-sev')).toContain('gap: 7px');
    expect(bodyOf('.ui-rail')).toContain('--rail-color: transparent');
    expect(bodyOf('.ui-rail::before')).toContain('width: var(--rail)');
    expect(blocks(uiStyles).find((block) => block.selector === '.ui-rail-low')).toBeUndefined();
  });

  it('keeps the usage meter ink on a line track and turns it danger at the limit', () => {
    expect(bodyOf('.ui-meter .ui-meter-track')).toMatch(/height: 6px.*background: var\(--line\)/);
    expect(bodyOf('.ui-meter .ui-meter-fill')).toContain('background: var(--text)');
    expect(bodyOf('.ui-meter[data-full="true"] .ui-meter-fill')).toContain('var(--danger)');
    expect(bodyOf('.ui-meter-compact .ui-meter-track')).toMatch(/width: 64px; height: 5px/);
  });

  it('draws the notice with a 3px --text left edge and no hue', () => {
    const notice = bodyOf('.ui-notice');
    expect(notice).toContain('border-left: 3px solid var(--text)');
    expect(notice).toContain('border: 1px solid var(--field-line)');
    expect(notice).toContain('background: var(--surface)');
  });

  it('draws kbd, code and empty blocks from the spec', () => {
    expect(bodyOf('.ui-kbd')).toMatch(/padding: 3px 5px 2px; border: 1px solid var\(--line\); border-bottom-width: 2px/);
    expect(bodyOf('.ui-code')).toMatch(/border: 1px solid var\(--line\).*background: var\(--raised\)/);
    expect(bodyOf('.ui-code .ui-code-scroll')).toMatch(/overflow: auto.*font-size: 12\.5px; line-height: 1\.6; white-space: pre/);
    expect(bodyOf('.ui-empty')).toMatch(/max-width: 560px; padding: var\(--sp-7\); border: 1px solid var\(--line\).*background: var\(--surface\)/);
    expect(bodyOf('.ui-empty .ui-empty-art')).toContain('height: 48px');
    expect(uiStyles).not.toMatch(/dashed/);
  });

  it('sets the wordmark in Inter 760 at -0.05em, with the dot in --signal-text on paper and --ink-signal on ink', () => {
    expect(bodyOf('.wordmark')).toMatch(/font-family: var\(--font-sans\).*font-weight: 760.*letter-spacing: -0\.05em/);
    expect(bodyOf('.wordmark .wordmark-dot')).toContain('color: var(--signal-text)');
    expect(bodyOf('.wordmark-on-ink .wordmark-dot')).toContain('color: var(--ink-signal)');
    expect(bodyOf('.wordmark-17')).toContain('17px');
    expect(bodyOf('.wordmark-22')).toContain('22px');
    expect(bodyOf('.wordmark-26')).toContain('26px');
  });

  it('keeps the page rhythm: 8px heading to subtitle, 24px header to content, 32px between sections', () => {
    expect(bodyOf('.ui-page-header')).toMatch(/gap: var\(--sp-2\); margin-bottom: var\(--sp-6\)/);
    expect(bodyOf('.ui-section')).toContain('gap: var(--sp-6)');
    expect(bodyOf('.ui-section + .ui-section')).toContain('margin-top: var(--sp-7)');
    expect(bodyOf('.ui-section .ui-section-head')).toContain('gap: var(--sp-2)');
  });

  it('colours the agent states by the 2.5 table', () => {
    expect(bodyOf('.agent-chip-proposed, .agent-chip-shipped')).toContain('color: var(--signal-text)');
    expect(bodyOf('.agent-chip-proposed .agent-failed')).toContain('color: var(--danger)');
    expect(bodyOf('.agent-chip .agent-dot')).toContain('color: var(--signal-dot)');
    expect(bodyOf('.agent-chip-resolved, .agent-chip-dismissed, .agent-chip-raised')).toContain('color: var(--text-muted)');
    expect(bodyOf('.agent-chip')).toContain('color: var(--text-faint)');
    expect(bodyOf('.agent-connection')).toContain('color: var(--text-muted)');
    expect(bodyOf('.agent-connection-active')).toContain('color: var(--signal-text)');
  });
});
