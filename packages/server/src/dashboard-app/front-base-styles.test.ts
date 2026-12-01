import { describe, expect, it, vi } from 'vitest';
import { frontBaseStyles } from './front-base-styles';

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const baseCss = fs.readFileSync(new URL('../../public/dashboard/base.css', import.meta.url), 'utf8');
const tokenBlock = baseCss.slice(baseCss.indexOf('/* tokens:start'), baseCss.indexOf('/* tokens:end */'));
const definedTokens = new Set([...tokenBlock.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]));
const localTokens = new Set(['--testo-cross-ms', '--testo-think-step-ms']);

const rules = [...frontBaseStyles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2].trim().replace(/\s+/g, ' ') }));
const rule = (selector: string): string => {
  const found = rules.find((item) => item.selector === selector);
  expect(found, selector).toBeDefined();
  return found!.body;
};

describe('front door base styles use tokens only', () => {
  it('imports nothing and writes no colour literal, blur or removed outline', () => {
    const source = fs.readFileSync(new URL('front-base-styles.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(frontBaseStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(frontBaseStyles).not.toMatch(/backdrop-filter/i);
    expect(frontBaseStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('only reads custom properties that the token block, or this module, defines', () => {
    const used = new Set([...frontBaseStyles.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1]));
    const unknown = [...used].filter((name) => !definedTokens.has(name) && !localTokens.has(name));
    expect(unknown).toEqual([]);
  });

  it('runs every animation through a token or a local custom property', () => {
    for (const { selector, body } of rules) {
      const animation = body.match(/animation:\s*([^;]+)/)?.[1];
      if (animation && !/^none\b/.test(animation)) expect(animation, selector).toMatch(/var\(--(dur-[123]|testo-[a-z-]+)\)/);
    }
  });
});

describe('resets the sign-in, connect and claim canvases render', () => {
  it('makes controls inherit the font and draws one focus ring from the focus token', () => {
    expect(rule('button, input, select, textarea')).toBe('font: inherit;');
    expect(rule(':focus-visible')).toBe('outline: 2px solid var(--focus); outline-offset: 3px;');
    expect(rule('input::placeholder, textarea::placeholder')).toBe('color: var(--text-faint); opacity: 1;');
  });

  it('sets headings, links and code on the primary and mono tokens', () => {
    expect(rule('a')).toBe('color: var(--primary);');
    expect(rule('code, pre, kbd, samp')).toBe('font-family: var(--font-mono);');
    expect(rule('h1')).toContain('color: var(--text);');
  });

  it('turns transitions and animations off for the system preference', () => {
    expect(frontBaseStyles).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after \{ transition: none !important; animation: none !important; scroll-behavior: auto !important; \} \}/);
  });
});

describe('the agent sprite the canvases draw', () => {
  const reducedRules = (selectorStart: string): string[] => rules.filter((item) => item.selector.startsWith(selectorStart)).map((item) => item.selector);

  it('uses --signal-* only on the agent sprite', () => {
    const offenders = rules.filter((item) => /--signal-/.test(item.body)).map((item) => item.selector);
    expect(offenders).toEqual(['.agent-testo']);
  });

  it('stops the walk and the bubble pulse, and centres the walker, for the system preference', () => {
    const media = frontBaseStyles.slice(frontBaseStyles.indexOf('.agent-testo-walker { left: calc(50% - 24px); }') - '@media (prefers-reduced-motion: reduce) {\n  '.length);
    const block = media.slice(0, media.indexOf('}\n:host') + 1);
    expect(block).toContain('@media (prefers-reduced-motion: reduce) {');
    expect(block).toContain('.agent-testo-walker { left: calc(50% - 24px); }');
    expect(block).toContain('.agent-testo-walker[data-walk] { animation: none; }');
    expect(block).toContain('.agent-testo .testo-think { animation: none; }');
  });

  it('does the same for the in-app preference on the host', () => {
    expect(rule(':host([data-motion="reduced"]) .agent-testo-walker')).toBe('left: calc(50% - 24px);');
    expect(rule(':host([data-motion="reduced"]) .agent-testo-walker[data-walk]')).toBe('animation: none;');
    expect(rule(':host([data-motion="reduced"]) .agent-testo .testo-think')).toBe('animation: none;');
    expect(reducedRules(':host([data-motion="reduced"])')).toHaveLength(3);
  });

  it('animates the walk with fill-mode forwards so the walker stands where it stopped', () => {
    expect(rule('.agent-testo-walker[data-walk]')).toBe('animation: agent-testo-cross var(--testo-cross-ms) linear forwards;');
    expect(rule('.agent-testo-lane')).toContain('--testo-cross-ms: 7000ms;');
    expect(rule('.agent-testo')).toContain('--testo-think-step-ms: 1200ms;');
  });

  it('caps the thinking blink at about five seconds', () => {
    expect(rule('.agent-testo .testo-think')).toBe('animation: agent-testo-think var(--testo-think-step-ms) steps(1, end) 4;');
  });
});
