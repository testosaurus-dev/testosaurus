import { afterEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('..', import.meta.url));
const doc = readFileSync(join(serverRoot, 'public/docs/connect.md'), 'utf8');
const skill = readFileSync(join(serverRoot, 'public/docs/agent-skill.md'), 'utf8');
const integrityScript = join(serverRoot, 'scripts', 'check-public-integrity.mjs');

const CLIENTS = ['claude-code', 'codex', 'cursor', 'other'];
const FRAMEWORKS = ['next-app', 'next-pages', 'vite', 'html', 'other'];
const ERROR_CODES = ['invalid_request', 'rate_limited', 'temporarily_unavailable', 'authorization_pending', 'slow_down', 'access_denied', 'expired_token', 'invalid_grant', 'server_error'];
const PRODUCTION = 'https://testosaurus.dev';
const KEY = `sk_${'a1b2c3d4'.repeat(6)}`;
const DEVICE_CODE = `dc_${'0123456789abcdef'.repeat(3)}`;

function section(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}`);
  if (start === -1) return '';
  const rest = text.slice(start + 1);
  const next = rest.indexOf('\n## ', 3);
  return next === -1 ? rest : rest.slice(0, next);
}

function shellBlocks(text: string): string[] {
  return [...text.matchAll(/```sh\n([\s\S]*?)```/g)].map((match) => match[1]);
}

const waitBlock = (/<!-- smoke:wait -->\s*```sh\n([\s\S]*?)```\s*<!-- \/smoke:wait -->/.exec(doc)?.[1] ?? '');
const startBlock = shellBlocks(section(doc, '2. Start the connection'))[0] ?? '';
const hostLines = (/^TS=.*\n^case .*$/m.exec(startBlock)?.[0] ?? '');

interface Shell {
  code: number;
  stdout: string;
  stderr: string;
}

const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

function runShell(shell: string, script: string, env: Record<string, string>): Promise<Shell> {
  const exports = Object.entries(env).map(([name, value]) => `export ${name}=${quote(value)}`);
  const prelude = ['unset TESTOSAURUS_CONNECT_HOST', ...exports].join('\n');
  return new Promise((resolve) => {
    execFile(shell, ['-c', `${prelude}\n${script}`], (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, stdout, stderr });
    });
  });
}

async function modeOf(path: string): Promise<string> {
  return (await runShell('bash', `stat -c %a ${quote(path)}`, {})).stdout.trim();
}

async function exists(path: string): Promise<boolean> {
  return (await runShell('bash', `[ -e ${quote(path)} ]`, {})).code === 0;
}

interface Recorded {
  method: string;
  url: string;
  body: string;
}

interface RequestStream {
  method?: string;
  url?: string;
  on(event: 'data' | 'end', listener: (chunk: Uint8Array) => void): void;
}

const servers: Server[] = [];
const dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'connect-doc-'));
  dirs.push(dir);
  return dir;
}

async function serve(answers: Array<{ status: number; body: string }>): Promise<{ origin: string; seen: Recorded[] }> {
  const seen: Recorded[] = [];
  let index = 0;
  const server = createServer((incoming, response) => {
    const request = incoming as unknown as RequestStream;
    const decoder = new TextDecoder();
    let body = '';
    request.on('data', (chunk) => {
      body += decoder.decode(chunk, { stream: true });
    });
    request.on('end', () => {
      seen.push({ method: request.method ?? '', url: request.url ?? '', body });
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      response.writeHead(answer.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(answer.body);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const startAnswer = JSON.stringify({
  device_code: DEVICE_CODE,
  user_code: 'BCDF-GHJK',
  verification_uri: 'http://127.0.0.1:1/connect',
  verification_uri_complete: 'http://127.0.0.1:1/connect?code=BCDF-GHJK&agent=claude-code',
  expires_in: 900,
  interval: 1
});

const connectedAnswer = JSON.stringify({
  status: 'connected',
  account: { email: 'you@example.com', plan: 'Free' },
  project: { id: 'p1', name: 'my-app', created: true, domains: ['localhost'], dashboard_url: 'http://127.0.0.1:1/dashboard/?project=p1' },
  widget: { endpoint: 'http://127.0.0.1:1', app_token: 'pk_…', script_url: 'http://127.0.0.1:1/testosaurus.js?v=0e2e4b4a5f9f', snippet: '<script>x</script>' },
  management_key: { key: KEY, id: 'k1', name: 'Claude Code on box · my-app', scope: 'triage' },
  mcp: { url: 'http://127.0.0.1:1/mcp' },
  docs: 'http://127.0.0.1:1/docs/connect.md'
});

async function prepareFolder(home: string): Promise<void> {
  const folder = join(home, '.cache', 'testosaurus-connect');
  await mkdir(folder, { recursive: true });
  await runShell('bash', `chmod 700 ${quote(folder)}`, {});
  await writeFile(join(folder, 'start.json'), startAnswer);
}

describe('connect.md', () => {
  it('has the instruction sections in order', () => {
    const headings = [...doc.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(headings).toEqual(['Rules', '1. Look at the app', '2. Start the connection', '3. Wait for approval', '4. Read the result', '5. Connect yourself', '6. Add the widget', '7. Finish', 'Reference']);
  });

  it('names both endpoints and every error code the routes answer', () => {
    expect(doc).toContain('/api/v1/connect');
    expect(doc).toContain('/api/v1/connect/token');
    const reference = section(doc, 'Reference');
    for (const code of ERROR_CODES) expect(reference, code).toContain(code);
  });

  it('mentions no error code the routes do not answer', () => {
    const named = new Set<string>();
    for (const match of doc.matchAll(/"error":\s*"([a-z_]+)"/g)) named.add(match[1]);
    for (const match of section(doc, 'Reference').matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) named.add(match[1]);
    for (const match of section(doc, '3. Wait for approval').matchAll(/^\| `([a-z_]+)` \|/gm)) named.add(match[1]);
    for (const name of named) {
      if (['device_name', 'user_code', 'device_code', 'verification_uri', 'verification_uri_complete', 'expires_in', 'error_description', 'app_token', 'script_url', 'dashboard_url', 'management_key', 'connected', 'waiting', 'no_key'].includes(name)) continue;
      expect(ERROR_CODES, name).toContain(name);
    }
  });

  it('lists exactly the clients and frameworks the start route accepts', () => {
    const clients = /Set `client` to ([^.]*)\./.exec(section(doc, '2. Start the connection'))?.[1] ?? '';
    expect([...clients.matchAll(/`([a-z-]+)`/g)].map((match) => match[1]).sort()).toEqual([...CLIENTS].sort());
    const frameworks = /- `framework`: ([^\n]*)/.exec(section(doc, '1. Look at the app'))?.[1] ?? '';
    expect([...frameworks.matchAll(/`([a-z-]+)`/g)].map((match) => match[1]).sort()).toEqual([...FRAMEWORKS].sort());
  });

  it('sends requests only to testosaurus.dev, apart from one validated loopback test hook', () => {
    const urls = new Set([...doc.matchAll(/https?:\/\/[^\s"'`)<>{}\\;]+/g)].map((match) => match[0].replace(/[.,;:]+$/, '')));
    for (const url of urls) {
      if (url.startsWith(`${PRODUCTION}/`) || url === PRODUCTION) continue;
      expect(['http://127.0.0.1:8787', 'http://127.0.0.1'], url).toContain(url);
    }
    expect(doc.match(/TESTOSAURUS_CONNECT_HOST:-/g)?.length).toBe(shellBlocks(doc).filter((block) => block.includes('"$TS')).length);
    expect(doc).not.toMatch(/workers\.dev/);
  });

  it('builds every request URL from the host variable', () => {
    for (const block of shellBlocks(doc)) {
      expect(block, block).not.toMatch(new RegExp(`${PRODUCTION.replace(/\./g, '\\.')}/(api|mcp)`));
    }
  });

  it('keeps secrets out of the page', () => {
    expect(doc).not.toMatch(/pk_[0-9a-f]{48}/);
    expect(doc).not.toMatch(/sk_[0-9a-f]{48}/);
    expect(doc).not.toMatch(/dc_[0-9a-f]{48}/);
    expect(doc).not.toMatch(/claude plugin|marketplace|\/testosaurus:/);
    expect(doc).not.toMatch(/curl[^\n]*\|\s*(ba|z)?sh/);
  });

  it('never prints the key, the device code or the raw answers', () => {
    for (const block of shellBlocks(doc)) {
      for (const line of block.split('\n')) {
        if (/^\s*(cat|echo|printf|head|tail|less|more)\b/.test(line)) {
          expect(line, line).toMatch(/public\.json|"\$STATE"/);
        }
      }
    }
    expect(doc).toContain('Never run `cat` on `key.txt` or `start.json`');
  });

  it('keeps the private folder at 0700 and its files at 0600', () => {
    expect(doc).toContain('chmod 700 ~/.cache/testosaurus-connect');
    expect(startBlock).toContain('umask 077');
    expect(waitBlock).toContain('umask 077');
  });

  it('wraps the wait loop once between the smoke markers', () => {
    expect(doc.match(/<!-- smoke:wait -->/g)).toHaveLength(1);
    expect(doc.match(/<!-- \/smoke:wait -->/g)).toHaveLength(1);
    expect(waitBlock).toContain('/api/v1/connect/token');
    expect(section(doc, '3. Wait for approval').indexOf('<!-- smoke:wait -->')).toBeLessThan(section(doc, '3. Wait for approval').indexOf('<!-- /smoke:wait -->'));
  });

  it('offers claude mcp add as the Claude Code path and says where the key lands', () => {
    const connect = section(doc, '5. Connect yourself');
    expect(connect).toMatch(/claude mcp add --scope user --transport http testosaurus "\$TS\/mcp"/);
    expect(connect).toContain('~/.claude.json');
    expect(connect).toMatch(/plain text/i);
    expect(connect).toContain('/mcp__testosaurus__fix_top_issue');
    const finish = section(doc, '7. Finish');
    expect(finish).toContain('In a new session, run /mcp__testosaurus__fix_top_issue');
    expect(finish).toContain('Restart Codex from a new shell and ask it to fix the top Testosaurus issue');
  });

  it('makes the agent confirm the account with the human before it stores the key or edits a file', () => {
    const read = section(doc, '4. Read the result');
    expect(read).toMatch(/Before step 5, before you store the key anywhere and before you change any file/);
    expect(read).toContain('<account.email>');
    expect(read).toContain('<project.name>');
    expect(read).toMatch(/then stop and wait for their answer/);
    expect(read).toMatch(/Do not go on until the human has answered/);
    expect(read).toMatch(/Only a clear yes lets you continue to step 5/);
    expect(read).toMatch(/If they say no, or are unsure, stop: delete `key\.txt` and `public\.json`/);
    expect(read).toContain('rm -f ~/.cache/testosaurus-connect/key.txt ~/.cache/testosaurus-connect/public.json');
    expect(read).toContain('never print the key');
    expect(read.indexOf('Is that your Testosaurus account?')).toBeLessThan(read.indexOf('rm -f'));
    expect(doc.indexOf('Is that your Testosaurus account?')).toBeLessThan(doc.indexOf('## 5. Connect yourself'));
    expect(section(doc, '5. Connect yourself')).not.toContain('Is that your Testosaurus account?');
  });

  it('asks the account question with the full email and whether the project is new or existing', () => {
    const read = section(doc, '4. Read the result');
    expect(read).toContain('Testosaurus says this was approved on the account <account.email> (<account.plan> plan), for the <new|existing> project <project.name>.');
    expect(read).toContain('Is that your Testosaurus account? Reply yes to continue. If it is not, reply no and I will stop.');
    expect(read).toContain('Write `new` when `project.created` is true, otherwise `existing`.');
    expect(read).toContain('`account` (`email`, the full address of the account that approved, and `plan`)');
    expect(read).not.toMatch(/shortened/i);
    expect(section(doc, '7. Finish')).toContain('Account:  you@example.com (Free plan)');
    expect(doc).not.toContain('…@');
  });

  it('tells the human to sign out of the wrong account on a no, and gives no advice about revoking the key', () => {
    const read = section(doc, '4. Read the result');
    expect(read).toContain('Your browser is signed in to an account that isn\'t yours. Sign out there with "switch account" under the approval, then ask me to connect again.');
    expect(read).toContain('Then delete the rest of the private folder (step 7), never print the key, and tell the human exactly:');
    expect(read).not.toMatch(/revoke/i);
    expect(read.indexOf('rm -f')).toBeLessThan(read.indexOf("Your browser is signed in to an account that isn't yours."));
  });

  it('asks the human to confirm the email in the same browser', () => {
    const start = section(doc, '2. Start the connection');
    expect(start).toContain('2. Sign up or sign in, and confirm your email in this same browser if asked.');
    expect(start).not.toContain('confirm your email if asked');
  });

  it('gets the device name from hostname with a uname fallback', () => {
    const start = section(doc, '2. Start the connection');
    expect(start).toContain('`hostname 2>/dev/null || uname -n`');
    expect(start).not.toMatch(/output of `hostname`/);
  });

  it('builds every MCP URL from the host variable and reads no host from public.json', () => {
    const connect = section(doc, '5. Connect yourself');
    expect(connect).not.toContain('mcp.url');
    expect(section(doc, '4. Read the result')).not.toContain('mcp.url');
    expect(connect).toContain('url = "$TS/mcp"');
    expect(connect).toContain('use the URL `"$TS/mcp"`');
    expect(connect).not.toContain('MCP_URL');
  });

  it.each(['bash', 'sh'])('writes the Codex block with the production URL under %s, once', async (shell) => {
    const block = shellBlocks(section(doc, '5. Connect yourself')).find((candidate) => candidate.includes('~/.codex/config.toml')) ?? '';
    expect(block).toContain(hostLines);
    const home = await tempDir();
    const first = await runShell(shell, block, { HOME: home });
    expect(first.code).toBe(0);
    await runShell(shell, block, { HOME: home });
    const config = await readFile(join(home, '.codex', 'config.toml'), 'utf8');
    expect(config).toBe(`[mcp_servers.testosaurus]\nurl = "${PRODUCTION}/mcp"\nbearer_token_env_var = "TESTOSAURUS_SK"\n`);
  });

  it('writes the Codex block with a loopback test host', async () => {
    const block = shellBlocks(section(doc, '5. Connect yourself')).find((candidate) => candidate.includes('~/.codex/config.toml')) ?? '';
    const home = await tempDir();
    await runShell('bash', block, { HOME: home, TESTOSAURUS_CONNECT_HOST: 'http://127.0.0.1:8787' });
    expect(await readFile(join(home, '.codex', 'config.toml'), 'utf8')).toContain('url = "http://127.0.0.1:8787/mcp"');
  });

  it('deletes only key.txt and public.json with the refuse command', async () => {
    const block = shellBlocks(section(doc, '4. Read the result')).find((candidate) => candidate.includes('rm -f')) ?? '';
    const home = await tempDir();
    await prepareFolder(home);
    const folder = join(home, '.cache', 'testosaurus-connect');
    await writeFile(join(folder, 'key.txt'), KEY);
    await writeFile(join(folder, 'public.json'), '{}');
    const result = await runShell('bash', block, { HOME: home });
    expect(result.code).toBe(0);
    expect(await exists(join(folder, 'key.txt'))).toBe(false);
    expect(await exists(join(folder, 'public.json'))).toBe(false);
    expect(await exists(join(folder, 'start.json'))).toBe(true);
  });

  it('says the connection has the Triage scope and what that allows', () => {
    expect(doc).toMatch(/\*\*Triage\*\* scope/);
    expect(doc).toMatch(/cannot change settings, delete data or spend credit/);
  });

  it('passes check-public-integrity --links', async () => {
    const root = await tempDir();
    const publicRoot = join(root, 'public');
    await mkdir(join(publicRoot, 'assets'), { recursive: true });
    await mkdir(join(root, 'none'), { recursive: true });
    await runShell('bash', `cp -r ${quote(join(serverRoot, 'public', 'docs'))} ${quote(join(publicRoot, 'docs'))} && cp ${quote(join(serverRoot, 'public', 'assets', 'demo-widget.js'))} ${quote(join(publicRoot, 'assets', 'demo-widget.js'))}`, {});
    const result = await new Promise<{ code: number; output: string }>((resolve) => {
      execFile(execPath, [integrityScript, '--public', publicRoot, '--marketing', join(root, 'none'), '--links'], (error, stdout, stderr) => {
        resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` });
      });
    });
    expect(result.output).not.toContain('FAIL');
    expect(result.code).toBe(0);
  });
});

describe('connect.md host variable', () => {
  const cases: Array<[string, string | undefined, string]> = [
    ['no override', undefined, PRODUCTION],
    ['an empty override', '', PRODUCTION],
    ['the local smoke server', 'http://127.0.0.1:8787', 'http://127.0.0.1:8787'],
    ['another local port', 'http://127.0.0.1:41999', 'http://127.0.0.1:41999'],
    ['another host', 'https://evil.example', PRODUCTION],
    ['http on another host', 'http://evil.example', PRODUCTION],
    ['a userinfo trick', 'http://127.0.0.1:8787@evil.example', PRODUCTION],
    ['a lookalike host', 'http://127.0.0.1.evil.example:80', PRODUCTION],
    ['a path after the port', 'http://127.0.0.1:8787/x', PRODUCTION],
    ['a missing port', 'http://127.0.0.1:', PRODUCTION],
    ['https on loopback', 'https://127.0.0.1:8787', PRODUCTION],
    ['localhost by name', 'http://localhost:8787', PRODUCTION],
    ['a space and a second host', 'http://127.0.0.1:8787 http://evil.example', PRODUCTION],
    ['a newline', 'http://127.0.0.1:8787\nevil', PRODUCTION]
  ];

  it('is two lines at the top of the start command', () => {
    expect(hostLines.split('\n')).toHaveLength(2);
    expect(hostLines).toContain('${TESTOSAURUS_CONNECT_HOST:-https://testosaurus.dev}');
  });

  it.each(['bash', 'sh'])('selects the host under %s', async (shell) => {
    for (const [name, override, expected] of cases) {
      const env: Record<string, string> = override === undefined ? {} : { TESTOSAURUS_CONNECT_HOST: override };
      const result = await runShell(shell, `${hostLines}\nprintf '%s' "$TS"`, env);
      expect(result.stdout, name).toBe(expected);
    }
  });

  it('uses the same two lines in every block that sends a request', () => {
    const blocks = shellBlocks(doc).filter((block) => block.includes('"$TS'));
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    for (const block of blocks) expect(block, block).toContain(hostLines);
  });

  it('says the override is a loopback test hook that an agent must never set', () => {
    const rules = section(doc, 'Rules');
    expect(rules).toContain('TESTOSAURUS_CONNECT_HOST');
    expect(rules).toMatch(/never set/i);
    expect(rules).toMatch(/loopback/i);
  });
});

describe('connect.md commands against a local server', () => {
  it('starts a connection and prints only the safe fields', async () => {
    const { origin, seen } = await serve([{ status: 200, body: startAnswer }]);
    const home = await tempDir();
    const result = await runShell('bash', startBlock, { HOME: home, TESTOSAURUS_CONNECT_HOST: origin });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('HTTP 200');
    expect(result.stdout).toContain('"user_code":"BCDF-GHJK"');
    expect(result.stdout).toContain('"verification_uri_complete"');
    expect(result.stdout).not.toContain(DEVICE_CODE);
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe('POST');
    expect(seen[0].url).toBe('/api/v1/connect');
    expect(JSON.parse(seen[0].body)).toMatchObject({ client: 'claude-code', app: { framework: 'next-app' } });
    const folder = join(home, '.cache', 'testosaurus-connect');
    expect(await modeOf(folder)).toBe('700');
    expect(await modeOf(join(folder, 'start.json'))).toBe('600');
  });

  it('prints the error text of a refused start', async () => {
    const { origin } = await serve([{ status: 400, body: '{"error":"invalid_request","error_description":"app.domains[1]: *.vercel.app is not a valid host. Hosts only, no port or path, no wildcards."}' }]);
    const home = await tempDir();
    const result = await runShell('bash', startBlock, { HOME: home, TESTOSAURUS_CONNECT_HOST: origin });
    expect(result.stdout).toContain('HTTP 400');
    expect(result.stdout).toContain('"error":"invalid_request"');
    expect(result.stdout).toContain('"error_description":"app.domains[1]: *.vercel.app is not a valid host. Hosts only, no port or path, no wildcards."');
  });

  it('waits, saves the key to key.txt and redacts it from public.json', async () => {
    const pending = { status: 400, body: '{"error":"authorization_pending","error_description":"Waiting for approval in the browser."}' };
    const { origin, seen } = await serve([pending, { status: 503, body: '{"error":"temporarily_unavailable"}' }, { status: 200, body: connectedAnswer }]);
    const home = await tempDir();
    await prepareFolder(home);
    const result = await runShell('bash', waitBlock, { HOME: home, TESTOSAURUS_CONNECT_HOST: origin });
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe('connected');
    expect(result.stdout).not.toContain(KEY);
    expect(result.stderr).not.toContain(KEY);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    for (const call of seen) {
      expect(call.url).toBe('/api/v1/connect/token');
      expect(JSON.parse(call.body)).toEqual({ device_code: DEVICE_CODE });
    }
    const folder = join(home, '.cache', 'testosaurus-connect');
    expect((await readFile(join(folder, 'key.txt'), 'utf8')).trim()).toBe(KEY);
    expect(await modeOf(join(folder, 'key.txt'))).toBe('600');
    const publicJson = await readFile(join(folder, 'public.json'), 'utf8');
    expect(publicJson).not.toContain('sk_');
    expect(publicJson).toContain('"key":"saved in key.txt"');
    expect(JSON.parse(publicJson).management_key.scope).toBe('triage');
    expect(await modeOf(join(folder, 'public.json'))).toBe('600');
    expect(await exists(join(folder, 'answer.json'))).toBe(false);
  });

  it.each([
    ['access_denied', '{"error":"access_denied"}'],
    ['expired_token', '{"error":"expired_token"}'],
    ['invalid_grant', '{"error":"invalid_grant","error_description":"This connect request was already completed."}']
  ])('prints %s and stops', async (word, body) => {
    const { origin } = await serve([{ status: 400, body }]);
    const home = await tempDir();
    await prepareFolder(home);
    const result = await runShell('bash', waitBlock, { HOME: home, TESTOSAURUS_CONNECT_HOST: origin });
    expect(result.stdout.trim()).toBe(word);
    expect(await exists(join(home, '.cache', 'testosaurus-connect', 'key.txt'))).toBe(false);
  });

  it('prints no_key and deletes public.json when a secret would survive redaction', async () => {
    const { origin } = await serve([{ status: 200, body: JSON.stringify({ status: 'connected', management_key: { key: KEY }, note: `sk_${'f'.repeat(20)}` }) }]);
    const home = await tempDir();
    await prepareFolder(home);
    const result = await runShell('bash', waitBlock, { HOME: home, TESTOSAURUS_CONNECT_HOST: origin });
    expect(result.stdout.trim()).toBe('no_key');
    expect(await exists(join(home, '.cache', 'testosaurus-connect', 'public.json'))).toBe(false);
  });

  it('prints no_key when a 200 carries no key', async () => {
    const { origin } = await serve([{ status: 200, body: '{"status":"connected"}' }]);
    const home = await tempDir();
    await prepareFolder(home);
    const result = await runShell('bash', waitBlock, { HOME: home, TESTOSAURUS_CONNECT_HOST: origin });
    expect(result.stdout.trim()).toBe('no_key');
  });

  it('sends the device code on stdin and never in a curl argument', async () => {
    const home = await tempDir();
    await prepareFolder(home);
    const stub = 'curl() { printf "%s\\n" "$@" >> "$HOME/argv"; cat > "$HOME/stdin"; return 7; }';
    const script = `${stub}\n${waitBlock.replace('END=$(( $(date +%s) + 540 ))', 'END=$(( $(date +%s) + 1 ))')}`;
    await runShell('bash', script, { HOME: home });
    expect(await readFile(join(home, 'argv'), 'utf8')).not.toContain(DEVICE_CODE);
    expect(JSON.parse(await readFile(join(home, 'stdin'), 'utf8'))).toEqual({ device_code: DEVICE_CODE });
    expect(waitBlock).not.toMatch(/(^|\s)-d\s/m);
    expect(waitBlock).not.toMatch(/curl[^|]*\$DC/);
  });

  it('keeps the production host for an override that is not loopback, without touching the network', async () => {
    const { origin, seen } = await serve([{ status: 200, body: connectedAnswer }]);
    const home = await tempDir();
    await prepareFolder(home);
    const stub = 'curl() { for argument in "$@"; do case "$argument" in http*) printf "%s\\n" "$argument" >> "$HOME/requested-urls" ;; esac; done; return 7; }';
    const script = `${stub}\n${waitBlock.replace('END=$(( $(date +%s) + 540 ))', 'END=$(( $(date +%s) + 1 ))')}`;
    await runShell('bash', script, { HOME: home, TESTOSAURUS_CONNECT_HOST: `${origin}@127.0.0.2.invalid` });
    expect(seen).toHaveLength(0);
    expect((await readFile(join(home, 'requested-urls'), 'utf8')).trim().split('\n')).toEqual([`${PRODUCTION}/api/v1/connect/token`]);
  });
});

describe('connect.md sed expressions', () => {
  it('extract and redact the key from a one-line answer', async () => {
    const lines = waitBlock.split('\n').map((line) => line.trim());
    const extract = lines.find((line) => line.startsWith('sed') && line.endsWith('> key.txt')) ?? '';
    const redact = lines.find((line) => line.startsWith('sed') && line.endsWith('> public.json')) ?? '';
    expect(extract).not.toBe('');
    expect(redact).not.toBe('');
    const dir = await tempDir();
    await writeFile(join(dir, 'answer.json'), connectedAnswer);
    const script = `cd ${quote(dir)} && ${extract} && ${redact} && cat key.txt && echo && cat public.json`;
    const result = await runShell('bash', script, {});
    expect(result.stdout.split('\n')[0]).toBe(KEY);
    expect(result.stdout.slice(KEY.length)).not.toContain('sk_');
    expect(result.stdout).toContain('"key":"saved in key.txt"');
  });

  it('redacts every key in the answer, however many times it appears', async () => {
    const lines = waitBlock.split('\n').map((line) => line.trim());
    const redact = lines.find((line) => line.startsWith('sed') && line.endsWith('> public.json')) ?? '';
    const dir = await tempDir();
    await writeFile(join(dir, 'answer.json'), `{"management_key":{"key":"${KEY}"},"x":{"key":"${KEY}"},"y":"${KEY}"}`);
    const result = await runShell('bash', `cd ${quote(dir)} && ${redact} && cat public.json`, {});
    expect(result.stdout).not.toContain('sk_');
  });
});

describe('agent-skill.md connect flow section', () => {
  const connectSection = section(skill, 'Connect flow (preferred for a new app)');

  it('sits before the auth model and links connect.md', () => {
    expect(connectSection).not.toBe('');
    expect(skill.indexOf('## Connect flow (preferred for a new app)')).toBeLessThan(skill.indexOf('## Auth model'));
    expect(connectSection).toContain('/docs/connect.md');
  });

  it('names the endpoints, the states and the Triage scope', () => {
    expect(connectSection).toContain('POST /api/v1/connect');
    expect(connectSection).toContain('POST /api/v1/connect/token');
    for (const code of ERROR_CODES) expect(connectSection, code).toContain(code);
    expect(connectSection).toContain('Triage');
    expect(connectSection).toMatch(/once/);
  });

  it('lists the clients and frameworks', () => {
    for (const value of [...CLIENTS, ...FRAMEWORKS]) expect(connectSection, value).toContain(`\`${value}\``);
  });
});

describe('agent-skill.md card name', () => {
  it("names the console's agent access page", () => {
    expect(skill).not.toContain('Connect an agent');
    expect(skill).toContain('**settings → agent access → Access keys**');
    expect(skill).toContain('the dashboard\'s one-time setup prompt renders');
    expect(skill).toContain('click "generate prompt"');
  });
});

describe('agent-skill.md bootstrap default', () => {
  it('says a bootstrap without an intent yields a Triage key', () => {
    const row = skill.split('\n').find((line) => line.startsWith('| `st_…` |')) ?? '';
    expect(row).toMatch(/without an intent it yields a \*\*Triage\*\* key/);
    expect(row).not.toMatch(/read-only/);
    expect(skill).not.toContain('agent read-only <date>');
    expect(skill).toContain('agent triage <date>');
  });

  it('documents the scope field of the bootstrap answer', () => {
    expect(skill).toMatch(/\{ "key": "sk_\.\.\.", "readonly": true, "scope": "triage", "account"/);
    expect(skill).toMatch(/`scope` is `triage`[^.]*`full`/);
  });

  it('renders the no-intent prompt text as a Triage key', () => {
    expect(skill).toContain('This prompt carries no intent, so the key is a TRIAGE key (named "agent triage <date>"): your agent can read reports and record fixes; it cannot change settings, delete data or spend credit.');
    expect(skill).not.toMatch(/mints a read-only\s+key/);
  });
});
