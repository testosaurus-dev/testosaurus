import { describe, expect, it, vi } from 'vitest';
import { statusStyles } from './status-styles';

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const baseCss = fs.readFileSync(new URL('../../public/dashboard/base.css', import.meta.url), 'utf8');
const tokenBlock = baseCss.slice(baseCss.indexOf('/* tokens:start'), baseCss.indexOf('/* tokens:end */'));
const definedTokens = new Set([...tokenBlock.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]));

const rules = [...statusStyles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2].trim().replace(/\s+/g, ' ') }));
const rule = (selector: string): string => {
  const found = rules.find((item) => item.selector === selector);
  expect(found, selector).toBeDefined();
  return found!.body;
};

describe('status styles use tokens only', () => {
  it('writes no colour literal and no blur', () => {
    expect(statusStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(statusStyles).not.toMatch(/backdrop-filter/i);
  });

  it('only reads custom properties that the token block defines', () => {
    const used = new Set([...statusStyles.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1]));
    const unknown = [...used].filter((name) => !definedTokens.has(name));
    expect(unknown).toEqual([]);
  });

  it('runs every animation and transition duration through a token or a local custom property', () => {
    for (const { selector, body } of rules) {
      const animation = body.match(/animation:\s*([^;]+)/)?.[1];
      if (animation && animation !== 'none') expect(animation, selector).toMatch(/var\(--dur-[123]\)/);
      const transition = body.match(/transition:\s*([^;]+)/)?.[1];
      if (transition) expect(transition.split(',').every((part) => /var\(--dur-1\)/.test(part)), selector).toBe(true);
    }
  });

  it('never removes an outline, and draws the segment focus ring from the ring tokens, inside the bar', () => {
    expect(statusStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
    expect(rule('.status-segment:focus-visible')).toBe('outline: var(--ring) solid var(--focus); outline-offset: calc(var(--ring) * -1);');
    expect(rule('.moment-card :focus-visible')).toBe('outline-color: var(--ink-focus);');
  });
});

describe('green rationing in the status module (spec 1.2)', () => {
  it('uses --signal-* only on the live label', () => {
    const offenders = rules.filter((item) => /--signal-/.test(item.body)).map((item) => item.selector);
    expect(offenders.sort()).toEqual(['.live']);
  });

  it('keeps the plan, the meter, the popover and the moment card free of green', () => {
    for (const { selector, body } of rules) {
      if (/^\.(status-(plan|meter|apps|keys|popover)|moment)/.test(selector)) expect(body, selector).not.toMatch(/--signal-/);
    }
  });

  it('turns the sprite muted when the heartbeat is not live', () => {
    expect(rule('.status-heartbeat:not([data-state="live"]) .agent-testo')).toBe('color: var(--text-faint);');
  });
});

describe('segment text and the moment card', () => {
  it('ellipsises the agent segment', () => {
    expect(rule('.status-agent > .agent-connection')).toBe('display: block;');
  });

  it('moves the moment card in with the motion token', () => {
    expect(rule('.moment-card')).toContain('animation: moment-in var(--dur-3) var(--ease);');
  });
});

describe('status bar layout (spec 2.6)', () => {
  it('is 28px from the token, raised, with a 1px line on top and mono 12 muted text', () => {
    const body = rule('.status-bar');
    expect(body).toContain('height: var(--h-statusbar)');
    expect(body).toContain('background: var(--raised)');
    expect(body).toContain('border-top: 1px solid var(--line)');
    expect(body).toContain('color: var(--text-muted)');
    expect(body).toContain('font-family: var(--font-mono)');
    expect(body).toContain('font-size: var(--fs-meta)');
  });

  it('separates segments with a 1px line and pads them 0 12px', () => {
    const body = rule('.status-segment');
    expect(body).toContain('border-left: 1px solid var(--line)');
    expect(body).toContain('padding: 0 var(--sp-3)');
  });

  it('draws the 32 px sprite into the 28 px bar with margin -2px 0', () => {
    expect(rule('.status-heartbeat .agent-testo-32')).toBe('margin: -2px 0;');
  });

  it('sizes the usage meter 64 by 5 on the line track with a text fill, danger at the limit', () => {
    const track = rule('.status-meter');
    expect(track).toContain('width: 64px');
    expect(track).toContain('height: 5px');
    expect(track).toContain('background: var(--line)');
    expect(rule('.status-meter-fill')).toContain('background: var(--text)');
    expect(rule('.status-plan[data-state="limit"] .status-meter-fill')).toBe('background: var(--danger);');
    expect(rule('.status-plan[data-state="limit"] .status-text')).toBe('color: var(--danger);');
  });

  it('pushes the keys segment right and hides it below 1100px and on coarse pointers', () => {
    expect(rule('.status-keys')).toContain('margin-left: auto;');
    expect(statusStyles).toMatch(/@media \(max-width: 1099px\) \{ \.status-keys \{ display: none; \} \}/);
    expect(statusStyles).toMatch(/@media \(pointer: coarse\) \{\s*\.status-keys \{ display: none; \}/);
  });

  it('keeps hit areas at 44px on coarse pointers without growing the bar', () => {
    expect(statusStyles).toMatch(/@media \(pointer: coarse\)[\s\S]*\.status-segment::before \{ content: ""; position: absolute; top: -8px; right: 0; bottom: -8px; left: 0; \}/);
  });

  it('folds away at 640px and below, where the top bar takes over', () => {
    expect(statusStyles).toMatch(/@media \(max-width: 640px\) \{ \.status-bar \{ display: none; \} \}/);
  });

  it('lets the hidden attribute win over the segment and popover display', () => {
    expect(rule('.status-segment[hidden]')).toBe('display: none;');
    expect(rule('.status-popover[hidden]')).toBe('display: none;');
  });

  it('floats the popover above the bar on the menu tokens', () => {
    const body = rule('.status-popover');
    expect(body).toContain('bottom: calc(100% + var(--sp-2))');
    expect(body).toContain('background: var(--menu-bg)');
    expect(body).toContain('border-radius: var(--r-md)');
    expect(body).toContain('box-shadow: var(--shadow)');
    expect(body).toContain('z-index: var(--z-menu)');
  });
});

describe('moment card layout (spec 2.14)', () => {
  it('is an ink card with an r-md radius and a 160px pose column, 96px and stacked at 640px and below', () => {
    const body = rule('.moment-card');
    expect(body).toContain('background: var(--ink)');
    expect(body).toContain('border: 1px solid var(--ink-line)');
    expect(body).toContain('border-radius: var(--r-md)');
    expect(body).toContain('grid-template-columns: 160px minmax(0, 1fr)');
    expect(rule('.moment-pose')).toContain('width: 160px');
    expect(statusStyles).toMatch(/@media \(max-width: 640px\) \{\s*\.moment-card \{ grid-template-columns: minmax\(0, 1fr\);[^}]*\}\s*\.moment-pose \{ width: 96px; \}/);
  });

  it('sets the eyebrow, headline and body on the ink tokens', () => {
    expect(rule('.moment-eyebrow')).toContain('color: var(--ink-muted)');
    expect(rule('.agent-moment .moment-eyebrow')).toContain('color: var(--ink-signal)');
    expect(rule('.moment-headline')).toContain('color: var(--ink-paper)');
    expect(rule('.moment-headline')).toContain('font-size: 26px');
    expect(rule('.moment-headline')).toContain('font-weight: 700');
    expect(rule('.moment-body')).toContain('color: var(--ink-text)');
    expect(rule('.moment-body')).toContain('font-size: 15px');
  });

  it('pins the dismiss to the top right on the ink muted token', () => {
    const body = rule('.moment-dismiss');
    expect(body).toContain('position: absolute');
    expect(body).toContain('top: var(--sp-2)');
    expect(body).toContain('right: var(--sp-2)');
    expect(body).toContain('color: var(--ink-muted)');
    expect(body).toContain('width: var(--h-control-sm)');
  });
});
