import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole, noHorizontalOverflow, registerBetaConsoleVisitor, registerFreeConsoleVisitor } from './console-helpers';
import { SELF_HOOK, gotoAppSettings, saveWebhookUrl, webhookCard } from './console-app-settings-helpers';
import { connectAgentKey, openOperator } from './console-agent-team-helpers';
import { openBilling } from './console-billing-helpers';
import { boxesOf, clipped, lineCount, overlaps, settingsBodyShare } from './console-bgf-d-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';

test('ai analysis: the add-a-role inputs are labelled and the sections line up with the card headings', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoAppSettings(page, visitor, 'ai');
      await expect(page.getByRole('heading', { name: 'AI models by task' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await page.locator('#cxa-ai-categories summary').click();
      await page.locator('#cxa-ai-fixes summary').click();
      const category = page.locator('#cxa-ai-new-category-role');
      const fix = page.locator('#cxa-ai-new-fix-role');
      await expect(category).toHaveAttribute('aria-label', 'Name of the category role to add');
      await expect(category).toHaveAttribute('placeholder', /\S/);
      await expect(fix).toHaveAttribute('aria-label', 'Name of the fix setup to add');
      await expect(fix).toHaveAttribute('placeholder', /\S/);
      const heading = await boxOf(page.getByRole('heading', { name: 'Analysis', exact: true }));
      const intro = await boxOf(page.locator('#cxa-ai-categories .cxa-ai-note').first());
      const summary = await boxOf(page.locator('#cxa-ai-categories summary'));
      expect(Math.abs(intro.left - heading.left), `categories content vs card heading at ${width}`).toBeLessThanOrEqual(1);
      expect(Math.abs(summary.left - heading.left), `categories summary vs card heading at ${width}`).toBeLessThanOrEqual(1);
      expect(await noHorizontalOverflow(page), `overflow at ${width}`).toBe(true);
    }
  } finally {
    await visitor.context.close();
  }
});

test('alerts: webhook choices wait for a URL, the secret is readable beside its copy button, the actions share one alignment', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoAppSettings(page, visitor, 'alerts');
    const created = page.getByLabel('Send a webhook for new reports');
    const failed = page.getByLabel('Send a webhook when analysis fails');
    await expect(created).toBeDisabled();
    await expect(failed).toBeDisabled();
    await expect(created).not.toBeChecked();
    await expect(failed).not.toBeChecked();
    await expect(page.getByLabel('Email me about critical and high issues')).toBeEnabled();
    await expect(webhookCard(page).locator('.cxa-webhook-line')).toHaveText('no webhook set');
    const notifications = page.locator('.cxk-card').filter({ has: page.getByRole('heading', { name: 'Notifications', exact: true }) });
    await expect(notifications.locator('.cxa-webhook-line')).toHaveCount(0);

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoAppSettings(page, visitor, 'alerts');
      if (width === 1280) await saveWebhookUrl(page, SELF_HOOK);
      else {
        await page.locator('#cxa-webhook-generate').click();
        await page.getByRole('dialog').getByRole('button', { name: 'replace secret' }).click();
      }
      const secret = page.locator('#cxa-webhook-new-secret');
      await expect(secret).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      const copy = await boxOf(page.locator('.cxa-webhook-reveal').getByRole('button', { name: 'copy' }));
      const text = await page.evaluate(() => {
        const node = document.getElementById('root')!.shadowRoot!.querySelector('#cxa-webhook-new-secret')!;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0);
        return rects.map((rect) => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }));
      });
      expect(text.length, `secret text rects at ${width}`).toBeGreaterThan(0);
      for (const rect of text) expect(overlaps(rect, copy), `secret text under copy at ${width}`).toBe(false);
      expect(await clipped(secret), `secret clipped at ${width}`).toBe(false);
      const shown = ((await secret.textContent()) ?? '').trim();
      expect(shown).toMatch(/^[0-9a-f]{64}$/);

      const card = webhookCard(page);
      const save = await boxOf(card.getByRole('button', { name: 'save', exact: true }));
      const generate = await boxOf(card.locator('#cxa-webhook-generate'));
      const test = await boxOf(card.locator('#cxa-webhook-test'));
      const form = await boxOf(card.locator('form'));
      expect(save.width, `save is compact at ${width}`).toBeLessThan(form.width * 0.5);
      expect(test.width, `send test is compact at ${width}`).toBeLessThan(form.width * 0.6);
      expect(Math.abs(generate.height - save.height), `same height at ${width}`).toBeLessThanOrEqual(1);
      expect(Math.abs(test.height - save.height), `same height at ${width}`).toBeLessThanOrEqual(1);
      if (width === 1280) {
        expect(Math.abs(save.left - form.left), 'save at the form start').toBeLessThanOrEqual(1);
        const row = [save, generate, test].map((box) => Math.round(box.top));
        expect(new Set(row).size, 'save, generate and send test share a row at 1280').toBe(1);
        expect(generate.left).toBeGreaterThan(save.right - 1);
      }
      expect(await noHorizontalOverflow(page), `overflow at ${width}`).toBe(true);
    }

    await expect(page.getByLabel('Send a webhook for new reports')).toBeEnabled();
    await expect(page.getByLabel('Send a webhook when analysis fails')).toBeEnabled();
    await expect(webhookCard(page).locator('.cxa-webhook-line')).toHaveText('webhook set for 127.0.0.1:8787');
  } finally {
    await visitor.context.close();
  }
});

test('agent access: a connected key says where it came from while the app column stays the scope', async ({ browser }) => {
  const operator = await openOperator(browser);
  const { page } = operator;
  try {
    const name = await connectAgentKey(page, operator.projectId, 'operator-laptop');
    expect(name).toContain(' · ');
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoConsole(page, { view: 'settings', section: 'agent', project: operator.projectId });
    const row = page.locator('tr[data-key]', { hasText: 'operator-laptop' });
    await expect(row).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(row.locator('.cxu-key-name')).not.toContainText(' · ');
    await expect(row.locator('.cxu-key-origin')).toHaveText('connected from Operator Smoke App');
    await expect(row.locator('td[data-col="app"]')).toHaveText('all apps');
  } finally {
    await operator.context.close();
  }
});

test('team and billing: the invite date stays on one line, the owner has no empty joined date, models carry their names', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'team', project: visitor.projectId });
    await expect(page.locator('#cxu-invite-email')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await page.locator('#cxu-invite-email').fill('a-teammate-with-a-rather-long-address@example.com');
    await page.getByRole('button', { name: 'invite', exact: true }).click();
    const pending = page.locator('.cxu-team-invite', { hasText: 'a-teammate-with-a-rather-long-address' });
    await expect(pending).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const width of [1280, 720, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoConsole(page, { view: 'settings', section: 'team', project: visitor.projectId });
      await expect(pending).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      expect(await lineCount(pending.locator('.cxu-nowrap')), `invited date lines at ${width}`).toBe(1);
      const joined = page.locator('.cxu-team .cxk-table tbody tr').first().locator('td[data-col="joined"]');
      await expect(joined).toHaveText('');
      expect(await page.locator('.cxu-team .cxk-table').innerText(), `no dash at ${width}`).not.toContain('—');
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await openBilling(page, visitor.projectId);
    await page.locator('#cxu-bill-models summary').click();
    const names = await page.locator('#cxu-bill-models tbody td[data-col="model"]').allTextContents();
    const catalog = (await (await page.request.get('/api/models')).json()) as { models: Array<{ id: string; label: string }> };
    for (const name of names) expect(catalog.models.some((model) => model.id === name), `raw id ${name}`).toBe(false);
  } finally {
    await visitor.context.close();
  }
});

test('settings at 200% zoom: the sidebar gives the content most of the width and the token actions keep their padding', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 720, height: 450 });
    for (const section of ['install', 'agent', 'alerts'] as const) {
      await gotoConsole(page, { view: 'settings', section, project: visitor.projectId });
      await expect(page.locator('h1.ui-page-title')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      expect(await settingsBodyShare(page), `content share on ${section}`).toBeGreaterThanOrEqual(0.6);
      expect(await noHorizontalOverflow(page), `overflow on ${section}`).toBe(true);
    }
    await gotoConsole(page, { view: 'settings', section: 'install', project: visitor.projectId });
    const wrap = page.locator('.cxa-install-table .cxk-table-wrap');
    await expect(wrap).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const frame = await boxOf(wrap);
    const buttons = await boxesOf(page.locator('.cxa-install-token-actions button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const box of buttons) {
      expect(frame.right - box.right, 'action clear of the table edge').toBeGreaterThanOrEqual(8);
      expect(box.left - frame.left, 'action inside the table').toBeGreaterThanOrEqual(8);
    }
    expect(await wrap.evaluate((node) => node.scrollWidth - node.clientWidth), 'token table scrolls sideways').toBeLessThanOrEqual(0);
  } finally {
    await visitor.context.close();
  }

  const operator = await openOperator(browser);
  try {
    await operator.page.setViewportSize({ width: 720, height: 450 });
    await gotoConsole(operator.page, { view: 'settings', section: 'agent', project: operator.projectId });
    const eyebrow = operator.page.locator('.cx-subnav .cx-subnav-eyebrow').first();
    await expect(eyebrow).toContainText('OPERATOR SMOKE APP', { ignoreCase: true, timeout: CHROME_TIMEOUT_MS });
    expect(await clipped(eyebrow), 'eyebrow clipped').toBe(false);
    expect(await settingsBodyShare(operator.page)).toBeGreaterThanOrEqual(0.6);
  } finally {
    await operator.context.close();
  }
});
