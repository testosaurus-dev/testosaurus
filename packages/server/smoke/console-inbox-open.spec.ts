import { expect, test } from '@playwright/test';
import { CHROME_TIMEOUT_MS, focusedMatches, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor, reloadConsole, seedReports } from './console-helpers';
import {
  backToInbox,
  chromeVisible,
  focusIsOnRow,
  openInbox,
  openPage,
  openedId,
  pane,
  paneBarId,
  paneBesideList,
  rowIdAt,
  rowLinks,
  rowsFitColumn
} from './console-inbox-open-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';

test('1. at 1280 px a row opens in a pane beside the list, j follows with the URL replaced, Esc closes and returns focus to the row, and Forward reopens it', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openInbox(page, visitor.projectId, 2);
    const first = await rowIdAt(page, 0);
    const second = await rowIdAt(page, 1);
    expect(openedId(page)).toBeNull();

    const historyBefore = await page.evaluate(() => window.history.length);
    await rowLinks(page).nth(0).click();
    await expect(pane(page)).toBeVisible();
    await expect(page.locator('.cx-workspace')).toHaveAttribute('data-pane-open', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#detail')).toHaveCount(0);
    await expect(openPage(page)).toBeHidden();
    expect(openedId(page)).toBe(first);
    expect(await page.evaluate(() => window.history.length)).toBe(historyBefore + 1);
    expect(await focusedMatches(page, '.cx-pane-heading')).toBe(true);
    expect(await paneBesideList(page)).toBe(true);
    await expect(rowLinks(page).nth(0)).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.cxi-row').nth(0)).not.toHaveAttribute('aria-current', /.*/);
    const firstLabel = (await paneBarId(page).textContent()) ?? '';
    expect(firstLabel).not.toBe('');

    await page.keyboard.press('j');
    await expect.poll(() => openedId(page)).toBe(second);
    await expect(paneBarId(page)).not.toHaveText(firstLabel, { timeout: CHROME_TIMEOUT_MS });
    expect(await page.evaluate(() => window.history.length)).toBe(historyBefore + 1);
    await expect(rowLinks(page).nth(1)).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
    await expect(page.locator('.cx-workspace')).not.toHaveAttribute('data-pane-open', /.*/);
    expect(openedId(page)).toBeNull();
    await expect.poll(() => focusIsOnRow(page, second)).toBe(true);

    await page.goForward();
    await expect.poll(() => openedId(page)).toBe(second);
    await expect(pane(page)).toBeVisible();
    await expect(page.locator('.cx-workspace')).toHaveAttribute('data-pane-open', 'true');

    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
    await expect.poll(() => openedId(page)).toBeNull();
    await expect.poll(() => focusIsOnRow(page, second)).toBe(true);
  } finally {
    await visitor.context.close();
  }
});

test('2. a reload with ?id= shows the full page, and "← inbox" returns to the list with focus on that row', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openInbox(page, visitor.projectId, 2);
    const first = await rowIdAt(page, 0);
    await rowLinks(page).nth(0).click();
    await expect(pane(page)).toBeVisible();
    expect(openedId(page)).toBe(first);

    await reloadConsole(page);
    await expect(openPage(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(openPage(page)).toHaveAttribute('data-layout', 'page');
    await expect(pane(page)).toBeHidden();
    await expect(rowLinks(page).first()).toBeHidden();
    expect(openedId(page)).toBe(first);
    expect(await noHorizontalOverflow(page)).toBe(true);

    await backToInbox(page).click();
    await expect(openPage(page)).toBeHidden();
    await expect(rowLinks(page)).toHaveCount(2);
    expect(openedId(page)).toBeNull();
    await expect.poll(() => focusIsOnRow(page, first)).toBe(true);
  } finally {
    await visitor.context.close();
  }
});

test('3. at 1100 px with the pane open nothing scrolls sideways and the list rows fit their column', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1100, height: 800 });
    await openInbox(page, visitor.projectId, 2);
    await rowLinks(page).nth(0).click();
    await expect(pane(page)).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    expect(await rowsFitColumn(page)).toBe(true);
    expect(await paneBesideList(page)).toBe(true);

    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(openPage(page)).toBeVisible();
    await expect(pane(page)).toBeHidden();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect(pane(page)).toBeVisible();
    await expect(openPage(page)).toBeHidden();
  } finally {
    await visitor.context.close();
  }
});

test('4. at 390 px a row opens the phone view without the top bar and tab bar, "← inbox" brings both back, and Back also closes it', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const phone = await openMobileSession(browser, visitor);
  const { page } = phone;
  try {
    await openInbox(page, visitor.projectId, 2);
    expect(await chromeVisible(page)).toEqual({ topbar: true, tabbar: true });
    const first = await rowIdAt(page, 0);

    await rowLinks(page).nth(0).tap();
    await expect(openPage(page)).toBeVisible();
    await expect(openPage(page)).toHaveAttribute('data-layout', 'phone');
    await expect(page.locator('.cx-topbar')).toBeHidden();
    await expect(page.locator('.cx-tabbar')).toBeHidden();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(openedId(page)).toBe(first);
    expect(await noHorizontalOverflow(page)).toBe(true);

    await backToInbox(page).tap();
    await expect(openPage(page)).toBeHidden();
    await expect(page.locator('.cx-topbar')).toBeVisible();
    await expect(page.locator('.cx-tabbar')).toBeVisible();
    expect(openedId(page)).toBeNull();
    await expect.poll(() => focusIsOnRow(page, first)).toBe(true);

    await rowLinks(page).nth(0).tap();
    await expect(openPage(page)).toBeVisible();
    await page.goBack();
    await expect(openPage(page)).toBeHidden();
    await expect(page.locator('.cx-topbar')).toBeVisible();
    await expect(page.locator('.cx-tabbar')).toBeVisible();
    expect(openedId(page)).toBeNull();
  } finally {
    await phone.context.close();
    await visitor.context.close();
  }
});

test('5. in a new app the first report brings the toast and the moment card within the poll, the card returns after a reload and goes once dismissed', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 0 });
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await expect(page.getByText('No reports yet')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.moment-card')).toHaveCount(0);

    await seedReports(page, visitor.token, ['Saving a recipe fails with a server error and the recipe is lost']);

    const card = page.locator('.moment-card');
    await expect(card).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(card.locator('.moment-eyebrow')).toHaveText('first report');
    await expect(card.getByRole('heading', { name: 'First report in.' })).toBeVisible();
    await expect(page.locator('#cx-toasts .toast')).toContainText('first report received');
    await expect(rowLinks(page)).toHaveCount(1);

    await reloadConsole(page);
    await expect(card).toBeVisible({ timeout: CHROME_TIMEOUT_MS });

    await card.locator('.moment-dismiss').click();
    await expect(card).toHaveCount(0);
    await reloadConsole(page);
    await expect(rowLinks(page)).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.moment-card')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});
