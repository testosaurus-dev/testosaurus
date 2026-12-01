import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  outDir: '../server/.marketing-build',
  publicDir: './public',
  build: { format: 'directory' },
  vite: { build: { assetsInlineLimit: 0 } }
});
