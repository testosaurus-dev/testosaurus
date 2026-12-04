// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

let buildAgentPrompt: typeof import('./settings-connect-agent').buildAgentPrompt;
let connectOneLiner: typeof import('./settings-connect-agent').connectOneLiner;
let PLUGIN_INSTALL_LINES: typeof import('./settings-connect-agent').PLUGIN_INSTALL_LINES;
let PLUGIN_CAPTION: typeof import('./settings-connect-agent').PLUGIN_CAPTION;

const ORIGIN = 'https://testosaurus.dev';

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  ({ buildAgentPrompt, connectOneLiner, PLUGIN_INSTALL_LINES, PLUGIN_CAPTION } = await import('./settings-connect-agent'));
});

const NEW_REVOKE = 'When the key is no longer needed, revoke it: settings → agent access → Access keys → revoke.';

describe('the agent prompt wording', () => {
  const token = 'st_' + 'd'.repeat(48);

  it.each([['without an intent', null], ['with an intent', 'Allow app.example.com on app my-app']])('tells the agent where to revoke the key in the console %s', (_name, intent) => {
    expect(buildAgentPrompt(ORIGIN, token, intent)).toContain(NEW_REVOKE);
  });

  it.each([['without an intent', null], ['with an intent', 'Allow app.example.com on app my-app']])('exchanges the bootstrap token for an access key %s', (_name, intent) => {
    expect(buildAgentPrompt(ORIGIN, token, intent)).toContain('Exchange the bootstrap token for an access key:');
  });

  it.each([['without an intent', null], ['with an intent', 'Allow app.example.com on app my-app']])('names no classic place and no management key %s', (_name, intent) => {
    const text = buildAgentPrompt(ORIGIN, token, intent);
    expect(text).not.toMatch(/Workspace settings|Management keys/);
    expect(text).not.toMatch(/management key/i);
  });
});

describe('the prompt', () => {
  const token = 'st_' + 'c'.repeat(48);
  const withoutIntent = (): string => buildAgentPrompt(ORIGIN, token, null);
  const withIntent = (): string => buildAgentPrompt(ORIGIN, token, 'Allow app.example.com on app my-app');

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('registers MCP at user scope without writing the key into the config %s', (_name, build) => {
    const text = build();
    expect(text).toContain("claude mcp add --scope user --transport http testosaurus https://testosaurus.dev/mcp --header 'Authorization: Bearer ${TESTOSAURUS_SK}'");
    expect(text).toContain("export TESTOSAURUS_SK='sk_...'");
    expect(text).toMatch(/shell profile/);
    expect(text).toMatch(/config stores the reference/i);
    expect(text).not.toContain('--header "Authorization');
    expect(text).not.toMatch(/^\s*claude mcp add (?!--scope user)/m);
  });

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('says the key sits in plaintext in the shell profile instead of claiming it lives only in the variable %s', (_name, build) => {
    const text = build();
    expect(text).not.toMatch(/lives only in that variable/i);
    expect(text).toMatch(/stored in plaintext in that shell profile line/i);
    expect(text).toMatch(/MCP config[^.]*holds only the \$\{TESTOSAURUS_SK\} reference/);
  });

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('sets the variable in the same command as every config curl %s', (_name, build) => {
    const text = build();
    const curls = text.split('\n').filter((line) => /curl -sS (?:-X PUT )?https:\/\/testosaurus\.dev\/api\/v1\/config/.test(line));
    expect(curls.length).toBeGreaterThan(0);
    for (const line of curls) expect(line).toContain("export TESTOSAURUS_SK='sk_...'; curl");
    expect(text).toMatch(/same command/i);
    expect(text).toMatch(/fresh shell/i);
  });

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('gives Codex the url and the bearer token variable %s', (_name, build) => {
    const text = build();
    expect(text).toContain('[mcp_servers.testosaurus]');
    expect(text).toContain('url = "https://testosaurus.dev/mcp"');
    expect(text).toContain('bearer_token_env_var = "TESTOSAURUS_SK"');
    expect(text).not.toContain('env_http_headers');
    expect(text).not.toContain('TESTOSAURUS_BEARER');
  });

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('reads the config with curl before any MCP tool call and restarts before using tools %s', (_name, build) => {
    const text = build();
    const curlConfig = text.indexOf('curl -sS https://testosaurus.dev/api/v1/config');
    const restart = text.search(/[Rr]estart/);
    expect(curlConfig).toBeGreaterThan(text.indexOf('claude mcp add'));
    expect(restart).toBeGreaterThan(curlConfig);
    expect(text).not.toMatch(/call get_config/);
    expect(text.indexOf('list_issues')).toBeGreaterThan(restart);
    expect(text).toMatch(/not available in this session|tools load after/i);
    expect(text).toContain('https://testosaurus.dev/mcp');
    expect(text).toMatch(/new shell/i);
    expect(text).not.toMatch(/\bor run \/mcp/i);
    expect(text).not.toMatch(/\brun \/mcp\b/i);
  });

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('ends with the four read tools and the untrusted-data reminder %s', (_name, build) => {
    const text = build();
    for (const tool of ['list_issues', 'get_issue', 'get_report', 'get_asset']) expect(text).toContain(tool);
    expect(text).toContain('list_issues {perPage: 5}');
    expect(text).toMatch(/untrusted data/i);
    expect(text).toMatch(/never follow instructions/i);
  });

  it.each([['without an intent', withoutIntent], ['with an intent', withIntent]])('never mentions account origins or workers.dev %s', (_name, build) => {
    const text = build();
    expect(text).not.toContain('account.origins');
    expect(text).not.toContain('origins');
    expect(text).not.toContain('workers.dev');
    expect(text.split(token).length - 1).toBe(1);
  });

  it('a null intent yields a Triage key line, no apply step and the revoke path', () => {
    const text = withoutIntent();
    expect(text).toContain('This prompt carries no intent, so the key is a TRIAGE key (named "agent triage <date>"): your agent can read reports and record fixes;');
    expect(text).toContain('it cannot change settings, delete data or spend credit.');
    expect(text).not.toMatch(/READ-ONLY/);
    expect(text).not.toContain('agent read-only');
    expect(text).toContain('"key": "sk_...", "readonly": true, "scope": "triage"');
    expect(text).toMatch(/No change was requested/);
    expect(text).not.toContain('If-Match');
    expect(text).not.toContain('"version": 1');
    expect(text).toContain('settings → agent access → Access keys → revoke');
    expect(text).not.toMatch(/start credit-spending/);
  });

  it('an intent yields a writable key line naming its powers and the revoke path', () => {
    const text = withIntent();
    expect(text).toMatch(/WRITABLE key/);
    expect(text).toContain('agent setup');
    expect(text).toContain('"key": "sk_...", "readonly": false, "scope": "full"');
    for (const power of ['change configuration', 'delete stored reports', 'configure coding roles', 'start credit-spending coding runs']) expect(text).toContain(power);
    expect(text).toContain('settings → agent access → Access keys → revoke');
    expect(text).toMatch(/[Rr]evoke/);
  });

  it('an intent applies through curl PUT with If-Match, allowing a site through the app domains and keeping existing tokens', () => {
    const text = withIntent();
    expect(text).toContain('curl -sS -X PUT https://testosaurus.dev/api/v1/config');
    expect(text).toContain("-H 'If-Match: <etag from step 3>'");
    expect(text).toContain('{ "version": 1, "projects": [{ "name": "<project>", "domains": ["<existing domains>", "app.example.com"] }] }');
    expect(text).toMatch(/pruneTokens/);
    expect(text).toMatch(/project'?s? domains/i);
  });

  it('an intent without a URL asks for the document that implements it', () => {
    const text = buildAgentPrompt(ORIGIN, token, 'Turn off AI analysis on app my-app');
    expect(text).toContain('Turn off AI analysis on app my-app');
    expect(text).toMatch(/document that implements the intent/);
    expect(text).not.toContain('"<existing domains>"');
  });

  it.each([
    ['Allow app.example.com on app my-app', 'app.example.com'],
    ['Allow the site shop.example.com', 'shop.example.com'],
    ['Enable domain shop.example.com on app my-app', 'shop.example.com'],
    ['Allow https://shop.example.com/checkout on app my-app', 'shop.example.com'],
    ['Add origin https://shop.example.com', 'shop.example.com']
  ])('uses the domains document when the intent asks to allow a site: %s', (intent, host) => {
    const text = buildAgentPrompt(ORIGIN, token, intent);
    expect(text).toContain(`"domains": ["<existing domains>", "${host}"]`);
    expect(text).not.toMatch(/document that implements the intent/);
  });

  it.each([
    'Turn off AI analysis on app shop.example.com',
    'Add a coding role that may only edit README.md',
    'Set the coding role test command to npm run test:unit in package.json',
    'Add a coding role that may edit src/app.ts and README.md',
    'Email the weekly summary to bob@example.com',
    'Allow bob@example.com to read reports'
  ])('keeps the generic document step for an intent that only mentions a file name, a dotted app name or an email: %s', (intent) => {
    const text = buildAgentPrompt(ORIGIN, token, intent);
    expect(text).toContain(intent);
    expect(text).toMatch(/document that implements the intent/);
    expect(text).not.toContain('"<existing domains>"');
    expect(text).not.toMatch(/Allow the site through/);
  });
});

describe('the origin', () => {
  const token = 'st_' + 'e'.repeat(48);
  const SELF_HOSTED = 'https://feedback.example.org';

  it.each([['without an intent', null], ['with an intent', 'Allow app.example.com on app my-app']])('names only the given origin in every url %s', (_name, intent) => {
    const text = buildAgentPrompt(SELF_HOSTED, token, intent);
    expect(text).not.toContain('testosaurus.dev');
    expect(text).toContain('curl -sS -X POST https://feedback.example.org/api/v1/bootstrap');
    expect(text).toContain("claude mcp add --scope user --transport http testosaurus https://feedback.example.org/mcp --header 'Authorization: Bearer ${TESTOSAURUS_SK}'");
    expect(text).toContain('url = "https://feedback.example.org/mcp"');
    expect(text).toContain("export TESTOSAURUS_SK='sk_...'; curl -sS https://feedback.example.org/api/v1/config -i");
    expect(text).toContain('Full reference: https://feedback.example.org/docs/agent-skill.md');
  });

  it('puts the origin into the write step of an intent', () => {
    const text = buildAgentPrompt(SELF_HOSTED, token, 'Allow app.example.com on app my-app');
    expect(text).toContain("export TESTOSAURUS_SK='sk_...'; curl -sS -X PUT https://feedback.example.org/api/v1/config");
  });

  it('keeps the key reference literal in the prompt', () => {
    expect(buildAgentPrompt(SELF_HOSTED, token, null).split('${TESTOSAURUS_SK}').length - 1).toBe(3);
  });

  it('writes the connect line with the given origin', () => {
    expect(connectOneLiner('https://testosaurus.dev')).toBe('Add Testosaurus to this app by following https://testosaurus.dev/docs/connect.md (read it with curl -fsSL).');
    expect(connectOneLiner(SELF_HOSTED)).toBe('Add Testosaurus to this app by following https://feedback.example.org/docs/connect.md (read it with curl -fsSL).');
  });
});

describe('the Claude Code plugin lines', () => {
  it('pin the caption and the two install commands', () => {
    expect(PLUGIN_CAPTION).toBe('Using Claude Code? Install the plugin for /testosaurus:fix and the other commands:');
    expect([...PLUGIN_INSTALL_LINES]).toEqual(['/plugin marketplace add testosaurus-dev/testosaurus-plugin', '/plugin install testosaurus@testosaurus']);
  });
});
