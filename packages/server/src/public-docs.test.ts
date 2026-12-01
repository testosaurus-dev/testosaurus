import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectHeadings } from '../scripts/build-docs-lib.mjs';
import { contextSnapshotSchema, distilledReportSchema } from '@testosaurus/shared';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = join(serverRoot, '..', '..');
const marketingRoot = join(serverRoot, '..', 'marketing', 'src');
const sdkRoot = join(serverRoot, '..', 'sdk', 'src');
const read = (path: string): string => readFileSync(join(serverRoot, path), 'utf8');
const readRepo = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');
const readSdk = (file: string): string => readFileSync(join(sdkRoot, file), 'utf8');
const readMarketing = (path: string): string => readFileSync(join(marketingRoot, path), 'utf8');

const articleSources = import.meta.glob<string>('../docs-src/article/*.html', { query: '?raw', import: 'default', eager: true });
const articles: Record<string, string> = Object.fromEntries(
  Object.entries(articleSources).map(([path, html]) => [path.slice(path.lastIndexOf('/') + 1, -'.html'.length), html])
);
const agentSkill = read('public/docs/agent-skill.md');
const manifest = JSON.parse(read('docs-src/manifest.json')) as { pages: Record<string, { title: string; excerpt: string }> };

function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&rarr;/g, '→')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

const pages: Array<[string, string]> = [
  ...Object.entries(articles).map(([name, html]): [string, string] => [`docs-src/article/${name}.html`, html]),
  ['public/docs/agent-skill.md', agentSkill]
];

const FORBIDDEN: Array<[string, RegExp]> = [
  ['Projects</strong> view', /Projects<\/strong> view/],
  ['your Worker', /your Worker/i],
  ['npm run build', /npm run build/],
  ['Next step', /next step/i],
  ['shown once', /shown once/i],
  ['distillProvider', /distillProvider/],
  ['later pass', /later pass/i],
  ['Settings > Access', /Settings\s*(→|>|->)\s*Access/],
  ['account audit log', /account audit log/i],
  ['Five tools', /Five tools/i],
  ['exactly one … allowance', /exactly one[^.]*allowance/i],
  ['a free badge on models', /capability badges \([^)]*free/i],
  ['the frame error the SDK never prints', /turnstile iframe did not load/]
];

function registeredTools(): Array<{ name: string; marks: string[] }> {
  const tools: Array<{ name: string; marks: string[] }> = [];
  for (const file of ['mcp-server.ts', 'mcp-issue-operations.ts', 'mcp-agent-operations.ts']) {
    const source = read(`src/${file}`);
    const starts = [...source.matchAll(/registerTool\(\s*'([a-z_]+)'/g)];
    starts.forEach((match, index) => {
      const block = source.slice(match.index, starts[index + 1]?.index ?? source.length);
      const annotations = /annotations:\s*\{([^}]*)\}/.exec(block)?.[1] ?? '';
      const marks = ['readOnlyHint', 'destructiveHint', 'openWorldHint'].filter((mark) => new RegExp(`${mark}:\\s*true`).test(annotations));
      tools.push({ name: match[1], marks });
    });
  }
  return tools;
}

const tools = registeredTools();

describe('forbidden claims', () => {
  it.each(pages)('%s makes none of the claims the product no longer keeps', (_path, source) => {
    const text = plain(source);
    for (const [label, pattern] of FORBIDDEN) {
      expect(pattern.test(source) || pattern.test(text), label).toBe(false);
    }
  });

  it('links docs pages without the .html extension', () => {
    for (const [name, html] of Object.entries(articles)) {
      expect(html.match(/(?:href=")\/docs\/[A-Za-z0-9_-]+\.html/g) ?? [], name).toEqual([]);
    }
    for (const file of ['AgentStory.astro', 'WidgetStory.astro', 'InstallSection.astro']) {
      expect(readMarketing(`components/${file}`).match(/href="\/docs\/[A-Za-z0-9_-]+\.html/g) ?? [], file).toEqual([]);
    }
  });

  it('does not promise a fixed 60 days of beta access', () => {
    const monthEndRule = 'until the end of the UTC month that contains the day 60 days after you claim';
    const linkRefundWindow = 'refund requests within 60 days of a payment';
    for (const [path, source] of pages) expect(plain(source).replaceAll(monthEndRule, '').replaceAll(linkRefundWindow, ''), path).not.toMatch(/\b60 days\b/);
  });
});

describe('quickstart', () => {
  const quickstart = plain(articles.quickstart);

  it('sends tokens and allowed addresses to settings → install & domains', () => {
    expect(quickstart).toContain('settings → install & domains → App tokens');
    expect(quickstart).toContain('settings → install & domains → Allowed addresses');
    expect(quickstart).toContain('one hostname per entry');
    expect(quickstart).toContain('no port or path');
  });

  it('links the playground by its absolute address and does not call it a strict-CSP demo', () => {
    expect(quickstart).toContain('https://testosaurus.dev/integration.html?token=pk_');
    expect(quickstart).not.toMatch(/strict CSP/i);
  });

  it('explains the message shown while bot protection is not ready', () => {
    expect(quickstart).toContain("Feedback isn't available on this page yet.");
  });

  it('has a Content Security Policy section that lists every directive the widget needs', () => {
    expect(articles.quickstart).toContain('<h2 id="csp">Content Security Policy</h2>');
    for (const directive of [
      'script-src https://testosaurus.dev',
      'connect-src https://testosaurus.dev',
      'frame-src https://testosaurus.dev',
      "style-src 'unsafe-inline'",
      'img-src data:',
      'trusted-types testosaurus'
    ]) {
      expect(quickstart, directive).toContain(directive);
    }
    expect(quickstart).toMatch(/nonce|hash/);
  });

  it('keeps the npm package out of the install path and teaches the script tag to bundler apps', () => {
    expect(quickstart).not.toContain('not current yet');
    expect(quickstart).not.toContain('npm install testosaurus-sdk');
    expect(quickstart).toContain('next/script');
  });

  it('uses the 240 pixel mascot image in its 120 pixel slot', () => {
    expect(articles.quickstart).toContain('src="/assets/testo/testo-typing-240.png"');
    expect(articles.api).toContain('src="/assets/testo/testo-typing-240.png"');
    for (const [name, html] of Object.entries(articles)) expect(html, name).not.toContain('/assets/testo/testo-typing.png');
  });
});

describe('troubleshooting', () => {
  const troubleshooting = plain(articles.troubleshooting);

  it('quotes the warnings the SDK prints', () => {
    for (const warning of [
      'init requires an apiKey; widget not mounted',
      'could not load the project config',
      'bot protection is still being set up for this project',
      'bot protection is not ready for this project yet',
      'could not get a verification token',
      'bot protection did not load',
      'report rejected',
      'queued report dropped',
      'widget was removed by the page; not re-attaching'
    ]) {
      expect(troubleshooting, warning).toContain(warning);
    }
  });

  it('tells customers how to fix a stale bundle without a maintainer build', () => {
    expect(troubleshooting).toContain('testosaurus.version.json');
    expect(troubleshooting).toContain('testosaurus.latest.js');
  });

  it('lists the real reasons a report has no AI insight', () => {
    expect(troubleshooting).toMatch(/AI credit/);
    expect(troubleshooting).toMatch(/daily AI (spend|spending) cap/);
    expect(troubleshooting).toContain('failed without an answer');
    expect(troubleshooting).toMatch(/not enough to cover the next analysis/);
    expect(troubleshooting).toMatch(/AI (analysis )?(is )?(turned off|disabled)/i);
    expect(troubleshooting).toContain('Re-analyze');
    expect(troubleshooting).not.toMatch(/provider key/i);
  });

  it('covers embedding hazards: Radix dialogs, Trusted Types, React hydration and bring-your-own sitekeys', () => {
    expect(troubleshooting).toContain('onInteractOutside');
    expect(troubleshooting).toContain('onFocusOutside');
    expect(troubleshooting).toContain('#testosaurus-root');
    expect(troubleshooting).toContain('trusted-types testosaurus');
    expect(troubleshooting).toContain('hydrateRoot(document');
    expect(troubleshooting).toMatch(/BYOK|your own Turnstile/);
    expect(troubleshooting).toMatch(/hostname list[^.]*testosaurus\.dev|testosaurus\.dev[^.]*hostname/);
  });

  it('explains the MCP "needs authentication" state', () => {
    expect(troubleshooting).toContain('needs authentication');
    expect(troubleshooting).toContain('TESTOSAURUS_SK');
  });

  it('calls the allowed hosts allowed addresses', () => {
    expect(troubleshooting).toContain('allowed addresses');
    expect(troubleshooting.replace(OLD_SDK_LINE, '')).not.toMatch(/allowed (origins|domains)/i);
  });
});

describe('what the docs quote from the SDK', () => {
  const submitFlow = readSdk('submit-flow.ts');
  const turnstile = readSdk('turnstile.ts');
  const warning = /function warnVerificationUnavailable[\s\S]*?\n\}/.exec(submitFlow)?.[0] ?? '';
  const blockedFrameReason = /turnstile\.failed\s*\?\s*'([^']+)'/.exec(warning)?.[1] ?? '';
  const reportedReason = /`(bot protection reported:) \$\{turnstile\.lastError\}`/.exec(warning)?.[1] ?? '';
  const timeoutReason = /lastError = '(timed out waiting for the challenge)'/.exec(turnstile)?.[1] ?? '';
  const loggedLine = `[testosaurus] could not get a verification token; ${blockedFrameReason}`;
  const sources: Array<[string, string]> = [
    ['quickstart', plain(articles.quickstart)],
    ['troubleshooting', plain(articles.troubleshooting)],
    ['docs/sdk-guide.md', readRepo('docs/sdk-guide.md')],
    ['docs/prompts/integration-agent.md', readRepo('docs/prompts/integration-agent.md')]
  ];

  it('finds the branches of the warning the SDK logs when no verification token arrives', () => {
    expect(blockedFrameReason).toContain('bot protection did not load');
    expect(blockedFrameReason).toContain('CSP frame-src');
    expect(reportedReason).toBe('bot protection reported:');
    expect(timeoutReason).toBe('timed out waiting for the challenge');
  });

  it.each(sources)('%s quotes the line a blocked challenge frame really logs', (_name, text) => {
    expect(text).toContain(loggedLine);
  });

  it('keeps the reasons that only appear when the frame did load, each with the branch that logs it', () => {
    const troubleshooting = plain(articles.troubleshooting);
    expect(troubleshooting).toContain(reportedReason);
    expect(troubleshooting).toContain(timeoutReason);
  });

  it('gives the challenge timeout the SDK applies, before and after a challenge is shown', () => {
    const seconds = (name: string): number => Number((new RegExp(`const ${name} = ([0-9_]+)`).exec(turnstile)?.[1] ?? '0').replace(/_/g, '')) / 1000;
    const spoken: Record<number, string> = { 20: 'twenty seconds', 120: 'two minutes' };
    const section = /<h2>Bot protection fails<\/h2>([\s\S]*?)<h2>/.exec(articles.troubleshooting)?.[1] ?? '';
    for (const name of ['TOKEN_TIMEOUT_MS', 'CHALLENGE_TIMEOUT_MS']) {
      expect(spoken[seconds(name)], name).toBeDefined();
      expect(plain(section), name).toContain(spoken[seconds(name)]);
    }
  });
});

describe('Trusted Types policies', () => {
  async function policyNames(): Promise<string[]> {
    const files = (await readdir(sdkRoot)).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
    const screenshotLibrary = readRepo('node_modules/html2canvas-pro/dist/html2canvas-pro.esm.js');
    const names = [...files.map(readSdk), screenshotLibrary].flatMap((source) => [...source.matchAll(/createPolicy\(\s*["']([a-z0-9-]+)["']/g)].map((match) => match[1]));
    return [...new Set(names)].sort();
  }

  const documents: Array<[string, string]> = [
    ['quickstart', articles.quickstart],
    ['troubleshooting', articles.troubleshooting],
    ['docs/sdk-guide.md', readRepo('docs/sdk-guide.md')],
    ['docs/prompts/integration-agent.md', readRepo('docs/prompts/integration-agent.md')],
    ['docs/prompts/update-agent.md', readRepo('docs/prompts/update-agent.md')],
    ['the Installation agent prompt', read('src/dashboard-app/installation.ts')]
  ];

  function allowed(text: string): string[] {
    return [...text.matchAll(/trusted-types((?: [a-z0-9-]+)+)/g)].flatMap((match) => match[1].trim().split(' '));
  }

  it('finds the policy the widget creates and the one its screenshot library creates', async () => {
    expect(await policyNames()).toEqual(['html2canvas-pro', 'testosaurus']);
  });

  it.each(documents)('%s lists every policy name in its trusted-types directive', async (_name, text) => {
    expect(allowed(text)).toEqual(expect.arrayContaining(await policyNames()));
  });

  it.each(documents.slice(0, 3))('%s says screenshots are skipped without the second name', (_name, text) => {
    expect(plain(text)).toMatch(/without[^.]*html2canvas-pro[^.]*screenshots are skipped/i);
  });
});

describe('API and reports reference', () => {
  const api = plain(articles.api);
  const reports = plain(articles.reports);

  it('documents every key of the distilled report in both pages', () => {
    for (const key of Object.keys(distilledReportSchema.shape)) {
      expect(api, `api: ${key}`).toContain(key);
      expect(reports, `reports: ${key}`).toContain(key);
    }
  });

  it('documents every key of the context snapshot', () => {
    for (const key of Object.keys(contextSnapshotSchema.shape)) expect(api, key).toContain(key);
  });

  it('documents the report grant, the upload tickets and the test-key project budget', () => {
    for (const phrase of ['POST /api/report-grant', 'ticket_invalid', 'ticket_used', 'Turnstile test keys']) expect(api, phrase).toContain(phrase);
  });

  it('shows an export example whose submission context uses the real keys and a full page address', () => {
    const example = /"context": (\{.*\}),?$/m.exec(articles.api)?.[1] ?? '';
    expect(example).not.toBe('');
    const keys = [...example.matchAll(/"([A-Za-z]+)":/g)].map((match) => match[1]);
    expect(keys).toEqual(expect.arrayContaining(['url', 'userAgent', 'viewport']));
    for (const key of keys) expect([...Object.keys(contextSnapshotSchema.shape), 'width', 'height', 'level', 'text', 'time'], key).toContain(key);
    expect(/"url": "([^"]+)"/.exec(example)?.[1]).toMatch(/^https?:\/\//);
  });

  it('calls the fields suggested cause and reproduction steps, in the pages and the manifest', () => {
    for (const text of [api, reports]) {
      expect(text).toContain('suggested cause');
      expect(text).toContain('reproduction steps');
    }
    expect(manifest.pages.reports.excerpt).toContain('suggested cause');
    expect(manifest.pages.reports.excerpt).toContain('reproduction steps');
    expect(manifest.pages.reports.excerpt).not.toMatch(/next steps?/i);
  });

  it('names the hosted endpoint and the real init behaviour', () => {
    expect(api).toContain("endpoint?: string");
    expect(api).toContain("'https://testosaurus.dev'");
    expect(api).toContain('init requires an apiKey; widget not mounted');
    expect(api).toContain('allowed addresses');
  });

  it('says attachments that fail are left out of the report instead of failing the widget', () => {
    expect(api).toMatch(/attachment[^.]*(left out|sent without)/i);
    expect(api).not.toContain('oversized attachment');
  });

  it('describes the project export as delivered, not as a backup', () => {
    expect(api).not.toContain('Everything Testosaurus holds');
    expect(api).toContain('not a backup');
    expect(api).toContain('aiSettings');
  });

  it('points the model catalog at the ai analysis section', () => {
    expect(api).toContain('settings → ai analysis');
    expect(api).not.toContain('Settings → AI');
  });

  it('lists the daily AI cap with its amount', () => {
    expect(reports).toContain('€2.00');
    expect(reports).toContain('€0.50');
    expect(reports).toContain('per workspace');
    expect(reports).toContain('fail without an answer');
  });
});

describe('dashboard guide', () => {
  const dashboard = plain(articles.dashboard);
  const routesSource = read('src/dashboard-app/console-routes.ts');
  const block = (name: string): string => new RegExp(`export const ${name}[\\s\\S]*?\\n\\];`).exec(routesSource)?.[0] ?? '';
  const labels = (name: string): string[] => [...block(name).matchAll(/label: '([^']+)'/g)].map((match) => match[1]);
  const topViews = labels('TOP_VIEWS');
  const sections = labels('SETTINGS_SECTIONS');
  const groupLabels = [...(/export const SECTION_GROUP_LABELS[^\n]*\{([^}]*)\}/.exec(routesSource)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]);

  it('finds the navigation it checks against', () => {
    expect(topViews).toEqual(['inbox', 'insights', 'overview', 'settings']);
    expect(sections).toEqual([
      'general',
      'install & domains',
      'widget',
      'ai analysis',
      'alerts',
      'data',
      'agent access',
      'integrations',
      'team',
      'billing & usage',
      'account & security'
    ]);
    expect(groupLabels).toEqual(['this app', 'account', 'you']);
  });

  it('names every top view, settings section and group', () => {
    for (const label of [...topViews, ...sections, ...groupLabels]) expect(dashboard, label).toContain(label);
  });

  it('no longer lists views that do not exist', () => {
    expect(dashboard).not.toContain('Activation at a glance');
    expect(dashboard).not.toMatch(/\bSetup\b — project details/);
    expect(dashboard).not.toMatch(/Settings → Access/);
  });

  it('names the exact export card and what the export holds and omits', () => {
    expect(dashboard).toContain('settings → data → Export');
    expect(dashboard).toContain('not a backup');
    expect(dashboard).not.toMatch(/reports, distilled fields, and attachments/);
    expect(dashboard).toMatch(/does not include[^.]*(screenshot|replay)[^.]*files/);
  });

  it('describes the model lists and what auto-assign prefers', () => {
    expect(dashboard).toContain('vision');
    expect(dashboard).toContain('structured output');
    expect(dashboard).not.toMatch(/structured output, reasoning, free/);
  });

  it('points the team and agent access at settings', () => {
    expect(dashboard).toContain('settings → team');
    expect(dashboard).toContain('settings → agent access');
  });
});

describe('MCP documentation', () => {
  const mcpHtml = articles.mcp;
  const mcp = plain(mcpHtml);

  it('finds the registered tools', () => {
    expect(tools.length).toBeGreaterThanOrEqual(30);
  });

  it.each(tools.map((tool) => [tool.name, tool] as const))('documents %s in the skill file and in the guide with its safety marks', (_name, tool) => {
    expect(agentSkill, 'agent-skill.md').toMatch(new RegExp(`^\\| \`${tool.name}\` \\|`, 'm'));
    const row = new RegExp(`<tr><td><code>${tool.name}</code></td>([\\s\\S]*?)</tr>`).exec(mcpHtml)?.[1];
    expect(row, 'mcp.html table row').toBeDefined();
    for (const mark of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) {
      expect(row?.includes(mark), `${tool.name} ${mark}`).toBe(tool.marks.includes(mark));
    }
  });

  it('groups the tools by safety mark in the skill file', () => {
    const section = /### Tool safety marks[\s\S]*?(?=\n## |\n### (?!Tool safety marks))/.exec(agentSkill)?.[0] ?? '';
    expect(section).not.toBe('');
    const rows = section.split('\n').filter((line) => line.startsWith('| ') && !line.startsWith('| Marks') && !line.startsWith('| ---'));
    for (const tool of tools) {
      const owners = rows.filter((row) => row.includes(`\`${tool.name}\``));
      expect(owners, tool.name).toHaveLength(1);
      const label = owners[0].split('|')[1];
      for (const mark of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) {
        expect(label.includes(mark), `${tool.name} ${mark}`).toBe(tool.marks.includes(mark));
      }
    }
  });

  it('has an anchor for every mcp page link in the docs', () => {
    const anchors = new Set([...mcpHtml.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
    const linked: Array<[string, string]> = [];
    for (const [name, html] of Object.entries(articles)) {
      for (const match of html.matchAll(/\/docs\/mcp(?:\.html)?#([A-Za-z0-9_-]+)/g)) linked.push([name, match[1]]);
    }
    for (const match of mcpHtml.matchAll(/href="#([^"]+)"/g)) linked.push(['mcp', match[1]]);
    expect(linked.length).toBeGreaterThan(0);
    for (const [name, anchor] of linked) expect(anchors.has(anchor), `${name} links #${anchor}`).toBe(true);
    for (const anchor of ['connect', 'list-reports', 'get-report', 'get-asset', 'list-issues', 'coding-operations']) {
      expect(anchors.has(anchor), anchor).toBe(true);
    }
  });

  it('adds --scope user to every claude mcp add snippet and keeps the key out of config files', () => {
    for (const [path, source] of pages) {
      for (const line of source.match(/claude mcp add[^\n]*/g) ?? []) expect(line, `${path}: ${line}`).toContain('--scope user');
      expect(source, path).not.toMatch(/--header "Authorization: Bearer \$\{/);
    }
    expect(mcp).toContain("--header 'Authorization: Bearer ${TESTOSAURUS_SK}'");
    expect(mcp).toContain('bearer_token_env_var = "TESTOSAURUS_SK"');
    expect(mcp).not.toContain('env_http_headers');
  });

  it('points keys at settings → agent access and says config tokens are deleted, not revoked', () => {
    expect(mcp).toContain('settings → agent access → Access keys');
    expect(mcp).toContain('Connect a coding agent');
    expect(agentSkill).not.toMatch(/revokes every live token|nothing revoked/);
    expect(agentSkill).toMatch(/deletes every live token/);
  });

  it('states what is recorded server-side without promising an audit log viewer', () => {
    expect(mcp).toContain('Report and attachment reads via list_reports, get_report and get_asset, all changes, and denied write attempts are recorded server-side against the key.');
  });

  it('marks visitor text as untrusted and explains readiness, key kinds and the config tokens', () => {
    expect(mcp).toContain('untrusted_visitor_content');
    expect(mcp).toContain('collectionReady');
    expect(mcp).toContain('codingReady');
    expect(mcp).toContain('pruneTokens');
    expect(mcp).toContain('tokenId');
    expect(mcp).toMatch(/Linear[^.]*optional|optional[^.]*Linear/);
    for (const prefix of ['pk_', 'sk_', 'st_']) expect(mcp, prefix).toContain(prefix);
  });

  it('says what the list, write and coding-run tools return', () => {
    expect(mcp).toMatch(/Each item carries `?projectId`?/);
    expect(mcp).toMatch(/page address and title[^.]*untrusted_visitor_content|untrusted_visitor_content[^.]*page address and title/);
    expect(mcp).toMatch(/update_issue_status[^.]*redistill_issue[^.]*(return|come back)[^.]*without (its|the) analysis/);
    expect(mcp).toMatch(/read (it|the analysis) with get_issue/);
    expect(mcp).toMatch(/list_coding_runs[^.]*\{command, exitCode, outputBytes\}[^.]*without (its|the) output/);
    expect(mcp).toMatch(/get_coding_run[^.]*4,096 characters[^.]*outputTail/);
  });

  it('lists every coding workflow status in the get_coding_workflow row', () => {
    const statuses = [...(/CodingWorkflowStatus = ([^;]+);/.exec(read('src/coding-workflow.ts'))?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
    expect(statuses).toEqual(expect.arrayContaining(['missing', 'different', 'outdated', 'installed']));
    for (const [name, text] of [['agent-skill.md', agentSkill], ['docs/mcp.md', readRepo('docs/mcp.md')]]) {
      const row = text.split('\n').find((line) => line.startsWith('| `get_coding_workflow` |')) ?? '';
      for (const status of statuses) expect(row, `${name} ${status}`).toContain(`\`${status}\``);
    }
    expect(mcp).toContain('outdated');
  });

  it('caps project creation by the plan limit, not by the unused FREE_PROJECT_LIMIT', () => {
    expect(agentSkill).not.toContain('FREE_PROJECT_LIMIT');
    expect(agentSkill).toMatch(/auto-creates \(capped by the plan's project limit, PLAN_PROJECT_LIMIT_<PLAN>\)/);
  });

  it('documents the merge checks of fix pull requests', () => {
    const outcomes = [...(/FIX_MERGE_OUTCOMES = \[([^\]]+)\]/.exec(read('src/fix-merge-types.ts'))?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(outcomes).toHaveLength(8);
    for (const outcome of outcomes) expect(mcpHtml, outcome).toContain(`<code>${outcome}</code>`);
    for (const name of ['fix_merge', 'fixMerges', 'markShipped', 'github_not_connected_for_merges', 'repository_not_chosen']) expect(mcp, name).toContain(name);
    expect(mcp).toMatch(/merged means merged into base and seen on GitHub, not deployed/);
    expect(mcp).toMatch(/not a deploy/i);
    expect(mcp).toMatch(/Records your agents write have no source/);
    expect(mcp).toMatch(/source is coding_run or merge/);
    expect(mcp).toMatch(/source: "coding_run"/);
    expect(mcp).toMatch(/source: "merge"/);
    expect(mcp).toMatch(/name Testosaurus in keyName/);
    expect(mcp).toMatch(/closed without merging no longer counts/);
    expect(mcp).toMatch(/latest recorded fix, including Testosaurus's own/);
    expect(mcp).toMatch(/every 5 minutes at first[^.]*up to 30 days/);
    expect(mcp).toMatch(/refuses any change that would leave markShipped on with detect off/);
    expect(mcp).toMatch(/fixMerges\.markShipped needs fixMerges\.detect/);
    expect(mcp).toMatch(/ETag changed once when fixMerges was added/);
    expect(mcp).toMatch(/do not change ready or codingReady/);
  });

  it('says Testosaurus sees the merge of a fix and never deploys', () => {
    const agents = plain(articles.agents);
    expect(agents).toMatch(/Testosaurus sees the merge/);
    expect(agents).toMatch(/reports the merge to your agent as fix_merge/);
    expect(agents).toMatch(/does not deploy anything/);
    expect(agents).toMatch(/records the merge, not a deploy/);
  });

  it('shows fixMerges in the project export example', () => {
    expect(articles.api).toContain('"fixMerges": { "detect": true, "markShipped": false }');
  });

  it('says a key from Connect a coding agent is Triage unless an intent was typed', () => {
    expect(mcp).toMatch(/without an intent is a Triage key/i);
    expect(mcp).toMatch(/with an intent[^.]*full-access/i);
    expect(mcp).not.toContain('Connect an agent');
  });
});

describe('webhooks, replay and the live demo', () => {
  it('tells receivers that the payload fields beyond id, event and ts come from visitors', () => {
    const webhooks = plain(articles.webhooks);
    expect(webhooks).toMatch(/visitor/i);
    expect(webhooks).toMatch(/escape/i);
    expect(webhooks).toContain('settings → alerts');
  });

  it('says what a masked select shows in replay', () => {
    expect(plain(articles.replay)).toContain('first option');
  });

  it('links the live demo to anchors that exist', () => {
    expect(articles['live-demo']).toContain('mcp#list-reports');
    expect(articles['live-demo']).toContain('mcp#get-report');
    expect(articles['live-demo']).toContain('mcp#get-asset');
  });
});

describe('marketing copy', () => {
  const install = readMarketing('components/InstallSection.astro');

  it('sends the hostname to settings > install & domains > Allowed addresses', () => {
    const text = plain(install);
    expect(text).toContain('Add your site’s hostname under settings > install & domains > Allowed addresses.');
    expect(text).toContain('Allowed addresses');
    expect(text).not.toMatch(/Settings\s*(→|>)\s*Access/);
  });

  it('keeps the deferred script tag and no stale words', () => {
    expect(install).toContain('<script defer src="https://testosaurus.dev/testosaurus.js?v=@SDK_VERSION@"></script>');
    expect(install).not.toContain('saved in the project’s Domains');
  });
});

const OLD_SDK_LINE = "[testosaurus] could not load the project config: add this site's host under App settings, Installation, Allowed domains.";
const NEW_SDK_LINE = "[testosaurus] could not load the project config: add this site's host to the allowed addresses in settings → install & domains.";

describe('docs anchors', () => {
  const idsOf = (html: string): Set<string> => new Set([...collectHeadings(html).map((heading) => heading.id), ...[...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1])]);
  const idsByPage = new Map(Object.entries(articles).map(([name, html]) => [name, idsOf(html)] as const));
  const astroSources = import.meta.glob<string>('../../marketing/src/**/*.astro', { query: '?raw', import: 'default', eager: true });
  const consoleSources = Object.entries(import.meta.glob<string>('./dashboard-app/*.ts', { query: '?raw', import: 'default', eager: true })).filter(([path]) => !path.endsWith('.test.ts'));

  const sources: Array<[string, string]> = [
    ...Object.entries(articles).map(([name, html]): [string, string] => [`article ${name}`, html]),
    ['connect.md', read('public/docs/connect.md')],
    ['agent-skill.md', agentSkill],
    ...Object.entries(astroSources),
    ...consoleSources
  ];

  it('resolves every /docs/<page>#<id> link to an id of that article', () => {
    let checked = 0;
    for (const [name, text] of sources) {
      for (const match of text.matchAll(/\/docs\/([a-z0-9-]+)(?:\.html)?#([A-Za-z0-9_-]+)/g)) {
        const ids = idsByPage.get(match[1]);
        if (!ids) continue;
        checked += 1;
        expect(ids.has(match[2]), `${name} links /docs/${match[1]}#${match[2]}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(10);
    expect(sources.some(([name]) => name.endsWith('console-claim-views.ts'))).toBe(true);
    expect(sources.some(([name]) => name.endsWith('index.astro'))).toBe(true);
  });

  it('resolves every in-page #id link', () => {
    for (const [name, html] of Object.entries(articles)) {
      const ids = idsByPage.get(name)!;
      for (const match of html.matchAll(/href="#([^"]+)"/g)) expect(ids.has(match[1]), `${name} links #${match[1]}`).toBe(true);
    }
  });

  it('keeps the four links other pages depend on', () => {
    expect(idsByPage.get('dashboard')?.has('export')).toBe(true);
    expect(idsByPage.get('pricing')?.has('beta-invitation')).toBe(true);
    expect(idsByPage.get('quickstart')?.has('beta-invitation')).toBe(true);
    expect(idsByPage.get('quickstart')?.has('csp')).toBe(true);
  });
});

describe('console names', () => {
  const connectDoc = read('public/docs/connect.md');
  const install = readMarketing('components/InstallSection.astro');
  const landing = readMarketing('pages/index.astro');
  const faqAnswers = [...(/const faqs: Faq\[\] = \[[\s\S]*?\n\];/.exec(landing)?.[0] ?? '').matchAll(/answer: '((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
  const documents: Array<[string, string]> = [
    ...pages.map(([path, source]): [string, string] => [path, plain(source).replace(OLD_SDK_LINE, '')]),
    ['public/docs/connect.md', plain(connectDoc)],
    ['InstallSection.astro', plain(install)],
    ['index.astro FAQ', plain(faqAnswers.join('\n'))]
  ];
  const CLASSIC = /App settings|Project settings|Workspace settings|Feedback inbox|Usage (&|&amp;) billing|Usage page|AI (&|&amp;) routing|Issue routing|Public app tokens|Data export|Stops at limit|Overage billing|Switch account|the sidebar|Analysis failures|Add domain|Access: Triage|\bConnections\b|Installation\s*(→|&gt;|>)/;

  it('finds the landing FAQ answers', () => {
    expect(faqAnswers.length).toBeGreaterThanOrEqual(5);
  });

  it.each(documents)('%s names no classic dashboard place', (_name, text) => {
    expect(text).not.toMatch(CLASSIC);
  });

  it.each(documents)('%s says access key and allowed addresses, not management key or Allowed domains', (_name, text) => {
    expect(text).not.toMatch(/management[ -]keys?/i);
    expect(text).not.toMatch(/allowed domains/i);
  });

  it.each(documents)('%s spells analyze with a z', (_name, text) => {
    expect(text).not.toMatch(/\b(re-)?analys(e|ed|ing)\b/i);
  });

  it.each(documents)('%s does not call a dashboard card Connect your coding agent', (_name, text) => {
    expect(text).not.toMatch(/“Connect your coding agent”|"Connect your coding agent"|Connect your coding agent<\/strong> prompt|Connect your coding agent card/);
  });

  it('keeps the old SDK line only in troubleshooting', () => {
    expect(plain(articles.troubleshooting)).toContain(OLD_SDK_LINE);
    for (const [name, html] of Object.entries(articles)) if (name !== 'troubleshooting') expect(plain(html), name).not.toContain(OLD_SDK_LINE);
  });

  it('keeps project in docs prose and quotes console labels in the console case', () => {
    expect(plain(articles.webhooks)).toContain('Switch it per project');
    expect(plain(articles.webhooks)).not.toContain('Switch it per app');
    expect(plain(articles.dashboard)).toContain('custom categories');
    expect(plain(articles.dashboard)).not.toContain('Custom categories');
    expect(plain(articles.dashboard)).toContain('On Pro and Enterprise the page has one line per resource');
    expect(plain(articles.reports)).toContain('included AI analysis, then your AI credit');
  });

  it('names the monthly allowance included AI analysis in the dashboard articles only', () => {
    const allowance = /€[0-9.]+ (of )?AI credit|AI credit a month|monthly AI credit|AI credit \/ mo|included (AI )?credit/i;
    for (const name of ['dashboard', 'quickstart', 'reports', 'agents', 'troubleshooting', 'mcp']) expect(plain(articles[name]), name).not.toMatch(allowance);
    expect(plain(articles.dashboard)).toContain('included AI analysis');
    expect(plain(articles.quickstart)).toContain('included AI analysis');
  });
});

describe('troubleshooting quotes the SDK', () => {
  const troubleshooting = plain(articles.troubleshooting);
  const initSource = readSdk('init.ts');
  const submitFlow = readSdk('submit-flow.ts');
  const hint = /status === 403[^{]*\{\s*return (["'])([\s\S]*?)\1;/.exec(initSource)?.[2] ?? '';

  it('finds the 403 hint', () => {
    expect(hint).toContain('add this site');
  });

  it('quotes the line the SDK logs for a blocked host, and the line older cached bundles log', () => {
    expect(troubleshooting).toContain(`could not load the project config: ${hint}`);
    expect(troubleshooting).toContain(NEW_SDK_LINE);
    expect(troubleshooting).toContain(OLD_SDK_LINE);
  });

  it('prints one blocked-host sentence from the config loader and from the rejected report', () => {
    const rejected = /code === 'domain_mismatch'\) return (["'])([\s\S]*?)\1;/.exec(submitFlow)?.[2] ?? '';
    expect(hint).not.toBe('');
    expect(rejected).toBe(hint);
  });

  it('quotes the domain_mismatch hint when it quotes one', () => {
    const rejected = /code === 'domain_mismatch'\) return (["'])([\s\S]*?)\1;/.exec(submitFlow)?.[2] ?? '';
    expect(rejected).not.toBe('');
    if (troubleshooting.includes('add this site')) expect(troubleshooting).toContain(rejected);
  });
});
