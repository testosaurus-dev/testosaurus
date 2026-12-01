import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, sheet } from './console-helpers';
import { openMoreMenu } from './console-issue-parts-helpers';

export interface ListedIssue {
  reportId: string;
  issueId: string;
  title: string;
}

interface ListedRow {
  id: string;
  issue_id: string | null;
  title: string | null;
  raw_preview: string;
  report_count?: number;
}

export const SHEET_NAME = 'merge or split';

export async function issuesOf(page: Page, projectId: string): Promise<Array<ListedIssue & { reportCount: number }>> {
  const response = await page.request.get('/api/issues', { params: { project: projectId, perPage: '50' } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: ListedRow[] };
  return body.items
    .filter((row) => row.issue_id !== null)
    .map((row) => ({ reportId: row.id, issueId: row.issue_id as string, title: row.title ?? row.raw_preview, reportCount: row.report_count ?? 1 }));
}

export async function waitForIssues(page: Page, projectId: string, count: number): Promise<Array<ListedIssue & { reportCount: number }>> {
  await expect.poll(async () => (await issuesOf(page, projectId)).length, { timeout: CHROME_TIMEOUT_MS, message: `${count} issues are listed` }).toBe(count);
  return issuesOf(page, projectId);
}

export function groupingSheet(page: Page): Locator {
  return sheet(page, SHEET_NAME);
}

export async function openGroupingFromMenu(page: Page): Promise<Locator> {
  const menu = await openMoreMenu(page);
  await menu.getByRole('menuitem', { name: 'merge or split…', exact: true }).click();
  const dialog = groupingSheet(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.cxe-grouping-heading')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  return dialog;
}

export async function mergeInto(dialog: Locator, query: string): Promise<void> {
  await dialog.locator('.cxe-grouping-merge > summary').click();
  await dialog.getByLabel('search issues in this app').fill(query);
  await dialog.getByRole('button', { name: 'find issues', exact: true }).click();
  const result = dialog.locator('.cxe-grouping-result').first();
  await expect(result).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await result.click();
  const confirm = dialog.getByRole('button', { name: 'merge into this issue', exact: true });
  await expect(confirm).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await confirm.click();
}
