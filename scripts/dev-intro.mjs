const forceColor = process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0';
const isTTY = !!process.stdout.isTTY;
const useColor = forceColor || isTTY;

const c = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  green: useColor ? '\x1b[32m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  magenta: useColor ? '\x1b[35m' : ''
};

const lines = [
  '',
  `${c.bold}${c.green}  Testosaurus dev stack${c.reset}`,
  `${c.dim}  sdk${c.reset}        ${c.cyan}http://localhost:4321${c.reset}   (Astro marketing)`,
  `${c.dim}  server${c.reset}      ${c.green}http://127.0.0.1:8787${c.reset} (Cloudflare Worker + dashboard)`,
  `${c.dim}  demo${c.reset}        ${c.yellow}http://localhost:5173${c.reset}  (SDK demo page)`,
  '',
  `${c.dim}  Watching for file changes. Press Ctrl+C to stop.${c.reset}`,
  ''
];
process.stdout.write(lines.join('\n') + '\n');
