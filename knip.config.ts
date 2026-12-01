import type { KnipConfig } from 'knip';

export default {
  ignore: [
    // Separate DOM-only tsconfig (tsconfig.dashboard.json) deliberately
    // excluded from the server tsconfig — see AGENTS.md; esbuild entry
    // packages/server/src/dashboard-app/main.ts is the production graph.
    'packages/server/src/dashboard-app/**'
  ],
  ignoreDependencies: [
    'rrweb',
    'esbuild',
    'vitest'
  ],
  ignoreExportsUsedInFile: true,
  workspaces: {
    '.': {
      entry: [
        'vitest.config.ts',
        'scripts/*.mjs'
      ],
      project: ['scripts/**/*.mjs']
    },
    'packages/server': {
      entry: [
        'scripts/*.mjs',
        'scripts/*.mts'
      ],
      project: ['src/**/*.ts']
    },
    'packages/sdk': {
      entry: [
        'src/init.ts',
        'src/chunk-loader.ts',
        'src/chunks/*.ts',
        'smoke/**/*.ts'
      ],
      project: ['src/**/*.ts', 'smoke/**/*.ts']
    },
    'packages/marketing': {
      entry: [
        'src/pages/**/*.astro',
        'src/scripts/widget.js',
        'scripts/*.mjs'
      ],
      project: ['src/**/*.{astro,js}', 'scripts/**/*.mjs']
    }
  }
} satisfies KnipConfig;
