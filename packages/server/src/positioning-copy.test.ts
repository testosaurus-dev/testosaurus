import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIDGET_THEME_FREE_FIELDS, WIDGET_THEME_PRO_FIELDS } from '@testosaurus/shared';
import { PLANS } from './plans';
import { RESOURCES_BY_ID } from './monetization';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const marketingRoot = join(serverRoot, '..', 'marketing', 'src');
const docsRoot = join(serverRoot, 'docs-src');

const readMarketing = (path: string): string => readFileSync(join(marketingRoot, path), 'utf8');
const readDocs = (path: string): string => readFileSync(join(docsRoot, path), 'utf8');
const article = (name: string): string => readDocs(`article/${name}.html`);

function copy(source: string): string {
  return source
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&rarr;/g, '→')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

async function filesUnder(root: string, extensions: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) found.push(...(await filesUnder(path, extensions)));
    else if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) found.push(path);
  }
  return found;
}

function stringsIn(block: string): string[] {
  return [...block.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1].replace(/\\'/g, "'"));
}

const index = readMarketing('pages/index.astro');
const base = readMarketing('layouts/Base.astro');
const agentStory = readMarketing('components/AgentStory.astro');
const productStory = readMarketing('components/ProductStory.astro');
const widgetStory = readMarketing('components/WidgetStory.astro');
const installSection = readMarketing('components/InstallSection.astro');
const marketingCss = readMarketing('styles/marketing.css');
const hero = /<section class="mk-hero"[\s\S]*?<\/section>/.exec(index)?.[0] ?? '';
const manifest = JSON.parse(readDocs('manifest.json')) as { groups: Array<{ name: string; pages: string[] }>; pages: Record<string, { title: string; excerpt: string }> };

const sourcePaths = [
  ...(await filesUnder(marketingRoot, ['.astro', '.ts', '.js'])),
  ...(await filesUnder(docsRoot, ['.html', '.json'])),
  join(serverRoot, 'scripts', 'build-docs-lib.mjs')
];
const sources = sourcePaths.map((path): [string, string] => [path.slice(path.indexOf('packages')), readFileSync(path, 'utf8')]);

const TITLE = 'Testosaurus — Testers report. Your agent fixes.';
const DESCRIPTION = 'Testers report bugs and frustrations; Testosaurus groups and ranks them so your coding agent (Claude Code, Codex, any MCP client) can fix them. Free for one app, no card.';
const SUBHEAD = 'Paste one snippet and invite your testers. Testosaurus groups their reports, even the frustrations that never throw an error, into ranked issues with page, console and consented screenshots. Your coding agent picks the top one over MCP, fixes it in your repo and runs your tests.';

describe('landing hero and metadata', () => {
  it('sets the title and one description for the meta, Open Graph and JSON-LD tags', () => {
    expect(index).toContain(`const title = '${TITLE}';`);
    expect(index).toContain(`const description = '${DESCRIPTION}';`);
    expect(index).toMatch(/applicationCategory: 'DeveloperApplication'[\s\S]*?\n\s+description,\n/);
    expect(index).toContain('<Base title={title} description={description} canonical="/">');
    expect(base).toContain('<meta property="og:description" content={description} />');
    expect(base).toContain('<meta name="twitter:description" content={description} />');
    expect(base).toContain('<meta property="og:title" content={title} />');
  });

  it('opens with the new eyebrow, headline, subhead and calls to action', () => {
    const text = copy(hero);
    expect(text).toContain('FOR WEB APPS IN ALPHA AND BETA');
    expect(copy(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(hero)?.[1] ?? '')).toBe('Testers report. Your agent fixes.');
    expect(copy(/<p class="mk-hero-description">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '')).toBe(SUBHEAD);
    expect(hero).toMatch(/<a class="mk-button mk-button-primary" href="\/dashboard\/\?auth=signup">Start free/);
    expect(hero).toMatch(/<a class="mk-button mk-button-secondary" href="#agents">See the agent loop/);
  });

  it('says what the free plan holds in the microcopy', () => {
    expect(copy(/<p class="mk-hero-free">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '')).toBe('Free for one app: 100 reports and AI triage a month, no card.');
  });

  it('keeps the microcopy at 14px or more at every width', () => {
    const rules = [...marketingCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((rule) => /\.mk-hero-free\b/.test(rule[1]));
    expect(rules.length).toBeGreaterThan(0);
    for (const [, selector, body] of rules) {
      const size = /font-size:\s*([0-9.]+)px/.exec(body)?.[1];
      if (size !== undefined) expect(Number(size), selector.trim()).toBeGreaterThanOrEqual(14);
    }
  });

  it('keeps the audience line in the eyebrow at 11px or more at every width', () => {
    const rules = [...marketingCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((rule) => /\.mk-hero-eyebrow\b/.test(rule[1]));
    expect(rules.length).toBeGreaterThan(0);
    for (const [, selector, body] of rules) {
      const size = /font-size:\s*([0-9.]+)px/.exec(body)?.[1];
      if (size !== undefined) expect(Number(size), selector.trim()).toBeGreaterThanOrEqual(11);
    }
  });

  it('numbers the example report RPT–024 like the later cards', () => {
    expect(hero).toContain('RPT–024');
    expect(hero).not.toContain('TS–024');
  });

  it('ends the hero on the report-to-fix baseline', () => {
    const baseline = copy(/<div class="mk-container mk-hero-baseline">[\s\S]*?<\/div><\/div>/.exec(hero)?.[0] ?? '');
    expect(baseline).toContain('FROM TESTER REPORT TO A FIX YOU CAN REVIEW.');
    expect(baseline).toContain('Report → Rank → Fix');
  });
});

describe('section order and navigation', () => {
  it('puts the agent loop directly after the hero, then the widget, the reports and the install', () => {
    const afterHero = index.slice(index.indexOf(hero) + hero.length);
    expect(afterHero.trimStart().startsWith('<AgentStory />')).toBe(true);
    const order = ['<AgentStory />', '<WidgetStory />', '<ProductStory />', '<InstallSection />'].map((tag) => index.indexOf(tag));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order[0]).toBeGreaterThan(-1);
  });

  it('numbers the section eyebrows in page order', () => {
    const eyebrow = (source: string): string => /class="mk-eyebrow">([^<]*)</.exec(source)?.[1] ?? '';
    expect(eyebrow(agentStory)).toBe('01 / THE AGENT LOOP');
    expect(eyebrow(widgetStory)).toBe('02 / IT STARTS IN YOUR APP');
    expect(eyebrow(productStory)).toBe('03 / GROUPED AND RANKED');
    expect(eyebrow(installSection)).toBe('04 / AT HOME IN YOUR STACK');
  });

  it('names the nav items after the sections they open', () => {
    const nav = /<div class="mk-nav-links"[\s\S]*?<div class="mk-nav-account">/.exec(base)?.[0] ?? '';
    const links = [...nav.matchAll(/<a href="([^"]+)">([^<]*)/g)].map((match) => [match[2].trim(), match[1]]);
    expect(links).toEqual([['Agent loop', '#agents'], ['Widget', '#widget'], ['Pricing', '#pricing'], ['Docs', '/docs/quickstart']]);
  });

  it('keeps every in-page anchor it links to', () => {
    const anchors = new Set([...[index, base, agentStory, widgetStory, productStory, installSection].join('\n').matchAll(/\sid="([^"{]+)"/g)].map((match) => match[1]));
    for (const [, anchor] of [index, base, agentStory, widgetStory, productStory, installSection].join('\n').matchAll(/href="#([a-z-]+)"/g)) {
      expect(anchors.has(anchor), `#${anchor}`).toBe(true);
    }
  });

  it('gives the footer the same tagline and section names', () => {
    const footer = copy(/<footer class="mk-footer">[\s\S]*?<\/footer>/.exec(base)?.[0] ?? '');
    expect(footer).toContain('Testers report. Your agent fixes.');
    expect(footer).not.toContain('AI workflow');
    expect(footer).not.toContain('AI from report to review');
  });
});

describe('agent loop section', () => {
  const text = copy(agentStory);

  it('leads with the bring-your-own-agent loop in three steps', () => {
    const steps = [...agentStory.matchAll(/<li><span>0([1-3])<\/span><div><h3>([^<]*)<\/h3><p>([\s\S]*?)<\/p><\/div><\/li>/g)].map((match) => [match[1], copy(match[2]), copy(match[3])]);
    expect(steps.map(([number]) => number)).toEqual(['1', '2', '3']);
    expect(steps[0][1]).toMatch(/testers report/i);
    expect(steps[1][1]).toMatch(/groups and ranks/i);
    expect(steps[1][2]).toMatch(/impact/);
    expect(steps[1][2]).toMatch(/severity/);
    expect(steps[1][2]).toMatch(/how many reports/);
    expect(steps[2][2]).toContain('fix_top_issue');
    expect(steps[2][2]).toContain('/mcp__testosaurus__fix_top_issue');
    expect(steps[2][2]).toMatch(/\/testosaurus:fix with the Claude Code plugin/);
    expect(steps[2][2]).toMatch(/shows you the evidence/);
    expect(steps[2][2]).toMatch(/branch/);
    expect(steps[2][2]).toMatch(/runs your tests/);
    expect(steps[2][2]).toMatch(/records the fix back/);
  });

  it('links the connect guide and not the reference page as the way in', () => {
    expect(agentStory).toMatch(/<a class="agent-docs" href="\/docs\/agents">Connect your coding agent/);
  });

  it('shows the managed runs as a smaller block after the loop, with their real prerequisites', () => {
    const block = /<div class="managed-run">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/section>/.exec(agentStory)?.[0] ?? '';
    expect(block).not.toBe('');
    expect(agentStory.indexOf('class="managed-run"')).toBeGreaterThan(agentStory.indexOf('class="agent-terminal"'));
    const managed = copy(block);
    expect(managed).toContain('Run it for me');
    expect(managed).toMatch(/\bBeta\b/);
    expect(managed).toContain('your own GitHub Actions');
    expect(managed).toContain('draft PR');
    expect(managed).toContain('configured tests');
    expect(managed).toContain('Node.js 22');
    expect(managed).toMatch(/GitHub repo and workflow authorization/);
    expect(managed).toMatch(/prepaid AI credit/);
    expect(managed).toMatch(/never merges/i);
  });

  it('says that managed runs can start automatically and open a draft PR without review', () => {
    const block = copy(/<div class="managed-run">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/section>/.exec(agentStory)?.[0] ?? '');
    expect(block).toContain('You start each run, or opt in to automatic runs for new reports, which open a draft PR without your review.');
  });

  it('keeps the Beta badge at 12px or more', () => {
    const body = /\.managed-beta\s*\{([^}]*)\}/.exec(agentStory)?.[1] ?? '';
    expect(Number(/font-size:\s*([0-9.]+)px/.exec(body)?.[1])).toBeGreaterThanOrEqual(12);
  });

  it('limits the nothing-is-pushed promise to your own agent', () => {
    for (const source of [agentStory, index]) expect(copy(source)).not.toMatch(/(?<!With your own agent, )[Nn]othing is pushed or merged without you/);
    const trust = copy(/<section class="mk-trust"[\s\S]*?<\/section>/.exec(index)?.[0] ?? '');
    expect(trust).toContain('With your own agent, nothing is pushed or merged without you');
    expect(trust).not.toContain('Your agent asks before it edits, and nothing is pushed');
  });

  it('labels every mock Example and claims no real run', () => {
    expect(text).toMatch(/Example: your agent’s session/);
    expect(text).toMatch(/Example output, not a live run/);
    expect(text).not.toMatch(/Illustrative/);
    expect(text).not.toMatch(/\b(merged|shipped) \d+/i);
  });

  it('shows the agent tools the loop uses', () => {
    const tools = [...agentStory.matchAll(/tool: '([a-z_]+)'/g)].map((match) => match[1]);
    expect(tools).toEqual(['list_issues', 'get_issue', 'record_fix']);
    expect(text).toContain('sort');
    expect(text).toContain('impact');
  });
});

describe('product story', () => {
  it('no longer sells automatic distillation as the headline', () => {
    expect(copy(productStory)).not.toMatch(/automatic (AI )?distillation/i);
    expect(productStory).not.toContain('coding proposal');
  });

  it('hands the issue to the coding agent first', () => {
    const handoff = copy(/<div class="handoff"[\s\S]*?<\/p>/.exec(productStory)?.[0] ?? '');
    expect(handoff).toMatch(/coding agent/);
    expect(productStory).toContain('href="#agents"');
  });
});

describe('pricing cards', () => {
  const plansBlock = /const plans: Plan\[\] = \[([\s\S]*?)\n\];/.exec(index)?.[1] ?? '';
  const [freeBlock, proBlock] = plansBlock.split(/\n  \{\n    name: 'Pro'/);
  const features = (block: string): string[] => stringsIn(/features: \[([\s\S]*?)\]/.exec(block)?.[1] ?? '');
  const euros = (micros: number): string => `€${micros / 1_000_000}`;
  const free = features(freeBlock);
  const pro = features(proBlock ?? '');

  it('lists the free allowances the code enforces', () => {
    expect(free).toEqual([
      `${PLANS.free.projectLimit} app`,
      `${RESOURCES_BY_ID.submissions.included.free} reports / month`,
      'Unlimited testers',
      'Coding-agent access over MCP (all prompts and tools)',
      `AI triage: ${euros(RESOURCES_BY_ID.ai.included.free)}/month included`,
      `${RESOURCES_BY_ID.retention.included.free}-day retention`
    ]);
  });

  it('lists the pro allowances the code enforces', () => {
    expect(pro).toEqual([
      'Everything in Free',
      `${PLANS.pro.projectLimit} apps · ${RESOURCES_BY_ID.seats.included.pro} seats`,
      `${RESOURCES_BY_ID.submissions.included.pro.toLocaleString('en-US')} reports / month`,
      `AI triage: ${euros(RESOURCES_BY_ID.ai.included.pro)}/month included, top-ups available`,
      `${RESOURCES_BY_ID.retention.included.pro}-day retention`,
      'Remove Testosaurus branding · your colors, wording & tags'
    ]);
  });

  it('gates only what the code gates', () => {
    expect(RESOURCES_BY_ID['branding.removal'].requiredPlans).not.toContain('free');
    expect(RESOURCES_BY_ID.ai.overagePlans).toContain('pro');
    expect(WIDGET_THEME_PRO_FIELDS).toEqual(['accentColor', 'title', 'placeholder', 'welcomeMessage', 'buttonLabel', 'tags']);
    expect(WIDGET_THEME_FREE_FIELDS).not.toContain('accentColor');
    expect(free.join(' ')).not.toMatch(/branding|webhook|github|linear|support/i);
    expect(pro.join(' ')).not.toMatch(/webhook|github|linear/i);
    expect(pro.join(' ')).not.toMatch(/priority/i);
  });

  it('prices the plans without stray spaces', () => {
    expect(index).toContain("price: '€0'");
    expect(index).toContain("price: '€29'");
    expect(index).toContain('{plan.price}<span>/month</span>');
    expect(index).not.toContain('/ month</span>');
  });

  it('says Pro includes VAT and describes the founder beta before the other pricing notes', () => {
    expect(index).toContain("description: 'More reports. Room for your team. VAT included.'");
    const notes = [...index.matchAll(/<p class="mk-pricing-note">([\s\S]*?)<\/p>/g)].map((match) => copy(match[1]));
    expect(notes[0]).toBe('Founder beta: invited founders use Testosaurus at Pro level for free until 2027-03-31, with no card. Pro is €29 a month including VAT: start free, then choose upgrade to pro under settings → billing & usage.');
    expect(notes[1]).toMatch(/^Need more capacity or specific support\?/);
    expect(index).toContain('<strong>Founder beta:</strong>');
    expect(index).toContain('<strong>upgrade to pro</strong>');
  });

  it('funds AI with top-ups only, no automatic or monthly credit', () => {
    expect(copy(index)).toContain('Keep it funded with AI credit top-ups. JSON export');
    expect(copy(index)).not.toMatch(/automatic top-ups|recurring credit|monthly Pro subscription/i);
  });

  it('states the managed run cost in the footnote', () => {
    const notes = [...index.matchAll(/<p class="mk-pricing-note">([\s\S]*?)<\/p>/g)].map((match) => copy(match[1]));
    expect(notes.some((note) => note.startsWith('Run it for me (beta): managed coding runs use prepaid AI credit at model rates +5%, with a per-run cap you set. GitHub Actions minutes are billed by GitHub.'))).toBe(true);
    expect(index).toMatch(/Run it for me \(beta\)[\s\S]*?<a href="\/docs\/pricing">Full pricing details/);
    expect(copy(index)).not.toContain('Coding proposals use prepaid');
  });

  it('says JSON export of reports, not a full export', () => {
    expect(copy(index)).not.toMatch(/full JSON export/i);
    expect(copy(index)).toContain('JSON export of your reports');
  });
});

describe('app, not project, in builder-facing marketing copy', () => {
  const marketingSources = sources.filter(([path]) => path.includes('packages/marketing/src'));

  it('says app wherever a builder reads it and keeps project only for the user codebase', () => {
    const offenders = marketingSources.flatMap(([path, source]) =>
      [...copy(source).matchAll(/\bprojects?\b/gi)]
        .map((match) => copy(source).slice(Math.max(0, match.index - 20), match.index + 40))
        .filter((context) => !/Node\.js 22 projects?/.test(context))
        .map((context) => `${path}: ${context}`)
    );
    expect(offenders).toEqual([]);
    expect(marketingSources.map(([, source]) => source).join('\n')).not.toMatch(/PROJECT_KEY/);
  });

  it('names the app in the embed key step and the plan facts', () => {
    expect(copy(installSection)).toContain('Copy the app’s pk_… key and initialize the SDK in the browser.');
    expect(copy(installSection)).toContain('Replace the example key with your app’s public embed key.');
    expect(installSection).toContain("apiKey: 'pk_YOUR_APP_KEY'");
    expect(copy(index)).toContain('use your app’s publishable key');
    expect(copy(index)).toContain('an authorized agent can configure the app');
  });
});

describe('FAQ and small truths', () => {
  const faqBlock = /const faqs: Faq\[\] = \[([\s\S]*?)\n\];/.exec(index)?.[1] ?? '';
  const faqs = [...faqBlock.matchAll(/question: '((?:[^'\\]|\\.)*)',\s*answer: '((?:[^'\\]|\\.)*)',\s*href: '([^']*)',\s*linkLabel: '((?:[^'\\]|\\.)*)'/g)].map((match) => ({
    question: match[1].replace(/\\'/g, "'"),
    answer: match[2].replace(/\\'/g, "'"),
    href: match[3],
    linkLabel: match[4]
  }));
  const faq = (question: string): { question: string; answer: string; href: string; linkLabel: string } => {
    const found = faqs.find((entry) => entry.question === question);
    expect(found, question).toBeDefined();
    return found!;
  };

  it('asks how reports are grouped and ranked instead of how distillation works', () => {
    expect(faqs.map((entry) => entry.question)).toEqual([
      'Does it work with my stack?',
      'What does a report actually capture?',
      'How are reports grouped and ranked?',
      'Can a coding agent fix what testers report?',
      'Can my agent set up Testosaurus for me?',
      'Can I control spending and take my data with me?'
    ]);
    const ranking = faq('How are reports grouped and ranked?');
    expect(ranking.answer).toMatch(/one shared issue/);
    expect(ranking.answer).toMatch(/severity/);
    expect(ranking.answer).toMatch(/how many reports/);
    expect(ranking.answer).toMatch(/not distinct (people|users)/);
    expect(ranking.answer).toContain('€1/month');
    expect(ranking.answer).toContain('€3');
    expect(ranking.answer).toMatch(/without AI/);
    expect(ranking.href).toBe('/docs/reports');
  });

  it('describes the agent loop and leaves Run it for me (beta) to the block that states its prerequisites', () => {
    const fix = faq('Can a coding agent fix what testers report?');
    expect(fix.answer).toContain('records the fix back');
    expect(fix.answer).toMatch(/asks before editing/);
    expect(fix.answer).toMatch(/on a branch in your repo/);
    expect(fix.answer).not.toContain('Run it for me');
    expect(fix.href).toBe('/docs/agents');
  });

  it('keeps the spend and data answer accurate', () => {
    const spend = faq('Can I control spending and take my data with me?');
    expect(spend.answer).toContain('catalog token rates plus 5%');
    expect(spend.answer).toContain('prepaid AI credit');
    expect(spend.answer).toContain('JSON export of your reports is available on every plan.');
    expect(spend.answer).not.toMatch(/full JSON export/i);
  });

  it('sends the coding question to the connect guide and the setup question to where the setup prompt is documented', () => {
    expect(faqs.length).toBe(6);
    expect(faq('Can a coding agent fix what testers report?').href).toBe('/docs/agents');
    expect(faq('Can my agent set up Testosaurus for me?').href).toBe('/docs/mcp#connect');
    expect(faqs.filter((entry) => entry.href.startsWith('/docs/mcp')).map((entry) => entry.question)).toEqual(['Can my agent set up Testosaurus for me?']);
    const connect = copy(/<h2 id="connect">[\s\S]*?(?=<h2)/.exec(article('mcp'))?.[0] ?? '');
    expect(connect).toContain('Connect a coding agent');
    expect(connect).toContain('one-time');
  });

  it('uses no arrow on links within the site', () => {
    for (const [path, source] of [['index.astro', index], ['Base.astro', base], ['AgentStory.astro', agentStory], ['ProductStory.astro', productStory], ['WidgetStory.astro', widgetStory], ['InstallSection.astro', installSection]]) {
      for (const match of source.matchAll(/<a\b[^>]*href=(?:"([^"]*)"|\{[^}]*\})[^>]*>([\s\S]*?)<\/a>/g)) {
        const href = match[1] ?? '{variable}';
        const sameSite = href.startsWith('/') || href.startsWith('#') || href === '{variable}';
        if (sameSite) expect(match[2], `${path} ${href}`).not.toContain('↗');
      }
    }
    expect(index).toContain('<a href={faq.href}>{faq.linkLabel}</a>');
  });
});

describe('claims the page may not make', () => {
  const MARKET_CLAIMS: RegExp[] = [
    /\bthe only\b/i,
    /\bonly (tool|platform|product|widget|service|solution)\b/i,
    /\bfirst (to|and only|of its kind)\b/i,
    /\bthe first (tool|platform|product|service|solution)\b/i,
    /\bworld.s first\b/i,
    /no incumbent/i
  ];
  const COMPETITORS = /\b(gleap|posthog|sentry|copilot|datadog|logrocket|marker\.io|bugherd|userback|usersnap|ybug|feedbucket|betterbugs|feedbug|feedboon|mcpfeedback|fasterfixes|opslane)\b/i;
  const STALE = ['Tested draft PRs', 'AUTOMATIC AI DISTILLATION', 'User feedback. Developer context.', 'User feedback with developer context', 'TS–024'];

  it('reads the marketing and docs sources', () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it.each(sources)('%s makes no market claim and names no competitor', (_path, source) => {
    const text = copy(source);
    for (const pattern of MARKET_CLAIMS) expect(text, String(pattern)).not.toMatch(pattern);
    expect(text).not.toMatch(COMPETITORS);
  });

  it.each(sources)('%s carries none of the retired positioning', (_path, source) => {
    for (const phrase of STALE) expect(source, phrase).not.toContain(phrase);
  });
});

describe('docs taglines', () => {
  it('puts the new tagline in the docs footer', () => {
    const skeleton = readDocs('skeleton.html');
    expect(skeleton).toContain('<span>Testers report. Your agent fixes.</span>');
    expect(skeleton).not.toContain('Developer context');
  });
});

describe('connect your coding agent page', () => {
  const html = article('agents');
  const text = copy(html);

  it('is in the manifest, the Getting Started group and the docs index', () => {
    expect(manifest.pages.agents.title).toBe('Connect your coding agent');
    expect(manifest.pages.agents.excerpt.length).toBeGreaterThan(40);
    const owners = manifest.groups.filter((group) => group.pages.includes('agents'));
    expect(owners.map((group) => group.name)).toEqual(['Getting Started']);
    expect(manifest.groups[0].pages.indexOf('agents')).toBe(manifest.groups[0].pages.indexOf('quickstart') + 1);
    expect(article('index')).toContain('href="/docs/agents"');
  });

  it('says who it is for and what the loop is', () => {
    expect(html).toMatch(/^<h1>Connect your coding agent<\/h1>/);
    expect(text).toMatch(/alpha and beta/);
    expect(text).toMatch(/coding agent/);
    expect(text).toMatch(/groups and ranks/);
  });

  it('shows the other ways to connect after the one-line connect', () => {
    expect(html).toContain('<h2 id="connect">Other ways to connect</h2>');
    expect(html).toContain('<h3 id="plugin">Claude Code plugin</h3>');
    expect(text).not.toMatch(/coming soon|being published/i);
    expect(text).toMatch(/asks for your access key and keeps it in its credential store/);
    expect(html).toContain('/plugin marketplace add testosaurus-dev/testosaurus-plugin');
    expect(html).toContain('/plugin install testosaurus@testosaurus');
    const mcp = article('mcp');
    const command = [...mcp.matchAll(/claude mcp add[^\n]*/g)].map((match) => match[0]);
    expect(command.length).toBe(1);
    expect(command[0]).toContain('--scope user');
    expect(command[0]).toContain('--transport http testosaurus https://testosaurus.dev/mcp');
    expect(mcp).toContain("--header 'Authorization: Bearer ${TESTOSAURUS_SK}'");
    expect(html).not.toContain('claude mcp add');
    expect(text).toMatch(/Codex/);
    expect(html).toContain('href="/docs/mcp#connect"');
  });

  it('lists each prompt under its own heading so the names stay whole on a phone', () => {
    const section = /<h2 id="prompts">[\s\S]*?(?=<h2)/.exec(html)?.[0] ?? '';
    expect(section).not.toContain('<table');
    expect(section).toContain('<h3 id="fix-top-issue"><code>fix_top_issue</code></h3>');
    expect(section).toContain('<h3 id="triage-inbox"><code>triage_inbox</code></h3>');
    expect(copy(section)).toMatch(/With the Claude Code plugin, the same loop is \/testosaurus:fix\s*\./);
  });

  it('explains both prompts and what each does', () => {
    for (const phrase of ['fix_top_issue', 'triage_inbox', '/mcp__testosaurus__fix_top_issue', '/testosaurus:fix', 'list_issues', 'get_issue_agent_prompt', 'record_fix']) {
      expect(text, phrase).toContain(phrase);
    }
    expect(text).toMatch(/impact/);
    expect(text).toMatch(/severity first, then how many reports/);
    expect(text).toMatch(/optional project argument/);
  });

  it('recommends a Triage key and lists the scopes', () => {
    expect(html).toContain('<h2 id="keys">');
    expect(text).toMatch(/settings → agent access → Access keys/);
    for (const scope of ['Read-only', 'Triage', 'Full']) expect(text, scope).toContain(scope);
    expect(text).toMatch(/Triage key/);
    expect(text).toMatch(/read everything and call record_fix/i);
  });

  it('states the safety model', () => {
    expect(html).toContain('<h2 id="safety">');
    expect(text).toMatch(/untrusted/);
    expect(text).toContain('untrusted_visitor_content');
    expect(text).not.toMatch(/read-only by default/i);
    expect(text).toContain('The New key form starts on a triage key; choose read-only or full access on purpose.');
    expect(text).toMatch(/one-time setup prompt[^.]*mints a Triage key unless you type what your agent should do/);
    expect(text).toMatch(/asks before editing|ask before editing/);
    expect(text).toMatch(/nothing is pushed or merged without you/i);
    expect(copy(/<h2 id="safety">[\s\S]*?(?=<h2)/.exec(html)?.[0] ?? '')).toContain('With your own agent, nothing is pushed or merged without you. The work stays in your repository, on a branch');
  });

  it('walks through a good report-to-fix loop', () => {
    expect(html).toMatch(/<h2 id="loop">What a good report-to-fix loop looks like<\/h2>/);
    const section = /<h2 id="loop">[\s\S]*?(?=<h2 id="run-it-for-me">)/.exec(html)?.[0] ?? '';
    expect((/<ol>([\s\S]*?)<\/ol>/.exec(section)?.[1].match(/<li>/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(copy(section)).toContain('Example');
  });

  it('keeps Run it for me (beta) as a short secondary section with its prerequisites', () => {
    const section = copy(/<h2 id="run-it-for-me">[\s\S]*?(?=<h2|$)/.exec(html)?.[0] ?? '');
    expect(section).toContain('Run it for me (beta)');
    expect(section).toContain('Node.js 22');
    expect(section).toMatch(/GitHub repo and workflow authorization/);
    expect(section).toMatch(/prepaid AI credit/);
    expect(section).toMatch(/never merges/);
    expect(section).toContain('You start each run, or opt in to automatic runs for new reports, which open a draft PR without your review.');
    expect(html.indexOf('id="run-it-for-me"')).toBeGreaterThan(html.indexOf('id="loop"'));
  });

  it('is finished: no placeholder, no .html link and every docs link resolves', () => {
    expect(html).not.toMatch(/TODO|<owner>|lorem/i);
    expect(html).not.toMatch(/href="\/docs\/[A-Za-z0-9_-]+\.html/);
    for (const [, link] of html.matchAll(/href="(\/docs\/[^"#]*)/g)) {
      const page = link.replace(/^\/docs\//, '').replace(/\/$/, '') || 'index';
      expect(page in manifest.pages || page === 'agent-skill.md' || page === 'connect.md', link).toBe(true);
    }
  });
});

describe('quickstart', () => {
  const html = article('quickstart');
  const text = copy(html);

  it('ends with a fourth step that connects the coding agent', () => {
    expect(html).toMatch(/<h2 id="connect-agent">4\. Connect your coding agent<\/h2>/);
    const step = /<h2 id="connect-agent">[\s\S]*?(?=<h2)/.exec(html)?.[0] ?? '';
    expect(step).toContain('href="/docs/agents"');
    expect(html.indexOf('id="connect-agent"')).toBeGreaterThan(html.indexOf('3. Add your site to the allowed addresses'));
  });

  it('points step 1 at the Next.js and Vite section', () => {
    const step = /<h2>1\. Add the script tag<\/h2>[\s\S]*?(?=<h2)/.exec(html)?.[0] ?? '';
    expect(step).toContain('href="#bundler-apps"');
    expect(html).toContain('<h2 id="bundler-apps">');
  });

  it('teaches the script tag for Next.js app router and Vite instead of the npm package', () => {
    expect(text).not.toContain('not current yet');
    expect(text).not.toContain('npm package');
    const next = /<h3 id="nextjs">[\s\S]*?(?=<h3|<h2)/.exec(html)?.[0] ?? '';
    expect(copy(next)).toContain('app/layout.tsx');
    expect(copy(next)).toContain('next/script');
    expect(copy(next)).toContain("strategy=\"afterInteractive\"");
    expect(copy(next)).toContain('https://testosaurus.dev/testosaurus.js?v=@SDK_VERSION@');
    expect(copy(next).indexOf('window.Testosaurus.init = function')).toBeLessThan(copy(next).indexOf('testosaurus.js'));
    const vite = /<h3 id="vite">[\s\S]*?(?=<h3|<h2)/.exec(html)?.[0] ?? '';
    expect(copy(vite)).toContain('index.html');
    expect(copy(vite)).toContain('<script defer src="https://testosaurus.dev/testosaurus.js?v=@SDK_VERSION@"></script>');
  });

  it('keeps the Content Security Policy as its own short section', () => {
    const csp = /<h2 id="csp">[\s\S]*?(?=<h2|$)/.exec(html)?.[0] ?? '';
    for (const directive of ['script-src https://testosaurus.dev', 'connect-src https://testosaurus.dev', 'frame-src https://testosaurus.dev']) {
      expect(copy(csp), directive).toContain(directive);
    }
    expect(copy(/<h3 id="nextjs">[\s\S]*?(?=<h3 id="vite")/.exec(html)?.[0] ?? '')).toContain('Content Security Policy');
  });
});

describe('pricing page', () => {
  const text = copy(article('pricing'));

  it('says JSON export of reports, not a full export', () => {
    expect(text).not.toMatch(/full JSON export/i);
    expect(text).toContain('JSON export of your reports and MCP access on every tier');
  });

  it('matches the cards on the landing page', () => {
    expect(text).toContain('Unlimited testers');
    expect(text).toContain('Coding-agent access over MCP (all prompts and tools)');
    expect(text).toContain('Remove Testosaurus branding');
    expect(text).toContain('Run it for me (beta): managed coding runs use prepaid AI credit at model rates +5%, with a per-run cap you set. GitHub Actions minutes are billed by GitHub.');
  });

  it('keeps the free card to what the code leaves free', () => {
    const free = copy(/<h3>Free<\/h3>[\s\S]*?<\/ul>/.exec(article('pricing'))?.[0] ?? '');
    expect(free).not.toMatch(/branding|accent|custom tags/i);
    expect(free).toContain(`${RESOURCES_BY_ID.submissions.included.free} submissions / month`);
  });
});
