import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function article(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../docs-src/article/${name}.html`, import.meta.url)), 'utf8');
}

describe('capture masking docs', () => {
  it.each(['replay', 'privacy'])('%s documents the masking and blocking markers', (name) => {
    const html = article(name);
    for (const marker of ['data-testosaurus-mask', 'data-testosaurus-block', 'rr-mask', 'rr-block', 'contenteditable']) expect(html).toContain(marker);
  });

  it('privacy describes redaction and what is always sent instead of hedging', () => {
    const html = article('privacy');
    expect(html).not.toContain('should not be interpreted as a promise');
    expect(html).toContain('<h2>Redaction</h2>');
    expect(html).toContain('[U+202E]');
    expect(html).toContain('even when the tester declines both captures');
  });

  it('replay says what masking leaves recorded and how the page address is redacted', () => {
    const html = article('replay');
    expect(html).toContain('type="hidden"');
    expect(html).toContain('Attribute values');
    expect(html).toContain('page address');
  });

  it('privacy describes pair redaction, shadow DOM masking and the kept joiners', () => {
    const html = article('privacy');
    expect(html).toContain('name=value');
    expect(html).toContain('shadow');
    expect(html).toContain('variation selectors');
    expect(html).toContain('right-to-left');
  });

  it('replay no longer promises a flat 6000-event buffer', () => {
    const html = article('replay');
    expect(html).not.toContain('keeps up to 6000 recent events');
    expect(html).toContain('10 MB');
  });
});
