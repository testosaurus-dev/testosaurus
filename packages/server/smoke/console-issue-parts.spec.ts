import { expect, test } from '@playwright/test';
import { CHROME_TIMEOUT_MS, computed, gotoConsole, registerFreeConsoleVisitor, waitForInboxCount } from './console-helpers';
import { CONSOLE_ENTRIES, EVIDENCE_REPORT, consoleBlock, evidence, moreButton, openEvidenceTab, openMoreMenu, seedEvidenceReport, setAppearance } from './console-issue-parts-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';

test('1. the evidence tabs show the console in the ink block and the viewport in the context', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    const id = await seedEvidenceReport(page, visitor.token);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id });

    await openEvidenceTab(page, /^console/);
    const block = consoleBlock(page);
    await expect(block).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const entry of CONSOLE_ENTRIES) await expect(block).toContainText(entry.text);
    await expect(block.locator('.cxe-line-error')).toContainText('✗');
    await expect(block.locator('.cxe-line-warn')).not.toContainText('✗');
    await expect(evidence(page).locator('.cxe-evidence-caption')).toContainText('from report');

    await evidence(page).getByRole('tab', { name: 'context' }).click();
    await expect(evidence(page)).toContainText('1440×900');
    await expect(evidence(page)).toContainText('Chrome 129 · macOS');

    await evidence(page).getByRole('tab', { name: /^console/ }).click();
    await setAppearance(page, 'light');
    const light = await computed(block, 'background-color');
    const lightText = await computed(block, 'color');
    await setAppearance(page, 'dark');
    const dark = await computed(block, 'background-color');
    const darkText = await computed(block, 'color');
    expect(light).not.toBe('');
    expect(dark).toBe(light);
    expect(darkText).toBe(lightText);
  } finally {
    await visitor.context.close();
  }
});

test('2. the more menu opens with copy link and dismiss, hides prompt style without roles, and asks before deleting', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    const id = await seedEvidenceReport(page, visitor.token);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id });
    await waitForInboxCount(page, 1);

    const menu = await openMoreMenu(page);
    await expect(menu.getByRole('menuitem', { name: 'copy link', exact: true })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'dismiss', exact: true })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /^prompt style/ })).toHaveCount(0);
    await expect(menu.getByRole('menuitem', { name: 'delete this report…', exact: true })).toBeVisible();

    await menu.getByRole('menuitem', { name: 'delete this report…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this report?', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("The report, its screenshot and replay are removed. This can't be undone.");

    await dialog.getByRole('button', { name: /^cancel/ }).click();
    await expect(dialog).toBeHidden();
    expect((await page.request.get(`/api/submissions/${id}`)).status()).toBe(200);
    await expect(moreButton(page)).toBeVisible();

    const again = await openMoreMenu(page);
    await again.getByRole('menuitem', { name: 'delete this report…', exact: true }).click();
    await page.getByRole('dialog', { name: 'Delete this report?', exact: true }).getByRole('button', { name: 'delete report', exact: true }).click();

    await expect.poll(async () => (await page.request.get(`/api/submissions/${id}`)).status(), { timeout: CHROME_TIMEOUT_MS }).toBe(404);
    await waitForInboxCount(page, 0);
    await expect(page.getByText(EVIDENCE_REPORT)).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});
