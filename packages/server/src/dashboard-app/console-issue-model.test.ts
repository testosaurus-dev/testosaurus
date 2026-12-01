// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

type Model = typeof import('./console-issue-model');
let model: Model;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  model = await import('./console-issue-model');
});

const base = { id: 'r1', status: 'new', raised_ref: null, fix_state: null, fix_agent: null, fix_checks: null };

describe('STATUS_LABELS', () => {
  it('names the four statuses in builder words', () => {
    expect(model.STATUS_LABELS).toEqual({ new: 'open', resolved: 'resolved', dismissed: 'dismissed', raised: 'sent to tracker' });
  });
});

describe('issueDisplayId', () => {
  it.each([
    [{ id: 'abc', issue_id: 'ab-12_cd34ef99' }, 'ISS-AB12CD'],
    [{ id: 'abc', issue_id: '9f8e7d6c' }, 'ISS-9F8E7D'],
    [{ id: 'rep-1234567', issue_id: null }, 'REP-REP123'],
    [{ id: 'q1w2e3r4' }, 'REP-Q1W2E3'],
    [{ id: 'q1', issue_id: '' }, 'REP-Q1']
  ])('%j -> %s', (row, expected) => {
    expect(model.issueDisplayId(row)).toBe(expected);
  });
});

describe('severityOf', () => {
  it.each([['critical', 'critical'], ['high', 'high'], ['medium', 'medium'], ['low', 'low'], ['urgent', null], ['', null], [null, null], [undefined, null], ['HIGH', null]])('%s -> %s', (value, expected) => {
    expect(model.severityOf(value as string | null | undefined)).toBe(expected);
  });
});

describe('issueTitle', () => {
  it.each([
    [{ title: 'Save button is dead', raw_preview: 'raw' }, 'Save button is dead'],
    [{ title: null, raw_preview: 'It crashes [tags: bug, ui]' }, 'It crashes'],
    [{ title: '', raw_preview: '  spaced out  ' }, 'spaced out'],
    [{ title: null, raw_preview: '' }, 'Report awaiting analysis'],
    [{ title: '  ', raw_preview: '' }, 'Report awaiting analysis']
  ])('%j -> %s', (row, expected) => {
    expect(model.issueTitle(row)).toBe(expected);
  });
});

describe('pathOf', () => {
  it.each([
    ['https://shop.example.com/recipes/new?x=1#top', '/recipes/new'],
    ['https://shop.example.com', '/'],
    ['not a url', null],
    ['', null],
    [null, null],
    [undefined, null]
  ])('%s -> %s', (value, expected) => {
    expect(model.pathOf(value)).toBe(expected);
  });
});

describe('trackerOf', () => {
  it.each([
    ['https://github.com/acme/web/issues/123', { destination: 'GitHub', label: 'GitHub #123', href: 'https://github.com/acme/web/issues/123' }],
    ['https://linear.app/acme/issue/ENG-12/save-button', { destination: 'Linear', label: 'Linear ENG-12', href: 'https://linear.app/acme/issue/ENG-12/save-button' }],
    ['https://jira.example.com/browse/X-1', { destination: 'tracker', label: 'tracker', href: 'https://jira.example.com/browse/X-1' }],
    ['http://github.com/acme/web/issues/5', { destination: 'tracker', label: 'http://github.com/acme/web/issues/5', href: null }],
    ['javascript:alert(1)', { destination: 'tracker', label: 'javascript:alert(1)', href: null }],
    ['ENG-77', { destination: 'tracker', label: 'ENG-77', href: null }],
    ['', null],
    [null, null],
    [undefined, null]
  ])('%s', (ref, expected) => {
    expect(model.trackerOf(ref)).toEqual(expected);
  });
});

describe('agentStateOf', () => {
  it('lets a resolved or dismissed status win over any fix state', () => {
    expect(model.agentStateOf({ ...base, status: 'resolved', fix_state: 'shipped', fix_agent: 'claude' }, true)).toEqual({ kind: 'resolved' });
    expect(model.agentStateOf({ ...base, status: 'dismissed', fix_state: 'proposed' }, true)).toEqual({ kind: 'dismissed' });
  });

  it('lets raised beat proposed and carry the tracker label and link', () => {
    expect(model.agentStateOf({ ...base, status: 'raised', raised_ref: 'https://github.com/acme/web/issues/9', fix_state: 'proposed' }, true)).toEqual({
      kind: 'raised',
      destination: 'GitHub #9',
      href: 'https://github.com/acme/web/issues/9'
    });
    expect(model.agentStateOf({ ...base, status: 'raised', raised_ref: 'ENG-5' }, false)).toEqual({ kind: 'raised', destination: 'ENG-5', href: undefined });
    expect(model.agentStateOf({ ...base, status: 'raised', raised_ref: null }, false)).toEqual({ kind: 'raised', destination: 'tracker', href: undefined });
  });

  it('reports a shipped fix with its agent or the fallback name', () => {
    expect(model.agentStateOf({ ...base, fix_state: 'shipped', fix_agent: 'claude code' }, true)).toEqual({ kind: 'shipped', agent: 'claude code' });
    expect(model.agentStateOf({ ...base, fix_state: 'shipped' }, true)).toEqual({ kind: 'shipped', agent: 'agent' });
  });

  it('reports a proposed fix and adds the checks only when some failed', () => {
    expect(model.agentStateOf({ ...base, fix_state: 'proposed', fix_agent: 'codex', fix_checks: { failed: 0, total: 4 } }, true)).toEqual({ kind: 'proposed', agent: 'codex', checks: undefined });
    expect(model.agentStateOf({ ...base, fix_state: 'proposed', fix_agent: 'codex', fix_checks: { failed: 2, total: 4 } }, true)).toEqual({ kind: 'proposed', agent: 'codex', checks: { failed: 2, total: 4 } });
    expect(model.agentStateOf({ ...base, fix_state: 'proposed' }, true)).toEqual({ kind: 'proposed', agent: 'agent', checks: undefined });
    expect(model.agentStateOf({ ...base, fix_state: 'proposed', fix_agent: 'my triage key', fix_client: 'claude-code' }, true)).toEqual({ kind: 'proposed', agent: 'claude-code', checks: undefined });
    expect(model.agentStateOf({ ...base, fix_state: 'shipped', fix_agent: 'my triage key', fix_client: 'codex' }, true)).toEqual({ kind: 'shipped', agent: 'codex' });
    expect(model.agentStateOf({ ...base, fix_state: 'shipped', fix_agent: 'my triage key', fix_client: 'other' }, true)).toEqual({ kind: 'shipped', agent: 'my triage key' });
    expect(model.agentStateOf({ ...base, fix_state: 'shipped', fix_agent: 'my triage key', fix_client: null }, true)).toEqual({ kind: 'shipped', agent: 'my triage key' });
  });

  it('falls back to no-fix when an agent is known and none otherwise', () => {
    expect(model.agentStateOf(base, true)).toEqual({ kind: 'no-fix' });
    expect(model.agentStateOf(base, false)).toEqual({ kind: 'none' });
    expect(model.agentStateOf({ id: 'r1', status: 'new' } as never, true)).toEqual({ kind: 'no-fix' });
  });
});

describe('time and count text', () => {
  const NOW = Date.parse('2026-10-16T14:02:00Z');

  it('agoText uses formatAge', () => {
    expect(model.agoText('2026-10-16T14:01:40Z', NOW)).toBe('<1 min ago');
    expect(model.agoText('2026-10-16T13:32:00Z', NOW)).toBe('30 min ago');
    expect(model.agoText('2026-10-16T09:02:00Z', NOW)).toBe('5 h ago');
    expect(model.agoText('2026-10-13T14:02:00Z', NOW)).toBe('3 d ago');
  });

  it('formats exact times in the viewer time zone with the documented formatter', () => {
    const iso = '2026-10-16T14:02:00Z';
    const parts = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    expect(model.exactTime(iso)).toBe(parts);
    expect(model.exactTime(iso)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 2026, \d{2}:\d{2}$/);
    expect(model.shortDate(iso)).toBe(new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(iso)));
    expect(model.shortDate(iso)).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
    expect(model.clockTime(iso)).toBe(new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)));
    expect(model.clockTime(iso)).toMatch(/^\d{2}:\d{2}$/);
  });

  it('never prints 24:00 for midnight', () => {
    const local = new Date(2026, 9, 17, 0, 5);
    expect(model.clockTime(local.toISOString())).toBe('00:05');
    expect(model.exactTime(local.toISOString())).toMatch(/, 00:05$/);
  });

  it('pluralises', () => {
    expect(model.plural(1, 'report')).toBe('1 report');
    expect(model.plural(0, 'report')).toBe('0 reports');
    expect(model.plural(2, 'report')).toBe('2 reports');
    expect(model.plural(2, 'fix', 'fixes')).toBe('2 fixes');
    expect(model.plural(1, 'fix', 'fixes')).toBe('1 fix');
  });
});
