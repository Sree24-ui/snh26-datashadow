import { createServer, type IncomingMessage } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';
import { handleDerived, received } from './handler.js';
import { handleEncrypted } from './encrypted.js';

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
export const naiveReceived: string[] = [];
const body = async (req: IncomingMessage) => { const c: Buffer[] = []; for await (const x of req) c.push(x as Buffer); return Buffer.concat(c).toString('utf8'); };

/** Serves dist/, /api/derived (the real handler), and in HARNESS mode the control app and server logs. */
export function start(port = 4173) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/api/derived' && req.method === 'POST') {
      const out = handleDerived(await body(req));
      res.writeHead(out.status, { 'content-type': 'application/json' }).end(JSON.stringify(out.body)); return;
    }
    if (url.pathname === '/api/encrypted' && req.method === 'POST') {
      const out = await handleEncrypted(await body(req));
      res.writeHead(out.status, { 'content-type': 'application/json' }).end(JSON.stringify(out.body)); return;
    }
    if (process.env.HARNESS === '1') {
      if (url.pathname === '/api/naive' && req.method === 'POST') { naiveReceived.push(await body(req)); res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'); return; }
      if (url.pathname === '/naive') { res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync('harness/naive/index.html')); return; }
      if (url.pathname === '/_log') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ received, naiveReceived })); return; }
    }
    let file = normalize(join('dist', url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith('dist') || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise<{ close: () => Promise<void>; port: number }>((ok) =>
    server.listen(port, () => ok({ port: (server.address() as AddressInfo).port, close: () => new Promise((r) => server.close(() => r())) })));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 4173);
  void start(port).then(() => console.log(`http://localhost:${port}`));
}
