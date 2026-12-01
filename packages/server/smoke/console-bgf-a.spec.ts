import { test as plain } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expect, test } from './console-bf-test';
import { PASSWORD, uniqueAddress } from './account-helpers';
import { inboxHeading, signUpUnderFlag } from './console-auth-inbox-helpers';
import { emailField, fillSignIn, frontDoorUrl, frontHeading, frontNote, openFrontDoor, passwordField, primary } from './console-auth-helpers';
import { askForReset, openSignedOutDoor } from './console-auth-recovery-helpers';
import { barLocators, expectBarInReach, startConnect } from './console-connect-helpers';
import { CHROME_TIMEOUT_MS, boxOf, consoleUrl, gotoConsole, registerFreeConsoleVisitor } from './console-helpers';
import { DESKTOP, REFERRAL_CODE, SHORT_WINDOW, expectInView, mockReferral, newWindow } from './console-bgf-a-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';
const AGENT_APP = { name: 'pocket-recipes-bgf', framework: 'vite', domains: ['localhost'] };
const BAND_SHARE_LIMIT = 0.2;

test('the confirmation note shows once on the connect screen and not after a reload', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const agent = await startConnect('bgf-note', AGENT_APP);
  try {
    await page.goto(`${consoleUrl({ connect: agent.started.user_code.replace('-', ''), agent: 'claude-code' })}&emailConfirmed=1`);
    await expect(page.locator('.cxn-code')).toHaveText(agent.started.user_code, { timeout: CHROME_TIMEOUT_MS });
    await expect(frontNote(page)).toHaveText(`email confirmed · you're still signed in as ${visitor.address}`);
    expect(await page.evaluate(() => sessionStorage.getItem('testosaurus.queuedToast'))).toBeNull();
    expect(page.url()).not.toContain('emailConfirmed');
    await page.reload();
    await expect(page.locator('.cxn-code')).toHaveText(agent.started.user_code, { timeout: CHROME_TIMEOUT_MS });
    await expect(frontNote(page)).toHaveText('');
  } finally {
    await visitor.context.close();
  }
});

test('a prefilled access code says it came from the link', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP);
  try {
    await openFrontDoor(page, { code: 'friends-2026' });
    await expect(page.locator('#auth-invite')).toHaveValue('friends-2026');
    await expect(page.getByText('From your link.', { exact: true })).toBeVisible();
    await expect(page.getByText('Beta invitations come as a link')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the approval card has one amber warning under the code box and it is in view at 1440x900', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const agent = await startConnect('bgf-warning', AGENT_APP);
  try {
    await page.setViewportSize(DESKTOP);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto(agent.started.verification_uri_complete);
    await expect(page.locator('.cxn-code')).toHaveText(agent.started.user_code, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxn-safety')).toHaveCount(1);
    const code = await boxOf(page.locator('.cxn-code-box'));
    const warning = await boxOf(page.locator('.cxn-safety'));
    const apps = await boxOf(page.locator('fieldset.cxn-app'));
    expect(warning.top).toBeGreaterThanOrEqual(code.bottom - 0.5);
    expect(warning.bottom).toBeLessThanOrEqual(apps.top + 0.5);
    expect(warning.bottom, `warning bottom ${warning.bottom}`).toBeLessThanOrEqual(DESKTOP.height);
    const tone = await page.locator('.cxn-safety').evaluate((node) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--sev-high)';
      node.append(probe);
      const high = getComputedStyle(probe).color;
      probe.remove();
      return { border: getComputedStyle(node).borderTopColor, high };
    });
    expect(tone.border).toBe(tone.high);
  } finally {
    await visitor.context.close();
  }
});

test('the daily reset limit is headed as a limit, not as a mail on its way', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP);
  try {
    await page.route('**/api/auth/request-password-reset', (route) =>
      route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'RESET_LIMIT', reason: 'daily', message: "You've reached today's limit of reset links for this address. Try again tomorrow.", retryAfterSeconds: 3600 }) })
    );
    await openSignedOutDoor(page);
    await askForReset(page, 'you@example.com');
    await expect(page.locator('#cxr-sent-body')).toContainText('Try again tomorrow');
    await expect(frontHeading(page)).toHaveText('›try again tomorrow');
    expect(await page.title()).toBe('Try again tomorrow · Testosaurus');
    await expect(page.locator('#cxr-again')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

for (const scheme of ['light', 'dark'] as const) {
  test(`at 200% zoom the header band is short and the sign-in primary is in view, ${scheme}`, async ({ browser }) => {
    const { context, page } = await newWindow(browser, SHORT_WINDOW, { scale: 2, scheme });
    try {
      await openFrontDoor(page);
      await expect(frontHeading(page)).toHaveText('›sign in');
      const band = await boxOf(page.locator('.cxc-ink'));
      expect(band.height / SHORT_WINDOW.height, `band ${band.height} of ${SHORT_WINDOW.height}`).toBeLessThanOrEqual(BAND_SHARE_LIMIT);
      await expect(page.locator('.cxc-headline')).toBeVisible();
      await expectInView(page, '#auth-submit', `sign-in primary ${scheme}`);
      await expect(emailField(page)).toBeVisible();
      await expect(passwordField(page)).toBeVisible();
      await page.goto(frontDoorUrl({ auth: 'signup' }));
      await expect(frontHeading(page)).toHaveText('›start free', { timeout: CHROME_TIMEOUT_MS });
      const signUpBand = await boxOf(page.locator('.cxc-ink'));
      expect(signUpBand.height / SHORT_WINDOW.height, `sign-up band ${signUpBand.height}`).toBeLessThanOrEqual(BAND_SHARE_LIMIT);
    } finally {
      await context.close();
    }
  });
}

test('at 200% zoom the approval card shows more than its heading and code and the bar stays in reach', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const agent = await startConnect('bgf-zoom', AGENT_APP);
  try {
    await page.setViewportSize(SHORT_WINDOW);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto(agent.started.verification_uri_complete);
    await expect(page.locator('.cxn-code')).toHaveText(agent.started.user_code, { timeout: CHROME_TIMEOUT_MS });
    const band = await boxOf(page.locator('.cxc-ink'));
    expect(band.height / SHORT_WINDOW.height, `band ${band.height} of ${SHORT_WINDOW.height}`).toBeLessThanOrEqual(BAND_SHARE_LIMIT);
    const bar = await boxOf(barLocators(page).bar);
    const warning = await boxOf(page.locator('.cxn-safety'));
    expect(warning.bottom, `warning bottom ${warning.bottom} above the bar at ${bar.top}`).toBeLessThanOrEqual(bar.top);
    await expectBarInReach(page);
  } finally {
    await visitor.context.close();
  }
});

test('the referral note keeps the sign-up primary in view at 1440x900 and keeps every term and the accept box', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP);
  try {
    await mockReferral(page);
    await page.goto(`${consoleUrl()}#referral=${REFERRAL_CODE}`);
    await expect(page.locator('.cxl-offer')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxl-offer-title')).toHaveText('Invited by Pocket Recipes');
    await expect(page.locator('.cxl-offer .offer-terms p')).toHaveCount(4);
    await expect(page.locator('#referral-accepted')).toBeVisible();
    await expect(page.getByRole('button', { name: 'continue without referral' })).toBeVisible();
    await expect(page.locator('.cxl-offer .offer-terms p').last()).toBeVisible();
    await expect(frontHeading(page)).toHaveText('›start free');
    await expect(page.locator('.cxc-eyebrow')).toHaveText('■ referral');
    await expect(page.locator('.cxc-foot .cxc-fact')).toHaveCount(0);
    await expectInView(page, '#auth-submit', 'sign-up primary with the referral note');
  } finally {
    await context.close();
  }
});

test('reduced motion shows every terminal line and no caret at all', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP, { reduced: true });
  try {
    await openFrontDoor(page);
    await expect(page.locator('.cxc-term .cxc-line')).toHaveCount(8, { timeout: 3000 });
    await expect(page.locator('.cxc-caret')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

plain('the can\'t-reach screen has no empty terminal frame', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP);
  try {
    await page.route('**/api/auth/get-session', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
    await page.goto(consoleUrl());
    await expect(frontHeading(page)).toHaveText("›can't reach testosaurus", { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-term')).toBeHidden();
    await expect(page.locator('.cxc-headline')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('an invalid field takes the error colour for its focus ring', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP);
  try {
    await openFrontDoor(page);
    await primary(page).click();
    await expect(page.locator('.cxc-paper .field-error').first()).toBeVisible();
    const email = emailField(page);
    await expect(email).toBeFocused();
    const ring = await email.evaluate((node) => {
      const style = getComputedStyle(node);
      const probe = document.createElement('i');
      probe.style.color = 'var(--danger)';
      node.parentElement!.append(probe);
      const danger = getComputedStyle(probe).color;
      probe.remove();
      return { outline: style.outlineColor, danger, width: style.outlineWidth, style: style.outlineStyle };
    });
    expect(ring.style).not.toBe('none');
    expect(ring.outline, `outline ${ring.outline} against the error colour ${ring.danger}`).toBe(ring.danger);
  } finally {
    await context.close();
  }
});

async function ended(page: Page): Promise<void> {
  const term = page.locator('.cxc-term');
  await expect(term.locator('.cxc-term-eyebrow')).toHaveText('ended · this request');
  await expect(term.locator('.cxc-term-eyebrow')).not.toHaveClass(/live/);
  await expect(term.locator('.agent-testo')).toHaveCount(0);
  await expect(term.locator('.cxc-line .cxc-text', { hasText: /^waiting for/ })).toHaveCount(0);
}

test('a denied request ends the terminal with one denied line and a grey eyebrow', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const agent = await startConnect('bgf-denied', AGENT_APP);
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto(agent.started.verification_uri_complete);
    await expect(page.locator('.cxc-term-eyebrow')).toHaveText('live · this request', { timeout: CHROME_TIMEOUT_MS });
    await barLocators(page).deny.click();
    await expect(frontHeading(page)).toHaveText('›request denied');
    await ended(page);
    await expect(page.locator('.cxc-term .cxc-line .cxc-text', { hasText: /^denied$/ })).toHaveCount(1);
  } finally {
    await visitor.context.close();
  }
});

test('code entry gives the terminal one honest line instead of an empty frame', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto(consoleUrl({ connect: '', agent: 'claude-code' }));
    await expect(frontHeading(page)).toHaveText('›enter the code', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-term .cxc-line .cxc-text')).toHaveText(['waiting for a code']);
  } finally {
    await visitor.context.close();
  }
});

test('the unverified sign-in link and the use-a-different-email link read as links and show a focus ring', async ({ browser }) => {
  const { context, page } = await newWindow(browser, DESKTOP);
  try {
    const address = uniqueAddress('bgf-unverified');
    await signUpUnderFlag(page, address, 'Pocket Tester');
    await expect(inboxHeading(page)).toBeVisible();
    const different = page.locator('#inbox-different');
    await page.keyboard.press('Tab');
    await different.focus();
    await expect(different).toBeFocused();
    const ring = await different.evaluate((node) => {
      const style = getComputedStyle(node);
      return { line: style.textDecorationLine, outline: style.outlineStyle, width: style.outlineWidth };
    });
    expect(ring.line).toContain('underline');
    expect(ring.outline).not.toBe('none');
    expect(Number.parseFloat(ring.width)).toBeGreaterThan(0);

    await page.goto(consoleUrl());
    await expect(frontHeading(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await fillSignIn(page, address, PASSWORD);
    const link = page.locator('#auth-send-link');
    await expect(link).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await link.evaluate((node) => getComputedStyle(node).textDecorationLine)).toContain('underline');
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    expect(await link.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe('none');
  } finally {
    await context.close();
  }
});

plain('wrapped headings hang under the text, not under the caret', async ({ browser }) => {
  const { context, page } = await newWindow(browser, { width: 390, height: 844 });
  try {
    await page.route('**/api/auth/get-session', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
    await page.goto(consoleUrl());
    await expect(frontHeading(page)).toHaveText("›can't reach testosaurus", { timeout: CHROME_TIMEOUT_MS });
    const geometry = await page.locator('.cxc-paper h1').evaluate((node) => {
      const range = document.createRange();
      const text = Array.from(node.childNodes).find((child) => child.nodeType === Node.TEXT_NODE)!;
      range.selectNodeContents(text);
      const rects = Array.from(range.getClientRects());
      const caret = node.querySelector('.cxc-prompt')!.getBoundingClientRect();
      return { lines: new Set(rects.map((rect) => Math.round(rect.top))).size, firstLeft: Math.min(...rects.map((rect) => rect.left)), caretRight: caret.right };
    });
    expect(geometry.lines, 'the heading wraps at 390 wide').toBeGreaterThan(1);
    expect(geometry.firstLeft).toBeGreaterThanOrEqual(geometry.caretRight - 0.5);
  } finally {
    await context.close();
  }
});
