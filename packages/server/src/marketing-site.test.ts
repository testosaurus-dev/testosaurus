import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const marketingRoot = join(serverRoot, '..', 'marketing');
const marketingSrc = join(marketingRoot, 'src');
const docsRoot = join(serverRoot, 'docs-src');

const readMarketing = (path: string): string => readFileSync(join(marketingSrc, path), 'utf8');

async function filesUnder(root: string, extensions: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) found.push(...(await filesUnder(path, extensions)));
    else if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) found.push(path);
  }
  return found;
}

const index = readMarketing('pages/index.astro');
const base = readMarketing('layouts/Base.astro');
const skeleton = readFileSync(join(docsRoot, 'skeleton.html'), 'utf8');
const ogCard = readFileSync(join(marketingRoot, 'og-card.html'), 'utf8');
const marketingSources = (await filesUnder(marketingSrc, ['.astro', '.ts', '.js'])).map((path): [string, string] => [path.slice(path.indexOf('packages')), readFileSync(path, 'utf8')]);

const COMPANY_LINE = '© 2026 Goose Data S.R.L. · Romania (EU)';

describe('link preview card', () => {
  it('is a 1200 by 630 png', async () => {
    const png = await readFile(join(marketingRoot, 'public', 'assets', 'og.png'));
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(String.fromCharCode(png[1], png[2], png[3])).toBe('PNG');
    expect(view.getUint32(16)).toBe(1200);
    expect(view.getUint32(20)).toBe(630);
  });

  it('is drawn in the current brand with the hero headline and subline', () => {
    const cardText = ogCard.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(cardText).toContain('Testers report. Your agent fixes.');
    expect(cardText).toContain('For web apps in alpha and beta · Free for one app, no card');
    expect(ogCard).toContain('Testo');
    expect(ogCard).not.toMatch(/#0a0a0a/i);
    expect(ogCard).not.toContain('npm install');
    expect(ogCard).not.toContain('actually send');
    expect(ogCard).not.toContain('five minutes');
  });

  it('is announced with alt text by the site and the docs pages', () => {
    const alt = 'Testosaurus: testers report, your coding agent fixes';
    for (const source of [base, skeleton]) {
      expect(source).toContain(`<meta property="og:image:alt" content="${alt}" />`);
      expect(source).toContain(`<meta name="twitter:image:alt" content="${alt}" />`);
    }
  });

  it('is the same image on the site and the docs pages', () => {
    expect(base).toContain("const ogImage = site + '/assets/og.png';");
    expect(skeleton).toContain('<meta property="og:image" content="https://testosaurus.dev/assets/og.png" />');
    expect(skeleton).toContain('<meta name="twitter:image" content="https://testosaurus.dev/assets/og.png" />');
  });
});

describe('free calls to action', () => {
  it('say Start free and never Start your beta free', () => {
    for (const [path, source] of [...marketingSources, ['skeleton.html', skeleton]]) {
      expect(source, path).not.toContain('Start your beta free');
      expect(source, path).not.toContain('beta inbox');
    }
    expect(index.match(/>Start free</g)?.length).toBe(2);
    expect(index).toContain("cta: 'Start free',");
    expect(skeleton).toContain('>Start free</a>');
  });
});

describe('line breaks that mobile hides', () => {
  it.each(marketingSources)('%s puts a space before every br', (_path, source) => {
    expect(source.match(/\S<br\s*\/?>/g) ?? []).toEqual([]);
  });
});

describe('company identity', () => {
  it('names the company in the marketing and docs footers', () => {
    const marketingFooter = /<footer class="mk-footer">[\s\S]*?<\/footer>/.exec(base)?.[0] ?? '';
    const docsFooter = /<footer class="docs-footer">[\s\S]*?<\/footer>/.exec(skeleton)?.[0] ?? '';
    expect(marketingFooter).toContain(`<span>${COMPANY_LINE}</span>`);
    expect(docsFooter).toContain(`<span>${COMPANY_LINE}</span>`);
    expect(docsFooter).toContain('href="/docs/terms"');
    expect(docsFooter).toContain('href="/docs/privacy-policy"');
    expect(docsFooter).toContain('href="mailto:support@testosaurus.dev"');
    expect(marketingFooter).toContain('href="/docs/terms"');
    expect(marketingFooter).toContain('href="/docs/privacy-policy"');
    expect(marketingFooter).toContain('href="mailto:support@testosaurus.dev"');
  });

  it('puts the legal name and address in the Organization JSON-LD', () => {
    const organization = /\{\s*'@type': 'Organization',[\s\S]*?\n    \},/.exec(index)?.[0] ?? '';
    expect(organization).toContain("legalName: 'Goose Data S.R.L.'");
    expect(organization).toContain("'@type': 'PostalAddress'");
    expect(organization).toContain("streetAddress: 'Strada Liviu Rebreanu nr. 10, Corp C, Camera 1'");
    expect(organization).toContain("addressLocality: 'Bistriţa'");
    expect(organization).toContain("addressRegion: 'Bistriţa-Năsăud'");
    expect(organization).toContain("addressCountry: 'RO'");
  });

  it('uses the address the legal pages print', () => {
    const terms = readFileSync(join(docsRoot, 'article', 'terms.html'), 'utf8');
    expect(terms).toContain('Strada Liviu Rebreanu nr. 10, Corp C, Camera 1, Bistriţa, jud. Bistriţa-Năsăud, Romania');
  });
});

describe('pricing buttons', () => {
  it('makes Free the filled button and Pro the secondary one', () => {
    const plansBlock = /const plans: Plan\[\] = \[([\s\S]*?)\n\];/.exec(index)?.[1] ?? '';
    expect(plansBlock).toContain("cta: 'Start free'");
    expect(index).toContain("plan.name === 'Free' ? 'mk-button-primary' : 'mk-button-outline'");
    expect(index).not.toContain("plan.featured ? 'mk-button-primary'");
  });
});
