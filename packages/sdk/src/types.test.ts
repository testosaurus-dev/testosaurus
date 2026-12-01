import { describe, expect, expectTypeOf, it } from 'vitest';
import type * as PublicTypes from '../index';
import { init as runtimeInit, open as runtimeOpen, type InitOptions as RuntimeInitOptions } from './init';

describe('public declaration matches implementation', () => {
  it('exposes the documented exports from the built esm', async () => {
    const esm: { init: unknown; open: unknown } = await import('../dist/testosaurus.esm.js' as string);
    expect(typeof esm.init).toBe('function');
    expect(typeof esm.open).toBe('function');
    expect(Object.keys(esm).sort()).toEqual(['init', 'open']);
  });

  it('keeps the declaration assignable to the runtime', () => {
    const declaredInit: typeof PublicTypes.init = runtimeInit;
    const declaredOpen: typeof PublicTypes.open = runtimeOpen;
    expect(typeof declaredInit).toBe('function');
    expect(typeof declaredOpen).toBe('function');
  });

  it('declares the same init options the runtime accepts, endpoint optional', () => {
    expectTypeOf<PublicTypes.InitOptions>().toEqualTypeOf<RuntimeInitOptions>();
    const withDefaultEndpoint: PublicTypes.InitOptions = { apiKey: 'pk' };
    expect(withDefaultEndpoint.endpoint).toBeUndefined();
  });
});
