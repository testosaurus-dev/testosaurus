import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hmacHex } from './asset-tokens';
import {
  CONNECT_CLIENTS,
  CONNECT_FRAMEWORKS,
  cleanText,
  connectAgentName,
  formatUserCode,
  generateDeviceCode,
  generateUserCode,
  hashUserCode,
  normalizeUserCode
} from './connect-codes';

const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';

afterEach(() => {
  vi.restoreAllMocks();
});

function feed(bytes: number[]): void {
  vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementationOnce(((array: Uint8Array) => {
    array.set(bytes.slice(0, array.length));
    return array;
  }) as never);
}

describe('user codes', () => {
  it('uses the twenty consonants of the RFC 8628 example and nothing else', () => {
    const seen = new Set<string>();
    for (let index = 0; index < 2_000; index++) for (const letter of generateUserCode()) seen.add(letter);
    expect([...seen].sort().join('')).toBe(ALPHABET);
    expect(seen.size).toBe(20);
    expect([...seen].join('')).not.toMatch(/[AEIOUY0-9]/);
  });

  it('generates eight characters from the alphabet', () => {
    for (let index = 0; index < 200; index++) expect(generateUserCode()).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{8}$/);
  });

  it('has no modulo bias: every letter lands within 25 percent of the mean over 10,000 codes', () => {
    const counts = new Map<string, number>();
    for (let index = 0; index < 10_000; index++) {
      for (const letter of generateUserCode()) counts.set(letter, (counts.get(letter) ?? 0) + 1);
    }
    const mean = 80_000 / 20;
    expect([...counts.keys()].sort().join('')).toBe(ALPHABET);
    for (const [letter, count] of counts) {
      expect(count, letter).toBeGreaterThan(mean * 0.75);
      expect(count, letter).toBeLessThan(mean * 1.25);
    }
  });

  it('discards random bytes of 240 or more instead of folding them onto the first letters', () => {
    feed([255, 240, 241, 0, 1, 2, 3, 4, 5, 6, 7, 239, 19, 20, 21, 22]);
    expect(generateUserCode()).toBe('BCDFGHJK');
  });

  it('asks for more random bytes when too many are discarded', () => {
    feed([250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 250, 3]);
    const code = generateUserCode();
    expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{8}$/);
    expect(code[0]).toBe('F');
  });

  it('formats a code as XXXX-XXXX', () => {
    expect(formatUserCode('BCDFGHJK')).toBe('BCDF-GHJK');
  });

  it('normalises typed codes: case, spaces, hyphens and en dashes', () => {
    expect(normalizeUserCode('BCDF-GHJK')).toBe('BCDFGHJK');
    expect(normalizeUserCode('bcdf ghjk')).toBe('BCDFGHJK');
    expect(normalizeUserCode('BCDF–GHJK')).toBe('BCDFGHJK');
    expect(normalizeUserCode('  bcdf - ghjk  ')).toBe('BCDFGHJK');
    expect(normalizeUserCode(formatUserCode('BCDFGHJK'))).toBe('BCDFGHJK');
  });

  it('rejects vowels, digits, symbols and wrong lengths', () => {
    for (const bad of ['', 'BCDFGHJ', 'BCDFGHJKL', 'ABCD-EFGH', 'BCDF-GH1K', 'BCDF-GHJ!', 'BCDF_GHJK', 'ＢＣＤＦＧＨＪＫ', 'bcdf\u0000ghjk']) {
      expect(normalizeUserCode(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('stores the HMAC of the code under the connect-user-code prefix, keyed by the secret', async () => {
    const hash = await hashUserCode(SECRET, 'BCDFGHJK');
    expect(hash).toBe(await hmacHex(SECRET, 'connect-user-code:BCDFGHJK'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('BCDFGHJK');
    expect(await hashUserCode('another-secret-0123456789abcdefghijklmn', 'BCDFGHJK')).not.toBe(hash);
    expect(await hashUserCode(SECRET, 'BCDFGHJL')).not.toBe(hash);
  });
});

describe('device codes', () => {
  it('are dc_ plus 48 hex characters and differ on every call', () => {
    const first = generateDeviceCode();
    expect(first).toMatch(/^dc_[0-9a-f]{48}$/);
    expect(generateDeviceCode()).not.toBe(first);
  });
});

describe('cleanText', () => {
  it('removes control characters and bidirectional overrides', () => {
    expect(cleanText('dev\u0000-lap\u0007top', 40)).toBe('dev-laptop');
    expect(cleanText('a\u202Eb\u2066c\u2069d\u202Ae\u202Cf', 40)).toBe('abcdef');
    expect(cleanText('x\u007Fy\u0085z\u009Fw', 40)).toBe('xyzw');
  });

  it('removes invisible characters that could hide instructions', () => {
    const hidden = String.fromCodePoint(0xe0049, 0xe0067, 0xe006e);
    expect(cleanText(`my-app${hidden}`, 60)).toBe('my-app');
    expect(cleanText('my\u200B-\u200Eapp\u200F\uFEFF', 60)).toBe('my-app');
  });

  it.each(
    [0x0000, 0x001f, 0x007f, 0x0085, 0x009f, 0x200b, 0x200e, 0x200f, 0x202a, 0x202c, 0x202e, 0x2060, 0x2062, 0x2064, 0x2066, 0x2069, 0xfeff, 0xe0000, 0xe0049, 0xe007f].map(
      (codePoint) => [`U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`, codePoint] as const
    )
  )('removes %s wherever it sits in the text', (_name, codePoint) => {
    const hidden = String.fromCodePoint(codePoint);
    expect(cleanText(`my${hidden}-app`, 60)).toBe('my-app');
    expect(cleanText(`${hidden}my-app${hidden}`, 60)).toBe('my-app');
  });

  it('keeps the characters next to the removed ranges', () => {
    for (const codePoint of [0x00a1, 0x200c, 0x200d, 0x2010]) {
      const kept = String.fromCodePoint(codePoint);
      expect(cleanText(`a${kept}b`, 60), codePoint.toString(16)).toBe(`a${kept}b`);
    }
  });

  it('writes the characters it strips as escapes, so no editor or formatter can silently drop them', () => {
    const source = readFileSync(fileURLToPath(new URL('./connect-codes.ts', import.meta.url)), 'utf8');
    expect(source.match(/(?![\n\t])[\p{Cc}\p{Cf}]/gu) ?? []).toEqual([]);
    expect(source).toContain('\\u200B');
    expect(source).toContain('\\uFEFF');
  });

  it('trims and collapses whitespace', () => {
    expect(cleanText('  my   app   name  ', 60)).toBe('my app name');
  });

  it('caps the length after cleaning, by characters rather than UTF-16 units', () => {
    expect(cleanText('a'.repeat(100), 40)).toBe('a'.repeat(40));
    const emoji = '🦖'.repeat(50);
    expect(cleanText(emoji, 40)).toBe('🦖'.repeat(40));
    expect(cleanText('ab ' + 'c'.repeat(10), 3)).toBe('ab');
  });

  it('returns null for empty results and for values that are not strings', () => {
    expect(cleanText('', 40)).toBeNull();
    expect(cleanText('   \u0000\u202E ', 40)).toBeNull();
    expect(cleanText(42, 40)).toBeNull();
    expect(cleanText(null, 40)).toBeNull();
    expect(cleanText(undefined, 40)).toBeNull();
    expect(cleanText({}, 40)).toBeNull();
  });
});

describe('connect vocabulary', () => {
  it('lists the clients, the frameworks and the fixed names shown for each client', () => {
    expect([...CONNECT_CLIENTS]).toEqual(['claude-code', 'codex', 'cursor', 'other']);
    expect([...CONNECT_FRAMEWORKS]).toEqual(['next-app', 'next-pages', 'vite', 'html', 'other']);
    expect(connectAgentName('claude-code')).toBe('Claude Code');
    expect(connectAgentName('codex')).toBe('Codex');
    expect(connectAgentName('cursor')).toBe('Cursor');
    expect(connectAgentName('other')).toBe('Your coding agent');
  });
});
