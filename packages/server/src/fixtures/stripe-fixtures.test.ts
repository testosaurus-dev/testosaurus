import { describe, expect, it } from 'vitest';
import { awaitingRealCapture, loadStripeFixture, stripeFixtureFiles, stripeFixtureSource } from './stripe-fixtures';
import type { StripeFixtureKey } from './stripe-fixtures';

const keys = Object.keys(stripeFixtureFiles) as StripeFixtureKey[];

describe('stripe fixtures', () => {
  it.each(keys)('%s points at a file that exists and parses', (key) => {
    expect(loadStripeFixture(key)).toBeTypeOf('object');
  });

  it('returns a fresh copy on every load', () => {
    const first = loadStripeFixture('topupCompletedRo');
    first.data.object.amount_subtotal = 1;
    expect(loadStripeFixture('topupCompletedRo').data.object.amount_subtotal).toBe(1000);
  });

  it('names the source from the file prefix', () => {
    expect(stripeFixtureSource('pricePro')).toBe('sandbox');
    expect(stripeFixtureSource('topupInvoicePaidRo')).toBe('sandbox');
    expect(stripeFixtureSource('subscriptionActive')).toBe('sandbox');
    expect(stripeFixtureSource('livePricePro')).toBe('live');
    expect(stripeFixtureSource('disputeCreated')).toBe('synthetic');
  });

  it.each(awaitingRealCapture)('keeps %s synthetic until a real capture replaces it', (key) => {
    expect(stripeFixtureSource(key)).toBe('synthetic');
  });

  it('keeps every event in test mode with the pinned API version and a placeholder buyer address', () => {
    for (const key of keys) {
      const fixture = loadStripeFixture(key);
      if (fixture.object === 'event') {
        expect(fixture.livemode).toBe(false);
        expect(fixture.api_version).toBe('2026-07-29.dahlia');
        if (stripeFixtureSource(key) === 'synthetic') expect(fixture.id).toMatch(/^evt_syn_/);
        else expect(fixture.id).toMatch(/^evt_[0-9A-Za-z]+$/);
      }
      const emails = JSON.stringify(fixture).match(/[\w.+-]+@[\w.-]+/g) ?? [];
      for (const email of emails) expect(email).toMatch(/^test\+location_[A-Z]{2}@example\.com$/);
    }
  });

  it('keeps synthetic ids out of the sandbox fixtures and secrets out of every fixture', () => {
    for (const key of keys) {
      const text = JSON.stringify(loadStripeFixture(key));
      if (stripeFixtureSource(key) === 'sandbox') expect(text).not.toMatch(/_syn_/);
      expect(text).not.toMatch(/(sk|rk|whsec)_(test|live)_/);
      for (const secret of text.match(/"client_secret":"[^"]*"/g) ?? []) expect(secret).toBe('"client_secret":"cs_test_placeholder_secret"');
    }
  });
});
