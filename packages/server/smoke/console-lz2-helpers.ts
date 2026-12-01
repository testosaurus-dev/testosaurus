import { expect } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { boxOf } from './console-helpers';

export async function expectInside(inner: Locator, outer: Locator): Promise<void> {
  const a = await boxOf(inner);
  const b = await boxOf(outer);
  expect(a.left).toBeGreaterThanOrEqual(b.left - 0.5);
  expect(a.right).toBeLessThanOrEqual(b.right + 0.5);
  expect(a.top).toBeGreaterThanOrEqual(b.top - 0.5);
  expect(a.bottom).toBeLessThanOrEqual(b.bottom + 0.5);
}

export async function overlaps(a: Locator, b: Locator): Promise<boolean> {
  const first = await boxOf(a);
  const second = await boxOf(b);
  return first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom;
}
