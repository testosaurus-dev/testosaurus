import { describe, expect, it } from 'vitest';
import { InvalidDomainError, normalizeDomainEntry, originMatchesDomains, parseDomains } from './config';

describe('Allowed domains rules behind the dashboard hint', () => {
  it('lets localhost cover every port', () => {
    expect(originMatchesDomains('http://localhost:5173', ['localhost'])).toBe(true);
    expect(originMatchesDomains('http://localhost:3000', ['localhost'])).toBe(true);
  });

  it('treats 127.0.0.1 as a different host from localhost', () => {
    expect(originMatchesDomains('http://127.0.0.1:5173', ['localhost'])).toBe(false);
    expect(originMatchesDomains('http://127.0.0.1:5173', ['localhost', '127.0.0.1'])).toBe(true);
  });

  it('does not support wildcard host patterns', () => {
    expect(() => normalizeDomainEntry('*.example.com')).toThrow(InvalidDomainError);
    expect(parseDomains('*.example.com')).toEqual([]);
    expect(originMatchesDomains('https://app.example.com', ['*.example.com'])).toBe(false);
  });
});
