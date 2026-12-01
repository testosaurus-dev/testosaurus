import { expect, test as base } from '@playwright/test';
import { isNetworkNoise } from './console-bf-helpers';

export { expect };

export const test = base.extend<{ pageErrorGuard: void }>({
  pageErrorGuard: [
    async ({ browser }, use) => {
      const errors: string[] = [];
      const original = browser.newContext.bind(browser);
      browser.newContext = (async (...args: Parameters<typeof original>) => {
        const context = await original(...args);
        context.on('weberror', (webError) => errors.push(`pageerror: ${webError.error().message}`));
        context.on('console', (message) => {
          if (message.type() === 'error' && !isNetworkNoise(message.text(), message.location().url)) errors.push(`console: ${message.text()}`);
        });
        return context;
      }) as typeof browser.newContext;
      await use();
      browser.newContext = original;
      expect(errors, 'uncaught errors in the page').toEqual([]);
    },
    { auto: true }
  ]
});
