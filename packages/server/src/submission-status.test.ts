import { describe, expect, it } from 'vitest';
import { applyStatusTransition, InvalidRaisedRefError, InvalidStatusError } from './submission-status';

describe('applyStatusTransition', () => {
  it('resolves and preserves the current raised ref', () => {
    expect(applyStatusTransition('https://github.com/a/b/issues/1', 'resolved')).toEqual({
      status: 'resolved',
      raisedRef: 'https://github.com/a/b/issues/1'
    });
  });

  it('dismisses and preserves the current raised ref', () => {
    expect(applyStatusTransition('https://github.com/a/b/issues/1', 'dismissed')).toEqual({
      status: 'dismissed',
      raisedRef: 'https://github.com/a/b/issues/1'
    });
  });

  it('reopens to new and clears the raised ref', () => {
    expect(applyStatusTransition('https://github.com/a/b/issues/1', 'new')).toEqual({
      status: 'new',
      raisedRef: null
    });
  });

  it('raises with a valid http ref and stores its normalized href', () => {
    expect(applyStatusTransition(null, 'raised', 'https://github.com/a/b/issues/12')).toEqual({
      status: 'raised',
      raisedRef: 'https://github.com/a/b/issues/12'
    });
  });

  it('raises with a valid https ref', () => {
    expect(applyStatusTransition(null, 'raised', 'https://example.com/x').raisedRef).toBe('https://example.com/x');
  });

  it('rejects raised without a ref', () => {
    expect(() => applyStatusTransition(null, 'raised')).toThrow(InvalidRaisedRefError);
  });

  it('rejects raised with a non-http ref', () => {
    expect(() => applyStatusTransition(null, 'raised', 'ftp://example.com/x')).toThrow(InvalidRaisedRefError);
    expect(() => applyStatusTransition(null, 'raised', 'not-a-url')).toThrow(InvalidRaisedRefError);
  });

  it('rejects an invalid status', () => {
    expect(() => applyStatusTransition(null, 'bogus')).toThrow(InvalidStatusError);
  });
});
