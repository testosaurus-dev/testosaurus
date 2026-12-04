import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, computed, consoleUrl, noHorizontalOverflow, openMobileSession, reloadConsole, registerFreeConsoleVisitor } from './console-helpers';
import { APP, APP_SECTIONS, SECRET_HEX, SELF_HOOK, SELF_MISSING, gotoAppSettings, postBlockedReport, saveWebhookUrl, sendWebhookTest, webhookCard } from './console-app-settings-helpers';

test.describe.configure({ timeout: 120_000 });

test('1. general shows its own h1 and no classic chrome, and a rename persists and reaches the switcher', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'general');
    await expect(page.locator('h1')).toHaveText('›general');
    await expect(page.getByRole('heading', { name: 'App settings' })).toHaveCount(0);
    await expect(page.locator('.settings-tabs, .settings-heading, .section-card')).toHaveCount(0);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await page.locator('#cxa-app-name').fill('Pocket Meals');
    await page.getByRole('button', { name: 'save', exact: true }).click();
    await expect(page.locator('.form-status')).toHaveText('✓ saved', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('button', { name: 'App: Pocket Meals. Switch app', exact: true })).toBeVisible();
    await reloadConsole(page);
    await expect(page.locator('#cxa-app-name')).toHaveValue('Pocket Meals', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('button', { name: 'App: Pocket Meals. Switch app', exact: true })).toBeVisible();
  } finally {
    await visitor.context.close();
  }
});

test('2. the delete reports modal keeps its confirm disabled until the phrase is typed', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'general');
    await page.locator('.cxa-general-row').filter({ hasText: 'Delete all reports' }).getByRole('button', { name: 'delete reports', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const confirm = dialog.locator('.mdl-btn-danger');
    await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await dialog.getByLabel('type delete reports to confirm').fill('delete report');
    await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await dialog.getByLabel('type delete reports to confirm').fill('delete reports');
    await expect(confirm).not.toHaveAttribute('aria-disabled', 'true');
    await dialog.getByRole('button', { name: 'cancel' }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('3. install shows the snippet and saves a pasted address as its host with a note', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'install');
    await expect(page.locator('h1')).toHaveText('›install & domains');
    await expect(page.getByRole('group', { name: 'install snippet' })).toContainText(visitor.token);
    await expect(page.getByRole('button', { name: 'copy snippet' }).first()).toBeVisible();
    const hosts = page.locator('.cxa-install-host-name');
    await expect(hosts).toHaveText(['localhost', '127.0.0.1']);
    await page.locator('.cxa-install-host').filter({ hasText: '127.0.0.1' }).getByRole('button', { name: 'remove' }).click();
    await expect(hosts).toHaveText(['localhost']);
    await page.locator('#cxa-host').fill('http://127.0.0.1:5173/path');
    await page.getByRole('button', { name: 'add', exact: true }).click();
    await expect(page.locator('.cxa-install-addresses .form-status')).toHaveText('Saved as 127.0.0.1 (we keep the host only).', { timeout: CHROME_TIMEOUT_MS });
    await expect(hosts).toHaveText(['localhost', '127.0.0.1']);
  } finally {
    await visitor.context.close();
  }
});

test('4. a report from a blocked address shows the notice and allow clears it', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    expect(await postBlockedReport(page, visitor, 'http://blocked.example.com')).toBeGreaterThanOrEqual(400);
    await gotoAppSettings(page, visitor, 'install');
    const blocked = page.locator('.cxa-install-blocked');
    await expect(blocked).toContainText("We saw reports from blocked.example.com in the last 24 hours. Pocket Recipes doesn't allow it yet.", { timeout: CHROME_TIMEOUT_MS });
    await blocked.getByRole('button', { name: 'allow blocked.example.com' }).click();
    await expect(page.locator('.cxa-install-blocked')).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByText('Added. Send the report again.')).toBeVisible();
    await expect(page.locator('.cxa-install-host-name')).toHaveText(['localhost', '127.0.0.1', 'blocked.example.com']);
  } finally {
    await visitor.context.close();
  }
});

test('5. alerts saves the toggles', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'alerts');
    await expect(page.locator('h1')).toHaveText('›alerts');
    const created = page.getByLabel('Send a webhook for new reports');
    const failed = page.getByLabel('Send a webhook when analysis fails');
    await expect(created).toBeDisabled();
    await saveWebhookUrl(page, SELF_HOOK);
    await expect(created).toBeEnabled();
    await expect(created).toBeChecked();
    await created.uncheck();
    await failed.uncheck();
    await page.locator('.cxk-card').filter({ hasText: 'Notifications' }).getByRole('button', { name: 'save', exact: true }).click();
    await expect(page.locator('.cxk-card .form-status').first()).toHaveText('✓ saved', { timeout: CHROME_TIMEOUT_MS });
    await reloadConsole(page);
    await expect(page.getByLabel('Send a webhook for new reports')).not.toBeChecked({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByLabel('Send a webhook when analysis fails')).not.toBeChecked();
    await expect(page.getByLabel('Email me about critical and high issues')).toBeChecked();
    await expect(page.getByLabel('Email me about every new report')).toBeChecked();
  } finally {
    await visitor.context.close();
  }
});

test('6. data shows the storage line and exports a JSON file', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'data');
    await expect(page.locator('h1')).toHaveText('›data');
    await expect(page.locator('.cxa-data-usage')).toHaveText(/^(<0\.1|[\d.]+) MB of [\d.]+ (MB|GB) · \d+ files?$/, { timeout: CHROME_TIMEOUT_MS });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /^export data/ }).click()
    ]);
    expect(download.suggestedFilename()).toBe('testosaurus-pocket-recipes-export.json');
    await expect(page.locator('.cxa-data-export-status')).toHaveText('✓ downloaded testosaurus-pocket-recipes-export.json');
  } finally {
    await visitor.context.close();
  }
});

test('7. every app settings page fits a phone at 390 px', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'A Very Long App Name That Keeps Going And Going For A While');
  const mobile = await openMobileSession(browser, visitor);
  try {
    for (const { section, title } of APP_SECTIONS) {
      await mobile.page.goto(consoleUrl({ view: 'settings', section, project: visitor.projectId }));
      await expect(mobile.page.locator('h1.ui-page-title')).toContainText(title, { timeout: CHROME_TIMEOUT_MS });
      await expect(mobile.page.locator('.cxa-body[aria-busy="true"]')).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
      expect(await noHorizontalOverflow(mobile.page)).toBe(true);
    }
  } finally {
    await mobile.context.close();
    await visitor.context.close();
  }
});

test('8. alerts: webhook save shows the generated secret once, send test reports what the receiver answered, and a reload hides the secret', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'alerts');
    await expect(page.locator('.cxa-webhook-line')).toHaveText('no webhook set');
    await expect(page.locator('.cxa-webhook-secret')).toHaveText('signing secret · none yet: saving generates one');
    await expect(page.locator('#cxa-webhook-generate')).toBeHidden();
    await expect(webhookCard(page).getByRole('button', { name: 'send test', exact: true })).toHaveAttribute('aria-disabled', 'true');

    await saveWebhookUrl(page, SELF_HOOK);
    const secret = page.locator('#cxa-webhook-new-secret');
    await expect(secret).toBeVisible();
    const shown = (await secret.textContent()) ?? '';
    expect(shown).toMatch(SECRET_HEX);
    await expect(page.locator('.cxa-webhook-reveal')).toContainText('New signing secret. Copy it into your receiver now; it is not shown again.');
    await expect(page.locator('.cxa-webhook-reveal').getByRole('button', { name: 'copy' })).toBeVisible();
    await expect(page.locator('.cxa-webhook-secret')).toHaveText('signing secret · set');
    await expect(page.locator('.cxa-webhook-line')).toHaveText('webhook set for 127.0.0.1:8787');

    const delivered = await sendWebhookTest(page);
    expect(delivered, 'the Worker answered its own address').toMatch(/^✓ test delivered · 200 in \d+ ms$/);

    await saveWebhookUrl(page, SELF_MISSING);
    const missing = await sendWebhookTest(page);
    expect(missing).toBe('✗ test failed · 404 Not Found');

    await reloadConsole(page);
    await expect(page.locator('#cxa-webhook-url')).toHaveValue(SELF_MISSING, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#cxa-webhook-new-secret')).toHaveCount(0);
    await expect(page.locator('.cxa-webhook-secret')).toHaveText('signing secret · set');
    await expect(page.locator('.cxa-webhook-line')).toHaveText('webhook set for 127.0.0.1:8787');
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toContain(shown);
  } finally {
    await visitor.context.close();
  }
});

test('9. alerts: a new secret is generated in the browser after a confirm, shown once and gone after a reload; the phone has no sideways scroll', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoAppSettings(page, visitor, 'alerts');
    await saveWebhookUrl(page, SELF_HOOK);
    const first = (await page.locator('#cxa-webhook-new-secret').textContent()) ?? '';
    await reloadConsole(page);
    await expect(page.locator('.cxa-webhook-secret')).toHaveText('signing secret · set', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#cxa-webhook-new-secret')).toHaveCount(0);

    await page.locator('#cxa-webhook-generate').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Replace the signing secret?');
    await expect(dialog).toContainText('The old secret stops working immediately. Your receiver must use the new one.');
    await expect(dialog.locator('.mdl-btn-danger')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#cxa-webhook-new-secret')).toHaveCount(0);

    await page.locator('#cxa-webhook-generate').click();
    await page.getByRole('dialog').getByRole('button', { name: 'replace secret' }).click();
    const next = page.locator('#cxa-webhook-new-secret');
    await expect(next).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const second = (await next.textContent()) ?? '';
    expect(second).toMatch(SECRET_HEX);
    expect(second).not.toBe(first);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await reloadConsole(page);
    await expect(page.locator('#cxa-webhook-url')).toHaveValue(SELF_HOOK, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#cxa-webhook-new-secret')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toContain(second);
  } finally {
    await visitor.context.close();
  }
});

test('10. install: the snippet shows a scroll cue until its end, and token names stay whole at 200 percent', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoAppSettings(page, visitor, 'install');
    const code = page.locator('.cxa-install-snippet .ui-code.cxa-code').first();
    const scroller = code.locator('.ui-code-scroll');
    await expect(scroller).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(code).toHaveClass(/cxa-code-more/);
    expect(await computed(scroller, 'mask-image')).toContain('linear-gradient');
    await scroller.evaluate((node) => {
      node.scrollLeft = node.scrollWidth;
    });
    await expect(code).not.toHaveClass(/cxa-code-more/);
    expect(await computed(scroller, 'mask-image')).toBe('none');
    await scroller.evaluate((node) => {
      node.scrollLeft = 0;
    });
    await expect(code).toHaveClass(/cxa-code-more/);

    await page.setViewportSize({ width: 720, height: 450 });
    const name = page.locator('.cxa-install-token-name').first();
    await expect(name).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const lineHeight = Number.parseFloat(await computed(name, 'line-height')) || 20;
    expect((await boxOf(name)).height, 'the token name is on one line').toBeLessThan(lineHeight * 1.6);
    expect(await computed(name, 'overflow-wrap')).toBe('normal');
  } finally {
    await visitor.context.close();
  }
});

test('11. the AI analysis page has the same width as general, the advanced tag stays inline on a phone, and no model id is on the page', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoAppSettings(page, visitor, 'general');
    const general = await boxOf(page.locator('.cx-page').first());
    await page.goto(consoleUrl({ view: 'settings', section: 'ai', project: visitor.projectId }));
    await expect(page.locator('#cxa-ai-locked')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const ai = await boxOf(page.locator('.cx-page').first());
    expect(ai.right).toBe(general.right);
    expect(ai.width).toBeLessThanOrEqual(760);
    expect(await page.locator('.cxa-ai').innerText()).not.toMatch(/\b[a-z0-9-]+\/[a-z0-9.-]+\b/);
    await expect(page.locator('#cxa-ai-categories')).toHaveCount(0);
    await expect(page.locator('#cxa-ai-fixes summary')).toContainText('testosaurus-run fixes');

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const id of ['#cxa-ai-fixes']) {
      const measure = () => page.locator(id).evaluate((node) => {
        const label = node.querySelector('.cxk-disclosure-label')!.getBoundingClientRect();
        const tag = node.querySelector('summary .tag')!.getBoundingClientRect();
        return { label: { top: label.top, right: label.right, height: label.height, width: label.width }, tag: { top: tag.top, left: tag.left } };
      });
      await expect.poll(async () => (await measure()).label.width, { message: `${id} laid out at 390 px` }).toBeGreaterThan(0);
      const { label, tag } = await measure();
      expect(Math.abs(tag.top - label.top), `${id} tag on the label's line`).toBeLessThan(label.height);
      expect(tag.left - label.right, `${id} tag follows the text`).toBeLessThan(24);
      expect(tag.left).toBeGreaterThanOrEqual(label.right - 1);
    }
  } finally {
    await visitor.context.close();
  }
});
