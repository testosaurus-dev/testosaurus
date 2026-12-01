import { defineConfig } from '@playwright/test';
import { SMOKE_SERVER_LOG } from './smoke/mail';
import { TEST_TIMEOUT_MS } from './smoke/timeouts';

const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: './smoke',
  timeout: TEST_TIMEOUT_MS,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:8787',
    ...(chromiumExecutable ? { launchOptions: { executablePath: chromiumExecutable } } : {})
  },
  webServer: {
    command: `node scripts/smoke-server.mjs "${SMOKE_SERVER_LOG}"`,
    port: 8787,
    reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === '1',
    timeout: 180_000
  }
});
