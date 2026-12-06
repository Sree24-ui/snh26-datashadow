import { validateOutbound, type Parsed } from './validate.js';

export interface EgressRecord {
  at: number;
  endpoint: string;
  body: string;
  verdict: 'sent' | 'blocked' | 'no-response'; // no-response: fetch failed, the body may or may not have arrived
  errors: string[];
  status?: number;
}
export class EgressBlocked extends Error {
  constructor(public errors: string[]) { super(`egress blocked: ${errors.join('; ')}`); }
}
export class Offline extends Error { constructor() { super('offline'); } }
export class HttpError extends Error { constructor(public status: number) { super(`server ${status}`); } }
/** No answer within the deadline. The body may have arrived, so this is not treated as offline (nothing is queued). */
export class Timeout extends Error { constructor(public ms: number) { super(`no answer within ${ms / 1000} s`); } }
/** The server answered 200 with something that is not the contract's response shape. Never rendered. */
export class BadResponse extends Error { constructor(public errors: string[]) { super(`unexpected answer: ${errors.join('; ')}`); } }

export const egressLog: EgressRecord[] = [];
const listeners = new Set<(r: EgressRecord) => void>();
export const onEgress = (fn: (r: EgressRecord) => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const record = (r: EgressRecord) => { egressLog.push(r); listeners.forEach((f) => f(r)); };

/** Simulated connectivity switch for the demo; real failures also surface as Offline. */
export const net = { online: true };

/**
 * The ONLY place in src/ allowed to touch the network (enforced by tests/egress-only.test.ts).
 * Every payload is validated against the contract first; a violation never reaches fetch.
 */
export async function send<T>(endpoint: string, payload: unknown, parse: (x: unknown) => Parsed<T>, timeoutMs = 10_000): Promise<T> {
  // Validate the exact bytes that will be sent (a toJSON or getter cannot make them differ from what was checked).
  const body = JSON.stringify(payload) ?? '';
  const v = body ? validateOutbound(endpoint, JSON.parse(body)) : { ok: false, errors: ['payload is not serialisable'] };
  if (!v.ok) {
    record({ at: Date.now(), endpoint, body, verdict: 'blocked', errors: v.errors });
    throw new EgressBlocked(v.errors);
  }
  if (!net.online) throw new Offline();
  // One deadline covers connecting and reading the body, so a hung server can never leave a run waiting forever.
  const signal = AbortSignal.timeout(timeoutMs);
  const noAnswer = (e: unknown) => {
    const timedOut = (e as Error)?.name === 'TimeoutError';
    record({ at: Date.now(), endpoint, body, verdict: 'no-response', errors: [timedOut ? `no answer within ${timeoutMs / 1000} s` : 'no response from the server'] });
    return timedOut ? new Timeout(timeoutMs) : new Offline();
  };
  let res: Response;
  try { res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal }); }
  catch (e) { throw noAnswer(e); }
  if (!res.ok) {
    record({ at: Date.now(), endpoint, body, verdict: 'sent', errors: [], status: res.status });
    throw new HttpError(res.status);
  }
  let parsed: Parsed<T>;
  try { parsed = parse(await res.json()); }
  catch (e) {
    if ((e as Error)?.name === 'TimeoutError') throw noAnswer(e);
    parsed = { ok: false, errors: ['answer is not JSON'] };
  }
  record({ at: Date.now(), endpoint, body, verdict: 'sent', errors: parsed.ok ? [] : parsed.errors.map((e) => `answer rejected: ${e}`), status: res.status });
  if (!parsed.ok) throw new BadResponse(parsed.errors);
  return parsed.value;
}
