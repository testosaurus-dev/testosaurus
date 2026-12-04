import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const marketingRoot = join(serverRoot, '..', 'marketing', 'src');
const readMarketing = (path: string): string => readFileSync(join(marketingRoot, path), 'utf8');
const article = (name: string): string => readFileSync(join(serverRoot, 'docs-src', 'article', `${name}.html`), 'utf8');

function plain(source: string): string {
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
    .replace(/ ([.,:;])/g, '$1')
    .trim();
}

const ONE_LINER = 'Add Testosaurus to this app by following https://testosaurus.dev/docs/connect.md (read it with curl -fsSL).';
const FOOTNOTE = 'Your agent opens a page where you sign up or sign in, confirm your email in the same browser if asked, check the code and click Allow. It then creates your app, adds your app’s domain, installs the widget and connects itself so it can fix what your users report. Nothing secret is copied by hand.';

const index = readMarketing('pages/index.astro');
const installSection = readMarketing('components/InstallSection.astro');
const interactions = readMarketing('scripts/marketing-interactions.ts');
const hero = /<section class="mk-hero"[\s\S]*?<\/section>/.exec(index)?.[0] ?? '';
const heroConnect = /<div class="mk-hero-connect"[\s\S]*?<\/div>\s*<p class="mk-hero-free"/.exec(hero)?.[0] ?? '';

describe('home page hero one-liner', () => {
  it('sits under the calls to action and above the Free line, with the label and the note', () => {
    const actions = hero.indexOf('<div class="mk-hero-actions">');
    const connect = hero.indexOf('<div class="mk-hero-connect"');
    const free = hero.indexOf('<p class="mk-hero-free">');
    expect(actions).toBeGreaterThan(-1);
    expect(connect).toBeGreaterThan(actions);
    expect(free).toBeGreaterThan(connect);
    const text = plain(heroConnect);
    expect(text).toContain('Building with a coding agent? Paste this into it:');
    expect(text).toContain('It opens a page where you sign up or sign in, check the code and click Allow. Nothing secret to copy.');
  });

  it('shows the exact one-liner in a code element that the Copy button reads', () => {
    expect(index).toContain(`const connectLine = '${ONE_LINER}';`);
    expect(heroConnect).toContain('<code id="hero-connect-code"><ConnectLine line={connectLine} /></code>');
    expect(heroConnect).toMatch(/<button type="button" data-copy-source="hero-connect-code" hidden>Copy/);
  });

  it('announces the copy result in a status line next to the button', () => {
    expect(heroConnect).toMatch(/<p[^>]*role="status"[^>]*aria-live="polite"[^>]*data-copy-status|<p[^>]*data-copy-status[^>]*role="status"/);
    expect(heroConnect).toContain('data-copy-scope');
  });

  it('starts the copy buttons from the page', () => {
    expect(index).toMatch(/import \{ initCopyButtons \} from '\.\.\/scripts\/marketing-interactions';/);
    expect(index).toMatch(/initCopyButtons\(\);/);
  });

  it('wraps the line on narrow screens and keeps the text at 14px or more', () => {
    const style = /<style>([\s\S]*?)<\/style>/.exec(index)?.[1] ?? '';
    expect(style).toMatch(/\.mk-hero-connect-box code\s*\{[^}]*overflow-wrap:\s*break-word/);
    for (const [, body] of style.matchAll(/\.mk-hero-connect[^{]*\{([^}]*)\}/g)) {
      const size = /font-size:\s*([0-9.]+)px/.exec(body)?.[1];
      if (size !== undefined) expect(Number(size)).toBeGreaterThanOrEqual(14);
    }
  });
});

describe('install section tabs', () => {
  const tabs = [...installSection.matchAll(/\{ id: '([a-z]+)', label: '([^']+)' \}/g)].map((match) => [match[1], match[2]]);

  it('opens on the Coding agent tab and keeps the Script tag tab second', () => {
    expect(tabs).toEqual([['agent', 'Coding agent'], ['script', 'Script tag']]);
    const agentPanel = installSection.indexOf('id="install-agent"');
    const scriptPanel = installSection.indexOf('id="install-script"');
    expect(agentPanel).toBeGreaterThan(-1);
    expect(scriptPanel).toBeGreaterThan(agentPanel);
  });

  it('shows the one-liner instead of the long prompt, with Copy and the new footnote', () => {
    const panel = /<div id="install-agent"[\s\S]*?<div id="install-script"/.exec(installSection)?.[0] ?? '';
    expect(installSection).toContain(`const agentLine = '${ONE_LINER}';`);
    expect(panel).toContain('<code id="install-agent-code"><ConnectLine line={agentLine} /></code>');
    expect(panel).toContain('data-copy-source="install-agent-code"');
    expect(plain(panel)).toContain(FOOTNOTE);
    expect(installSection).not.toContain('Integrate Testosaurus into this app');
    expect(installSection).not.toContain('Ask me for the project key');
    expect(installSection).not.toContain('agentPrompt');
  });

  it('keeps the link to the connect guide and drops the Triage key hand-off from the footnote', () => {
    const panel = /<div id="install-agent"[\s\S]*?<div id="install-script"/.exec(installSection)?.[0] ?? '';
    expect(panel).toContain('<a href="/docs/agents">');
    expect(plain(panel)).not.toContain('create a Triage management key');
  });

  it('names the status line for the copy handler', () => {
    expect(installSection).toMatch(/<p id="install-status"[^>]*data-copy-status/);
    expect(installSection).toContain('data-copy-scope');
  });
});

describe('copy handler', () => {
  it('serves every [data-copy-source] button through one exported function', () => {
    expect(interactions).toContain('export function initCopyButtons()');
    expect(interactions).toContain("document.querySelectorAll<HTMLButtonElement>('[data-copy-source]')");
    expect(interactions).not.toContain("section.querySelectorAll<HTMLButtonElement>('[data-copy-source]')");
  });
});

describe('human docs describe the one-line connect', () => {
  const agents = article('agents');
  const agentsText = plain(agents);

  it('opens the agents page with Connect in one line, ahead of the other ways', () => {
    const one = agents.indexOf('<h2 id="connect-one-line">Connect in one line</h2>');
    const other = agents.indexOf('<h2 id="connect">Other ways to connect</h2>');
    expect(one).toBeGreaterThan(-1);
    expect(other).toBeGreaterThan(one);
    expect(agents.indexOf('<h2 id="connect">')).toBe(other);
    expect(agents).not.toContain('Connect in three ways');
  });

  it('shows the one-liner and the three human steps', () => {
    const section = /<h2 id="connect-one-line">[\s\S]*?(?=<h2)/.exec(agents)?.[0] ?? '';
    expect(section).toContain(`<pre><code>${ONE_LINER}</code></pre>`);
    expect(section).toContain('href="/docs/connect.md"');
    expect((/<ol>([\s\S]*?)<\/ol>/.exec(section)?.[1].match(/<li>/g) ?? []).length).toBe(3);
    const text = plain(section);
    expect(text).toContain('click Allow');
    expect(text).toContain('confirm your email address in this same browser if asked');
    expect(text).toContain('Check the code, then click Allow');
    expect(text).toContain('Triage key');
    expect(text).toContain('Nothing secret is copied by hand');
    expect(text).toMatch(/If someone sent you the link, choose Deny/);
  });

  it('says the one-time prompt mints a Triage key unless an intent is typed', () => {
    expect(agentsText).toContain('The one-time setup prompt under Connect a coding agent (other ways) mints a Triage key unless you type what your agent should do, which asks for a full-access key.');
    expect(agentsText).not.toMatch(/mints a read-only key/);
  });

  it('calls the card Connect a coding agent', () => {
    expect(agentsText).toContain('Connect a coding agent');
    expect(agentsText).not.toContain('Connect an agent');
  });

  it('leads quickstart step 4 with the one-liner and keeps the manual steps as an alternative', () => {
    const quickstart = article('quickstart');
    const step = /<h2 id="connect-agent">[\s\S]*?(?=<h2)/.exec(quickstart)?.[0] ?? '';
    expect(step.indexOf('Paste this into your coding agent:')).toBeGreaterThan(-1);
    expect(step).toContain(`<pre><code>${ONE_LINER}</code></pre>`);
    expect(step.indexOf(ONE_LINER)).toBeLessThan(step.indexOf('Prefer to do it by hand?'));
    expect(step.indexOf('Prefer to do it by hand?')).toBeLessThan(step.indexOf('<ol>'));
    expect(step).toContain('kind <strong>triage key</strong>');
  });

  it('describes the Triage default and the connect flow on the MCP page', () => {
    const mcp = article('mcp');
    const text = plain(/<h2 id="connect">[\s\S]*?(?=<h2)/.exec(mcp)?.[0] ?? '');
    expect(text).toMatch(/without an intent[^.]*Triage key/i);
    expect(text).toMatch(/with an intent[^.]*full-access key/i);
    expect(text).not.toMatch(/without an intent[^.]*read-only/);
    expect(mcp).toContain('href="/docs/connect.md"');
    expect(text).toContain('Connect a coding agent');
  });

  it('uses the new card name on the dashboard page', () => {
    const text = plain(article('dashboard'));
    expect(text).toContain('Connect a coding agent');
    expect(text).not.toContain('Connect an agent');
  });
});

describe('home page FAQ about agent setup', () => {
  const answer = /question: 'Can my agent set up Testosaurus for me\?',\s*answer: '([^']*(?:’[^']*)*)'/.exec(index)?.[1] ?? '';

  it('uses the new card name and leads with the one-line connect', () => {
    expect(answer).toContain('Connect a coding agent');
    expect(answer).not.toContain('Connect an agent');
    expect(answer).toContain('one-line connect');
  });
});

describe('copy that must stay out of the new surfaces', () => {
  it('names no extra numbers in the new text', () => {
    const fresh = [heroConnect, /<div id="install-agent"[\s\S]*?<div id="install-script"/.exec(installSection)?.[0] ?? '', /<h2 id="connect-one-line">[\s\S]*?(?=<h2)/.exec(article('agents'))?.[0] ?? '', /<h2 id="connect-agent">[\s\S]*?(?=<h2)/.exec(article('quickstart'))?.[0] ?? ''];
    for (const part of fresh) {
      expect(plain(part)).not.toMatch(/\b(in|within|about) (a|an|one|\d+) (minute|minutes|second|seconds)\b/);
    }
  });
});

describe('connect one-liner on narrow screens', () => {
  const built = readFileSync(join(serverRoot, 'public', 'index.html'), 'utf8');

  for (const id of ['hero-connect-code', 'install-agent-code']) {
    it(`breaks ${id} only after the path slashes of the docs URL, keeps curl -fsSL on one line and keeps the exact text`, () => {
      const inner = new RegExp(`<code id="${id}"[^>]*>([\\s\\S]*?)</code>`).exec(built)?.[1] ?? '';
      expect(inner).toContain('https://testosaurus.dev/<wbr>docs/<wbr>connect.md');
      expect(inner).toContain('<span class="mk-connect-command">curl -fsSL</span>');
      expect(inner.replace(/<[^>]*>/g, '')).toBe(ONE_LINER);
    });
  }

  it('lets the browser break long words only as a last resort', () => {
    expect(readMarketing('components/InstallSection.astro')).toMatch(/pre\.agent-instructions\s*\{[^}]*overflow-wrap:\s*break-word/);
    expect(readMarketing('components/ConnectLine.astro')).toContain("url.split(/(?<=[^/]\\/)(?!\\/)/)");
    expect(readMarketing('styles/marketing.css')).toMatch(/\.mk-connect-command\s*\{[^}]*white-space:\s*nowrap/);
  });
});

describe('console agent surfaces', () => {
  const consoleSource = (name: string): string => readFileSync(join(serverRoot, 'src', 'dashboard-app', name), 'utf8');

  it.each(['console-settings-agent.ts', 'console-setup-agent.ts'])('%s shows the plugin install lines wherever it shows the one-liner', (name) => {
    const source = consoleSource(name);
    expect(source).toContain('connectOneLiner(');
    expect(source).toContain('pluginInstallBlock(');
  });

  it('pins the plugin install commands', () => {
    const source = consoleSource('settings-connect-agent.ts');
    expect(source).toContain("'/plugin marketplace add testosaurus-dev/testosaurus-plugin'");
    expect(source).toContain("'/plugin install testosaurus@testosaurus'");
  });
});
