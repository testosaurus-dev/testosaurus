import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname === '/' ? '/demo.html' : url.pathname;
    if (path === '/turnstile' || path === '/turnstile.html') {
      const turnstileFile = await readFile(join(root, '..', 'server', 'public', 'turnstile.html'));
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(turnstileFile);
      return;
    }
    const file = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(5173, () => console.log('demo server on http://localhost:5173'));
