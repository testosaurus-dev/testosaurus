import { defineConfig } from 'vitest/config';

const nodeOwnsWebStorage = Number(process.versions.node.split('.')[0]) >= 25;

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    testTimeout: 20000,
    fileParallelism: false,
    poolOptions: { forks: { execArgv: nodeOwnsWebStorage ? ['--no-experimental-webstorage'] : [] } }
  }
});
