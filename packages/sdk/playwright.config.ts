import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './smoke',
  use: { baseURL: 'http://localhost:5173' },
  webServer: {
    command: 'npm run build -w testosaurus-sdk && node demo-server.mjs',
    port: 5173,
    reuseExistingServer: true,
    timeout: 60_000
  }
});

