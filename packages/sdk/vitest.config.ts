import { defineConfig } from 'vitest/config';

const nodeOwnsWebStorage = Number(process.versions.node.split('.')[0]) >= 25;

export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts'],
    poolOptions: { forks: { execArgv: nodeOwnsWebStorage ? ['--no-experimental-webstorage'] : [] } }
  }
});
