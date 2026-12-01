import { describe, expect, it } from 'vitest';
import { errorText } from './log';

describe('errorText', () => {
  it('redacts emails, keys, bearer tokens, URL paths and control characters', () => {
    const text = errorText(new Error('Lookup for buyer@example.com failed\nkey sk_test_abc123 Bearer tok.en at https://api.example.com/v1/x?y=1'));
    expect(text).toBe('Error: Lookup for [email] failed key [redacted] Bearer [redacted] at https://api.example.com');
  });

  it('handles a 200 KB error quickly and caps it at 500 characters', () => {
    const messages = ['a'.repeat(200_000), `upstream body ${'a'.repeat(200_000)}`, `a@${'b'.repeat(200_000)}`, `${'a'.repeat(3990)} ${'b'.repeat(200_000)}`];
    for (const message of messages) {
      const started = performance.now();
      const text = errorText(new Error(message));
      expect(performance.now() - started).toBeLessThan(100);
      expect(text.length).toBeLessThanOrEqual(500);
      expect(text.startsWith('Error')).toBe(true);
    }
  });

  it('never leaks part of an email cut off by the input bound', () => {
    for (let pad = 3600; pad < 3626; pad += 1) {
      const text = errorText(new Error(`fetch https://api.example.com/${'q'.repeat(pad)} ${Array(40).fill('customer.name@example.com').join(' ')}`));
      const [, , url, ...rest] = text.split(' ');
      expect(url).toBe('https://api.example.com');
      expect(rest.filter((token) => token !== '[email]')).toEqual([]);
    }
  });

  it('keeps errors within the input bound whole', () => {
    expect(errorText(new Error('x'.repeat(2000)))).toBe(`Error: ${'x'.repeat(493)}`);
    expect(errorText('plain failure')).toBe('plain failure');
  });
});
