import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleEncrypted } from '../server/encrypted.js';

// Vercel Node function (Fluid Compute). Needs no keys: it only multiplies ciphertext by public weights.
export default async function (req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const out = await handleEncrypted(Buffer.concat(chunks).toString('utf8'));
  res.statusCode = out.status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(out.body));
}
