import { validateOutbound } from './validate.js';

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
export async function send<T>(endpoint: string, payload: unknown): Promise<T> {
  // Validate the exact bytes that will be sent (a toJSON or getter cannot make them differ from what was checked).
  const body = JSON.stringify(payload) ?? '';
  const v = body ? validateOutbound(endpoint, JSON.parse(body)) : { ok: false, errors: ['payload is not serialisable'] };
  if (!v.ok) {
    record({ at: Date.now(), endpoint, body, verdict: 'blocked', errors: v.errors });
    throw new EgressBlocked(v.errors);
  }
  if (!net.online) throw new Offline();
  let res: Response;
  try {
    res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  } catch {
    record({ at: Date.now(), endpoint, body, verdict: 'no-response', errors: ['no response from the server'] });
    throw new Offline();
  }
  record({ at: Date.now(), endpoint, body, verdict: 'sent', errors: [], status: res.status });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}
