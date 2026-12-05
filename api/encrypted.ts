import type { IncomingMessage, ServerResponse } from 'node:http';
import { serveApi } from '../server/http.js';

// Vercel Node function. Body is read raw (capped) so the server validates exactly what arrived.
export default (req: IncomingMessage, res: ServerResponse) => serveApi('/api/encrypted', req, res);
