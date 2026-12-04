// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { mountBalanceStrip } from './balance-strip';

describe('balance strip', () => {
  it('renders nothing: plans have no prepaid balance, top-ups or extra usage to warn about', async () => {
    const container = document.createElement('div');
    container.hidden = true;
    await mountBalanceStrip(container);
    expect(container.childElementCount).toBe(0);
    expect(container.hidden).toBe(true);
  });
});
