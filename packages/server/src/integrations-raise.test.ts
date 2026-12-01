import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildIssueBody, encryptSecret, integrationsRouter } from './integrations';
import { createTestD1 } from './test-env';

const AUTH_SECRET = 'test-secret';
const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

const CHROME_ON_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HOSTILE = '@octocat see other/repo#12 <!-- x --> ![a](http://e.x/i.png) [c](http://e.x) https://evil.example/login';

interface Seed {
  raw: string;
  distilled?: Record<string, unknown> | null;
  context?: Record<string, unknown>;
}

const baseContext = {
  url: 'https://app.example.com/checkout?token=secret#frag',
  title: 'Checkout',
  userAgent: CHROME_ON_WINDOWS,
  viewport: { width: 1280, height: 800 },
  language: 'en-US',
  console: [] as Array<{ level: string; text: string; time: string }>
};

const distilledReport = { title: 'Checkout broken', summary: 'Could not pay', steps: ['clicked', 'nothing'], severity: 'high', category: 'bug' };

function outsideFences(body: string): string {
  return body.replace(/^(`{3,})text$[\s\S]*?^\1$/gm, '');
}

async function raise(kind: 'github' | 'linear', seed: Seed) {
  const db = await createTestD1();
  const now = '2026-10-10T12:30:00.000Z';
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'Owner', 'a@x.test', now, now).run();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo) VALUES (?, ?, ?, ?, ?)').bind('p1', 'u1', 'Demo', now, 'a/b').run();
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind('s1', 'p1', 'tok_p1', seed.raw, JSON.stringify({ ...baseContext, ...seed.context }), seed.distilled ? JSON.stringify(seed.distilled) : null, seed.distilled ? 'done' : 'pending', now)
    .run();
  const env = { DB: db, AUTH_SECRET, APP_BASE_URL: 'https://t.test' } as never;
  const github = JSON.stringify({ tokenEnc: await encryptSecret('gho_secret', env), tokenLast4: 'cret' });
  const linear = JSON.stringify({ tokenEnc: await encryptSecret('lin_access_1234', env), refreshEnc: await encryptSecret('lin_refresh_5678', env), expiresAt: Date.now() + 86_400_000, teamId: 'team-1', tokenLast4: '1234' });
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind('u1', kind, kind === 'github' ? github : linear, now).run();
  const fetchMock = vi.fn().mockResolvedValue(
    kind === 'github'
      ? new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1', number: 1 }), { status: 201 })
      : new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { id: 'i1', url: 'https://linear.app/acme/issue/TS-1', identifier: 'TS-1' } } } }), { status: 200 })
  );
  vi.stubGlobal('fetch', fetchMock);
  const response = await integrationsRouter(auth).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind }) }, env);
  expect(response.status).toBe(200);
  const sent = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body)) as Record<string, unknown>;
  return kind === 'github'
    ? { title: String(sent.title), body: String(sent.body), priority: undefined }
    : (() => {
        const input = (sent.variables as { input: { title: string; description: string; priority?: number } }).input;
        return { title: input.title, body: input.description, priority: input.priority };
      })();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildIssueBody', () => {
  const sub = { raw: 'the bug', distilled: { summary: 'Could not pay', steps: ['clicked', 'nothing'], severity: 'high', category: 'bug' }, project: 'Demo', createdAt: '2026-10-10T12:30:00.000Z' };
  const context = { ...baseContext, console: [{ level: 'error', text: 'TypeError: x is undefined', time: 't1' }] };

  it('renders the summary, steps, environment, evidence and the tester text in the documented order', () => {
    const body = buildIssueBody(sub, context, { reportCount: 1 }, 'https://t.test/dashboard/?view=submissions&id=s1');
    const markers = ['Could not pay', 'Steps to reproduce', 'Environment', 'Console errors', 'Reported by a site visitor (unverified):', 'the bug', 'https://t.test/dashboard/?view=submissions&id=s1'];
    const positions = markers.map((marker) => body.indexOf(marker));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('labels the suggested cause as unconfirmed', () => {
    const body = buildIssueBody({ ...sub, distilled: { ...sub.distilled, suggested_cause: 'Race in the payment handler' } }, context, { reportCount: 1 }, 'https://t.test/d');
    expect(body).toContain('Suggested cause (unconfirmed)');
    expect(body).toContain('Race in the payment handler');
  });

  it('describes the page without query or fragment, the browser and OS, viewport, language and capture time', () => {
    const body = buildIssueBody(sub, context, { reportCount: 1 }, 'https://t.test/d');
    expect(body).toContain('/checkout');
    expect(body).not.toContain('token=secret');
    expect(body).not.toContain('#frag');
    expect(body).toContain('Chrome 126 on Windows');
    expect(body).toContain('1280×800');
    expect(body).toContain('en-US');
    expect(body).toContain('2026-10-10 12:30 UTC');
    expect(body).not.toContain('Mozilla/5.0');
  });

  it('keeps a hostile page address inside its code span even when the host carries a backtick', () => {
    const url = 'https://x`.com/@octocat!/![a](https://evil.example/i.png)[click%20here](https://evil.example/login)';
    const body = buildIssueBody(sub, { ...context, url }, { reportCount: 1 }, 'https://t.test/d');
    const pageLine = body.split('\n').find((line) => line.startsWith('- Page:'));
    expect(pageLine).toBeDefined();
    expect(pageLine!.match(/`/g)).toHaveLength(2);
    expect(pageLine).toContain('x%60.com');
    const live = outsideFences(body).replace(/`[^`\n]*`/g, '');
    expect(live).not.toContain('@octocat');
    expect(live).not.toContain('![');
    expect(live).not.toContain('](');
  });

  it('recognises mobile and desktop browsers without echoing the raw user agent', () => {
    const cases: Array<[string, string]> = [
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'Safari 17 on iOS'],
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0', 'Edge 125 on macOS'],
      ['Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0', 'Firefox 127 on Linux'],
      ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36', 'Chrome 126 on Android'],
      ['<script>alert(1)</script>', 'Unknown browser']
    ];
    for (const [userAgent, expected] of cases) {
      const body = buildIssueBody(sub, { ...context, userAgent }, { reportCount: 1 }, 'https://t.test/d');
      expect(body).toContain(expected);
      expect(body).not.toContain(userAgent);
    }
  });

  it('fences the first three error console lines at 500 characters each and skips warnings', () => {
    const entries = [
      { level: 'warn', text: 'deprecated api', time: 't' },
      { level: 'error', text: 'first error', time: 't' },
      { level: 'error', text: `second ${'x'.repeat(900)}`, time: 't' },
      { level: 'error', text: 'third error', time: 't' },
      { level: 'error', text: 'fourth error', time: 't' }
    ];
    const body = buildIssueBody(sub, { ...context, console: entries }, { reportCount: 1 }, 'https://t.test/d');
    const evidence = body.slice(body.indexOf('Console errors'));
    expect(evidence).toContain('first error');
    expect(evidence).toContain('third error');
    expect(evidence).not.toContain('fourth error');
    expect(evidence).not.toContain('deprecated api');
    expect(evidence).not.toContain('x'.repeat(501));
    expect(evidence).toContain('x'.repeat(100));
    expect(outsideFences(body)).not.toContain('first error');
  });

  it('leaves out the console block when there are no errors', () => {
    const body = buildIssueBody(sub, { ...context, console: [{ level: 'warn', text: 'only a warning', time: 't' }] }, { reportCount: 1 }, 'https://t.test/d');
    expect(body).not.toContain('Console errors');
    expect(body).not.toContain('only a warning');
  });

  it('still builds without any context or capture time', () => {
    const body = buildIssueBody({ ...sub, createdAt: undefined }, null, { reportCount: 1 }, 'https://t.test/d');
    expect(body).toContain('Could not pay');
    expect(body).not.toContain('Environment');
  });

  it('renders hostile distilled fields inert', () => {
    const body = buildIssueBody(
      { ...sub, distilled: { summary: HOSTILE, steps: [HOSTILE], suggested_cause: HOSTILE, severity: 'high', category: 'bug' }, project: '@org/team' },
      context,
      { reportCount: 1 },
      'https://t.test/d'
    );
    const live = outsideFences(body);
    expect(live).not.toContain('@octocat');
    expect(live).not.toContain('@org');
    expect(live).not.toMatch(/repo#12/);
    expect(live).not.toMatch(/<[A-Za-z!/?]/);
    expect(live).not.toContain('<!--');
    expect(live).not.toContain('![');
    expect(live).not.toContain('](');
    expect(live).not.toMatch(/https?:\/\/(?:e\.x|evil)/);
    expect(live).toContain('hxxps://evil[.]example/login');
  });

  it('keeps the tester text inside a fence even when it contains fences itself', () => {
    const raw = `${HOSTILE}\n\`\`\`\n@octocat again\n\`\`\`\n\`\`\`\`\n@octocat once more`;
    const body = buildIssueBody({ ...sub, raw }, context, { reportCount: 1 }, 'https://t.test/d');
    const fences = body.match(/^`{3,}text$/gm) ?? [];
    expect(fences.length).toBeGreaterThanOrEqual(1);
    const longest = Math.max(...(raw.match(/`+/g) ?? []).map((run) => run.length));
    expect(body).toContain(`${'`'.repeat(longest + 1)}text\n${raw.split('\n')[0]}`);
    const live = outsideFences(body);
    expect(live).not.toContain('@octocat');
    expect(live).not.toContain('once more');
    expect(live).not.toContain('![');
  });

  it('caps the tester text at 2,000 characters with a truncation marker', () => {
    const raw = `${'a'.repeat(2000)}BEYOND`;
    const body = buildIssueBody({ ...sub, raw }, context, { reportCount: 1 }, 'https://t.test/d');
    expect(body).toContain(`${'a'.repeat(2000)}…(truncated)`);
    expect(body).not.toContain('BEYOND');
  });

  it('shows no truncation marker for short tester text', () => {
    expect(buildIssueBody(sub, context, { reportCount: 1 }, 'https://t.test/d')).not.toContain('(truncated)');
  });

  it('quotes the tester text for an unanalysed report and says so', () => {
    const body = buildIssueBody({ raw: 'checkout hangs', distilled: null, project: 'Demo' }, context, { reportCount: 1 }, 'https://t.test/d');
    expect(body).toContain('not been analyzed');
    expect(body).not.toContain('analysed');
    expect(body).toContain('checkout hangs');
    expect(body).toContain('**Severity:** unknown');
  });

  it('states the grouped report count only above one', () => {
    expect(buildIssueBody(sub, context, { reportCount: 1 }, 'https://t.test/d')).not.toContain('reports grouped');
    expect(buildIssueBody(sub, context, { reportCount: 4 }, 'https://t.test/d')).toContain('4 reports grouped');
  });
});

describe('raised tracker issues', () => {
  it('sends a GitHub issue whose body keeps hostile tester text fenced and distilled text inert', async () => {
    const raised = await raise('github', { raw: `${HOSTILE}\n\`\`\`\n@octocat`, distilled: { ...distilledReport, summary: HOSTILE } });
    const live = outsideFences(raised.body);
    expect(live).not.toContain('@octocat');
    expect(live).not.toContain('](');
    expect(raised.body).toContain('Reported by a site visitor (unverified):');
    expect(raised.body).toContain('/checkout');
    expect(raised.body).not.toContain('token=secret');
  });

  it('sends the same body to Linear', async () => {
    const raised = await raise('linear', { raw: HOSTILE, distilled: { ...distilledReport, summary: HOSTILE } });
    expect(outsideFences(raised.body)).not.toContain('@octocat');
    expect(raised.body).toContain('Chrome 126 on Windows');
    expect(raised.body).toContain('https://t.test/dashboard/?view=submissions&id=s1');
  });

  it('strips control characters from a fallback title and caps it at 72 characters with an ellipsis', async () => {
    const raised = await raise('github', { raw: `Pay\u0007 button\r\nbroken\u202e ${'x'.repeat(200)}`, distilled: null });
    expect(raised.title).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/);
    expect(raised.title.length).toBeLessThanOrEqual(72);
    expect(raised.title.startsWith('Pay button broken')).toBe(true);
    expect(raised.title.endsWith('…')).toBe(true);
  });

  it('keeps a short title unchanged and defuses mentions and references in a hostile one', async () => {
    const plain = await raise('github', { raw: 'the bug', distilled: distilledReport });
    expect(plain.title).toBe('Checkout broken');
    const hostile = await raise('github', { raw: 'x', distilled: { ...distilledReport, title: '@octocat fixes #12 see https://evil.example/x' } });
    expect(hostile.title).not.toContain('@octocat');
    expect(hostile.title).not.toContain('#12');
    expect(hostile.title).not.toContain('https://evil.example');
  });

  it.each([
    ['critical', 1],
    ['high', 2],
    ['medium', 3],
    ['low', 4]
  ])('maps %s severity to Linear priority %i', async (severity, priority) => {
    const raised = await raise('linear', { raw: 'the bug', distilled: { ...distilledReport, severity } });
    expect(raised.priority).toBe(priority);
  });

  it('sends Linear priority 0 for an unanalysed report', async () => {
    const raised = await raise('linear', { raw: 'the bug', distilled: null });
    expect(raised.priority).toBe(0);
  });
});
