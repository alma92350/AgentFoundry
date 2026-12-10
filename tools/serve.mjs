// Tiny static server for local dev and the e2e smoke test. Usage: node tools/serve.mjs [dir] [port] [prefix]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const dir = process.argv[2] ?? '.';
const port = Number(process.argv[3] ?? 8080);
const prefix = (process.argv[4] ?? '').replace(/\/$/, ''); // e.g. /AgentFoundry to mimic Pages
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain' };

createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (prefix) { if (!p.startsWith(prefix)) { res.writeHead(404).end('not found'); return; } p = p.slice(prefix.length) || '/'; }
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(dir, p));
  if (!file.startsWith(normalize(dir))) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    try { res.writeHead(404, { 'content-type': 'text/html' }).end(await readFile(join(dir, '404.html'))); }
    catch { res.writeHead(404).end('not found'); }
  }
}).listen(port, () => console.log(`serving ${dir} on http://localhost:${port}${prefix}/`));
