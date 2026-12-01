import { describe, expect, it } from 'vitest';
import { readableTextColor } from './readable-text';
import { WIDGET_STYLES } from './widget-styles';

describe('readableTextColor', () => {
  it('returns dark text on the light default accent', () => {
    expect(readableTextColor('#4ade80')).toBe('#0a0a0a');
  });

  it('returns white text on a dark green accent', () => {
    expect(readableTextColor('#16a34a')).toBe('#ffffff');
  });

  it('returns dark text on white', () => {
    expect(readableTextColor('#ffffff')).toBe('#0a0a0a');
  });

  it('returns white text on a near-black accent', () => {
    expect(readableTextColor('#111113')).toBe('#ffffff');
  });

  it('returns dark text for invalid input', () => {
    expect(readableTextColor('not-a-color')).toBe('#0a0a0a');
    expect(readableTextColor('#fff')).toBe('#0a0a0a');
    expect(readableTextColor('')).toBe('#0a0a0a');
  });
});

function braceBlock(css: string, header: string): string {
  const start = css.indexOf(header);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return '';
}

function declarations(block: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const declaration of block.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon > 0) result[declaration.slice(0, colon).trim()] = declaration.slice(colon + 1).trim();
  }
  return result;
}

function ruleFor(css: string, selector: string): Record<string, string> {
  return declarations(braceBlock(css, `${selector} {`));
}

function relativeLuminance(hex: string): number {
  const channel = (offset: number): number => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function pixels(value: string | undefined): number {
  return Number.parseFloat(value ?? 'NaN');
}

describe('widget styles on phones and light surfaces', () => {
  const rootRule = ruleFor(WIDGET_STYLES, '#root');
  const lightRule = ruleFor(WIDGET_STYLES, '#root.surface-light');
  const phone = braceBlock(WIDGET_STYLES, '@media (max-width: 480px)');

  it('keeps the dino hit box small enough to leave host tab bars tappable', () => {
    const base = ruleFor(WIDGET_STYLES, '#root.launcher-dino #fab-hit');
    const small = ruleFor(phone, '#root.launcher-dino #fab-hit');
    expect(pixels(base.width)).toBeLessThanOrEqual(80);
    expect(pixels(base.height)).toBeLessThanOrEqual(64);
    expect(pixels(small.width)).toBeLessThanOrEqual(80);
    expect(pixels(small.height)).toBeLessThanOrEqual(64);
    expect(pixels(small.width)).toBeLessThanOrEqual(pixels(base.width));
  });

  it('lets only the hit region take pointer events', () => {
    expect(ruleFor(WIDGET_STYLES, '#root.launcher-dino #fab')['pointer-events']).toBe('none');
    expect(ruleFor(WIDGET_STYLES, '#root.launcher-dino #fab-hit')['pointer-events']).toBe('auto');
  });

  it('shrinks the whole dino under 480px', () => {
    const base = ruleFor(WIDGET_STYLES, '#fab');
    const small = ruleFor(phone, '#root.launcher-dino #fab');
    expect(pixels(small.width)).toBeLessThan(pixels(base.width));
    expect(pixels(small.height)).toBeLessThan(pixels(base.height));
  });

  it('lifts the dino above the bottom safe area', () => {
    expect(ruleFor(WIDGET_STYLES, '#root.launcher-dino #fab').bottom).toBe('env(safe-area-inset-bottom, 0px)');
  });

  it('focuses and selects with a dark ring on the light surface', () => {
    const focus = ruleFor(WIDGET_STYLES, '#root.surface-light :focus-visible');
    expect(focus['outline-color']).toBe('var(--tsto-panel-fg)');
    expect(focus['box-shadow']).toContain('var(--tsto-accent)');
    expect(ruleFor(WIDGET_STYLES, '#root.surface-light .tag.active')['border-color']).toBe('var(--tsto-panel-fg)');
    expect(contrast(lightRule['--tsto-panel-fg'], lightRule['--tsto-panel-bg'])).toBeGreaterThanOrEqual(3);
  });

  it('draws light field and tag borders at 3:1 against the panel and the field', () => {
    for (const name of ['--tsto-field-border', '--tsto-field-border-strong']) {
      expect(contrast(lightRule[name], lightRule['--tsto-panel-bg'])).toBeGreaterThanOrEqual(3);
      expect(contrast(lightRule[name], lightRule['--tsto-field-bg'])).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws dark field and tag borders at 3:1 against the panel and the field', () => {
    for (const name of ['--tsto-field-border', '--tsto-field-border-strong']) {
      expect(contrast(rootRule[name], rootRule['--tsto-panel-bg'])).toBeGreaterThanOrEqual(3);
      expect(contrast(rootRule[name], rootRule['--tsto-field-bg'])).toBeGreaterThanOrEqual(3);
    }
  });

  it('resets the host page text styles that leak through the shadow boundary', () => {
    expect(rootRule).toMatchObject({
      direction: 'ltr',
      'unicode-bidi': 'isolate',
      'letter-spacing': 'normal',
      'text-transform': 'none',
      'font-style': 'normal',
      'font-weight': '400',
      'text-align': 'left'
    });
  });
});
