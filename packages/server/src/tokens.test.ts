import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const appDir = fileURLToPath(new URL('./dashboard-app/', import.meta.url));
const baseCss = readFileSync(`${publicDir}dashboard/base.css`, 'utf8');
const indexHtml = readFileSync(`${publicDir}dashboard/index.html`, 'utf8');

const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

function tokenRegion(css: string): { inside: string; outside: string } {
  const start = css.indexOf('/* tokens:start');
  const end = css.indexOf('/* tokens:end */');
  expect(start, 'tokens:start marker').toBeGreaterThanOrEqual(0);
  expect(end, 'tokens:end marker').toBeGreaterThan(start);
  return { inside: css.slice(start, end), outside: css.slice(0, start) + css.slice(end) };
}

function declarationsIn(block: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of stripComments(block).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+);/g)) result[match[1]] = match[2].trim();
  return result;
}

function themes(): { light: Record<string, string>; dark: Record<string, string> } {
  const { inside } = tokenRegion(baseCss);
  const text = stripComments(inside);
  const light = text.match(/(?:^|\n):host\s*\{([^{}]*)\}/)![1];
  const dark = text.match(/:host\(\[data-theme="dark"\]\)\s*\{([^{}]*)\}/)![1];
  const lightTokens = declarationsIn(light);
  return { light: lightTokens, dark: { ...lightTokens, ...declarationsIn(dark) } };
}

function resolve(value: string, theme: Record<string, string>): string {
  const reference = value.match(/^var\((--[a-z0-9-]+)\)$/);
  return reference ? resolve(theme[reference[1]], theme) : value;
}

function colour(name: string, theme: Record<string, string>): string {
  const value = theme[name];
  expect(value, `token ${name}`).toBeDefined();
  const resolved = resolve(value, theme);
  expect(resolved, `token ${name} resolves to a six digit hex`).toMatch(/^#[0-9a-f]{6}$/i);
  return resolved;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

type Pair = [foreground: string, background: string, documented: number];
type Matrix = { text: Pair[]; nonText: Pair[] };

const surfaces = ['--bg', '--surface', '--raised', '--sel'] as const;
const row = (token: string, ...ratios: number[]): Pair[] => ratios.map((ratio, index) => [token, surfaces[index], ratio]);

const MATRIX: Record<'light' | 'dark', Matrix> = {
  light: {
    text: [
      ...row('--text', 18.61, 19.3, 17.31, 16.49),
      ...row('--text-soft', 12.15, 12.6, 11.3, 10.76),
      ...row('--text-muted', 6.22, 6.45, 5.78, 5.51),
      ...row('--text-faint', 5.11, 5.3, 4.76, 4.53),
      ...row('--signal-text', 5.19, 5.39, 4.83, 4.6),
      ...row('--sev-critical', 5.67, 5.88, 5.28, 5.03),
      ...row('--sev-high', 5.43, 5.63, 5.05, 4.81),
      ...row('--sev-medium', 5.38, 5.58, 5.0, 4.77),
      ['--signal-text', '--signal-soft', 4.76],
      ['--danger', '--danger-soft', 5.03],
      ['--sev-critical-chip-ink', '--sev-critical-chip', 5.88],
      ['--primary-ink', '--primary', 18.61],
      ['--primary-ink', '--primary-hover', 13.61],
      ['--primary-hint', '--primary', 7.28],
      ['--signal-fill-ink', '--signal-fill', 6.57],
      ['--danger-ink', '--danger', 5.88],
      ['--float-text', '--float-bg', 16.26],
      ['--float-muted', '--float-bg', 6.97],
      ['--float-signal', '--float-bg', 11.08],
      ['--float-danger', '--float-bg', 6.96]
    ],
    nonText: [
      ['--field-line', '--bg', 3.38],
      ['--field-line', '--surface', 3.51],
      ['--field-line', '--raised', 3.14],
      ['--focus', '--bg', 3.48],
      ['--focus', '--surface', 3.61],
      ['--focus', '--raised', 3.24],
      ['--focus', '--sel', 3.09],
      ['--sev-critical', '--surface', 5.88],
      ['--sev-high', '--surface', 5.63],
      ['--sev-medium', '--surface', 5.58],
      ['--text', '--line', 15.04]
    ]
  },
  dark: {
    text: [
      ...row('--text', 16.26, 15.42, 14.43, 13.24),
      ...row('--text-soft', 11.61, 11.01, 10.31, 9.46),
      ...row('--text-muted', 6.97, 6.6, 6.18, 5.67),
      ...row('--text-faint', 5.68, 5.39, 5.05, 4.63),
      ...row('--signal-text', 8.06, 7.65, 7.16, 6.57),
      ...row('--sev-critical', 6.96, 6.6, 6.18, 5.67),
      ...row('--sev-high', 9.38, 8.9, 8.33, 7.64),
      ...row('--sev-medium', 11.34, 10.75, 10.07, 9.24),
      ['--signal-text', '--signal-soft', 6.66],
      ['--danger', '--danger-soft', 6.25],
      ['--sev-critical-chip-ink', '--sev-critical-chip', 6.25],
      ['--primary-ink', '--primary', 16.26],
      ['--primary-ink', '--primary-hover', 19.3],
      ['--primary-hint', '--primary', 5.52],
      ['--signal-fill-ink', '--signal-fill', 8.06],
      ['--danger-ink', '--danger', 6.96],
      ['--float-text', '--float-bg', 13.24],
      ['--float-muted', '--float-bg', 5.67],
      ['--float-signal', '--float-bg', 9.02],
      ['--float-danger', '--float-bg', 5.67]
    ],
    nonText: [
      ['--field-line', '--bg', 3.39],
      ['--field-line', '--surface', 3.22],
      ['--field-line', '--raised', 3.01],
      ['--focus', '--bg', 11.08],
      ['--focus', '--surface', 10.5],
      ['--focus', '--raised', 9.83],
      ['--focus', '--sel', 9.02],
      ['--sev-critical', '--surface', 6.6],
      ['--sev-high', '--surface', 8.9],
      ['--sev-medium', '--surface', 10.75],
      ['--text', '--line', 12.26]
    ]
  }
};

const INK_SURFACES = ['--ink', '--ink-2', '--ink-3'] as const;
const INK_TEXT: Array<[string, Array<number | null>]> = [
  ['--ink-text', [16.26, 15.42, 14.43]],
  ['--ink-paper', [17.62, 16.71, 15.64]],
  ['--ink-muted', [6.97, 6.6, 6.18]],
  ['--ink-lede', [9.03, null, null]],
  ['--ink-signal', [11.08, 10.5, 9.83]],
  ['--ink-ok', [8.06, 7.65, 7.16]],
  ['--ink-critical', [6.96, 6.6, 6.18]],
  ['--ink-high', [9.38, 8.9, 8.33]],
  ['--ink-medium', [11.34, 10.75, 10.07]]
];

describe('Agent Console contrast matrix (spec 1.1)', () => {
  const all = themes();

  it.each(['light', 'dark'] as const)('keeps every %s text pair at 4.5:1 or better and on its documented ratio', (name) => {
    const theme = all[name];
    for (const [foreground, background, documented] of MATRIX[name].text) {
      const ratio = contrast(colour(foreground, theme), colour(background, theme));
      expect(ratio, `${name} ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      expect(Math.abs(ratio - documented), `${name} ${foreground} on ${background}: ${ratio.toFixed(2)} vs documented ${documented}`).toBeLessThan(0.015);
    }
  });

  it.each(['light', 'dark'] as const)('keeps every %s control, focus and severity pair at 3:1 or better and on its documented ratio', (name) => {
    const theme = all[name];
    for (const [foreground, background, documented] of MATRIX[name].nonText) {
      const ratio = contrast(colour(foreground, theme), colour(background, theme));
      expect(ratio, `${name} ${foreground} vs ${background}`).toBeGreaterThanOrEqual(3);
      expect(Math.abs(ratio - documented), `${name} ${foreground} vs ${background}: ${ratio.toFixed(2)} vs documented ${documented}`).toBeLessThan(0.015);
    }
  });

  it.each(['light', 'dark'] as const)('keeps the ink panel text at 4.5:1 in the %s theme, because the ink tokens do not change with it', (name) => {
    const theme = all[name];
    for (const [foreground, ratios] of INK_TEXT) {
      ratios.forEach((documented, index) => {
        if (documented === null) return;
        const ratio = contrast(colour(foreground, theme), colour(INK_SURFACES[index], theme));
        expect(ratio, `${foreground} on ${INK_SURFACES[index]}`).toBeGreaterThanOrEqual(4.5);
        expect(Math.abs(ratio - documented), `${foreground} on ${INK_SURFACES[index]}: ${ratio.toFixed(2)} vs ${documented}`).toBeLessThan(0.015);
      });
    }
    expect(contrast(colour('--ink-focus', theme), colour('--ink', theme))).toBeGreaterThanOrEqual(3);
  });

  it('leaves the ink tokens out of the dark override so the auth panel is the same in both themes', () => {
    const { inside } = tokenRegion(baseCss);
    const dark = stripComments(inside).match(/:host\(\[data-theme="dark"\]\)\s*\{([^{}]*)\}/)![1];
    expect(Object.keys(declarationsIn(dark)).filter((name) => name.startsWith('--ink'))).toEqual([]);
  });

  it('defines no legacy alias or --mono in base.css and reads none from a style module or the replay section', async () => {
    const legacy = /--(?:sidebar|inset|line-soft|line-faint|line-stronger|mono|(?:accent|red|amber|blue)(?:-[a-z0-9-]+)?)(?![a-z0-9-])/g;
    const styleSheets = await loadStyleSheets();
    const sources: Array<[string, string]> = [['base.css', stripComments(baseCss)], ['replaySection.ts', readFileSync(`${appDir}replaySection.ts`, 'utf8')]];
    for (const sheet of styleSheets) sources.push([sheet.file, stripComments(sheet.css)]);
    const offenders = sources.flatMap(([file, text]) => [...text.matchAll(legacy)].map((match) => `${file}: ${match[0]}`));
    expect(offenders).toEqual([]);
  });
});

const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;

function literalsIn(css: string): number {
  let count = 0;
  for (const match of stripComments(css).matchAll(/\{([^{}]*)\}/g)) count += match[1].match(LITERAL)?.length ?? 0;
  return count;
}

interface StyleSheet {
  file: string;
  css: string;
}

let loaded: Promise<StyleSheet[]> | undefined;

function loadStyleSheets(): Promise<StyleSheet[]> {
  loaded ??= readdir(appDir).then((names) =>
    Promise.all(
      names
        .filter((name) => name.endsWith('-styles.ts'))
        .map(async (file): Promise<StyleSheet> => {
          const module = (await import(`./dashboard-app/${file.slice(0, -3)}.ts`)) as Record<string, unknown>;
          return { file, css: Object.values(module).filter((value): value is string => typeof value === 'string').join('\n') };
        })
    )
  );
  return loaded;
}

describe('colour literals (spec 5.4)', () => {
  it('finds the style modules the scan is meant to guard', async () => {
    const styleSheets = await loadStyleSheets();
    expect(styleSheets.length).toBeGreaterThanOrEqual(36);
    for (const file of ['front-base-styles.ts', 'shell-styles.ts', 'offers-styles.ts', 'access-styles.ts', 'modal-styles.ts', 'console-styles.ts']) expect(styleSheets.map((sheet) => sheet.file)).toContain(file);
  });

  it('never adds a colour literal to a style module or to base.css outside the token block', async () => {
    const styleSheets = await loadStyleSheets();
    const counts: Record<string, number> = { 'base.css': literalsIn(tokenRegion(baseCss).outside) };
    for (const sheet of styleSheets) counts[sheet.file] = literalsIn(sheet.css);
    const grown = Object.entries(counts).filter(([, count]) => count > 0).map(([file, count]) => `${file}: ${count} literals`);
    expect(grown).toEqual([]);
  });

  it('writes the colour tokens as literals only inside the token block', () => {
    const { inside } = tokenRegion(baseCss);
    expect(inside.match(LITERAL)?.length ?? 0).toBeGreaterThan(100);
  });
});

describe('no blur anywhere (spec 1.1, QA-9)', () => {
  it('declares no backdrop-filter in any dashboard stylesheet, script source or page', async () => {
    const files = (await readdir(appDir)).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')).map((name) => `${appDir}${name}`);
    files.push(`${publicDir}dashboard/base.css`, `${publicDir}dashboard/fonts.css`, `${publicDir}dashboard/index.html`);
    const offenders = files.filter((file) => /backdrop-filter/i.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('puts the modal overlay on the overlay token', async () => {
    const styleSheets = await loadStyleSheets();
    const sheets = Object.fromEntries(styleSheets.map((sheet) => [sheet.file, sheet.css]));
    expect(sheets['modal-styles.ts']).toMatch(/\.mdl-overlay \{[^}]*background: var\(--overlay\)/);
  });
});

describe('phase 1 foundations', () => {
  const rules = [...stripComments(baseCss).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2] }));

  it('draws one focus ring from the ring tokens and removes no outline anywhere', async () => {
    const styleSheets = await loadStyleSheets();
    const ring = rules.find((rule) => rule.selector === ':focus-visible')!;
    expect(ring.body.replace(/\s+/g, ' ').trim()).toBe('outline: var(--ring) solid var(--focus); outline-offset: var(--ring-offset);');
    const sources = [baseCss, ...styleSheets.map((sheet) => sheet.css)];
    for (const source of sources) expect(stripComments(source)).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('sets the sans face on the host and keeps controls on it, instead of forcing a family on every element', () => {
    const host = rules.find((rule) => rule.selector === ':host' && /font-family/.test(rule.body))!;
    expect(host.body).toMatch(/font-family:\s*var\(--font-sans\)/);
    expect(rules.find((rule) => rule.selector === '*')!.body).not.toMatch(/font-family/);
    expect(stripComments(baseCss)).not.toMatch(/@font-face/);
  });

  it('declares the faces at document level, with preloads for both faces and without the landing stylesheet', async () => {
    const fonts = readFileSync(`${publicDir}dashboard/fonts.css`, 'utf8');
    expect(fonts).toMatch(/font-family:\s*"JetBrains Mono";\s*src:\s*url\("\/assets\/fonts\/JetBrainsMono-Variable\.woff2"\)/);
    expect(fonts).toMatch(/font-family:\s*"Inter";\s*src:\s*url\("\/assets\/fonts\/InterVariable\.woff2"\)/);
    const interPreload = '<link rel="preload" href="/assets/fonts/InterVariable.woff2" as="font" type="font/woff2" crossorigin />';
    const monoPreload = '<link rel="preload" href="/assets/fonts/JetBrainsMono-Variable.woff2" as="font" type="font/woff2" crossorigin />';
    expect(indexHtml).toContain(interPreload);
    expect(indexHtml).toContain(monoPreload);
    expect(indexHtml.indexOf(interPreload)).toBeLessThan(indexHtml.indexOf(monoPreload));
    expect(indexHtml.indexOf(interPreload)).toBeLessThan(indexHtml.indexOf('/dashboard/fonts.css'));
    expect(indexHtml.indexOf(monoPreload)).toBeLessThan(indexHtml.indexOf('</head>'));
    expect(indexHtml).toContain('<link rel="stylesheet" href="/dashboard/fonts.css" />');
    expect(indexHtml).not.toContain('app.css');
    expect(indexHtml).not.toContain('site.css');
    expect(await readdir(`${publicDir}assets/fonts`)).toEqual(expect.arrayContaining(['JetBrainsMono-Variable.woff2', 'JetBrainsMono-OFL.txt', 'InterVariable.woff2', 'InterVariable-Italic.woff2', 'Inter-OFL.txt']));
    const interLicense = readFileSync(`${publicDir}assets/fonts/Inter-OFL.txt`, 'utf8');
    expect(interLicense.startsWith('Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter)')).toBe(true);
    expect(interLicense).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('paints the pre-paint background from the same values as the --bg tokens, so a load never flashes the old slate', () => {
    const { light, dark } = themes();
    expect(indexHtml).toContain(`html { color-scheme: dark; --bg: ${dark['--bg']}; }`);
    expect(indexHtml).toContain(`html[data-theme="light"] { color-scheme: light; --bg: ${light['--bg']}; }`);
    expect(indexHtml).toContain(`html:not([data-theme]) { color-scheme: light; --bg: ${light['--bg']}; }`);
  });
});
