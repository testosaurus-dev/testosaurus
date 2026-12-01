export async function buildOrWatch(esbuild, options) {
  if (process.argv.includes('--watch')) {
    const ctx = await esbuild.context(options);
    return ctx.watch();
  }
  return esbuild.build(options);
}
