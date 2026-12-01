import { expect, test } from './console-bf-test';
import { registerVerifiedVisitor } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, computed, consoleUrl, fontsLoaded, registerFreeConsoleVisitor } from './console-helpers';
import { expectInside, expectNoVerticalOverlap, lineHeightOf, showsEverything, terminalEvents } from './console-bgf-c-helpers';
import { ALLOWED_ORIGIN, BLOCKED_ORIGIN, MANUAL_APP, createManualApp, loadWidget, openPhone, openSetup, rejectedReport, stepHeading } from './console-setup-manual-helpers';
import { DESKTOP, registerOwnerWithoutApp, sendReport } from './console-setup-helpers';

test.describe.configure({ timeout: 170_000 });

test('1. at 390 the name step reads as a form and the install step shows the whole token and snippet inside their boxes', async ({ browser }) => {
  const visitor = await registerVerifiedVisitor(browser, 'console-bgf-c-phone');
  const phone = await openPhone(browser, visitor);
  const { page } = phone;
  try {
    await openSetup(page);
    await page.getByRole('button', { name: /set it up myself/i }).click();
    await stepHeading(page, 'name your app');

    await expect(page.getByLabel('app name')).toHaveAttribute('placeholder', 'e.g. My App');
    const label = page.locator('label[for="cxq-host-1"]');
    expect((await boxOf(label)).height).toBeLessThanOrEqual((await lineHeightOf(label)) + 1);
    await expectNoVerticalOverlap(page.locator('#cxq-host-1'), page.locator('#cxq-host-1-hint'), 'the address hint sits under its field');
    const nameLabel = page.locator('label[for="cxq-name"]');
    expect((await boxOf(nameLabel)).height).toBeLessThanOrEqual((await lineHeightOf(nameLabel)) + 1);

    await page.getByLabel('app name').fill(MANUAL_APP);
    await page.getByLabel('where it runs').fill(`${ALLOWED_ORIGIN}/path`);
    await page.getByRole('button', { name: /^Create app/ }).click();
    await stepHeading(page, 'add the widget');

    const token = page.locator('#cxq-token');
    const tokenControl = page.locator('.ui-field-readonly .ui-field-control');
    await fontsLoaded(page);
    const tokenBox = await boxOf(tokenControl);
    const tokenCopy = page.getByRole('button', { name: 'copy token' });
    expectInside(await boxOf(tokenCopy), tokenBox, 'copy token sits inside the token field');
    await expectNoVerticalOverlap(token, tokenCopy, 'copy token sits under the token text');
    const tokenFit = await showsEverything(token);
    expect(tokenFit.scrollWidth, 'the whole token shows').toBeLessThanOrEqual(tokenFit.clientWidth);

    const snippet = page.locator('#cxq-install-panel-paste .ui-code-scroll');
    const snippetCopy = page.getByRole('button', { name: 'copy snippet' });
    const snippetFit = await showsEverything(snippet);
    expect(snippetFit.scrollHeight, 'the whole snippet shows').toBeLessThanOrEqual(snippetFit.clientHeight);
    expect(snippetFit.scrollWidth).toBeLessThanOrEqual(snippetFit.clientWidth);
    await expectNoVerticalOverlap(snippet, snippetCopy, 'copy snippet sits under the last snippet line');
    expectInside(await boxOf(snippetCopy), await boxOf(page.locator('#cxq-install-panel-paste .ui-code')), 'copy snippet sits inside the snippet box');
    const lastLine = await snippet.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node.querySelector('code')!);
      const rects = Array.from(range.getClientRects());
      return rects[rects.length - 1].bottom;
    });
    expect(lastLine).toBeLessThanOrEqual((await boxOf(snippet)).bottom + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await phone.context.close();
    await visitor.context.close();
  }
});

test('2. the agent tab names what it does and its long prompt shows that it scrolls, in whole lines', async ({ browser }) => {
  const visitor = await registerVerifiedVisitor(browser, 'console-bgf-c-agent-tab');
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    await createManualApp(page);
    await page.getByRole('tab', { name: 'ask your coding agent' }).click();
    const panel = page.locator('#cxq-install-panel-agent');
    await expect(panel).toBeVisible();
    const instead = panel.getByRole('button', { name: 'Let Claude Code do the whole setup', exact: true });
    await expect(instead).toBeVisible();
    await expect(page.getByRole('button', { name: 'ask your coding agent instead' })).toHaveCount(0);

    const prompt = panel.locator('.ui-code-scroll');
    const fit = await showsEverything(prompt);
    expect(fit.scrollHeight, 'the prompt is taller than its box, so it scrolls').toBeGreaterThan(fit.clientHeight);
    expect(await computed(prompt, 'background-image')).toContain('gradient');
    const lineHeight = await lineHeightOf(prompt);
    const [paddingTop, paddingBottom] = await prompt.evaluate((node) => [Number.parseFloat(getComputedStyle(node).paddingTop), Number.parseFloat(getComputedStyle(node).paddingBottom)]);
    const whole = (fit.clientHeight - paddingTop - paddingBottom) / lineHeight;
    expect(Math.abs(whole - Math.round(whole)), 'the box ends on a whole line').toBeLessThan(0.01);

    await instead.click();
    await expect(page.locator('.cxp-agent, #cxp-option-agent').first()).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
  } finally {
    await visitor.context.close();
  }
});

test('3. verify keeps its words and its terminal current: every address, no stale Added, one line per event in time order, 24-hour time', async ({ browser }) => {
  const visitor = await registerVerifiedVisitor(browser, 'console-bgf-c-verify');
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    const token = await createManualApp(page);
    await page.getByRole('button', { name: /^Next: send a test report/ }).click();
    await stepHeading(page, 'send a test report');
    await expect(page.locator('.cxc-term-title')).toHaveText(`setup · ${MANUAL_APP}`);
    await loadWidget(page, token, ALLOWED_ORIGIN);
    await expect(page.locator('.cxq-live-line')).toContainText('widget seen on localhost:5174', { timeout: CHROME_TIMEOUT_MS });

    await rejectedReport(page, token, BLOCKED_ORIGIN);
    await page.getByRole('button', { name: 'allow 127.0.0.1' }).click();
    await expect(page.locator('.cxq-blocked')).toHaveText('Added. Send the report again.', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxq-body')).toContainText('(localhost, 127.0.0.1)');

    const linkOnly = await page.request.post('/api/submit', {
      headers: { 'x-api-key': token, origin: ALLOWED_ORIGIN },
      data: { raw: 'https://example.com/pricing', context: { url: `${ALLOWED_ORIGIN}/checkout`, title: 'Checkout', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] }, turnstileToken: 'test-token', hp: '' }
    });
    expect(linkOnly.status()).toBeGreaterThanOrEqual(400);
    const reason = page.locator('.cxq-diag-reason');
    await expect(reason).toContainText('was rejected: the report text was only a link.', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxq-blocked')).toHaveText('');
    const shown = (await reason.textContent()) ?? '';
    expect(shown).toMatch(/\([A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}\)/);
    expect(shown).not.toMatch(/\b(AM|PM)\b/);
    await expect(page.locator('.cxc-line', { hasText: 'report rejected · the report text was only a link' })).toHaveCount(1);

    await sendReport(page, token, 'Saving a recipe fails with a server error when I tap save');
    await expect(page.locator('.moment-card')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const events = await terminalEvents(page);
    const texts = events.map((event) => event.text.replace(/\d{2}:\d{2}:\d{2}$/, '').trim());
    expect(new Set(texts).size, `one line per event: ${texts.join(' | ')}`).toBe(texts.length);
    expect(texts.filter((text) => text.includes('report ') && !text.includes('rejected') && !text.includes('127.0.0.1'))).toHaveLength(1);
    expect(texts.some((text) => text.includes('first report received'))).toBe(false);
    expect(texts.some((text) => text.includes(`created ${MANUAL_APP}`))).toBe(true);
    const times = events.map((event) => event.time).filter(Boolean);
    expect(times, 'time order').toEqual([...times].sort());
  } finally {
    await visitor.context.close();
  }
});

test('4. at the plan limit the agent path stays open, the manual path is dimmed and see plans is a plain link', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Limit App');
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    await page.goto(consoleUrl({ view: 'setup' }));
    const plans = page.getByRole('link', { name: 'see plans ↗' });
    await expect(plans).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxp-limit')).toContainText('so your agent connects to the app you already have');
    await expect(plans).not.toHaveClass(/ui-btn-primary/);
    await expect(plans).toHaveAttribute('href', /section=billing/);
    await expect(page.getByRole('link', { name: 'See plans ↗', exact: true })).toHaveCount(0);
    const agent = page.locator('#cxp-option-agent');
    await expect(agent).toBeEnabled();
    await expect(agent).toContainText('Connect your agent');
    const manual = page.locator('#cxp-option-manual');
    await expect(manual).toBeDisabled();
    expect(Number.parseFloat(await computed(manual, 'opacity'))).toBeLessThan(0.8);
    const limitBox = await boxOf(plans);
    const optionsBox = await boxOf(page.locator('.cxp-options'));
    expect(limitBox.top).toBeGreaterThanOrEqual(optionsBox.bottom);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await visitor.context.close();
  }
});

test('5. the inbox after finish later with no app offers one next step', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    await page.goto(consoleUrl());
    await page.evaluate(() => sessionStorage.setItem('testosaurus.setupLater', '1'));
    await page.goto(consoleUrl());
    const setup = page.getByRole('link', { name: 'set up your app', exact: true });
    await expect(setup).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('button', { name: 'create app', exact: true })).toHaveCount(0);
    await expect(page.locator('.ui-empty-actions > *')).toHaveCount(1);
    await expect(setup).toHaveAttribute('href', /view=setup/);
  } finally {
    await visitor.context.close();
  }
});
