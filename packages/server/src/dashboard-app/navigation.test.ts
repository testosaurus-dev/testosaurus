import { describe, expect, it } from 'vitest';
import { parseDashboardRoute, serializeDashboardRoute } from './navigation';

describe('dashboard navigation state', () => {
  it('defaults to the feedback inbox with a valid first page', () => {
    const route = parseDashboardRoute('https://test.test/dashboard/');
    expect(route.view).toBe('submissions');
    expect(route.inbox.page).toBe(1);
    expect(route.project).toBeNull();
  });

  it('round trips working context without losing return parameters', () => {
    const url = 'https://test.test/dashboard/?view=settings&project=p2&section=installation&id=r1&invite=inv&billing=success&gh_connected=1&q=checkout&url=https%3A%2F%2Fapp.test%2Fcheckout&status=new&processing=failed&sort=severity&order=asc&page=3&perPage=50';
    const route = parseDashboardRoute(url);
    expect(route).toMatchObject({ view: 'settings', project: 'p2', section: 'installation', id: 'r1', inbox: { q: 'checkout', url: 'https://app.test/checkout', status: 'new', processing: 'failed', sort: 'severity', order: 'asc', page: 3, perPage: 50 } });
    const serialized = serializeDashboardRoute(route, url);
    expect(parseDashboardRoute(serialized)).toEqual(route);
    expect(new URL(serialized).searchParams.get('invite')).toBe('inv');
    expect(new URL(serialized).searchParams.get('billing')).toBe('success');
    expect(new URL(serialized).searchParams.get('gh_connected')).toBe('1');
  });

  it('bounds pages and rejects unknown view and sort values', () => {
    const route = parseDashboardRoute('https://test.test/?view=unknown&page=-5&perPage=100000&sort=password&order=anything');
    expect(route.view).toBe('submissions');
    expect(route.inbox.page).toBe(1);
    expect(route.inbox.perPage).toBe(25);
    expect(route.inbox.sort).toBe('impact');
    expect(route.inbox.order).toBe('desc');
  });

  it('opens the inbox sorted by priority and keeps the URL clean for it', () => {
    const url = 'https://test.test/dashboard/?view=submissions';
    const route = parseDashboardRoute(url);
    expect(route.inbox.sort).toBe('impact');
    expect(new URL(serializeDashboardRoute(route, url)).searchParams.has('sort')).toBe(false);
    expect(parseDashboardRoute('https://test.test/?sort=impact').inbox.sort).toBe('impact');
  });

  it('forces descending order for the priority sort', () => {
    expect(parseDashboardRoute('https://test.test/?sort=impact&order=asc').inbox.order).toBe('desc');
    expect(parseDashboardRoute('https://test.test/?order=asc').inbox.order).toBe('desc');
    expect(parseDashboardRoute('https://test.test/?sort=created&order=asc').inbox.order).toBe('asc');
  });

  it('keeps an explicit last-report sort in the URL', () => {
    const url = 'https://test.test/dashboard/?view=submissions&sort=created&order=asc';
    const route = parseDashboardRoute(url);
    expect(route.inbox.sort).toBe('created');
    const serialized = serializeDashboardRoute(route, url);
    expect(new URL(serialized).searchParams.get('sort')).toBe('created');
    expect(parseDashboardRoute(serialized)).toEqual(route);
  });

  it('removes cleared filters and report ids while retaining the selected project', () => {
    const original = 'https://test.test/?project=p1&q=checkout&id=report&page=8';
    const route = parseDashboardRoute(original);
    const next = serializeDashboardRoute({ ...route, id: null, inbox: { ...route.inbox, q: '', page: 1 } }, original);
    expect(new URL(next).searchParams.has('q')).toBe(false);
    expect(new URL(next).searchParams.has('id')).toBe(false);
    expect(parseDashboardRoute(next).project).toBe('p1');
  });
});
