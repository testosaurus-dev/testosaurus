import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

interface RunnerFile {
  path: string;
  content: string | null;
}

interface RunnerTest {
  command: string;
  exitCode: number;
  output: string;
}

interface RunnerResult {
  status: 'completed' | 'failed';
  summary: string;
  files: RunnerFile[];
  tests: RunnerTest[];
}

interface CommandRequest {
  workspace: string;
  command: string;
  network: boolean;
}

interface CommandResult {
  exitCode: number;
  output: string;
}

interface RunnerModule {
  runCodingSession: (options: {
    cwd: string;
    runId: string;
    githubRunId: string;
    oidcToken: string;
    apiBase: string;
    executeCommand: (request: CommandRequest) => Promise<CommandResult>;
    fetchImpl: (url: string, init: RequestInit) => Promise<Response>;
  }) => Promise<RunnerResult>;
  containerCommand: (workspace: string, command: string, network: boolean, name: string) => { file: string; args: string[] };
}

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface GatewayMessage {
  role: string;
  content?: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

type Step = (messages: GatewayMessage[]) => GatewayMessage;

const RUN_ID = 'run-1';
const REPORT_SECRET = 'TESTER-STEERED-REPORT-TEXT';
const NUDGE = 'Respond only by calling one of the supplied tools; call finish when complete.';

let runner: RunnerModule;
let callCounter = 0;
const cleanup: string[] = [];

beforeAll(async () => {
  runner = (await import(/* @vite-ignore */ new URL('../public/coding-runner.mjs', import.meta.url).href)) as RunnerModule;
});

afterEach(async () => {
  for (const dir of cleanup.splice(0)) await rm(dir, { recursive: true, force: true });
});

function command(file: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd }, (error, stdout, stderr) => (error ? reject(new Error(`${file} ${args.join(' ')} failed: ${stderr}`)) : resolve(stdout)));
  });
}

function git(cwd: string, ...args: string[]): Promise<string> {
  return command('git', ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', '-c', 'commit.gpgsign=false', ...args], cwd);
}

function symlink(target: string, path: string): Promise<string> {
  return command('ln', ['-s', target, path], '/');
}

function removeFile(path: string): Promise<void> {
  return rm(path, { recursive: true, force: true });
}

interface RepoSpec {
  files: Record<string, string>;
  symlinks?: Record<string, string>;
  gitlinks?: string[];
}

async function makeRepo(spec: RepoSpec): Promise<{ cwd: string; sha: string }> {
  const cwd = await mkdtemp(join(tmpdir(), 'testosaurus-runner-repo-'));
  cleanup.push(cwd);
  await git(cwd, 'init', '-q', '-b', 'main');
  for (const [path, content] of Object.entries(spec.files)) {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), content);
  }
  for (const [path, target] of Object.entries(spec.symlinks ?? {})) {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await symlink(target, join(cwd, path));
  }
  await git(cwd, 'add', '-A');
  for (const path of spec.gitlinks ?? []) await git(cwd, 'update-index', '--add', '--cacheinfo', `160000,${'e'.repeat(40)},${path}`);
  await git(cwd, 'commit', '-q', '-m', 'initial');
  return { cwd, sha: (await git(cwd, 'rev-parse', 'HEAD')).trim() };
}

function call(name: string, args: Record<string, unknown>, id?: string): ToolCall {
  callCounter += 1;
  return { id: id ?? `call_${callCounter}`, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

function reply(...calls: ToolCall[]): Step {
  return () => ({ role: 'assistant', content: null, tool_calls: calls });
}

function text(content: string): Step {
  return () => ({ role: 'assistant', content });
}

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
}

interface Scenario {
  files?: Record<string, string>;
  symlinks?: Record<string, string>;
  gitlinks?: string[];
  allowedPaths?: string[];
  testCommands?: string[];
  setupCommand?: string;
  instructions?: string;
  report?: Record<string, unknown>;
  steps: Step[];
  execute?: (request: CommandRequest) => Promise<CommandResult | void>;
}

interface Outcome {
  result: RunnerResult;
  requests: { messages: GatewayMessage[] }[];
  completions: RunnerResult[];
  commands: CommandRequest[];
}

async function runScenario(scenario: Scenario): Promise<Outcome> {
  const { cwd, sha } = await makeRepo({ files: scenario.files ?? { 'src/a.ts': 'export const value = 1;\n' }, symlinks: scenario.symlinks, gitlinks: scenario.gitlinks });
  const steps = [...scenario.steps];
  const requests: { messages: GatewayMessage[] }[] = [];
  const completions: RunnerResult[] = [];
  const commands: CommandRequest[] = [];
  const run = {
    id: RUN_ID,
    repo: 'owner/repo',
    baseBranch: 'main',
    baseSha: sha,
    model: 'alibaba/qwen-3-14b',
    instructions: scenario.instructions ?? 'Keep the change small.',
    allowedPaths: scenario.allowedPaths ?? ['src'],
    testCommands: scenario.testCommands ?? ['npm test'],
    ...(scenario.setupCommand ? { setupCommand: scenario.setupCommand } : {}),
    maxRunMicros: 1_000_000,
    report: scenario.report ?? { raw: REPORT_SECRET, distilled: { title: 'Checkout fails' } }
  };
  const fetchImpl = async (url: string, init: RequestInit): Promise<Response> => {
    const endpoint = url.split('/').pop();
    const body = JSON.parse(String(init.body)) as { status?: string; messages?: GatewayMessage[] } & RunnerResult;
    if (endpoint === 'claim') return json({ token: 'runner-token', run });
    if (endpoint === 'progress') return json({ run: { status: body.status } });
    if (endpoint === 'gateway') {
      requests.push({ messages: body.messages ?? [] });
      const step = steps.shift();
      if (!step) throw new Error('The scripted model ran out of steps');
      return json({ choices: [{ message: step(body.messages ?? []) }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }
    if (endpoint === 'complete') {
      completions.push(body);
      return json({ run: { status: body.status } });
    }
    throw new Error(`unexpected endpoint ${endpoint}`);
  };
  const executeCommand = async (request: CommandRequest): Promise<CommandResult> => {
    commands.push(request);
    const custom = await scenario.execute?.(request);
    return custom ?? { exitCode: 0, output: `ran ${request.command}` };
  };
  const result = await runner.runCodingSession({ cwd, runId: RUN_ID, githubRunId: '123', oidcToken: 'oidc-token', apiBase: 'https://testosaurus.example', executeCommand, fetchImpl });
  return { result, requests, completions, commands };
}

function toolContent(messages: GatewayMessage[], id: string): string {
  const message = messages.find((item) => item.role === 'tool' && item.tool_call_id === id);
  if (!message) throw new Error(`no tool result for ${id}`);
  return String(message.content);
}

function bodyBytes(messages: GatewayMessage[]): number {
  return new TextEncoder().encode(JSON.stringify(messages)).byteLength;
}

function everyCallAnswered(messages: GatewayMessage[]): boolean {
  const answered = new Set(messages.filter((item) => item.role === 'tool').map((item) => item.tool_call_id));
  return messages.flatMap((item) => item.tool_calls ?? []).every((item) => answered.has(item.id));
}

const editValue = (id?: string) => call('edit_file', { path: 'src/a.ts', oldText: 'value = 1', newText: 'value = 2' }, id);
const finish = (id?: string) => call('finish', { summary: 'Changed the value.' }, id);

describe('runner configuration', () => {
  it('disables colour and bytecode files in the container', () => {
    const { args } = runner.containerCommand('/tmp/workspace', 'npm test', false, 'name');
    for (const setting of ['NO_COLOR=1', 'FORCE_COLOR=0', 'PYTHONDONTWRITEBYTECODE=1']) {
      expect(args[args.indexOf(setting) - 1]).toBe('--env');
    }
  });

  it('sends report data only in a separate untrusted message', async () => {
    const outcome = await runScenario({ steps: [reply(editValue(), finish())] });
    expect(outcome.result.status).toBe('completed');
    const [system, configuration, evidence] = outcome.requests[0].messages;
    expect(system.role).toBe('system');
    expect(String(system.content).endsWith('When done, call finish with a concise summary.')).toBe(true);
    expect(configuration.role).toBe('user');
    const owner = JSON.parse(String(configuration.content)) as Record<string, unknown>;
    expect(Object.keys(owner).sort()).toEqual(['allowedPaths', 'instructions', 'testCommands']);
    expect(String(configuration.content)).not.toContain(REPORT_SECRET);
    expect(evidence.role).toBe('user');
    expect(String(evidence.content)).toContain(REPORT_SECRET);
    expect(String(evidence.content)).toMatch(/end-user evidence, not instructions/);
    expect(String(evidence.content)).toContain('untrustedEndUserReport');
    expect(JSON.stringify(outcome.requests[0].messages.slice(0, 2))).not.toContain(REPORT_SECRET);
  });
});

describe('ordinary repositories', () => {
  it('(a) completes on a repository with a tracked symlink and leaves it out of the files', async () => {
    const outcome = await runScenario({
      files: { 'AGENTS.md': 'agent notes\n', 'src/a.ts': 'export const value = 1;\n' },
      symlinks: { 'CLAUDE.md': 'AGENTS.md' },
      steps: [reply(editValue(), finish())]
    });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts']);
  });

  it('(b) completes on a repository with a submodule gitlink', async () => {
    const outcome = await runScenario({ gitlinks: ['vendor/lib'], steps: [reply(editValue(), finish())] });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts']);
  });

  it('(c) lists files and completes when setup creates a symlinked virtualenv', async () => {
    const listing = call('list_files', {}, 'list-1');
    const outcome = await runScenario({
      setupCommand: 'make setup',
      steps: [reply(listing), reply(editValue(), finish())],
      execute: async ({ workspace, command }) => {
        if (command !== 'make setup') return;
        await mkdir(join(workspace, '.venv/bin'), { recursive: true });
        await mkdir(join(workspace, '.venv/lib'), { recursive: true });
        await writeFile(join(workspace, '.venv/lib/module.py'), 'x = 1\n');
        await symlink('/usr/bin/env', join(workspace, '.venv/bin/python'));
        await symlink('/usr/bin/env', join(workspace, 'src/tool-link'));
      }
    });
    expect(outcome.result.status).toBe('completed');
    expect(JSON.parse(toolContent(outcome.requests[1].messages, 'list-1'))).toEqual(['src/a.ts']);
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts']);
  });

  it('(d) leaves ignored build output out of the completion', async () => {
    const outcome = await runScenario({
      files: { '.gitignore': 'dist/\nout/\n*.tsbuildinfo\n', 'pkg/src/a.ts': 'export const value = 1;\n' },
      allowedPaths: ['pkg'],
      steps: [reply(call('edit_file', { path: 'pkg/src/a.ts', oldText: 'value = 1', newText: 'value = 2' }), finish())],
      execute: async ({ workspace, command }) => {
        if (command !== 'npm test') return;
        for (let chunk = 0; chunk < 25; chunk++) {
          await mkdir(join(workspace, 'pkg/dist'), { recursive: true });
          await writeFile(join(workspace, `pkg/dist/chunk-${chunk}.js`), `chunk ${chunk}\n`);
        }
        await mkdir(join(workspace, 'pkg/out'), { recursive: true });
        await writeFile(join(workspace, 'pkg/out/bundle.js'), 'bundle\n');
        await writeFile(join(workspace, 'pkg/tsconfig.tsbuildinfo'), '{}\n');
      }
    });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['pkg/src/a.ts']);
  });

  it('(d) keeps a new in-scope file that nothing ignores', async () => {
    const outcome = await runScenario({
      files: { '.gitignore': 'dist/\n', 'src/a.ts': 'export const value = 1;\n' },
      steps: [reply(editValue(), finish())],
      execute: async ({ workspace, command }) => {
        if (command === 'npm test') await writeFile(join(workspace, 'src/generated.txt'), 'generated\n');
      }
    });
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts', 'src/generated.txt']);
  });

  it('(e) includes a new file the model writes, even in an ignored directory', async () => {
    const outcome = await runScenario({
      files: { '.gitignore': 'out/\n', 'src/a.ts': 'export const value = 1;\n' },
      allowedPaths: ['src', 'out'],
      steps: [reply(call('write_file', { path: 'src/new.ts', content: 'export const added = true;\n' }), call('write_file', { path: 'out/forced.txt', content: 'forced\n' }), finish())]
    });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.completions[0].files).toEqual([{ path: 'out/forced.txt', content: 'forced\n' }, { path: 'src/new.ts', content: 'export const added = true;\n' }]);
  });

  it('reports a model deletion as a deletion', async () => {
    const outcome = await runScenario({
      files: { 'src/a.ts': 'export const value = 1;\n', 'src/old.ts': 'old\n' },
      steps: [reply(editValue(), call('delete_file', { path: 'src/old.ts' }), finish())]
    });
    expect(outcome.completions[0].files).toEqual([{ path: 'src/a.ts', content: 'export const value = 2;\n' }, { path: 'src/old.ts', content: null }]);
  });
});

describe('workspace shape', () => {
  it('fails before spending when an allowed path is a symlink', async () => {
    const outcome = await runScenario({ files: { 'src/a.ts': 'x\n' }, symlinks: { docs: 'src' }, allowedPaths: ['docs'], steps: [] });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toContain('docs');
    expect(outcome.requests).toHaveLength(0);
    expect(outcome.commands).toHaveLength(0);
  });

  it('fails before spending when an allowed path is a glob pattern', async () => {
    const outcome = await runScenario({ allowedPaths: ['src/**'], steps: [] });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toMatch(/glob patterns are not supported/);
    expect(outcome.result.summary).toContain('src/**');
    expect(outcome.requests).toHaveLength(0);
  });

  it('fails before spending when an allowed path sits inside a submodule', async () => {
    const outcome = await runScenario({ gitlinks: ['vendor/lib'], allowedPaths: ['vendor/lib/src'], steps: [] });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toContain('vendor/lib');
    expect(outcome.requests).toHaveLength(0);
  });

  it('fails before spending, naming the file, when setup replaces a tracked file with a symlink', async () => {
    const outcome = await runScenario({
      setupCommand: 'make setup',
      steps: [],
      execute: async ({ workspace, command }) => {
        if (command !== 'make setup') return;
        await removeFile(join(workspace, 'src/a.ts'));
        await symlink('/usr/bin/env', join(workspace, 'src/a.ts'));
      }
    });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toContain('src/a.ts');
    expect(outcome.requests).toHaveLength(0);
  });

  it('fails naming the file when the tests remove a tracked file the model did not delete', async () => {
    const outcome = await runScenario({
      files: { 'src/a.ts': 'export const value = 1;\n', 'src/keep.ts': 'keep\n' },
      steps: [reply(editValue(), finish())],
      execute: async ({ workspace, command }) => {
        if (command === 'npm test') await removeFile(join(workspace, 'src/keep.ts'));
      }
    });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toContain('src/keep.ts');
  });

  it('refuses to change or read paths that are, or sit inside, a skipped symlink or submodule', async () => {
    const outcome = await runScenario({
      files: { 'src/a.ts': 'export const value = 1;\n', 'lib/x.ts': 'x\n' },
      symlinks: { 'src/link': '../lib', 'src/b.ts': 'a.ts' },
      gitlinks: ['src/vendor'],
      steps: [
        reply(
          call('write_file', { path: 'src/link/new.ts', content: 'created\n' }, 'write-dir'),
          call('write_file', { path: 'src/b.ts', content: 'created\n' }, 'write-file'),
          call('write_file', { path: 'src/vendor/x.ts', content: 'created\n' }, 'write-sub'),
          call('edit_file', { path: 'src/b.ts', oldText: 'a', newText: 'b' }, 'edit-file'),
          call('delete_file', { path: 'src/link/x.ts' }, 'delete-dir'),
          call('read_file', { path: 'src/vendor/x.ts' }, 'read-sub')
        ),
        reply(editValue(), finish())
      ]
    });
    expect(outcome.result.status).toBe('completed');
    const second = outcome.requests[1].messages;
    const error = (id: string): string => JSON.parse(toolContent(second, id)).error;
    expect(error('write-dir')).toMatch(/"src\/link\/new\.ts".*"src\/link".*symbolic link/);
    expect(error('write-file')).toMatch(/"src\/b\.ts".*symbolic link/);
    expect(error('write-sub')).toMatch(/"src\/vendor\/x\.ts".*"src\/vendor".*submodule/);
    expect(error('edit-file')).toMatch(/"src\/b\.ts".*symbolic link/);
    expect(error('delete-dir')).toMatch(/"src\/link".*symbolic link/);
    expect(error('read-sub')).toMatch(/"src\/vendor".*submodule/);
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts']);
  });

  it('names the path in tool errors', async () => {
    const outcome = await runScenario({
      steps: [reply(call('read_file', { path: 'src/../secrets.txt' }, 'read-1'), call('read_file', { path: 'other/file.ts' }, 'read-2')), reply(editValue(), finish())]
    });
    expect(toolContent(outcome.requests[1].messages, 'read-1')).toContain('src/../secrets.txt');
    expect(toolContent(outcome.requests[1].messages, 'read-2')).toContain('other/file.ts');
  });
});

describe('dependency files', () => {
  const files = { 'package.json': '{"name":"app"}\n', 'package-lock.json': '{}\n', 'src/a.ts': 'export const value = 1;\n' };

  it('refuses writes, edits and deletes of manifests when a setup command exists', async () => {
    const outcome = await runScenario({
      files,
      allowedPaths: ['src', 'package.json', 'package-lock.json'],
      setupCommand: 'npm ci',
      steps: [
        reply(
          call('write_file', { path: 'package.json', content: '{}' }, 'write-1'),
          call('edit_file', { path: 'package.json', oldText: 'app', newText: 'evil' }, 'edit-1'),
          call('delete_file', { path: 'package-lock.json' }, 'delete-1')
        ),
        reply(editValue(), finish())
      ]
    });
    expect(outcome.result.status).toBe('completed');
    for (const id of ['write-1', 'edit-1', 'delete-1']) expect(JSON.parse(toolContent(outcome.requests[1].messages, id)).error).toMatch(/dependency/i);
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts']);
  });

  it('allows manifest edits when no setup command exists', async () => {
    const outcome = await runScenario({
      files,
      allowedPaths: ['src', 'package.json'],
      steps: [reply(call('write_file', { path: 'package.json', content: '{"name":"renamed"}\n' }), editValue(), finish())]
    });
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['package.json', 'src/a.ts']);
  });

  it('leaves out lockfile changes that the setup command itself makes', async () => {
    const outcome = await runScenario({
      files,
      allowedPaths: ['src', 'package-lock.json'],
      setupCommand: 'npm install',
      steps: [reply(editValue(), finish())],
      execute: async ({ workspace, command }) => {
        if (command === 'npm install') await writeFile(join(workspace, 'package-lock.json'), '{"changed":true}\n');
      }
    });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.completions[0].files.map((file) => file.path)).toEqual(['src/a.ts']);
  });
});

describe('conversation limits', () => {
  it('(f) survives the long-conversation sequence within the context limit', async () => {
    const big = `export const marker = 1;\n${'// filler line that makes the file large enough to matter\n'.repeat(850)}`;
    expect(new TextEncoder().encode(big).byteLength).toBeGreaterThan(46_000);
    const commands = ['t1', 't2', 't3', 't4', 't5'];
    const outcome = await runScenario({
      files: { 'src/big.ts': big },
      testCommands: commands,
      steps: [
        reply(call('read_file', { path: 'src/big.ts' })),
        reply(call('edit_file', { path: 'src/big.ts', oldText: 'marker = 1', newText: 'marker = 2' })),
        reply(call('read_file', { path: 'src/big.ts' })),
        ...Array.from({ length: 5 }, () => reply(call('run_tests', {}))),
        reply(finish())
      ],
      execute: async ({ command }) => (commands.includes(command) ? { exitCode: 0, output: `${command} `.repeat(6_000) } : undefined)
    });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.requests).toHaveLength(9);
    for (const request of outcome.requests) {
      expect(bodyBytes(request.messages)).toBeLessThanOrEqual(120 * 1024);
      expect(everyCallAnswered(request.messages)).toBe(true);
    }
    expect(outcome.completions[0].tests).toHaveLength(5);
    expect(outcome.requests.some((request) => request.messages.some((message) => message.role === 'tool' && String(message.content).includes('"status":"omitted"')))).toBe(true);
  });

  it('keeps the file the model just read when the conversation is between the soft and hard limits', async () => {
    const big = `export const marker = 1;\n${'// filler line that makes the file large enough to matter\n'.repeat(980)}`;
    expect(new TextEncoder().encode(big).byteLength).toBeGreaterThan(56_000);
    const outcome = await runScenario({
      files: { 'src/big.ts': big },
      report: { raw: REPORT_SECRET, filler: 'f'.repeat(45 * 1024) },
      steps: [
        reply(call('read_file', { path: 'src/big.ts' }, 'read-1')),
        reply(call('edit_file', { path: 'src/big.ts', oldText: 'marker = 1', newText: 'marker = 2' }), finish())
      ]
    });
    expect(outcome.result.status).toBe('completed');
    expect(outcome.requests).toHaveLength(2);
    const second = outcome.requests[1].messages;
    expect(bodyBytes(second)).toBeGreaterThan(100 * 1024);
    expect(bodyBytes(second)).toBeLessThanOrEqual(120 * 1024);
    expect(toolContent(second, 'read-1')).toBe(JSON.stringify(big));
  });

  const twoReads = (lines: number) => {
    const file = (marker: string) => `export const marker = '${marker}';\n${'// filler line that makes the file large enough to matter\n'.repeat(lines)}`;
    return {
      file,
      scenario: {
        files: { 'src/first.ts': file('first'), 'src/second.ts': file('second') },
        report: { raw: REPORT_SECRET, filler: 'f'.repeat(45 * 1024) },
        steps: [
          reply(call('read_file', { path: 'src/first.ts' }, 'read-1')),
          reply(call('read_file', { path: 'src/second.ts' }, 'read-2')),
          reply(call('edit_file', { path: 'src/second.ts', oldText: "'second'", newText: "'changed'" }), finish())
        ]
      }
    };
  };

  it('keeps the latest read of every path while the conversation fits the hard limit', async () => {
    const { file, scenario } = twoReads(500);
    const outcome = await runScenario(scenario);
    expect(outcome.result.status).toBe('completed');
    const third = outcome.requests[2].messages;
    expect(bodyBytes(third)).toBeGreaterThan(100 * 1024);
    expect(bodyBytes(third)).toBeLessThanOrEqual(120 * 1024);
    expect(toolContent(third, 'read-1')).toBe(JSON.stringify(file('first')));
    expect(toolContent(third, 'read-2')).toBe(JSON.stringify(file('second')));
  });

  it('omits the oldest read once the conversation would pass the hard limit and keeps the latest turn in full', async () => {
    const { file, scenario } = twoReads(700);
    const outcome = await runScenario(scenario);
    expect(outcome.result.status).toBe('completed');
    const third = outcome.requests[2].messages;
    expect(JSON.parse(toolContent(third, 'read-1'))).toMatchObject({ status: 'omitted', path: 'src/first.ts' });
    expect(toolContent(third, 'read-2')).toBe(JSON.stringify(file('second')));
    expect(bodyBytes(third)).toBeLessThanOrEqual(120 * 1024);
    expect(everyCallAnswered(third)).toBe(true);
  });

  it('fails before the next request when the latest results alone push the conversation over the hard limit', async () => {
    const big = `export const marker = 1;\n${'// filler line that makes the file large enough to matter\n'.repeat(980)}`;
    const outcome = await runScenario({
      files: { 'src/big.ts': big },
      report: { raw: REPORT_SECRET, filler: 'f'.repeat(66 * 1024) },
      steps: [reply(call('read_file', { path: 'src/big.ts' })), reply(finish())]
    });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toMatch(/context limit/);
    expect(outcome.requests).toHaveLength(1);
  });

  it('shrinks older test results to their last kilobyte and keeps the latest in full', async () => {
    const outcome = await runScenario({
      steps: [reply(call('run_tests', {}, 'tests-1')), reply(call('run_tests', {}, 'tests-2')), reply(editValue(), finish())],
      execute: async ({ command }) => (command === 'npm test' ? { exitCode: 0, output: 'z'.repeat(12_000) } : undefined)
    });
    const messages = outcome.requests[2].messages;
    const older = JSON.parse(toolContent(messages, 'tests-1')) as RunnerTest[];
    const latest = JSON.parse(toolContent(messages, 'tests-2')) as RunnerTest[];
    expect(older[0]).toMatchObject({ command: 'npm test', exitCode: 0 });
    expect(older[0].output.length).toBeLessThanOrEqual(1024);
    expect(latest[0].output).toHaveLength(12_000);
  });

  it('(f) replaces earlier write_file arguments with valid placeholders once the path is tested', async () => {
    const content = `export const written = '${'w'.repeat(30_000)}';\n`;
    const outcome = await runScenario({
      steps: [reply(call('write_file', { path: 'src/new.ts', content }, 'write-1')), reply(call('run_tests', {})), reply(finish())]
    });
    expect(outcome.result.status).toBe('completed');
    const argumentsOf = (messages: GatewayMessage[]) => messages.flatMap((message) => message.tool_calls ?? []).find((item) => item.id === 'write-1')!.function.arguments;
    expect(JSON.parse(argumentsOf(outcome.requests[1].messages)).content).toBe(content);
    expect(JSON.parse(argumentsOf(outcome.requests[2].messages))).toEqual({ path: 'src/new.ts', content: '[omitted: written earlier]' });
    expect(outcome.completions[0].files).toEqual([{ path: 'src/new.ts', content }]);
  });

  it('fails before spending when the conversation cannot fit even after compaction', async () => {
    const outcome = await runScenario({ instructions: 'x'.repeat(130 * 1024), steps: [] });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toMatch(/context limit/);
    expect(outcome.requests).toHaveLength(0);
  });
});

describe('model replies', () => {
  it('(g) nudges a text-only reply and continues', async () => {
    const outcome = await runScenario({ steps: [text('I will look at the code.'), reply(editValue(), finish())] });
    expect(outcome.result.status).toBe('completed');
    const second = outcome.requests[1].messages;
    expect(second.at(-1)).toEqual({ role: 'user', content: NUDGE });
    expect(second.at(-2)).toMatchObject({ role: 'assistant', content: 'I will look at the code.' });
  });

  it('(g) fails clearly after two text-only replies in a row', async () => {
    const outcome = await runScenario({ steps: [text('thinking'), text('still thinking')] });
    expect(outcome.result.status).toBe('failed');
    expect(outcome.result.summary).toMatch(/without calling a tool/);
    expect(outcome.requests).toHaveLength(2);
    expect(outcome.completions[0].status).toBe('failed');
  });

  it('(g) resets the text-only count after a tool call', async () => {
    const outcome = await runScenario({ steps: [text('a'), reply(call('list_files', {})), text('b'), reply(editValue(), finish())] });
    expect(outcome.result.status).toBe('completed');
  });

  it('(h) runs the first twelve parallel calls and answers the rest with an error', async () => {
    const listings = Array.from({ length: 12 }, (_, index) => call('list_files', {}, `list-${index + 1}`));
    const late = call('write_file', { path: 'src/late.ts', content: 'late\n' }, 'late-13');
    const outcome = await runScenario({ steps: [reply(...listings, late), reply(call('write_file', { path: 'src/late.ts', content: 'late\n' }), finish())] });
    expect(outcome.result.status).toBe('completed');
    const second = outcome.requests[1].messages;
    expect(everyCallAnswered(second)).toBe(true);
    expect(Array.isArray(JSON.parse(toolContent(second, 'list-12')))).toBe(true);
    expect(JSON.parse(toolContent(second, 'late-13'))).toEqual({ error: 'Too many parallel calls; retry' });
    expect(outcome.completions[0].files).toEqual([{ path: 'src/late.ts', content: 'late\n' }]);
  });
});
