import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const API_REJECTION = /Failed to load resource: the server responded with a status of 4\d\d/;

export function isNetworkNoise(text: string, url: string): boolean {
  if (!API_REJECTION.test(text)) return false;
  try {
    return new URL(url).pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

export interface ErrorWatch {
  errors: string[];
  expectNone(): void;
}

export function watchErrors(page: Page): ErrorWatch {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !isNetworkNoise(message.text(), message.location().url)) errors.push(`console: ${message.text()}`);
  });
  return {
    errors,
    expectNone() {
      expect(errors, 'uncaught errors in the page').toEqual([]);
    }
  };
}
