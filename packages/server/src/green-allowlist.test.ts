import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const appDir = fileURLToPath(new URL('./dashboard-app/', import.meta.url));
const baseCss = readFileSync(`${publicDir}dashboard/base.css`, 'utf8');

const SIGNAL_TOKEN = /var\(\s*--signal-/;

const GREEN_CLASSES: RegExp[] = [/^live$/, /^agent-[a-z0-9-]+$/, /^loop[a-z0-9-]*$/, /^fix-[a-z0-9-]+$/, /^connect-[a-z0-9-]+$/, /^wordmark[a-z0-9-]*$/];

const LEGACY_GREEN_RULES: Record<string, number> = {};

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
      const inner = text.slice(open + 1, close - 1);
      if (prelude.startsWith('@media') || prelude.startsWith('@supports') || prelude.startsWith('@layer')) walk(open + 1, close - 1);
      else if (!prelude.startsWith('@')) rules.push({ selector: prelude, body: inner });
      cursor = close;
    }
  };
  walk(0, text.length);
  return rules;
}

function classesOf(selector: string): string[] {
  return [...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]);
}

function greenViolations(css: string): string[] {
  const found: string[] = [];
  for (const rule of rulesOf(css)) {
    if (!SIGNAL_TOKEN.test(rule.body)) continue;
    for (const selector of rule.selector.split(',').map((part) => part.trim())) {
      const allowed = classesOf(selector).some((name) => GREEN_CLASSES.some((pattern) => pattern.test(name)));
      if (!allowed) found.push(selector);
    }
  }
  return found;
}

function tokenFreeBase(css: string): string {
  const start = css.indexOf('/* tokens:start');
  const end = css.indexOf('/* tokens:end */');
  return css.slice(0, start) + css.slice(end);
}

async function sheets(): Promise<Array<{ file: string; css: string }>> {
  const names = (await readdir(appDir)).filter((name) => name.endsWith('-styles.ts'));
  const loaded = await Promise.all(
    names.map(async (file) => {
      const module = (await import(`./dashboard-app/${file.slice(0, -3)}.ts`)) as Record<string, unknown>;
      return { file, css: Object.values(module).filter((value): value is string => typeof value === 'string').join('\n') };
    })
  );
  return [{ file: 'base.css', css: tokenFreeBase(baseCss) }, ...loaded];
}

describe('green is rationed (spec 1.2)', () => {
  it('flags a --signal-* token in a selector that is not on the allowlist', () => {
    expect(greenViolations('.btn-primary { background: var(--signal-fill); }')).toEqual(['.btn-primary']);
    expect(greenViolations('.row:hover, .agent-chip { color: var(--signal-text); }')).toEqual(['.row:hover']);
    expect(greenViolations('@media (max-width: 640px) { .tab.active { border-color: var(--signal-line); } }')).toEqual(['.tab.active']);
  });

  it('accepts the allowed component classes, nested in media queries and with descendants', () => {
    const css = [
      '.live { color: var(--signal-text); }',
      '.agent-chip-proposed { color: var(--signal-text); }',
      '.loop-card { border-left: 2px solid var(--signal-line); }',
      '.fix-state { color: var(--signal-text); }',
      '.connect-ok .row { color: var(--signal-text); }',
      '.wordmark .wordmark-dot { color: var(--signal-text); }',
      '@media (pointer: coarse) { .agent-connection-active { color: var(--signal-text); } }',
      ':host(:not([data-motion="reduced"])) .live { color: var(--signal-dot); }'
    ].join('\n');
    expect(greenViolations(css)).toEqual([]);
  });

  it('does not treat a lookalike class as allowed', () => {
    expect(greenViolations('.agentless { color: var(--signal-text); }')).toEqual(['.agentless']);
    expect(greenViolations('.prefix-live { color: var(--signal-text); }')).toEqual(['.prefix-live']);
    expect(greenViolations('.fixture { color: var(--signal-text); }')).toEqual(['.fixture']);
  });

  it('ignores keyframes and rules that use no signal token', () => {
    expect(greenViolations('@keyframes pulse { from { opacity: 0; } to { opacity: 1; } } .row { color: var(--text); }')).toEqual([]);
  });

  it('finds the style modules it guards, and some of them really use green', async () => {
    const all = await sheets();
    expect(all.length).toBeGreaterThanOrEqual(15);
    const users = all.filter((sheet) => SIGNAL_TOKEN.test(sheet.css)).map((sheet) => sheet.file);
    expect(users).toContain('ui-styles.ts');
  });

  it('keeps --signal-* out of every selector that is not on the allowlist, except the ratchet table below', async () => {
    const offenders: string[] = [];
    for (const sheet of await sheets()) {
      const violations = greenViolations(sheet.css);
      const allowed = LEGACY_GREEN_RULES[sheet.file] ?? 0;
      if (violations.length > allowed) offenders.push(`${sheet.file}: ${violations.length} rules, ${allowed} allowed: ${violations.join(' | ')}`);
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the ratchet table honest: it names no file that is already clean', async () => {
    const counts = Object.fromEntries((await sheets()).map((sheet) => [sheet.file, greenViolations(sheet.css).length]));
    const stale = Object.entries(LEGACY_GREEN_RULES).filter(([file, allowed]) => allowed > (counts[file] ?? 0)).map(([file]) => file);
    expect(stale, 'lower these numbers').toEqual([]);
  });
});
