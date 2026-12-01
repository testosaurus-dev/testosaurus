import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  CHROME_TIMEOUT_MS,
  boxOf,
  computed,
  consoleUrl,
  focusedMatches,
  fontsLoaded,
  gotoConsole,
  historyLength,
  noHorizontalOverflow,
  openAccountMenu,
  reloadConsole,
  palette,
  registerBetaConsoleVisitor,
  registerFreeConsoleVisitor,
  reportAllowance,
  settled,
  setMotionReduced,
  sheet,
  waitForInboxCount
} from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { frontHeading, frontNote } from './console-auth-helpers';
import { inboxReady, inboxRows, tabbableInList } from './console-inbox-helpers';
import { focusIsOnRow, openedId, pane, rowIdAt } from './console-inbox-open-helpers';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';
const SLUG = 'pocket-recipes';

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

function views(page: Page) {
  return page.locator('.cx-views');
}

function viewTab(page: Page, name: string) {
  return views(page).getByRole('link', { name, exact: true });
}

function subnav(page: Page) {
  return page.getByRole('navigation', { name: 'Settings sections', exact: true });
}

async function blurAll(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.getElementById('root')?.shadowRoot?.activeElement ?? document.activeElement;
    (active as HTMLElement | null)?.blur?.();
  });
}

async function finish(visitor: ConsoleVisitor): Promise<void> {
  await visitor.context.close();
}

test('1. the frame has the right landmarks, a first skip link, the exact tab order and a title, and ?ui=legacy is ignored', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { project: visitor.projectId });
    await waitForInboxCount(page, 0);

    await expect(page.locator('#root')).toHaveAttribute('data-ui', 'console');
    await expect(page.locator('#sidebar')).toHaveCount(0);
    await expect(page.locator('.shell')).toHaveCount(0);
    await expect(page.locator('header.cx-topbar')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'This app', exact: true })).toHaveCount(1);
    await expect(views(page).getByRole('link')).toHaveCount(4);
    await expect(page.locator('main#view')).toBeVisible();
    await expect(page.locator('footer.status-bar')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page).toHaveTitle(`Inbox · ${APP} · Testosaurus`);
    expect(params(page).get('view')).toBe('inbox');
    expect(params(page).get('ui')).toBe('console');

    await blurAll(page);
    const order = [
      page.getByRole('link', { name: 'Skip to issues', exact: true }),
      page.getByRole('link', { name: 'Testosaurus, go to inbox', exact: true }),
      page.getByRole('button', { name: `App: ${APP}. Switch app`, exact: true }),
      viewTab(page, 'inbox, 0 open'),
      viewTab(page, 'insights'),
      viewTab(page, 'overview'),
      viewTab(page, 'settings'),
      page.getByRole('button', { name: 'search issues or run a command', exact: true }),
      page.getByRole('link', { name: /^docs/ }),
      page.getByRole('button', { name: `Account menu, ${visitor.address}`, exact: true })
    ];
    for (const stop of order) {
      await page.keyboard.press('Tab');
      await expect(stop).toBeFocused();
    }
    await page.keyboard.press('Tab');
    expect(await focusedMatches(page, 'main#view, main#view *')).toBe(true);
    await expect(page.locator('#account-trigger')).not.toBeFocused();

    await gotoConsole(page, { project: visitor.projectId });
    await page.keyboard.press('Tab');
    const skip = order[0];
    await expect(skip).toBeFocused();
    const urlBefore = page.url();
    const lengthBefore = await historyLength(page);
    await page.keyboard.press('Enter');
    expect(await focusedMatches(page, 'main#view')).toBe(true);
    expect(page.url()).toBe(urlBefore);
    expect(await historyLength(page)).toBe(lengthBefore);

    await page.goto(`/dashboard/?ui=legacy&project=${visitor.projectId}`);
    await expect(page.locator('header.cx-topbar')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#nav-submissions')).toHaveCount(0);
    await expect(page.locator('#sidebar')).toHaveCount(0);
    await expect(page.locator('#root')).toHaveAttribute('data-ui', 'console');
    expect(params(page).get('ui')).toBe('legacy');
  } finally {
    await finish(visitor);
  }
});

test('2a. old URLs redirect without extra history entries, unknown pages say so, Back is never trapped and the overview setup action is one step', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const project = visitor.projectId;
  try {
    await gotoConsole(page, { project });
    const cases: Array<{ from: Record<string, string>; view: string; section: string | null }> = [
      { from: { view: 'usage' }, view: 'settings', section: 'billing' },
      { from: { view: 'workspace' }, view: 'settings', section: 'agent' },
      { from: { view: 'integrations' }, view: 'settings', section: 'integrations' },
      { from: { view: 'submissions' }, view: 'inbox', section: null },
      { from: { view: 'home' }, view: 'overview', section: null },
      { from: { view: 'settings', section: 'installation' }, view: 'settings', section: 'install' },
      { from: { view: 'settings', tab: 'routing' }, view: 'settings', section: 'integrations' }
    ];
    for (const entry of cases) {
      const before = await historyLength(page);
      await page.goto(consoleUrl({ ...entry.from, project }));
      await expect(page.locator('#account-trigger')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect.poll(() => `${params(page).get('view')}|${params(page).get('section')}|${params(page).has('tab')}`, { timeout: CHROME_TIMEOUT_MS }).toBe(`${entry.view}|${entry.section}|false`);
      expect(params(page).get('ui')).toBe('console');
      expect(params(page).get('project')).toBe(project);
      expect(await historyLength(page)).toBe(before + 1);
    }

    await page.goto(consoleUrl({ view: 'reportz', project }));
    await expect(page.getByRole('heading', { name: 'Page not found', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByText("There's no reportz page.", { exact: true })).toBeVisible();

    await page.goto(consoleUrl({ view: 'reportz' }));
    await expect(page.getByRole('heading', { name: 'Page not found', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect.poll(() => params(page).get('project'), { timeout: CHROME_TIMEOUT_MS }).toBe(project);
    await expect(page.locator('.cx-app-slug')).not.toHaveText('select app');
    await page.getByRole('link', { name: 'go to the inbox', exact: true }).click();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    expect(params(page).get('project')).toBe(project);
    await expect(page.getByRole('heading', { name: 'Create your first app' })).toHaveCount(0);

    await gotoConsole(page, { view: 'inbox', project });
    await expect(views(page).getByRole('link', { name: /^inbox/ })).toHaveAttribute('aria-current', 'page');
    await viewTab(page, 'overview').click();
    await expect(page.getByRole('heading', { name: 'overview', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await viewTab(page, 'insights').click();
    await expect(viewTab(page, 'insights')).toHaveAttribute('aria-current', 'page');
    await viewTab(page, 'settings').click();
    await expect(viewTab(page, 'settings')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(viewTab(page, 'insights')).toHaveAttribute('aria-current', 'page');
    expect(params(page).get('view')).toBe('insights');
    await page.goBack();
    await expect(viewTab(page, 'overview')).toHaveAttribute('aria-current', 'page');
    expect(params(page).get('view')).toBe('overview');
    await page.goBack();
    expect(params(page).get('view')).toBe('inbox');
    await expect(views(page).getByRole('link', { name: /^inbox/ })).toHaveAttribute('aria-current', 'page');

    await gotoConsole(page, { view: 'overview', project });
    const lengthBefore = await historyLength(page);
    await page.locator('.cxk-milestones').getByRole('link', { name: 'send a test report', exact: true }).click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('install');
    expect(params(page).get('view')).toBe('settings');
    await expect(page.getByRole('heading', { name: 'install & domains', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await historyLength(page)).toBe(lengthBefore + 1);
    await page.goBack();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('overview');
    await expect(page.getByRole('heading', { name: 'overview', level: 1, exact: true })).toBeVisible();
    await expect(views(page).getByRole('link', { name: 'overview', exact: true })).toHaveAttribute('aria-current', 'page');
  } finally {
    await finish(visitor);
  }
});

test('2b. on the inbox a filter change followed by Back gives the unfiltered URL, list and control', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    const listRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('perPage=')) listRequests.push(request.url());
    });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);
    const rows = page.locator('.cxi-row');
    await expect(rows).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });

    const trigger = page.locator('#inbox-severity');
    await expect(trigger.locator('.cxk-pill-value')).toHaveText('all');
    await trigger.click();
    await page.locator('#inbox-severity-opt-critical').click();
    await expect.poll(() => params(page).get('severity'), { timeout: CHROME_TIMEOUT_MS }).toBe('critical');
    await expect(page.locator('#inbox-severity .cxk-pill-value')).toHaveText('critical');
    await expect.poll(() => listRequests.some((url) => url.includes('severity=critical'))).toBe(true);

    const requestsBeforeBack = listRequests.length;
    await page.goBack();
    await expect.poll(() => params(page).has('severity'), { timeout: CHROME_TIMEOUT_MS }).toBe(false);
    await expect(page.locator('#inbox-severity .cxk-pill-value')).toHaveText('all', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-row')).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
    expect(listRequests.slice(requestsBeforeBack).some((url) => !url.includes('severity='))).toBe(true);

    await page.goForward();
    await expect.poll(() => params(page).get('severity'), { timeout: CHROME_TIMEOUT_MS }).toBe('critical');
    await expect(page.locator('#inbox-severity .cxk-pill-value')).toHaveText('critical', { timeout: CHROME_TIMEOUT_MS });
  } finally {
    await finish(visitor);
  }
});

test('3. the settings sub-nav has three groups, billing and alerts focus their own headings, and install and widget are separate pages', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'general', project: visitor.projectId });
    const nav = subnav(page);
    await expect(nav).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(nav.locator('.cx-subnav-group')).toHaveCount(3);
    await expect(nav.locator('#cx-subnav-app')).toHaveText(`this app · ${APP}`);
    await expect(nav.locator('#cx-subnav-account')).toHaveText('account');
    await expect(nav.locator('#cx-subnav-you')).toHaveText('you');
    const labels = await nav.locator('a.cx-subnav-link').allTextContents();
    expect(labels).toEqual(['general', 'install & domains', 'widget', 'ai analysis', 'alerts', 'data', 'agent access', 'integrations', 'team', 'billing & usage', 'account & security']);
    await expect(nav.getByRole('link', { name: 'general', exact: true })).toHaveAttribute('aria-current', 'page');

    await nav.getByRole('link', { name: 'billing & usage', exact: true }).click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
    await expect(page.getByRole('heading', { name: 'billing & usage', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'billing & usage', level: 1, exact: true })).toBeFocused({ timeout: CHROME_TIMEOUT_MS });
    await expect(nav.getByRole('link', { name: 'billing & usage', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle('Billing & usage · Testosaurus');

    await nav.getByRole('link', { name: 'alerts', exact: true }).click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('alerts');
    await expect(page.getByRole('heading', { name: 'alerts', level: 1, exact: true })).toBeFocused({ timeout: CHROME_TIMEOUT_MS });

    await nav.getByRole('link', { name: 'install & domains', exact: true }).click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('install');
    await expect(page.getByRole('heading', { name: 'install & domains', level: 1, exact: true })).toBeFocused({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'widget', level: 1, exact: true })).toHaveCount(0);
    const lengthBefore = await historyLength(page);
    await nav.getByRole('link', { name: 'widget', exact: true }).click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('widget');
    await expect(page.getByRole('heading', { name: 'widget', level: 1, exact: true })).toBeFocused({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'install & domains', level: 1, exact: true })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'widget', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'install & domains', exact: true })).not.toHaveAttribute('aria-current', 'page');
    expect(await historyLength(page)).toBe(lengthBefore + 1);
    await page.goBack();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('install');
    await expect(page.getByRole('heading', { name: 'install & domains', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(nav.getByRole('link', { name: 'install & domains', exact: true })).toHaveAttribute('aria-current', 'page');
  } finally {
    await finish(visitor);
  }
});

test('4. the app switcher lists apps with counts, moves with arrows, switches, and creates an app that lands on install', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { extraApps: ['Garden Notes'] });
  const { page } = visitor;
  try {
    await gotoConsole(page, { project: visitor.projectId });
    const trigger = page.locator('#project-picker');
    await expect(trigger).toHaveAttribute('aria-label', `App: ${APP}. Switch app`);
    await expect(trigger.locator('.cx-app-slug')).toHaveText(SLUG);

    await trigger.click();
    const menu = page.locator('#project-picker-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('role', 'menu');
    const items = menu.getByRole('menuitem');
    await expect(menu.locator('.cx-app-name')).toHaveCount(2);
    await expect(menu.locator('.cx-app-count').first()).toHaveText('· 0 open', { timeout: CHROME_TIMEOUT_MS });
    await expect(menu.locator('.cx-app-count').nth(1)).toHaveText('· 0 open', { timeout: CHROME_TIMEOUT_MS });
    const active = menu.locator('[aria-current="true"]');
    await expect(active).toHaveCount(1);
    await expect(active).toBeFocused();
    await expect(active).toContainText(SLUG);
    expect(await items.count()).toBeGreaterThanOrEqual(4);

    await page.keyboard.press('ArrowDown');
    await expect(active).not.toBeFocused();
    await expect(menu.locator('[role="menuitem"]:focus')).toHaveCount(1);
    await page.keyboard.press('ArrowUp');
    await expect(active).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(params(page).get('view')).toBe('inbox');

    await trigger.click();
    await menu.getByRole('menuitem', { name: /garden-notes/ }).click();
    await expect(menu).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-label', 'App: Garden Notes. Switch app', { timeout: CHROME_TIMEOUT_MS });
    await expect.poll(() => params(page).get('project'), { timeout: CHROME_TIMEOUT_MS }).not.toBe(visitor.projectId);
    const gardenProject = params(page).get('project');
    expect(gardenProject).toBeTruthy();
    expect(params(page).get('view')).toBe('inbox');

    await trigger.click();
    await page.locator('#picker-new-project').click();
    const dialog = page.getByRole('dialog', { name: 'Create an app', exact: true });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('app name').fill('Orchard Log');
    await dialog.getByRole('button', { name: 'create app', exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('install');
    expect(params(page).get('view')).toBe('settings');
    expect(params(page).get('project')).not.toBe(gardenProject);
    expect(params(page).get('project')).not.toBe(visitor.projectId);
    await expect(trigger).toHaveAttribute('aria-label', 'App: Orchard Log. Switch app');
    await expect(page.getByRole('heading', { name: 'install & domains', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  } finally {
    await finish(visitor);
  }
});

test('4b. at the plan limit the new app item is disabled with a hint and a see plans item', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { project: visitor.projectId });
    await expect(page.locator('footer.status-bar .status-apps')).toHaveText('1 app', { timeout: CHROME_TIMEOUT_MS });
    await page.locator('#project-picker').click();
    const menu = page.locator('#project-picker-menu');
    const create = page.locator('#picker-new-project');
    await expect(create).toHaveAttribute('aria-disabled', 'true');
    await expect(create).toHaveAttribute('aria-describedby', 'picker-limit-hint');
    await expect(page.locator('#picker-limit-hint')).toHaveText('Free includes one app');
    const plans = menu.getByRole('menuitem', { name: 'see plans', exact: true });
    await expect(plans).toBeVisible();
    await plans.click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
    expect(params(page).get('view')).toBe('settings');
  } finally {
    await finish(visitor);
  }
});

test('5. the account menu sets appearance and motion, opens the shortcut sheet and logs out', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { project: visitor.projectId });
    const menu = await openAccountMenu(page);
    await expect(menu).toHaveAttribute('role', 'group');
    await expect(menu).toHaveAttribute('aria-label', 'Account');
    await expect(menu.locator('.cx-signed-in')).toHaveText(`signed in as ${visitor.address}`);
    for (const name of ['appearance', 'motion']) {
      const track = menu.getByRole('group', { name });
      expect(await computed(track, 'overflow-x'), `${name} track overflow-x`).toBe('visible');
      expect(await computed(track, 'overflow-y'), `${name} track overflow-y`).toBe('visible');
    }

    await menu.getByRole('group', { name: 'appearance' }).getByRole('button', { name: 'dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await menu.getByRole('group', { name: 'appearance' }).getByRole('button', { name: 'light', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await menu.getByRole('group', { name: 'appearance' }).getByRole('button', { name: 'dark', exact: true }).click();

    await menu.getByRole('group', { name: 'motion' }).getByRole('button', { name: 'reduced', exact: true }).click();
    await expect(page.locator('#root')).toHaveAttribute('data-motion', 'reduced');
    await reloadConsole(page);
    await expect(page.locator('#root')).toHaveAttribute('data-motion', 'reduced');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const reopened = await openAccountMenu(page);
    await expect(reopened.getByRole('group', { name: 'motion' }).getByRole('button', { name: 'reduced', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await reopened.locator('#account-shortcuts').click();
    await expect(sheet(page, 'Keyboard shortcuts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page, 'Keyboard shortcuts')).toHaveCount(0);

    const leaving = await openAccountMenu(page);
    await leaving.locator('#account-logout').focus();
    await page.locator('#view').focus();
    await expect(leaving).toBeHidden();
    await page.keyboard.press('Shift+?');
    await expect(sheet(page, 'Keyboard shortcuts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page, 'Keyboard shortcuts')).toHaveCount(0);

    const again = await openAccountMenu(page);
    await again.locator('#account-logout').click();
    await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
    await expect(frontNote(page)).toHaveText("You're signed out.");
    await expect(page.locator('#root')).toHaveAttribute('data-ui', 'console');
    await expect(page.locator('#account-trigger')).toHaveCount(0);
    await expect(page.locator('.cx-views')).toHaveCount(0);
  } finally {
    await finish(visitor);
  }
});

test('6. the palette opens anchored under the trigger, finds pages, returns focus and cycles Tab', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);
    const dialog = palette(page);
    const input = dialog.getByRole('combobox');
    const trigger = page.locator('#global-search');

    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    expect(await computed(page.locator('.cx-palette'), 'background-color')).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await settled(page.locator('.cx-palette-panel'));
    const triggerBox = await boxOf(trigger);
    const panel = await boxOf(page.locator('.cx-palette-panel'));
    expect(Math.abs(panel.top - (triggerBox.bottom + 8))).toBeLessThanOrEqual(1);
    const triggerCentre = (triggerBox.left + triggerBox.right) / 2;
    const panelCentre = (panel.left + panel.right) / 2;
    expect(Math.abs(panelCentre - triggerCentre)).toBeLessThanOrEqual(1);

    await input.fill('billing');
    const option = dialog.getByRole('option', { name: /billing & usage/ }).first();
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
    expect(params(page).get('view')).toBe('settings');

    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await input.fill('zzqxj');
    await expect(dialog.locator('.cx-palette-empty')).toHaveText('No issues, pages or actions match “zzqxj”.', { timeout: CHROME_TIMEOUT_MS });
    await expect(dialog.locator('[role="status"]')).toHaveText('0 matches', { timeout: CHROME_TIMEOUT_MS });

    await input.fill('');
    await expect(input).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('listbox')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Close search', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await page.goto(consoleUrl({ view: 'inbox', project: visitor.projectId }));
    await waitForInboxCount(page, 2);
    await expect(page.locator('#inbox-search')).toBeEnabled({ timeout: CHROME_TIMEOUT_MS });
    await blurAll(page);
    await page.keyboard.press('/');
    await expect(page.locator('#inbox-search')).toBeFocused();
    await expect(dialog).toHaveCount(0);

    await viewTab(page, 'insights').click();
    await expect(viewTab(page, 'insights')).toHaveAttribute('aria-current', 'page');
    await blurAll(page);
    await page.keyboard.press('/');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 1100, height: 900 });
    await trigger.click();
    await expect(dialog).toBeVisible();
    await settled(page.locator('.cx-palette-panel'));
    const narrowPanel = await boxOf(page.locator('.cx-palette-panel'));
    expect(narrowPanel.left).toBeGreaterThanOrEqual(0);
    expect(narrowPanel.right).toBeLessThanOrEqual(1100);
    const narrowTrigger = await boxOf(trigger);
    expect(Math.abs(narrowPanel.top - (narrowTrigger.bottom + 8))).toBeLessThanOrEqual(1);
  } finally {
    await finish(visitor);
  }
});

test('7. the keys: question mark, g then b, g then i, typing gi into the filter, and single keys off', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);
    await expect(page.locator('#inbox-search')).toBeEnabled({ timeout: CHROME_TIMEOUT_MS });
    await blurAll(page);

    await page.keyboard.press('?');
    await expect(sheet(page, 'Keyboard shortcuts')).toBeVisible();
    const toggle = sheet(page, 'Keyboard shortcuts').getByRole('group', { name: 'single-key shortcuts' });
    const on = toggle.getByRole('button', { name: 'on', exact: true });
    await expect(on).toBeFocused();
    expect(await computed(toggle, 'overflow-x')).toBe('visible');
    expect(await computed(toggle, 'overflow-y')).toBe('visible');
    expect(await computed(on, 'outline-style')).toBe('solid');
    expect(await computed(on, 'outline-width')).toBe('2px');
    const columns = sheet(page, 'Keyboard shortcuts').locator('table.cx-keys-table');
    await expect(columns).toHaveCount(3);
    const rowPitch = await columns.nth(1).locator('tr').evaluateAll((rows) => rows.map((row) => (row as HTMLElement).getBoundingClientRect().height));
    expect(Math.max(...rowPitch), 'the middle column keeps its natural row height').toBeLessThan(48);
    await page.keyboard.press('Escape');
    await expect(sheet(page, 'Keyboard shortcuts')).toHaveCount(0);

    await page.keyboard.press('g');
    await expect(page.locator('#cx-toasts').getByText('g then i inbox · n insights · o overview · s settings', { exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await page.keyboard.press('g');
    await page.keyboard.press('b');
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
    await page.keyboard.press('g');
    await page.keyboard.press('i');
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    await expect(page.locator('#inbox-search')).toBeEnabled({ timeout: CHROME_TIMEOUT_MS });

    const filter = page.locator('#inbox-search');
    await filter.click();
    await page.keyboard.type('gi');
    await expect(filter).toHaveValue('gi');
    expect(params(page).get('view')).toBe('inbox');
    await expect(filter).toBeFocused();
    await filter.fill('');
    await blurAll(page);

    await page.keyboard.press('?');
    const keys = sheet(page, 'Keyboard shortcuts');
    await expect(keys).toBeVisible();
    await keys.getByRole('group', { name: 'single-key shortcuts' }).getByRole('button', { name: 'off', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(keys).toHaveCount(0);

    await page.keyboard.press('?');
    await expect(keys).toHaveCount(0);
    await viewTab(page, 'insights').click();
    await expect(viewTab(page, 'insights')).toHaveAttribute('aria-current', 'page');
    await blurAll(page);
    await page.keyboard.press('g');
    await page.keyboard.press('s');
    expect(params(page).get('view')).toBe('insights');
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await reloadConsole(page);
    await blurAll(page);
    await page.keyboard.press('?');
    await expect(keys).toHaveCount(0);
    await page.keyboard.press('g');
    await page.keyboard.press('s');
    expect(params(page).get('view')).toBe('insights');
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeVisible();
  } finally {
    await finish(visitor);
  }
});

test('8. the status bar shows live, the agent link, the plan with the real allowance, the app count and a used agent key', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    const allowance = await reportAllowance(page);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const bar = page.locator('footer.status-bar');
    await expect(bar).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(bar.locator('.status-heartbeat')).toContainText('live', { timeout: CHROME_TIMEOUT_MS });
    const agent = bar.locator('.status-agent');
    await expect(agent).toContainText('no agent · connect');
    await agent.click();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('agent');
    expect(params(page).get('view')).toBe('settings');
    await page.goBack();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    await expect(bar.locator('.status-plan')).toContainText(`free · 2/${allowance} reports this month`);
    await expect(bar.locator('.status-apps')).toHaveText('1 app');

    const minted = await page.request.post('/api/management/keys', { data: { name: 'smoke-agent', scope: 'full' } });
    expect(minted.status()).toBe(201);
    const { key } = (await minted.json()) as { key: string };
    const used = await page.request.get('/api/v1/config', { headers: { authorization: `Bearer ${key}` } });
    expect(used.status()).toBe(200);
    await page.reload();
    await expect(page.locator('footer.status-bar .status-agent')).toContainText(/smoke-agent.*active/, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('footer.status-bar .status-agent')).toContainText('●');
  } finally {
    await finish(visitor);
  }
});

test('9. the console list is one tab stop, j k and the arrows move, o opens the report in the pane and Escape returns to the row', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 3 });
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 3);
    await inboxReady(page, 3);
    const rows = inboxRows(page);
    const links = rows.locator('a.cxi-link');
    expect(await tabbableInList(page)).toEqual(['input[checkbox]', 'a']);
    await expect(links.nth(0)).toHaveAttribute('tabindex', '0');

    await page.locator('#inbox-search').focus();
    for (let step = 0; step < 12 && !(await focusedMatches(page, '.cxi-row, .cxi-row *')); step += 1) await page.keyboard.press('Tab');
    await expect(rows.nth(0).locator('input[type="checkbox"]')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(links.nth(0)).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await page.keyboard.press('j');
    await expect(links.nth(0)).toBeFocused();
    await page.keyboard.press('j');
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(links.nth(2)).toBeFocused();
    await page.keyboard.press('k');
    await expect(links.nth(1)).toBeFocused();
    expect(await tabbableInList(page)).toEqual(['input[checkbox]', 'a']);
    await expect(links.nth(1)).toHaveAttribute('tabindex', '0');
    await expect(links.nth(0)).toHaveAttribute('tabindex', '-1');

    await page.keyboard.press('Shift+Tab');
    await expect(rows.nth(1).locator('input[type="checkbox"]')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await focusedMatches(page, '.cxi-row, .cxi-row *')).toBe(false);

    const second = await rowIdAt(page, 1);
    await links.nth(1).focus();
    await page.keyboard.press('o');
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(openedId(page)).toBe(second);
    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
    await expect.poll(() => focusIsOnRow(page, second)).toBe(true);
  } finally {
    await finish(visitor);
  }
});

test('10. the top bar never overflows or overlaps from 641 to 1440, the palette trigger follows its width bands and the app name is only cut when it is long', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Pocket Recipes Checkout Companion');
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 0);
    for (const width of [641, 768, 1024, 1100, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('footer.status-bar')).toBeVisible();
      expect(await noHorizontalOverflow(page), `overflow at ${width}`).toBe(true);
      const trigger = await boxOf(page.locator('#global-search'));
      if (width < 1100) {
        expect(Math.round(trigger.width), `trigger at ${width}`).toBe(34);
        await expect(page.locator('#global-search')).toHaveClass(/is-icon/);
      } else if (width < 1280) expect(trigger.width, `trigger at ${width}`).toBeLessThanOrEqual(320);
      else expect(trigger.width, `trigger at ${width}`).toBeLessThanOrEqual(480);
      const lastTab = await boxOf(views(page).locator('a.ui-tab').last());
      const right = await boxOf(page.locator('.cx-topbar-right'));
      expect(trigger.left, `trigger after last tab at ${width}`).toBeGreaterThanOrEqual(lastTab.right);
      expect(right.left, `right group after trigger at ${width}`).toBeGreaterThanOrEqual(trigger.right);
      expect(right.right, `right group inside viewport at ${width}`).toBeLessThanOrEqual(width);
      const slugBox = await boxOf(page.locator('.cx-topbar .cx-app-slug'));
      expect(slugBox.width, `slug cap at ${width}`).toBeLessThanOrEqual(width >= 1280 ? 220 : 160);
      const docs = page.locator('.cx-topbar .cx-docs');
      if (width >= 1024) await expect(docs, `docs link at ${width}`).toBeVisible();
      else await expect(docs, `docs link at ${width}`).toBeHidden();
      if (width >= 1024) {
        const docsBox = await boxOf(docs);
        expect(docsBox.left, `docs link inside the right group at ${width}`).toBeGreaterThanOrEqual(right.left);
        expect(docsBox.right, `docs link inside the viewport at ${width}`).toBeLessThanOrEqual(width);
      }
      if (width === 1100) {
        expect(Math.abs(trigger.width - 320), 'trigger at 1100 keeps 320px next to a long app name').toBeLessThanOrEqual(1);
        const label = await page.locator('#global-search .cx-search-text').evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
        expect(label.scroll, 'trigger label is not ellipsised at 1100').toBeLessThanOrEqual(label.client);
      }
    }
    const renamed = await page.request.patch(`/api/projects/${visitor.projectId}`, { data: { name: APP } });
    expect(renamed.status()).toBe(200);
    try {
      await page.setViewportSize({ width: 1280, height: 900 });
      await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
      await waitForInboxCount(page, 0);
      await expect(page.locator('.cx-topbar .cx-app-slug')).toHaveText(SLUG);
      await fontsLoaded(page);
      const clipped = await page.locator('.cx-topbar .cx-app-slug').evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
      expect(clipped.scroll, 'the short app name is not clipped at 1280').toBeLessThanOrEqual(clipped.client);
      await expect(page.locator('.cx-topbar .cx-docs')).toBeVisible();
      await page.setViewportSize({ width: 1100, height: 900 });
      await expect(page.locator('.cx-topbar .cx-docs'), 'docs link at 1100 with the short name').toBeVisible();
      const short = await page.locator('.cx-topbar .cx-app-slug').evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
      expect(short.scroll, 'the short app name is not clipped at 1100').toBeLessThanOrEqual(short.client);
      expect(Math.abs((await boxOf(page.locator('#global-search'))).width - 320), 'trigger at 1100 with the short name').toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1280, height: 900 });
      await expect(page.locator('.cx-topbar .cx-app-slug')).toHaveText(SLUG);
      const labels = await views(page).locator('a.ui-tab').evaluateAll((tabs) =>
        tabs.map((tab) => {
          const range = document.createRange();
          range.selectNodeContents(tab);
          const rect = range.getBoundingClientRect();
          return { left: rect.left, right: rect.right };
        })
      );
      for (let index = 1; index < labels.length; index += 1) {
        const gap = labels[index].left - labels[index - 1].right;
        expect(gap, `tab labels ${index - 1} and ${index} sit about 24px apart at 1280`).toBeGreaterThanOrEqual(22);
        expect(gap, `tab labels ${index - 1} and ${index} sit about 24px apart at 1280`).toBeLessThanOrEqual(26);
      }
    } finally {
      const restored = await page.request.patch(`/api/projects/${visitor.projectId}`, { data: { name: visitor.appName } });
      expect(restored.status()).toBe(200);
    }
  } finally {
    await finish(visitor);
  }
});

test('10b. a settings page rebuilds its frame when the window crosses 640px', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoConsole(page, { view: 'settings', section: 'general', project: visitor.projectId });
    await expect(page.locator('.cx-subnav')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cx-back')).toBeHidden();
    await page.setViewportSize({ width: 500, height: 900 });
    await expect(page.getByRole('link', { name: '← settings', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cx-subnav')).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('.cx-back')).toBeHidden({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cx-subnav')).toBeVisible();

    await gotoConsole(page, { view: 'settings', project: visitor.projectId });
    await expect(page.locator('.cx-settings')).not.toHaveClass(/is-root/, { timeout: CHROME_TIMEOUT_MS });
    await page.setViewportSize({ width: 500, height: 900 });
    await expect(page.locator('.cx-settings.is-root')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('.cx-settings.is-root')).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cx-screen')).toBeVisible();
  } finally {
    await finish(visitor);
  }
});

test('11. no tag rule reaches the console chrome', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const main = page.locator('main#view');
    expect(await computed(main, 'max-width')).toBe('none');
    expect(await computed(main, 'padding-top')).toBe('0px');

    await blurAll(page);
    await page.keyboard.press('?');
    const keys = sheet(page, 'Keyboard shortcuts');
    await expect(keys).toBeVisible();
    const row = keys.locator('.cx-keys-table tbody tr').first();
    expect(await computed(row, 'cursor')).toBe('default');
    expect(await computed(row, 'background-color')).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await row.hover();
    expect(await computed(row, 'background-color')).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    const table = keys.locator('.cx-keys-table').first();
    expect(await computed(table, 'border-top-width')).toBe('0px');
    expect(await computed(table, 'border-top-left-radius')).toBe('0px');
    expect(await computed(table, 'overflow-x')).toBe('visible');
    expect(await computed(table, 'background-color')).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    const cell = keys.locator('.cx-keys-table td').first();
    expect(await computed(cell, 'border-bottom-width')).toBe('0px');
    expect(await computed(cell, 'background-color')).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(await computed(keys.locator('.cx-keys-table th').first(), 'background-color')).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    const title = keys.locator('.cx-sheet-title');
    expect(await computed(title, 'margin-top')).toBe('0px');
    expect(await computed(title, 'margin-bottom')).toBe('0px');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+k');
    const input = palette(page).getByRole('combobox');
    await expect(input).toBeVisible();
    expect(await computed(input, 'padding-left')).toBe('4px');
  } finally {
    await finish(visitor);
  }
});

test('12. with motion reduced a console row has no transition', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);
    const row = inboxRows(page).first();
    await expect(row).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await setMotionReduced(page);
    expect(await computed(row, 'transition-duration')).toBe('0s');
  } finally {
    await finish(visitor);
  }
});
