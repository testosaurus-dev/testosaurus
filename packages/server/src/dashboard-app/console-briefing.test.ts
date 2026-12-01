// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { BriefingFacts, BriefingLinks } from './console-briefing';

type Briefing = typeof import('./console-briefing');
let briefing: Briefing;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  briefing = await import('./console-briefing');
});

const LINKS: BriefingLinks = {
  issues: '/dashboard/?view=submissions&project=p1&status=open',
  reports: '/dashboard/?view=submissions&project=p1&status=open&mode=reports',
  critical: '/dashboard/?view=submissions&project=p1&status=open&severity=critical',
  high: '/dashboard/?view=submissions&project=p1&status=open&severity=high',
  fixes: '/dashboard/?view=submissions&project=p1&status=open&fix=proposed'
};

const FACTS: BriefingFacts = { issues: 8, reports: 15, critical: 0, high: 0, fixes: 0, fixAgents: [] };

function sentence(facts: Partial<BriefingFacts>): HTMLParagraphElement {
  return briefing.briefingSentence({ ...FACTS, ...facts }, LINKS);
}

function words(node: Element): string {
  return (node.textContent ?? '').replace(/\s+/g, ' ');
}

describe('briefingSentence grammar', () => {
  it.each([
    [{ issues: 0, reports: 0 }, 'No open issues.'],
    [{ issues: 0, reports: 4, critical: 2, fixes: 3 }, 'No open issues.'],
    [{ issues: 1, reports: 1 }, '1 report, grouped into 1 issue. Nothing critical or high.'],
    [{}, '15 reports, grouped into 8 issues. Nothing critical or high.'],
    [{ critical: 1, high: 2 }, '15 reports, grouped into 8 issues. 1 critical, 2 high.'],
    [{ critical: 3 }, '15 reports, grouped into 8 issues. 3 critical.'],
    [{ high: 1 }, '15 reports, grouped into 8 issues. 1 high.'],
    [{ critical: 1, high: 2, fixes: 1, fixAgents: ['claude code'] }, '15 reports, grouped into 8 issues. 1 critical, 2 high. claude code proposed 1 fix.'],
    [{ fixes: 2, fixAgents: ['claude code'] }, '15 reports, grouped into 8 issues. Nothing critical or high. claude code proposed 2 fixes.'],
    [{ fixes: 3, fixAgents: ['claude code', 'codex'] }, '15 reports, grouped into 8 issues. Nothing critical or high. Agents proposed 3 fixes.'],
    [{ fixes: 1, fixAgents: [] }, '15 reports, grouped into 8 issues. Nothing critical or high. 1 fix proposed.'],
    [{ fixes: 4, fixAgents: [] }, '15 reports, grouped into 8 issues. Nothing critical or high. 4 fixes proposed.']
  ] as Array<[Partial<BriefingFacts>, string]>)('%j', (facts, expected) => {
    expect(words(sentence(facts))).toBe(expected);
  });
});

describe('the since-last-visit clause', () => {
  const NOW = new Date(2026, 9, 20, 14, 0, 0).getTime();
  const localIso = (day: number, hour = 9): string => new Date(2026, 9, day, hour, 0, 0).toISOString();
  const since = (visit: { since: string | null; newReports: number; newIssues: number } | null, nowMs = NOW) => briefing.briefingSince(visit, nowMs);

  it('names the weekday when the last visit is within 6 days', () => {
    expect(since({ since: localIso(17), newReports: 4, newIssues: 3 })).toEqual({ label: 'Saturday', reports: 4, issues: 3 });
    expect(since({ since: localIso(19), newReports: 4, newIssues: 3 })!.label).toBe('Monday');
    expect(since({ since: localIso(14), newReports: 1, newIssues: 1 })!.label).toBe('Wednesday');
  });

  it('names the date beyond 6 days', () => {
    expect(since({ since: localIso(13), newReports: 4, newIssues: 3 })!.label).toBe('Oct 13');
    expect(since({ since: localIso(3), newReports: 4, newIssues: 3 })!.label).toBe('Oct 3');
  });

  it('says today for a visit earlier the same day', () => {
    expect(since({ since: localIso(20, 8), newReports: 2, newIssues: 1 })!.label).toBe('today');
  });

  it('is absent on a first visit, without new reports or with a bad date', () => {
    expect(since(null)).toBeNull();
    expect(since({ since: null, newReports: 0, newIssues: 0 })).toBeNull();
    expect(since({ since: null, newReports: 4, newIssues: 3 })).toBeNull();
    expect(since({ since: localIso(17), newReports: 0, newIssues: 0 })).toBeNull();
    expect(since({ since: 'garbage', newReports: 2, newIssues: 1 })).toBeNull();
  });

  it.each([
    [{ label: 'Friday', reports: 4, issues: 3 }, 'Since Friday: 4 new reports. They are in 3 issues. 15 reports, grouped into 8 issues. Nothing critical or high.'],
    [{ label: 'Friday', reports: 1, issues: 1 }, 'Since Friday: 1 new report. It is in 1 issue. 15 reports, grouped into 8 issues. Nothing critical or high.'],
    [{ label: 'Oct 3', reports: 2, issues: 0 }, 'Since Oct 3: 2 new reports. 15 reports, grouped into 8 issues. Nothing critical or high.']
  ])('writes %j in front of the counts', (clause, expected) => {
    expect(words(briefing.briefingSentence(FACTS, LINKS, clause))).toBe(expected);
  });

  it('says it once when every listed report is new, and keeps the two sentences when the numbers differ', () => {
    expect(words(briefing.briefingSentence(FACTS, LINKS, { label: 'Monday', reports: 15, issues: 8 }))).toBe('Since Monday: 15 new reports in 8 issues. Nothing critical or high.');
    expect(words(briefing.briefingSentence({ ...FACTS, reports: 1, issues: 1 }, LINKS, { label: 'Monday', reports: 1, issues: 1 }))).toBe('Since Monday: 1 new report in 1 issue. Nothing critical or high.');
    expect(words(briefing.briefingSentence(FACTS, LINKS, { label: 'Monday', reports: 14, issues: 8 }))).toBe('Since Monday: 14 new reports. They are in 8 issues. 15 reports, grouped into 8 issues. Nothing critical or high.');
    expect(words(briefing.briefingSentence(FACTS, LINKS, { label: 'Monday', reports: 15, issues: 7 }))).toContain('15 reports, grouped into 8 issues.');
  });

  it('links the new reports to the reports view and the new issues to the issues view', () => {
    const node = briefing.briefingSentence(FACTS, LINKS, { label: 'Friday', reports: 4, issues: 3 });
    const links = Array.from(node.querySelectorAll('a'));
    expect(links.slice(0, 2).map((link) => [words(link), link.getAttribute('href'), link.getAttribute('data-cx-nav')])).toEqual([
      ['4 new reports', LINKS.reports, 'exact'],
      ['3 issues', LINKS.issues, 'exact']
    ]);
  });

  it('is left out when no issue is open and without a clause argument', () => {
    expect(words(briefing.briefingSentence({ ...FACTS, issues: 0 }, LINKS, { label: 'Friday', reports: 4, issues: 3 }))).toBe('No open issues.');
    expect(words(briefing.briefingSentence(FACTS, LINKS, null))).toBe('15 reports, grouped into 8 issues. Nothing critical or high.');
  });
});

describe('briefingSentence markup and links', () => {
  it('is a paragraph of class cxk-brief', () => {
    const node = sentence({});
    expect(node.tagName).toBe('P');
    expect(node.classList.contains('cxk-brief')).toBe(true);
  });

  it('has no links when there are no open issues', () => {
    expect(sentence({ issues: 0 }).querySelector('a')).toBeNull();
  });

  it('links each number phrase to its filter with an exact navigation marker', () => {
    const node = sentence({ critical: 1, high: 2, fixes: 2, fixAgents: ['claude code'] });
    const links = Array.from(node.querySelectorAll('a'));
    expect(links.map((link) => [words(link), link.getAttribute('href')])).toEqual([
      ['15 reports', LINKS.reports],
      ['8 issues', LINKS.issues],
      ['1 critical', LINKS.critical],
      ['2 high', LINKS.high],
      ['claude code proposed 2 fixes', LINKS.fixes]
    ]);
    for (const link of links) expect(link.getAttribute('data-cx-nav')).toBe('exact');
  });

  it('puts the numbers in cxk-brief-num spans and colours severity and agent links by class', () => {
    const node = sentence({ critical: 1, high: 2, fixes: 2, fixAgents: ['claude code'] });
    const nums = Array.from(node.querySelectorAll('.cxk-brief-num')).map((num) => num.textContent);
    expect(nums).toEqual(['15', '8', '1', '2', '2']);
    const [reports, issues, critical, high, fix] = Array.from(node.querySelectorAll('a'));
    expect(critical.classList.contains('cxk-brief-critical')).toBe(true);
    expect(high.classList.contains('cxk-brief-high')).toBe(true);
    expect(fix.classList.contains('agent-brief')).toBe(true);
    for (const plain of [reports, issues]) {
      expect(plain.classList.contains('agent-brief')).toBe(false);
      expect(plain.classList.contains('cxk-brief-critical')).toBe(false);
    }
  });

  it('links the whole fix phrase for several agents and for unknown agents', () => {
    const several = sentence({ fixes: 3, fixAgents: ['a', 'b'] });
    expect(words(several.querySelector('.agent-brief')!)).toBe('Agents proposed 3 fixes');
    const unknown = sentence({ fixes: 1 });
    expect(words(unknown.querySelector('.agent-brief')!)).toBe('1 fix proposed');
    expect(unknown.querySelector('.agent-brief')!.getAttribute('href')).toBe(LINKS.fixes);
  });
});

describe('loadBriefingFacts', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
  });

  it('asks for the open issue list and the proposed fixes in parallel with the exact parameters', async () => {
    const fixture = createFixture({ openIssues: 8, issues: [{ id: 'a', fix_agent: 'codex' }, { id: 'b', fix_agent: 'claude code' }, { id: 'c', fix_agent: 'codex' }, { id: 'd', fix_agent: null }, { id: 'e' }] });
    installFetch(fixture);
    const facts = await briefing.loadBriefingFacts('p1');
    await settle();
    const requests = fixture.requests.filter((request) => request.url.startsWith('/api/issues'));
    expect(requests).toHaveLength(2);
    const params = requests.map((request) => Object.fromEntries(new URL(request.url, 'http://x').searchParams));
    expect(params).toContainEqual({ project: 'p1', status: 'open', perPage: '1' });
    expect(params).toContainEqual({ project: 'p1', status: 'open', fix: 'proposed', perPage: '100' });
    expect(facts.issues).toBe(8);
    expect(facts.fixes).toBe(5);
    expect(facts.fixAgents).toEqual(['claude code', 'codex']);
  });

  it('names the agents by their connect client when the server knows it', async () => {
    const fixture = createFixture({ openIssues: 3, issues: [{ id: 'a', fix_agent: 'triage key', fix_client: 'claude-code' }, { id: 'b', fix_agent: 'other key', fix_client: 'other' }, { id: 'c', fix_agent: 'old key' }] });
    installFetch(fixture);
    const facts = await briefing.loadBriefingFacts('p1');
    expect(facts.fixAgents).toEqual(['claude-code', 'old key', 'other key']);
  });

  it('maps reports and severity counts from the first answer', async () => {
    const fixture = createFixture();
    fixture.responses['/api/issues'] = { items: [{ id: 'a', fix_agent: 'codex' }], ids: ['a'], total: 8, reportTotal: 15, page: 1, perPage: 1, stats: { total: 8, byCategory: {}, bySeverity: { critical: 1, high: 2, low: 4 }, byProject: {}, byStatus: {} } };
    installFetch(fixture);
    const facts = await briefing.loadBriefingFacts('p1');
    expect(facts).toEqual({ issues: 8, reports: 15, critical: 1, high: 2, fixes: 8, fixAgents: ['codex'] });
  });

  it('defaults missing severities to zero', async () => {
    const fixture = createFixture({ openIssues: 3 });
    installFetch(fixture);
    const facts = await briefing.loadBriefingFacts('p1');
    expect(facts.critical).toBe(0);
    expect(facts.high).toBe(0);
    expect(facts.reports).toBe(3);
    expect(facts.fixAgents).toEqual([]);
  });

  it('passes the abort signal to both requests', async () => {
    const fixture = createFixture();
    installFetch(fixture);
    const seen: Array<AbortSignal | undefined> = [];
    const original = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init?.signal ?? undefined);
      return original(input, init);
    }) as typeof fetch;
    const controller = new AbortController();
    await briefing.loadBriefingFacts('p1', controller.signal);
    expect(seen).toHaveLength(2);
    expect(seen.every((signal) => signal === controller.signal)).toBe(true);
  });

  it('propagates errors so the caller can offer a retry', async () => {
    const fixture = createFixture();
    fixture.failPaths = ['/api/issues'];
    installFetch(fixture);
    await expect(briefing.loadBriefingFacts('p1')).rejects.toThrow();
  });
});
