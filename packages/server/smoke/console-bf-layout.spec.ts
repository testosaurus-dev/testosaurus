import { expect, test } from './console-bf-test';
import type { Page } from '@playwright/test';
import { registerVerifiedVisitor, uniqueAddress } from './account-helpers';
import { newViewportVisitor, signUpUnderFlag, inboxHeading } from './console-auth-inbox-helpers';
import { frontHeading, noVerticalScroll, openFrontDoor, signedOutVisitor } from './console-auth-helpers';
import { createInvitation, openInvitation, signInOperator } from './console-claim-helpers';
import { expectBarInReach, rootTheme, startConnect } from './console-connect-helpers';
import { registerOwnerWithoutApp } from './console-setup-helpers';
import { CHROME_TIMEOUT_MS, boxOf, consoleUrl, gotoConsole, noHorizontalOverflow, registerFreeConsoleVisitor } from './console-helpers';

test.describe.configure({ timeout: 150_000 });

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '390x844', width: 390, height: 844 }
];
const SCHEMES = ['light', 'dark'] as const;
const BAND_LIMIT = 190;

interface Combo {
  label: string;
  width: number;
  height: number;
  scheme: (typeof SCHEMES)[number];
}

const COMBOS: Combo[] = VIEWPORTS.flatMap((viewport) => SCHEMES.map((scheme) => ({ label: `${viewport.name} ${scheme}`, width: viewport.width, height: viewport.height, scheme })));

async function apply(page: Page, combo: Combo): Promise<void> {
  await page.emulateMedia({ colorScheme: combo.scheme });
  await page.setViewportSize({ width: combo.width, height: combo.height });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect.poll(() => rootTheme(page), { message: combo.label }).toBe(combo.scheme);
}

async function expectCanvasFrame(page: Page, combo: Combo): Promise<void> {
  const canvas = await boxOf(page.locator('.cxc-canvas'));
  const ink = await boxOf(page.locator('.cxc-ink'));
  const paper = await boxOf(page.locator('.cxc-paper'));
  if (combo.width >= 1024) {
    expect(Math.abs(ink.width / canvas.width - 0.57), `${combo.label} ink share ${ink.width / canvas.width}`).toBeLessThanOrEqual(0.01);
    expect(paper.left, `${combo.label} paper beside the ink`).toBeGreaterThanOrEqual(ink.right - 1);
  } else {
    expect(ink.width, `${combo.label} band spans the width`).toBeGreaterThanOrEqual(combo.width - 1);
    expect(ink.height, `${combo.label} band height ${ink.height}`).toBeLessThanOrEqual(BAND_LIMIT);
    expect(paper.top, `${combo.label} paper below the band`).toBeGreaterThanOrEqual(ink.bottom - 1);
    await expect(page.locator('.cxc-term')).toBeHidden();
  }
}

test('sign in: ink panel 57% at 1440, header band at 390, no overflow and no vertical scroll, light and dark', async ({ browser }) => {
  const visitor = await signedOutVisitor(browser, 'bf-layout-in');
  const { page } = visitor;
  try {
    await openFrontDoor(page);
    for (const combo of COMBOS) {
      await apply(page, combo);
      await expect(frontHeading(page), combo.label).toHaveText('›sign in');
      expect(await noHorizontalOverflow(page), `${combo.label} horizontal overflow`).toBe(true);
      expect(await noVerticalScroll(page), `${combo.label} vertical scroll`).toBe(true);
      await expectCanvasFrame(page, combo);
    }
  } finally {
    await visitor.context.close();
  }
});

test('check your inbox: ink panel 57% at 1440, header band at 390, no overflow, light and dark', async ({ browser }) => {
  const visitor = await newViewportVisitor(browser, uniqueAddress('bf-layout-inbox'), { width: 1440, height: 900, touch: false });
  const { page, address } = visitor;
  try {
    await signUpUnderFlag(page, address, 'Layout Inbox');
    for (const combo of COMBOS) {
      await apply(page, combo);
      await expect(inboxHeading(page), combo.label).toBeVisible();
      expect(await noHorizontalOverflow(page), `${combo.label} horizontal overflow`).toBe(true);
      await expectCanvasFrame(page, combo);
      const paper = await boxOf(page.locator('.cxc-paper'));
      for (const selector of ['.cxv-live', '.cxv-body', '#inbox-resend', '#inbox-different']) {
        const target = page.locator(selector);
        await target.scrollIntoViewIfNeeded();
        const box = await boxOf(target);
        expect(box.left, `${combo.label} ${selector}`).toBeGreaterThanOrEqual(paper.left - 0.5);
        expect(box.right, `${combo.label} ${selector}`).toBeLessThanOrEqual(paper.right + 0.5);
        if (combo.width < 1024) {
          expect(box.left, `${combo.label} ${selector} gutter`).toBeGreaterThanOrEqual(15.5);
          expect(box.right, `${combo.label} ${selector} gutter`).toBeLessThanOrEqual(combo.width - 15.5);
        }
      }
    }
  } finally {
    await visitor.context.close();
  }
});

test('setup step 0: ink panel 57% at 1440, header band at 390, no overflow, light and dark', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    await page.goto(consoleUrl());
    await expect.poll(() => new URL(page.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    await expect(page.locator('#cxp-option-agent')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const combo of COMBOS) {
      await apply(page, combo);
      await expect(page.locator('#cxp-option-agent'), combo.label).toBeVisible();
      expect(await noHorizontalOverflow(page), `${combo.label} horizontal overflow`).toBe(true);
      await expectCanvasFrame(page, combo);
      const paper = await boxOf(page.locator('.cxc-paper'));
      for (const selector of ['#cxp-option-agent', '#cxp-option-manual']) {
        const box = await boxOf(page.locator(selector));
        expect(box.left, `${combo.label} ${selector}`).toBeGreaterThanOrEqual(paper.left - 0.5);
        expect(box.right, `${combo.label} ${selector}`).toBeLessThanOrEqual(paper.right + 0.5);
      }
    }
  } finally {
    await visitor.context.close();
  }
});

test('the approval card: ink panel 57% at 1440, header band at 390, sticky bar inside the viewport, light and dark', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Layout Card');
  const { page } = visitor;
  const agent = await startConnect('bf-layout', { name: 'layout-card-app', framework: 'vite', domains: ['localhost'] });
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto(agent.started.verification_uri_complete);
    const heading = page.getByRole('heading', { name: 'allow claude code to connect?', exact: true });
    await expect(heading).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const combo of COMBOS) {
      await apply(page, combo);
      await expect(heading, combo.label).toBeVisible();
      expect(await noHorizontalOverflow(page), `${combo.label} horizontal overflow`).toBe(true);
      await expectCanvasFrame(page, combo);
      await expectBarInReach(page);
    }
  } finally {
    await visitor.context.close();
  }
});

test('ready after the claim: one column on the ink, no overflow, the primary inside the viewport, light and dark', async ({ browser }) => {
  const tester = await registerVerifiedVisitor(browser, 'bf-layout-ready');
  const operator = await signInOperator(browser);
  try {
    const { page } = tester;
    const token = await createInvitation(operator, tester.address);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openInvitation(page, token);
    await page.getByRole('button', { name: 'Claim beta access' }).click();
    await expect(page.locator('.cxc-canvas[data-ink="moment"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const primary = page.getByRole('button', { name: 'Set up your first app' });
    await expect(primary).toBeVisible();
    for (const combo of COMBOS) {
      await apply(page, combo);
      expect(await noHorizontalOverflow(page), `${combo.label} horizontal overflow`).toBe(true);
      const box = await boxOf(primary);
      expect(box.left, combo.label).toBeGreaterThanOrEqual(-0.5);
      expect(box.right, combo.label).toBeLessThanOrEqual(combo.width + 0.5);
      expect(box.top, combo.label).toBeGreaterThanOrEqual(-0.5);
      expect(box.bottom, combo.label).toBeLessThanOrEqual(combo.height + 0.5);
      await expect(page.locator('.cxc-ink')).toHaveCount(0);
    }
  } finally {
    await operator.context.close();
    await tester.context.close();
  }
});
