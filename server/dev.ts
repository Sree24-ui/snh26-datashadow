import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';
import { received } from './handler.js';
import { ROUTES, readBody, serveApi } from './http.js';

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
export const naiveReceived: string[] = [];
const DIST = resolve('dist');
// Same response headers as production: read from vercel.json so local runs and the harness test what ships.
const HEADERS = Object.fromEntries((JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }).headers[0]!.headers.map((h) => [h.key, h.value]));

/** Serves dist/, the real API routes, and in HARNESS mode the control app and server logs. */
async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  if (Object.hasOwn(ROUTES, url.pathname)) { for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v); return serveApi(url.pathname, req, res); }
  if (process.env.HARNESS === '1') {
    if (url.pathname === '/api/naive' && req.method === 'POST') { naiveReceived.push(await readBody(req, 1e6)); res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'); return; }
    if (url.pathname === '/naive') { res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync('harness/naive/index.html')); return; }
    if (url.pathname === '/_log') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ received, naiveReceived })); return; }
  }
  for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v); // app and static files only: the control page is meant to be leaky
  const file = resolve(DIST, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}


export function start(port = 4173) {
  const server = createServer((req, res) => {
    handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500).end(); else res.destroy(); });
  });
  return new Promise<{ close: () => Promise<void>; port: number }>((ok) =>
    server.listen(port, () => ok({ port: (server.address() as AddressInfo).port, close: () => new Promise((r) => server.close(() => r())) })));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 4173);
  void start(port).then(() => console.log(`http://localhost:${port}`));
}
