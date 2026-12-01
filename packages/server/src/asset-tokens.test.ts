import { describe, expect, it } from 'vitest';
import { ASSET_TOKEN_TTL_MS, signAssetToken, verifyAssetToken } from './asset-tokens';

describe('asset tokens', () => {
  const secret = 'test-secret-0123456789abcdefghijklmnop';

  it('signs and verifies a token bound to the ref', async () => {
    const now = Date.UTC(2026, 8, 1, 12, 0, 0);
    const token = await signAssetToken(secret, 'shots/app/a.png', now + ASSET_TOKEN_TTL_MS);
    expect(token).toMatch(/^\d+\.[0-9a-f]{64}$/);
    expect(await verifyAssetToken(secret, 'shots/app/a.png', token, now)).toBe(true);
    expect(await verifyAssetToken(secret, 'shots/app/other.png', token, now)).toBe(false);
    expect(await verifyAssetToken('another-secret', 'shots/app/a.png', token, now)).toBe(false);
  });

  it('rejects expired, malformed, and empty tokens', async () => {
    const now = Date.UTC(2026, 8, 1, 12, 0, 0);
    const expired = await signAssetToken(secret, 'shots/app/a.png', now - 1);
    expect(await verifyAssetToken(secret, 'shots/app/a.png', expired, now)).toBe(false);
    expect(await verifyAssetToken(secret, 'shots/app/a.png', 'not-a-token', now)).toBe(false);
    expect(await verifyAssetToken(secret, 'shots/app/a.png', 'abc.', now)).toBe(false);
    expect(await verifyAssetToken(secret, 'shots/app/a.png', '', now)).toBe(false);
  });
});
