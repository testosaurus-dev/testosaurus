// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { bootConsole, createFixture, requestsTo, shutdown, text } from './console-test-kit';

afterEach(shutdown);

describe('operator endpoints', () => {
  const pages = [
    '',
    '?view=insights&project=p1',
    '?view=overview',
    '?view=settings&section=agent&project=p1',
    '?view=settings&section=billing&project=p1',
    '?view=settings&section=team&project=p1',
    '?view=settings&section=security&project=p1',
    '?view=settings&section=install&project=p1',
    '?view=beta',
    '?view=referrals'
  ];

  it.each(pages)('never calls operator-only endpoints for a non-operator session on %j', async (search) => {
    const harness = await bootConsole(search, createFixture());
    expect(requestsTo(harness, '/api/account/access').length).toBeGreaterThan(0);
    const operatorOnly = harness.fixture.requests.filter((request) => request.url.includes('/api/operator/') || request.url.includes('/api/origins') || request.url.includes('/api/ops/'));
    expect(operatorOnly).toEqual([]);
  });
});

describe('claim screens', () => {
  const TOKEN = 'a'.repeat(64);

  it('a beta invitation still opens the console claim when account access cannot load', async () => {
    const fixture = createFixture({
      failPaths: ['/api/account/access'],
      route: ({ method, url }) => (method === 'GET' && url.pathname === `/api/beta/invitations/${TOKEN}`
        ? { status: 200, data: { available: true, expiresAt: '2026-10-30T12:00:00Z', maskedEmail: 'd***@example.com', hasAccount: true, accessEndsAt: '2026-12-31T23:59:59Z', grantMicros: 10_000_000, matchesAccount: true } }
        : undefined)
    });
    const harness = await bootConsole(`?betaInvite=${TOKEN}`, fixture);
    expect(text(harness.root.querySelector('.cxc-paper h1'))).toBe('›claim beta access');
    expect(harness.root.querySelector('[data-front-failure]')).toBeNull();
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBe(TOKEN);
  });
});
