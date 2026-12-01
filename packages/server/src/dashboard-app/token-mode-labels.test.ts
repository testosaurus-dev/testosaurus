// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

const STANDARD = 'standard: testers opt in to each capture';
const TEST_SESSION = 'test session: one up-front consent covers screenshot and replay';
const SEARCH = '?view=settings&section=install&project=p1';

interface Token {
  id: string;
  name: string;
  mode: 'passive' | 'active';
  token: string;
  created_at: string;
  revoked_at: string | null;
  submissionCount: number;
  lastUsedAt: string | null;
}

let current: ScreenTest | null = null;

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

function token(over: Partial<Token>): Token {
  return { id: 't1', name: 'website', mode: 'passive', token: 'tok_public_one', created_at: '2026-10-16T09:00:00Z', revoked_at: null, submissionCount: 0, lastUsedAt: null, ...over };
}

async function mountInstall(tokens: Token[]): Promise<{ test: ScreenTest; fixture: Fixture; tokens: Token[] }> {
  const fixture = createFixture();
  fixture.projects = [{ ...fixture.projects[0], name: 'Pocket Recipes', domains: 'app.example.com' }];
  fixture.responses['/testosaurus.version.json'] = { hash: 'abc', url: '/sdk/testosaurus.abc.js' };
  fixture.responses['/api/projects/p1/install-status'] = { rejection: null, firstReport: null };
  fixture.route = ({ method, url, body }) => {
    if (url.pathname === '/api/projects/p1/tokens' && method === 'GET') return { status: 200, data: { items: tokens } };
    const match = url.pathname.match(/^\/api\/tokens\/([^/]+)$/);
    if (match && method === 'PATCH') {
      const target = tokens.find((item) => item.id === match[1])!;
      Object.assign(target, body);
      return { status: 200, data: { id: target.id, name: target.name, mode: target.mode } };
    }
    return undefined;
  };
  current = await mountScreenForTest(async () => (await import('./console-settings-install')).installScreen, { search: SEARCH, fixture });
  return { test: current, fixture, tokens };
}

function tokenRows(test: ScreenTest): HTMLElement[] {
  return Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('tbody tr'));
}

function openMenu(test: ScreenTest, row: HTMLElement): HTMLElement[] {
  row.querySelector<HTMLButtonElement>('.cxk-action > button')!.click();
  return Array.from(test.ctx.screen.querySelectorAll<HTMLElement>('.cxk-menu-item'));
}

describe('public app token modes', () => {
  it('labels the two modes by what the tester is asked, not by internal names', async () => {
    const { test } = await mountInstall([token({ mode: 'passive' })]);
    const items = openMenu(test, tokenRows(test)[0]);
    expect(items.map((item) => text(item))).toEqual(['rename…', `${STANDARD}[current]`, TEST_SESSION]);
  });

  it('marks the test session as current for an active token and tags its name', async () => {
    const { test } = await mountInstall([token({ mode: 'passive' }), token({ id: 't2', name: 'staging', mode: 'active', token: 'tok_two' })]);
    const [passive, active] = tokenRows(test);
    expect(text(passive.querySelector('td[data-col="name"]'))).toBe('website');
    expect(text(active.querySelector('td[data-col="name"]'))).toContain('[test session]');
    const items = openMenu(test, active);
    expect(items.map((item) => text(item))).toEqual(['rename…', STANDARD, `${TEST_SESSION}[current]`]);
  });

  it('keeps the stored values when a mode is chosen from the menu', async () => {
    const { test, fixture, tokens } = await mountInstall([token({ mode: 'passive' })]);
    openMenu(test, tokenRows(test)[0])[2].click();
    await settle();
    expect(tokens[0].mode).toBe('active');
    expect(fixture.requests.filter((request) => request.url === '/api/tokens/t1' && request.method === 'PATCH').map((request) => request.body)).toEqual([{ mode: 'active' }]);
    openMenu(test, tokenRows(test)[0])[1].click();
    await settle();
    expect(tokens[0].mode).toBe('passive');
    expect(fixture.requests.filter((request) => request.url === '/api/tokens/t1' && request.method === 'PATCH').map((request) => request.body)).toEqual([{ mode: 'active' }, { mode: 'passive' }]);
  });
});
