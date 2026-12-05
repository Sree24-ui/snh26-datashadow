import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_CT_B64 } from '../src/contract.js';
import { handleDerived } from './handler.js';
import { handleEncrypted } from './encrypted.js';

type Result = { status: number; body: unknown };
// Raw-body caps, checked while reading so an oversized POST never sits in memory. A real bands body is ~100 B.
export const ROUTES: Record<string, { limit: number; handle: (raw: string) => Result | Promise<Result> }> = {
  '/api/derived': { limit: 4096, handle: handleDerived },
  '/api/encrypted': { limit: MAX_CT_B64 + 1024, handle: handleEncrypted },
};

class TooLarge extends Error {}
export async function readBody(req: IncomingMessage, limit: number): Promise<string> {
  if (Number(req.headers['content-length'] ?? 0) > limit) throw new TooLarge();
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > limit) throw new TooLarge();
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** One request → one JSON response. Shared by the dev server and the Vercel functions. Never logs bodies. */
export async function serveApi(path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const route = ROUTES[path]!;
  const t = performance.now();
  let out: Result;
  if (req.method !== 'POST') { res.setHeader('allow', 'POST'); out = { status: 405, body: { error: ['use POST'] } }; }
  else {
    try { out = await route.handle(await readBody(req, route.limit)); }
    catch (e) {
      if (e instanceof TooLarge) out = { status: 413, body: { error: [`body larger than ${route.limit} bytes`] } };
      else { req.destroy(); return; } // client aborted mid-body: nothing to answer
    }
  }
  const json = JSON.stringify(out.body);
  if (!res.headersSent) res.writeHead(out.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(json);
  // Structured access log on Vercel only: route, status, size, duration. No request content, ever.
  if (process.env.VERCEL) console.log(JSON.stringify({ route: path, status: out.status, inBytes: Number(req.headers['content-length'] ?? 0), outBytes: json.length, ms: Math.round(performance.now() - t) }));
}
