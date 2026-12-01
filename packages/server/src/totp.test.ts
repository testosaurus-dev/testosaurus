import { describe, expect, it } from 'vitest';
import { decodeBase32, matchTotpStep, totpCode, totpStep, TOTP_STEP_MS } from './totp';

const RFC_SEED = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const NOW_MS = 1_765_000_000_000;

function text(bytes: Uint8Array | null): string | null {
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

function rfcKey(): Uint8Array {
  const key = decodeBase32(RFC_SEED);
  if (key === null) throw new Error('seed did not decode');
  return key;
}

describe('decodeBase32', () => {
  it('decodes RFC 4648 vectors', () => {
    expect(text(decodeBase32('MZXW6YQ='))).toBe('foob');
    expect(text(decodeBase32('MZXW6YTBOI======'))).toBe('foobar');
    expect(text(decodeBase32(RFC_SEED))).toBe('12345678901234567890');
  });

  it('accepts lower case and spaces', () => {
    expect(text(decodeBase32('mzxw 6ytb oi'))).toBe('foobar');
  });

  it.each(['1', '8', '!', '', '  ', '===='])('refuses %j', (value) => {
    expect(decodeBase32(value)).toBeNull();
  });
});

describe('totpCode', () => {
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_111_111_111, '050471'],
    [1_234_567_890, '005924'],
    [2_000_000_000, '279037'],
    [20_000_000_000, '353130']
  ])('matches the RFC 6238 SHA-1 vector at T=%i', async (seconds, code) => {
    expect(await totpCode(rfcKey(), totpStep(seconds * 1000))).toBe(code);
  });
});

describe('matchTotpStep', () => {
  const step = totpStep(NOW_MS);

  it.each([-1, 0, 1])('accepts the code %i steps away', async (offset) => {
    const code = await totpCode(rfcKey(), step + offset);
    expect(await matchTotpStep(rfcKey(), code, NOW_MS)).toBe(step + offset);
  });

  it.each([-2, 2])('refuses the code %i steps away', async (offset) => {
    const code = await totpCode(rfcKey(), step + offset);
    expect(await matchTotpStep(rfcKey(), code, NOW_MS)).toBeNull();
  });

  it.each(['12345', '1234567', 'abcdef', ''])('refuses the malformed code %j', async (code) => {
    expect(await matchTotpStep(rfcKey(), code, NOW_MS)).toBeNull();
  });

  it('uses 30 second steps', () => {
    expect(TOTP_STEP_MS).toBe(30_000);
    expect(totpStep(59_999)).toBe(1);
    expect(totpStep(60_000)).toBe(2);
  });
});
