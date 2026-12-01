import { describe, expect, it } from 'vitest';
import { clean, fenced, neutralize } from './markdown-safety';

describe('clean', () => {
  it('strips ANSI colour sequences', () => {
    expect(clean('\u001b[31mFAIL\u001b[0m src/a.test.ts')).toBe('FAIL src/a.test.ts');
  });

  it('strips OSC sequences terminated by BEL or ST', () => {
    expect(clean('a\u001b]0;window title\u0007b')).toBe('ab');
    expect(clean('a\u001b]8;;https://example.com\u001b\\link\u001b]8;;\u001b\\b')).toBe('alinkb');
  });

  it('normalises line endings and drops other control characters', () => {
    expect(clean('one\r\ntwo\rthree\u0000\u0008\u007f')).toBe('one\ntwo\nthree');
  });

  it('keeps tabs and newlines', () => {
    expect(clean('a\tb\nc')).toBe('a\tb\nc');
  });
});

describe('fenced', () => {
  it('wraps text in a three-backtick text fence by default', () => {
    expect(fenced('hello')).toBe('```text\nhello\n```');
  });

  it('picks a fence longer than any backtick run in the text', () => {
    const text = 'before\n````\nafter';
    const result = fenced(text);
    expect(result.startsWith('`````text\n')).toBe(true);
    expect(result.endsWith('\n`````')).toBe(true);
  });

  it('cannot be closed early by a hostile backtick run', () => {
    const result = fenced('```\n@octocat\n```');
    const lines = result.split('\n');
    expect(lines[0]).toBe('````text');
    expect(lines.at(-1)).toBe('````');
  });

  it('cleans escape sequences before fencing', () => {
    expect(fenced('\u001b[32mok\u001b[0m')).toBe('```text\nok\n```');
  });
});

const ZWJ = '\u200d';

function visible(value: string): string {
  return value.replaceAll(ZWJ, '');
}

describe('neutralize', () => {
  it('defuses @mentions with a zero-width joiner', () => {
    const result = neutralize('Ping @octocat and @org/team please');
    expect(result).not.toContain('@octocat');
    expect(result).not.toContain('@org/team');
    expect(result).toContain(`@${ZWJ}octocat`);
    expect(result).toContain(`@${ZWJ}org/team`);
  });

  it('leaves a bare @ alone', () => {
    expect(neutralize('mail me @ noon')).toBe('mail me @ noon');
  });

  it('breaks closing keywords followed by an issue number', () => {
    for (const text of ['Fixes #12', 'fixed #12', 'Closes: #12', 'resolve   #12', 'CLOSED #12']) {
      expect(neutralize(text)).not.toMatch(/#\d/);
    }
  });

  it('breaks closing keywords wrapped in emphasis', () => {
    for (const text of ['_fixes #12_', '**Fixes** #12', '~~closes #12~~', '*resolves* #12', '__Fixed__: #12']) {
      const result = neutralize(text);
      expect(result).not.toMatch(/#\d/);
      expect(visible(result)).toBe(text);
    }
  });

  it('breaks closing keywords followed by owner/repo#N', () => {
    const result = neutralize('closes owner/repo#3 and resolves other-org/other.repo#45');
    expect(result).not.toMatch(/#\d/);
    expect(result).toContain(`owner/repo#${ZWJ}3`);
  });

  it('breaks closing keywords followed by an issue or pull request URL', () => {
    const result = neutralize('Fixes https://github.com/owner/repo/issues/9 and _closes https://github.com/owner/repo/pull/10_');
    expect(result).not.toMatch(/(?:issues|pull)\/\d/);
    expect(visible(result)).toBe('Fixes https://github.com/owner/repo/issues/9 and _closes https://github.com/owner/repo/pull/10_');
  });

  it('breaks GH-N references', () => {
    const result = neutralize('Fixes GH-12');
    expect(result).not.toMatch(/GH-\d/);
    expect(visible(result)).toBe('Fixes GH-12');
  });

  it('breaks plain issue references so they cannot cross-link', () => {
    const result = neutralize('See #12 for context');
    expect(result).not.toMatch(/#\d/);
    expect(visible(result)).toBe('See #12 for context');
  });

  it('breaks HTML character references that would decode to an @ or a #', () => {
    for (const text of ['&#64;octocat', '&#x40;octocat', '&commat;octocat', 'Fixes&#32;&#35;12', 'Fixes&#32;#12']) {
      const result = neutralize(text);
      expect(result).not.toMatch(/&#?[A-Za-z0-9]+;/);
      expect(result).not.toMatch(/@octocat|#\d/);
      expect(visible(result)).toBe(text);
    }
  });

  it('leaves ampersands that start no character reference alone', () => {
    expect(neutralize('R&D, AT&T and a && b')).toBe('R&D, AT&T and a && b');
  });

  it('breaks markdown links and images, including reference-style ones', () => {
    const text = '[click](javascript:alert(1)) ![t](https://evil.example/x.png?d=secret) ![r][ref]\n\n[ref]: https://evil.example/y.png';
    const result = neutralize(text);
    expect(result).not.toMatch(/\]\(/);
    expect(result).not.toMatch(/\]\[/);
    expect(result).not.toMatch(/\]:/);
    expect(visible(result)).toBe(text);
  });

  it('breaks HTML tags and comments without deleting their text', () => {
    const text = 'before <img src=x onerror=alert(1)> after <!-- hidden --> <b>bold</b> <script>x</script>end';
    const result = neutralize(text);
    expect(result).not.toMatch(/<[A-Za-z/!?]/);
    expect(result).toContain('hidden');
    expect(visible(result)).toBe(text);
  });

  it('keeps generics and component names readable in code spans and prose', () => {
    const text = 'Changed `fetchCart` to return `Promise<Cart | null>` and render <CheckoutButton disabled> while loading; a < b stays.';
    const result = neutralize(text);
    expect(result).not.toMatch(/<[A-Za-z/!?]/);
    expect(visible(result)).toBe(text);
    expect(neutralize('Promise<void>')).toBe(`Promise<${ZWJ}void>`);
  });

  it('breaks an unterminated tag and an unterminated comment', () => {
    expect(neutralize('click <img src=x')).not.toContain('<img');
    expect(neutralize('visible <!-- @octocat never closes')).toBe(`visible <${ZWJ}!-- @${ZWJ}octocat never closes`);
  });

  it('keeps comparisons that are not tags', () => {
    expect(neutralize('a < b and c > d')).toBe('a < b and c > d');
  });
});
