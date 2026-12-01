import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { settingsStyles } from './dashboard-app/settings-styles';
import { shellStyles } from './dashboard-app/shell-styles';
import { frontBaseStyles } from './dashboard-app/front-base-styles';
import { accessStyles } from './dashboard-app/access-styles';
import { codingStyles } from './dashboard-app/coding-styles';
import { guidanceStyles } from './dashboard-app/guidance-styles';
import { offersStyles } from './dashboard-app/offers-styles';
import { searchPaletteStyles } from './dashboard-app/search-palette-styles';
import { statusStyles } from './dashboard-app/status-styles';
import { modalStyles } from './dashboard-app/modal-styles';
import { keyboardStyles } from './dashboard-app/keyboard-styles';
import { consoleStyles } from './dashboard-app/console-styles';

const cssPath = fileURLToPath(new URL('../public/dashboard/base.css', import.meta.url));

describe('base.css design tokens', () => {
  const css = readFileSync(cssPath, 'utf8');

  it('defines every custom property with a literal value, never a self-reference', () => {
    const selfRef = css.match(/--([a-zA-Z-]+):\s*var\(--\1\s*\)/);
    expect(selfRef, `self-referential custom property found: ${selfRef?.[0] ?? ''}`).toBeNull();
  });

  it('provides a hook for the balance strip icon', () => {
    expect(shellStyles).toMatch(/\.balance-strip\s+\.balance-strip-icon\s*\{[^}]*flex:\s*0 0 auto/);
  });
});

interface CssRule {
  selector: string;
  body: string;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function rulesOf(css: string): CssRule[] {
  return [...stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2] }));
}

function declaration(body: string, property: string): string | null {
  const match = body.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`));
  return match ? match[1].trim() : null;
}

function tokens(css: string, selector: string): Record<string, string> {
  const rule = rulesOf(css).find((item) => item.selector === selector && /--bg\s*:/.test(item.body));
  expect(rule, `token block ${selector}`).toBeDefined();
  return Object.fromEntries([...rule!.body.matchAll(/(--[a-z-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function resolve(value: string, theme: Record<string, string>): string {
  const reference = value.match(/^var\((--[a-z-]+)\)$/);
  return reference ? resolve(theme[reference[1]], theme) : value;
}

describe('base.css accessibility', () => {
  const css = readFileSync(cssPath, 'utf8');
  const light = tokens(css, ':host');
  const themes = { light, dark: { ...light, ...tokens(css, ':host([data-theme="dark"])') } };
  const rules = rulesOf(css);

  it.each(['light', 'dark'] as const)('keeps the focus ring at 3:1 or better against raised menus in the %s theme', (name) => {
    const theme = themes[name];
    const outline = declaration(rules.find((rule) => rule.selector === ':focus-visible')!.body, 'outline');
    const colour = outline!.match(/var\((--[a-z-]+)\)\s*$/)![1];
    expect(colour).toBe('--focus');
    expect(contrast(resolve(`var(${colour})`, theme), theme['--raised'])).toBeGreaterThanOrEqual(3);
  });

  it('keeps only tokens, the resets and the screen reader utility outside the token block', () => {
    const selectors = rules.filter((rule) => !/(?:^|;)\s*--[a-z]/.test(rule.body)).map((rule) => rule.selector);
    expect(selectors).toEqual([':host', '*', ':host', 'button, input, select, textarea, optgroup', '[hidden]', ':focus-visible', 'input[type="checkbox"], input[type="radio"]', '.sr-only']);
  });
});

describe('text controls', () => {
  const rules = rulesOf(shellStyles);
  const inputRule = (): CssRule | undefined => rules.find((rule) => rule.selector.startsWith('input[type="text"]') && !rule.selector.includes(':hover'));
  const textareaRule = (): CssRule | undefined => rules.find((rule) => rule.selector === 'textarea');

  it('styles every text input and textarea from tokenised base rules', () => {
    const input = inputRule();
    expect(input, 'base input rule').toBeDefined();
    for (const selector of ['input[type="text"]', 'input[type="url"]', 'input[type="email"]', 'input[type="number"]', 'input[type="search"]', 'input:not([type])']) {
      expect(input!.selector.split(',').map((item) => item.trim())).toContain(selector);
    }
    for (const rule of [input!, textareaRule()!]) {
      expect(declaration(rule.body, 'border')).toBe('1px solid var(--line)');
      expect(declaration(rule.body, 'color')).toBe('var(--text)');
      expect(declaration(rule.body, 'border-radius')).toBeTruthy();
    }
  });

  it('fills text fields with the page token, like the select control beside them, as DESIGN.md says for inputs at rest', () => {
    expect(declaration(inputRule()!.body, 'background')).toBe('var(--bg)');
    expect(declaration(textareaRule()!.body, 'background')).toBe('var(--bg)');
    const select = rules.find((rule) => rule.selector === 'select' && declaration(rule.body, 'background') !== null)!;
    expect(declaration(select.body, 'background')!.split(' ')[0]).toBe('var(--bg)');
  });

  it('leaves the font of a textarea and a select to the inherited rule of the front door base', () => {
    expect(declaration(textareaRule()!.body, 'font-size')).toBeNull();
    expect(declaration(textareaRule()!.body, 'font-family')).toBeNull();
    expect(declaration(rules.find((rule) => rule.selector === 'select' && declaration(rule.body, 'background') !== null)!.body, 'font-size')).toBeNull();
    expect(rulesOf(frontBaseStyles).find((rule) => rule.selector === 'button, input, select, textarea')!.body.trim()).toBe('font: inherit;');
  });
});

describe('settings layout', () => {
  it('aligns the coding role grid to the top so a wrapped label cannot push a neighbouring field down', () => {
    const rule = rulesOf(settingsStyles).find((item) => item.selector === '.coding-fields' && declaration(item.body, 'align-items') !== null);
    expect(rule).toBeDefined();
    expect(declaration(rule!.body, 'align-items')).toBe('start');
  });
});

describe('shadows belong to floating layers only', () => {
  const sources: Array<[string, string]> = [
    ['base.css', readFileSync(cssPath, 'utf8')],
    ['front-base-styles', frontBaseStyles],
    ['shell-styles', shellStyles],
    ['settings-styles', settingsStyles],
    ['access-styles', accessStyles],
    ['coding-styles', codingStyles],
    ['guidance-styles', guidanceStyles],
    ['offers-styles', offersStyles]
  ];

  it('declares no drop shadow on static panels, tabs, buttons or cards', () => {
    const offenders: string[] = [];
    for (const [name, css] of sources) {
      for (const rule of rulesOf(css)) {
        const shadow = declaration(rule.body, 'box-shadow');
        if (shadow !== null && shadow !== 'none') offenders.push(`${name}: ${rule.selector}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('page background', () => {
  const indexHtml = readFileSync(fileURLToPath(new URL('../public/dashboard/index.html', import.meta.url)), 'utf8');

  it('paints html, body and the root from the same background token', () => {
    expect(indexHtml).toMatch(/html\s*,\s*html body\s*,\s*#root\s*\{[^}]*background:\s*var\(--bg\)/);
    expect(indexHtml).not.toMatch(/background:\s*#0a0a0a/);
  });
});

describe('toast stacking', () => {
  const css = readFileSync(cssPath, 'utf8');
  const sheets = [shellStyles, settingsStyles, accessStyles, codingStyles, guidanceStyles, offersStyles, searchPaletteStyles, statusStyles, modalStyles, keyboardStyles];
  const toastRegion = rulesOf(consoleStyles).find((rule) => rule.selector === '#cx-toasts')!;
  const toastLevel = Number(declaration(toastRegion.body, 'z-index'));
  const tokenLevels = Object.entries(tokens(css, ':host')).filter(([name]) => name.startsWith('--z-')).map(([, value]) => Number(value));
  const literalLevels = (source: string): number[] => [...stripComments(source).matchAll(/(?<![-\w])z-index\s*:\s*(\d+)/g)].map((match) => Number(match[1]));

  it('stacks the console toast region above every overlay, modal, drawer, menu and palette level', () => {
    const others = [...sheets.flatMap(literalLevels), ...literalLevels(consoleStyles.replace(/#cx-toasts \{[^}]*\}/, '')), ...tokenLevels];
    expect(toastLevel).toBe(1300);
    expect(tokenLevels.length).toBeGreaterThanOrEqual(6);
    expect(others.length).toBeGreaterThan(tokenLevels.length);
    expect(toastLevel).toBeGreaterThan(Math.max(...others));
  });

  it('keeps the modal and the palette tokens below the toast region', () => {
    const light = tokens(css, ':host');
    expect(Number(light['--z-modal'])).toBeLessThan(toastLevel);
    expect(Number(light['--z-palette'])).toBeLessThan(toastLevel);
    expect(Number(light['--z-modal'])).toBeLessThan(Number(light['--z-toast']) || Infinity);
  });
});
