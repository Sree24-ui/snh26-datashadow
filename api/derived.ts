import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleDerived } from '../server/handler.js';

// Vercel Node function. Body is read raw so the server validates exactly what arrived.
export default async function (req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const out = handleDerived(Buffer.concat(chunks).toString('utf8'));
  res.statusCode = out.status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(out.body));
}
