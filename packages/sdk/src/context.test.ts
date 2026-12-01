import { beforeEach, describe, expect, it } from 'vitest';
import { captureContext } from './context';

describe('captureContext', () => {
  beforeEach(() => {
    (window as any).happyDOM?.setURL('https://app.example.com/checkout?tab=1');
    document.title = 'Checkout';
    window.innerWidth = 1440;
    window.innerHeight = 900;
  });

  it('captures url, title, ua, viewport and language', () => {
    const ctx = captureContext([]);
    expect(ctx.url).toBe('https://app.example.com/checkout?tab=1');
    expect(ctx.title).toBe('Checkout');
    expect(ctx.userAgent.length).toBeGreaterThan(0);
    expect(ctx.viewport).toEqual({ width: 1440, height: 900 });
    expect(ctx.language.length).toBeGreaterThan(0);
    expect(ctx.console).toEqual([]);
  });

  it('redacts URL secrets and drops a token fragment', () => {
    (window as any).happyDOM?.setURL('https://app.example.com/auth/callback?code=abc&state=xyz&page=2#access_token=t');
    expect(captureContext([]).url).toBe('https://app.example.com/auth/callback?code=redacted&state=redacted&page=2');
  });

  it('redacts and clamps the title and console text and keeps the last 20 entries', () => {
    document.title = `Inbox - jane@example.com ${'t'.repeat(700)}`;
    const entries = Array.from({ length: 25 }, (_, index) => ({
      level: 'error' as const,
      text: index === 24 ? `Bearer abcdef1234567890 ${'x'.repeat(2600)}` : `entry ${index}`,
      time: '2026-10-10T00:00:00.000Z'
    }));
    const ctx = captureContext(entries);
    expect(ctx.title.startsWith('Inbox - [redacted] ')).toBe(true);
    expect(ctx.title).toHaveLength(500);
    expect(ctx.console).toHaveLength(20);
    expect(ctx.console[0].text).toBe('entry 5');
    expect(ctx.console[19].text.startsWith('Bearer [redacted] ')).toBe(true);
    expect(ctx.console[19].text).toHaveLength(2000);
  });

  it("leaves out the widget's own console messages", () => {
    const entries = [
      { level: 'warn' as const, text: '[testosaurus] Screenshot upload failed; the report is sent without it. Error: 413', time: '2026-10-10T00:00:00.000Z' },
      { level: 'error' as const, text: 'TypeError: x is undefined', time: '2026-10-10T00:00:01.000Z' }
    ];
    expect(captureContext(entries).console.map((entry) => entry.text)).toEqual(['TypeError: x is undefined']);
  });
});
