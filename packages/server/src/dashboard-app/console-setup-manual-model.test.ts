// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

type Model = typeof import('./console-setup-manual-model');
let model: Model;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  model = await import('./console-setup-manual-model');
});

describe('terminal times in setup', () => {
  it('lets a later time through and gives an earlier one no time instead of another line\'s', () => {
    const terminal = {};
    expect(model.orderedTime(terminal, '2026-10-21T15:12:30.000Z')).toBe('2026-10-21T15:12:30.000Z');
    expect(model.orderedTime(terminal, '2026-10-21T15:10:31.000Z')).toBeNull();
    expect(model.orderedTime(terminal, '2026-10-21T15:12:30.000Z')).toBe('2026-10-21T15:12:30.000Z');
    expect(model.orderedTime(terminal, '2026-10-21T15:13:00.000Z')).toBe('2026-10-21T15:13:00.000Z');
  });

  it('keeps each terminal on its own clock and passes through what it cannot read', () => {
    expect(model.orderedTime({}, '2026-10-21T15:12:30.000Z')).toBe('2026-10-21T15:12:30.000Z');
    expect(model.orderedTime({}, '2026-10-21T10:00:00.000Z')).toBe('2026-10-21T10:00:00.000Z');
    expect(model.orderedTime(null, 'soon')).toBe('soon');
    expect(model.orderedTime({}, 'soon')).toBe('soon');
  });
});
