// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ConsoleStatusResponse } from './console-status';

let cs: typeof import('./console-status');

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  cs = await import('./console-status');
});

const response: ConsoleStatusResponse = { usage: { period: '2026-10', plan: 'free', allowance: 100, submissions: 1 }, keys: null, openIssues: null, apps: { limit: null } };
let hidden = false;

beforeEach(() => {
  hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
});

afterEach(() => {
  hidden = false;
});

async function until(condition: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return condition();
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('status poll with real timers', () => {
  it('polls repeatedly, pauses while hidden, resumes at once and stops on abort', async () => {
    let calls = 0;
    const abort = new AbortController();
    const controller = cs.createStatusController({
      sources: {
        status: async () => {
          calls += 1;
          return response;
        },
        openCount: async () => 0
      },
      projectId: () => null,
      appCount: () => 1,
      hrefs: () => ({ agent: '/agent', billing: '/billing' }),
      onChange: () => undefined,
      onAuthError: () => undefined,
      signal: abort.signal,
      intervalMs: 40
    });
    controller.start();
    expect(await until(() => calls >= 2, 600)).toBe(true);

    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await pause(30);
    const whileHidden = calls;
    await pause(150);
    expect(calls).toBe(whileHidden);

    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(await until(() => calls > whileHidden, 400)).toBe(true);

    abort.abort();
    await pause(30);
    const afterAbort = calls;
    await pause(300);
    expect(calls).toBe(afterAbort);
  });
});
