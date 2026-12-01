// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PromotionalCredit } from './offers';

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL): string[];
}

interface NodeUrl {
  URL: typeof URL;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const { URL: NodeURL } = await vi.importActual<NodeUrl>('node:url');

const directory = new NodeURL('./', import.meta.url);
const sources = fs.readdirSync(directory)
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && name !== 'dom.ts' && name !== 'console-issue-model.ts')
  .map((name) => ({ name, text: fs.readFileSync(new NodeURL(`./${name}`, import.meta.url), 'utf8') }));

describe('dashboard date formatting', () => {
  it('keeps every date format in dom.ts, and the console\'s in console-issue-model.ts', () => {
    expect(sources.length).toBeGreaterThan(20);
    const offenders: string[] = [];
    for (const { name, text } of sources) {
      if (/toLocaleDateString|toLocaleTimeString|Intl\.DateTimeFormat/.test(text)) offenders.push(`${name}: locale date call`);
      if (/new Date\([^)]*\)\s*\.toLocaleString/.test(text)) offenders.push(`${name}: Date toLocaleString`);
      if (/\b(January|February|September)\b/.test(text)) offenders.push(`${name}: month table`);
      if (/\.slice\(0, 10\)/.test(text)) offenders.push(`${name}: ISO day slice`);
    }
    expect(offenders).toEqual([]);
  });
});

describe('dates on the offers screens', () => {
  let offers: typeof import('./views-offers');
  let dom: typeof import('./dom');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    offers = await import('./views-offers');
    dom = await import('./dom');
  });

  it('writes award and expiry dates the way the inbox writes a day', () => {
    const credit: PromotionalCredit = {
      availableMicros: 1_000_000, reservedMicros: 0, grantedMicros: 1_000_000, spentMicros: 0, nextExpiresAt: '2031-03-04T12:00:00.000Z',
      grants: [{ id: 'g1', amountMicros: 1_000_000, balanceMicros: 1_000_000, reservedMicros: 0, spentMicros: 0, reason: 'Referral', createdAt: '2030-01-02T12:00:00.000Z', expiresAt: '2031-03-04T12:00:00.000Z', revokedAt: null }]
    } as unknown as PromotionalCredit;
    const card = offers.buildPromotionalCredit(credit);
    const text = card.textContent ?? '';
    expect(text).toContain(`Next expiry: ${dom.formatDate('2031-03-04T12:00:00.000Z')}.`);
    expect(text).toContain(`Awarded ${dom.formatDate('2030-01-02T12:00:00.000Z')} · expires ${dom.formatDate('2031-03-04T12:00:00.000Z')}`);
  });
});
