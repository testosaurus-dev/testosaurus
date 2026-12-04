// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, createServer, firstIssue, mountManual, token } from './console-setup-manual-test-kit';
import type { ManualServer, ManualTest } from './console-setup-manual-test-kit';
import { settle, settleFake, shutdown, text } from './console-test-kit';

let current: ManualTest | null = null;

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

const STATUS = '/api/projects/p7/install-status';
const FORBIDDEN = /project|submission|distillation|bootstrap token|connections|issue destinations|management key|server default|overage/i;

async function atVerify(options: { hosts?: string[]; prepare?: (server: ManualServer) => void } = {}): Promise<ManualTest> {
  const server = createServer();
  server.tokens = [token()];
  options.prepare?.(server);
  current = await mountManual({ server });
  await createApp(current, options.hosts ?? ['localhost']);
  await settle();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  button(current, 'Next: send a test report⏎').click();
  await settleFake();
  return current;
}

function button(test: ManualTest, label: string): HTMLButtonElement {
  return Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === label)!;
}

function heading(test: ManualTest): string {
  return text(test.root.querySelector('h1')).replace(/^›\s*/, '');
}

function liveLine(test: ManualTest): HTMLElement {
  return test.root.querySelector<HTMLElement>('.cxq-live-line')!;
}

function terminalLines(test: ManualTest): string[] {
  return Array.from(test.canvas.terminal!.element.querySelectorAll('.cxc-line')).map((line) => text(line));
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settleFake();
}

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

describe('manual setup step 3: verify', () => {
  it('opens on the heading with the app and its first address, and a live line', async () => {
    const test = await atVerify();
    expect(heading(test)).toBe('send a test report');
    expect(test.shadow.activeElement).toBe(test.root.querySelector('h1'));
    expect(text(test.root.querySelector('.cxq-body'))).toBe('Open Pocket Recipes at one of its addresses (localhost), click the feedback button and send anything.');
    expect(liveLine(test).getAttribute('role')).toBe('status');
    expect(text(liveLine(test))).toBe('… listening for your first report · 0:00');
    expect(liveLine(test).querySelector('svg.agent-testo')).not.toBeNull();
    expect(terminalLines(test).filter((line) => line.includes('listening for your first report'))).toHaveLength(1);
  });

  it('leaves the address out when none was saved', async () => {
    const test = await atVerify({ hosts: [] });
    expect(text(test.root.querySelector('.cxq-body'))).toBe('Open Pocket Recipes, click the feedback button and send anything.');
  });

  it('advances the elapsed time as text', async () => {
    const test = await atVerify();
    await advance(42_000);
    expect(text(liveLine(test))).toBe('… listening for your first report · 0:42');
    await advance(63_000);
    expect(text(liveLine(test))).toBe('… listening for your first report · 1:45');
  });

  it('polls the install status and the apps every three seconds', async () => {
    const test = await atVerify();
    expect(test.requests('GET', STATUS)).toHaveLength(1);
    expect(test.requests('GET', '/api/projects')).toHaveLength(1);
    await advance(3000);
    expect(test.requests('GET', STATUS)).toHaveLength(2);
    await advance(6000);
    expect(test.requests('GET', STATUS)).toHaveLength(4);
    expect(test.screen.calls.appsChanged).toBe(0);
  });

  it('stops polling while the tab is hidden and resumes when it shows again', async () => {
    const test = await atVerify();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const before = test.requests('GET', STATUS).length;
    await advance(20_000);
    expect(test.requests('GET', STATUS)).toHaveLength(before);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await settleFake();
    expect(test.requests('GET', STATUS)).toHaveLength(before + 1);
  });

  it('stops polling and ticking when the path is left', async () => {
    const test = await atVerify();
    const before = test.requests('GET', STATUS).length;
    test.controller.abort();
    await advance(30_000);
    expect(test.requests('GET', STATUS)).toHaveLength(before);
    expect(text(liveLine(test))).toContain('· 0:00');
    expect(terminalLines(test).filter((line) => line.includes('listening for your first report'))).toHaveLength(0);
  });

  it('shows the widget as seen with its host and port, and records it once', async () => {
    const test = await atVerify();
    test.server.app.widget_first_seen_host = 'localhost:5173';
    test.server.app.widget_first_seen_at = ago(5000);
    await advance(3000);
    expect(text(liveLine(test))).toBe('✓ widget seen on localhost:5173 · waiting for the first report');
    expect(liveLine(test).classList.contains('live')).toBe(true);
    await advance(9000);
    expect(terminalLines(test).filter((line) => line.includes('widget seen on localhost:5173'))).toHaveLength(1);
    expect(terminalLines(test).some((line) => line.startsWith('✓') && line.includes('widget seen on localhost:5173'))).toBe(true);
    expect(terminalLines(test).filter((line) => line.includes('listening for your first report'))).toHaveLength(1);
  });

  it('says a host is blocked, allows it on a click and tells the tester to send again', async () => {
    const test = await atVerify();
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(2000) };
    await advance(3000);
    const box = test.root.querySelector('.cxq-blocked .ui-notice')!;
    expect(text(box.querySelector('.ui-notice-text'))).toBe("We saw the widget on 127.0.0.1, which Pocket Recipes doesn't allow yet.");
    expect(box.getAttribute('role')).toBe('status');
    expect(terminalLines(test).some((line) => line.startsWith('✗') && line.includes('127.0.0.1'))).toBe(true);
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    expect(test.requests('PATCH', '/api/projects/p7').at(-1)?.body).toEqual({ domains: 'localhost, 127.0.0.1' });
    expect(text(test.root.querySelector('.cxq-blocked'))).toBe('Added. Send the report again.');
    expect(test.shadow.activeElement).toBe(test.root.querySelector('.cxq-added'));
    expect(test.root.querySelector('.cxq-added')?.getAttribute('tabindex')).toBe('-1');
    test.server.status.recentRejection = null;
    await advance(6000);
    expect(text(test.root.querySelector('.cxq-blocked'))).toBe('Added. Send the report again.');
    expect(terminalLines(test).some((line) => line.startsWith('✓') && line.includes('allowed 127.0.0.1'))).toBe(true);
  });

  it('keeps the notice and says why when allowing fails', async () => {
    const test = await atVerify();
    test.server.status.recentRejection = { code: 'cors_origin', host: '127.0.0.1', at: ago(2000) };
    await advance(3000);
    test.server.domainFailures = 1;
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    expect(text(test.root.querySelector('.cxq-blocked [role="alert"]'))).toBe('Something went wrong on our side. Try again in a minute.');
    expect(test.root.querySelector('.cxq-added')).toBeNull();
    expect(button(test, 'allow 127.0.0.1').getAttribute('aria-disabled')).toBeNull();
  });

  it('does not show a block for a host the app already allows', async () => {
    const test = await atVerify();
    test.server.status.recentRejection = { code: 'domain_mismatch', host: 'localhost', at: ago(2000) };
    await advance(3000);
    expect(test.root.querySelector('.cxq-blocked .ui-notice')).toBeNull();
  });

  it('explains a rejection that is not about the host', async () => {
    const test = await atVerify();
    test.server.status.rejection = { code: 'honeypot', host: 'localhost', at: ago(60_000) };
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-diag-reason'))).toContain('The last attempt from localhost (');
    expect(text(test.root.querySelector('.cxq-diag-reason'))).toContain(') was rejected: a hidden spam-trap field was filled in.');
    expect(text(test.root.querySelector('.cxq-diag-fix'))).toBe('Try again in a clean browser profile; autofill or a script may be filling hidden fields.');
  });

  it('leaves an old rejection and an origin rejection to the blocked-host notice', async () => {
    const test = await atVerify();
    test.server.status.rejection = { code: 'honeypot', host: 'localhost', at: ago(25 * 3600_000) };
    await advance(3000);
    expect(test.root.querySelector('.cxq-diag-reason')).toBeNull();
    test.server.status.rejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(1000) };
    await advance(3000);
    expect(test.root.querySelector('.cxq-diag-reason')).toBeNull();
  });

  it('suggests a check after two minutes of nothing, and only then', async () => {
    const test = await atVerify();
    await advance(119_000);
    expect(text(test.root.querySelector('.cxq-hint'))).toBe('');
    await advance(2000);
    expect(text(test.root.querySelector('.cxq-hint'))).toBe('Still nothing? Check that the page loads testosaurus.js (DevTools → Network), or ask your agent: “Check that the Testosaurus widget loads and send a test report.”');
  });

  it('does not suggest it when the widget was seen or a host is blocked', async () => {
    const seen = await atVerify();
    seen.server.app.widget_first_seen_host = 'localhost:5173';
    seen.server.app.widget_first_seen_at = ago(1000);
    await advance(125_000);
    expect(text(seen.root.querySelector('.cxq-hint'))).toBe('');
  });

  it('does not suggest it while a host is blocked', async () => {
    const test = await atVerify();
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(1000) };
    await advance(125_000);
    expect(text(test.root.querySelector('.cxq-hint'))).toBe('');
  });

  it('hands the first report to the screen with its facts, once, and stops polling', async () => {
    const test = await atVerify();
    test.server.app.first_submission_at = ago(1000);
    test.server.issues = [firstIssue()];
    await advance(3000);
    expect(test.calls.firstReport).toEqual([{ submissionId: 's1', issueId: 'i1', title: 'Saving a recipe fails', severity: 'critical', category: 'bug' }]);
    expect(test.requests('GET', '/api/issues')[0].url).toContain('project=p7');
    expect(test.requests('GET', '/api/issues')[0].url).toContain('sort=created');
    expect(test.requests('GET', '/api/issues')[0].url).toContain('dir=asc');
    expect(test.requests('GET', '/api/issues')[0].url).toContain('perPage=1');
    const after = test.requests('GET', STATUS).length;
    await advance(12_000);
    expect(test.requests('GET', STATUS)).toHaveLength(after);
    expect(test.calls.firstReport).toHaveLength(1);
    expect(test.screen.calls.appsChanged).toBe(0);
    expect(terminalLines(test).some((line) => line.includes('first report received'))).toBe(false);
    expect(terminalLines(test).some((line) => line.includes('listening for your first report'))).toBe(false);
  });

  it('passes null for the issue while the report is not grouped', async () => {
    const test = await atVerify();
    test.server.app.first_submission_at = ago(1000);
    test.server.issues = [firstIssue({ issue_id: null, title: null, severity: null, category: null })];
    await advance(3000);
    expect(test.calls.firstReport).toEqual([{ submissionId: 's1', issueId: null, title: null, severity: null, category: null }]);
  });

  it('waits for the report row before it hands over', async () => {
    const test = await atVerify();
    test.server.app.first_submission_at = ago(1000);
    await advance(3000);
    expect(test.calls.firstReport).toHaveLength(0);
    test.server.issues = [firstIssue()];
    await advance(3000);
    expect(test.calls.firstReport).toHaveLength(1);
  });

  it('shows the analysis notice when the first report was not analysed', async () => {
    const test = await atVerify();
    test.server.app.first_submission_at = ago(1000);
    test.server.status.firstReport = { id: 's1', distillState: 'skipped', distillError: 'ai_disabled' };
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-analysis'))).toContain('Analysis skipped.');
    expect(text(test.root.querySelector('.cxq-analysis'))).toContain('AI analysis is turned off for this app.');
  });

  it('keeps the hosts added elsewhere when it allows a blocked host', async () => {
    const test = await atVerify();
    test.server.app.domains = 'localhost, staging.example.com';
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(2000) };
    await advance(3000);
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    expect(test.requests('PATCH', '/api/projects/p7').at(-1)?.body).toEqual({ domains: 'localhost, staging.example.com, 127.0.0.1' });
  });

  it.each([
    ['ai_credit_exhausted', "reached this month's AI sorting limit"],
    ['ai_report_cap', "This month's AI-sorted reports are used"],
    ['ai_daily_cap', 'daily limit for AI analysis'],
    ['ai_gateway_missing', 'AI analysis is not available right now']
  ])('words a skipped analysis (%s) without credit talk or codes', async (code, phrase) => {
    const test = await atVerify();
    test.server.app.first_submission_at = ago(1000);
    test.server.status.firstReport = { id: 's1', distillState: 'skipped', distillError: code };
    await advance(3000);
    const shown = text(test.root.querySelector('.cxq-analysis'));
    expect(shown).toContain(phrase);
    expect(shown).not.toMatch(/credit|ai_|top up/i);
  });

  it('says a failed analysis in plain words without the server code', async () => {
    const test = await atVerify();
    test.server.app.first_submission_at = ago(1000);
    test.server.status.firstReport = { id: 's1', distillState: 'failed', distillError: 'llm_timeout_500' };
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-analysis'))).toBe('Analysis failed. The first report could not be analyzed. Open it and choose Re-analyze.');
  });

  it('keeps going when only the status call fails, and says so when the apps call fails', async () => {
    const test = await atVerify();
    test.server.statusFailures = 1;
    test.server.app.widget_first_seen_host = 'localhost:5173';
    test.server.app.widget_first_seen_at = ago(1000);
    await advance(3000);
    expect(text(liveLine(test))).toContain('✓ widget seen on localhost:5173');
    expect(text(test.root.querySelector('.cxq-failure'))).toBe('');
    test.server.projectsFailures = 1;
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-failure'))).toBe("Couldn't check just now. Trying again.");
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-failure'))).toBe('');
  });

  it('reports an expired session to the shell and stops', async () => {
    const test = await atVerify();
    test.server.statusReply = { status: 401, data: { error: 'unauthorized' } };
    await advance(3000);
    expect(test.screen.calls.authErrors).toBe(1);
    const after = test.requests('GET', STATUS).length;
    await advance(9000);
    expect(test.requests('GET', STATUS)).toHaveLength(after);
  });

  it('uses only builder words on every step', async () => {
    const test = await atVerify();
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(1000) };
    test.server.status.rejection = { code: 'honeypot', host: 'localhost', at: ago(1000) };
    await advance(130_000);
    expect(text(test.root)).not.toMatch(FORBIDDEN);
    expect(text(test.canvas.element)).not.toMatch(FORBIDDEN);
  });
});

describe('manual setup step 3: stale messages', () => {
  it('names every allowed address once another one is added', async () => {
    const test = await atVerify();
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(2000) };
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-body'))).toContain('(localhost)');
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    expect(text(test.root.querySelector('.cxq-body'))).toBe('Open Pocket Recipes at one of its addresses (localhost, 127.0.0.1), click the feedback button and send anything.');
  });

  it('shortens a long address list', async () => {
    const test = await atVerify({ hosts: ['a.example.com', 'b.example.com', 'c.example.com', 'd.example.com', 'e.example.com'] });
    expect(text(test.root.querySelector('.cxq-body'))).toContain('(a.example.com, b.example.com, c.example.com and 2 more)');
  });

  it('drops "Added. Send the report again." when a newer rejection arrives', async () => {
    const test = await atVerify();
    const first = ago(4000);
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: first };
    test.server.status.rejection = { code: 'domain_mismatch', host: '127.0.0.1', at: first };
    await advance(3000);
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    expect(text(test.root.querySelector('.cxq-blocked'))).toBe('Added. Send the report again.');
    test.server.status.rejection = { code: 'link_only', host: '127.0.0.1', at: ago(1000) };
    await advance(3000);
    expect(text(test.root.querySelector('.cxq-blocked'))).toBe('');
    expect(text(test.root.querySelector('.cxq-diag-reason'))).toContain('was rejected: the report text was only a link.');
  });

  it('keeps "Added" while the rejection on file is the one that was just fixed', async () => {
    const test = await atVerify();
    const first = ago(4000);
    test.server.status.recentRejection = { code: 'cors_origin', host: '127.0.0.1', at: first };
    test.server.status.rejection = { code: 'cors_origin', host: '127.0.0.1', at: first };
    await advance(3000);
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    await advance(9000);
    expect(text(test.root.querySelector('.cxq-blocked'))).toBe('Added. Send the report again.');
  });

  it('logs a rejection that is not about the address, once', async () => {
    const test = await atVerify();
    test.server.status.rejection = { code: 'link_only', host: 'localhost', at: ago(1000) };
    await advance(3000);
    await advance(9000);
    expect(terminalLines(test).filter((line) => line.startsWith('✗') && line.includes('report rejected · the report text was only a link'))).toHaveLength(1);
  });

  it('shows the rejection time on the 24-hour clock', async () => {
    const test = await atVerify();
    const at = ago(10 * 60_000);
    test.server.status.rejection = { code: 'link_only', host: 'localhost', at };
    await advance(3000);
    const { clockTime, shortDate } = await import('./console-issue-model');
    const shown = text(test.root.querySelector('.cxq-diag-reason'));
    expect(shown).toContain(`(${shortDate(at)}, ${clockTime(at)})`);
    expect(shown).not.toMatch(/\b(AM|PM)\b/);
  });

  it('keeps the terminal in time order with one line per event', async () => {
    const test = await atVerify();
    test.server.app.widget_first_seen_host = 'localhost:5173';
    test.server.app.widget_first_seen_at = ago(1000);
    test.server.status.recentRejection = { code: 'domain_mismatch', host: '127.0.0.1', at: ago(60_000) };
    await advance(3000);
    button(test, 'allow 127.0.0.1').click();
    await settleFake();
    test.server.app.first_submission_at = ago(500_000);
    test.server.issues = [firstIssue()];
    await advance(3000);
    const times = Array.from(test.canvas.terminal!.element.querySelectorAll('.cxc-line .cxc-time')).map((node) => text(node));
    expect(times).toEqual([...times].sort());
    const lines = terminalLines(test);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe('manual setup step 3: terminal times', () => {
  function timeOf(test: ManualTest, needle: string): string {
    const line = Array.from(test.canvas.terminal!.element.querySelectorAll('.cxc-line')).find((node) => text(node).includes(needle))!;
    return text(line.querySelector('.cxc-time'));
  }

  it('records events found together by their own times, oldest first', async () => {
    const test = await atVerify();
    const seenAt = new Date(Date.now() + 18_000).toISOString();
    const rejectedAt = new Date(Date.now() + 40_000).toISOString();
    test.server.status.rejection = { code: 'link_only', host: 'localhost', at: rejectedAt };
    test.server.app.widget_first_seen_host = 'localhost:5173';
    test.server.app.widget_first_seen_at = seenAt;
    await advance(3000);
    const { clockSeconds } = await import('./console-issue-model');
    const lines = terminalLines(test).filter((line) => line.startsWith('✓') || line.startsWith('✗'));
    expect(lines.findIndex((line) => line.includes('widget seen'))).toBeLessThan(lines.findIndex((line) => line.includes('report rejected')));
    expect(timeOf(test, 'widget seen on localhost:5173')).toBe(clockSeconds(seenAt));
    expect(timeOf(test, 'report rejected')).toBe(clockSeconds(rejectedAt));
  });

  it('shows no time for an event that turns up after a later one, never another line\'s time', async () => {
    const test = await atVerify();
    const rejectedAt = new Date(Date.now() + 40_000).toISOString();
    test.server.status.rejection = { code: 'link_only', host: 'localhost', at: rejectedAt };
    await advance(3000);
    test.server.app.widget_first_seen_host = 'localhost:5173';
    test.server.app.widget_first_seen_at = new Date(Date.now() + 18_000).toISOString();
    await advance(3000);
    const { clockSeconds } = await import('./console-issue-model');
    expect(timeOf(test, 'report rejected')).toBe(clockSeconds(rejectedAt));
    expect(timeOf(test, 'widget seen on localhost:5173')).toBe('');
  });
});

describe('manual setup styles', () => {
  it('colours the widget-seen line with the allowlisted live class', async () => {
    const { consoleSetupManualStyles } = await import('./console-setup-manual-styles');
    expect(consoleSetupManualStyles).toContain('.cxq-live-line.live { color: var(--signal-text); }');
  });
});
