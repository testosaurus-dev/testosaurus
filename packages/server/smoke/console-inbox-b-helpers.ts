import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const LISTED_ORIGIN = 'http://127.0.0.1:8787';
const REPORTS_PER_KEY = 8;

export const BLOCKED_ORIGIN = 'http://blocked.example.test:5173';
export const BLOCKED_HOST = 'blocked.example.test';

const SUBJECTS = [
  'recipe editor', 'shopping list', 'meal planner', 'timer', 'search box', 'login form', 'profile page', 'photo upload', 'export button',
  'dark mode', 'notifications', 'share sheet', 'import dialog', 'settings menu', 'tag picker', 'unit converter', 'nutrition panel',
  'pantry view', 'calendar', 'cooking mode', 'sync status', 'language picker', 'print layout', 'favourites', 'comments', 'ratings', 'onboarding'
];

export function distinctReports(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `The ${SUBJECTS[index % SUBJECTS.length]} breaks in its own way number ${index + 1}: nothing happens after the second tap`);
}

export async function refusedReport(page: Page, token: string): Promise<void> {
  const refused = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: BLOCKED_ORIGIN },
    data: {
      raw: 'This report comes from an address the app does not allow yet',
      context: { url: `${BLOCKED_ORIGIN}/checkout`, title: 'Checkout', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
      turnstileToken: 'test-token',
      hp: ''
    }
  });
  expect(refused.status()).toBeGreaterThanOrEqual(400);
  expect(refused.status()).toBeLessThan(500);
}

export async function recentRejectionHost(page: Page, projectId: string): Promise<string | null> {
  const response = await page.request.get(`/api/projects/${projectId}/install-status`);
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { recentRejection?: { host: string } | null };
  return body.recentRejection?.host ?? null;
}

export async function projectDomains(page: Page, projectId: string): Promise<string[]> {
  const response = await page.request.get('/api/projects');
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: Array<{ id: string; domains?: string }> };
  const project = body.items.find((item) => item.id === projectId);
  return (project?.domains ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
}

export async function markRaised(page: Page, projectId: string, submissionId: string, ref: string): Promise<void> {
  const listed = await page.request.get('/api/issues', { params: { project: projectId, perPage: '100' } });
  expect(listed.status()).toBe(200);
  const body = (await listed.json()) as { items: Array<{ id: string; issue_id: string | null; issue_revision: number | null }> };
  const row = body.items.find((item) => item.id === submissionId);
  expect(row?.issue_id).toBeTruthy();
  const raised = await page.request.patch(`/api/issues/${row!.issue_id}/status`, { data: { status: 'raised', ref, expectedRevision: row!.issue_revision } });
  expect(raised.status()).toBe(200);
}

export async function issueTotal(page: Page, projectId: string, status: string): Promise<number> {
  const response = await page.request.get('/api/issues', { params: { project: projectId, status, perPage: '1' } });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { total: number }).total;
}

export async function markStatus(page: Page, submissionId: string, status: string): Promise<void> {
  const changed = await page.request.patch(`/api/submissions/${submissionId}/status`, { data: { status } });
  expect(changed.status()).toBe(200);
}

export async function injectVisit(page: Page, since: string, newReports: number, newIssues: number): Promise<void> {
  await page.route('**/api/console/status**', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, visit: { since, newReports, newIssues } } });
  });
}

export async function seedSpread(page: Page, projectId: string, firstToken: string, texts: string[]): Promise<void> {
  const tokens = [firstToken];
  while (tokens.length * REPORTS_PER_KEY < texts.length) {
    const minted = await page.request.post(`/api/projects/${projectId}/tokens`, { data: { name: `smoke-${tokens.length}` } });
    expect(minted.status()).toBe(201);
    tokens.push(((await minted.json()) as { token: string }).token);
  }
  for (const [index, raw] of texts.entries()) {
    const submitted = await page.request.post('/api/submit', {
      headers: { 'x-api-key': tokens[Math.floor(index / REPORTS_PER_KEY)], origin: LISTED_ORIGIN, 'cf-connecting-ip': `10.77.${Math.floor(index / 200)}.${(index % 200) + 1}` },
      data: {
        raw,
        context: { url: 'https://app.example.com/checkout', title: 'Checkout', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
        turnstileToken: 'test-token',
        hp: ''
      }
    });
    expect(submitted.status()).toBe(201);
  }
}
