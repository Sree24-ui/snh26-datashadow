import { validateOutbound } from './validate.js';

export interface EgressRecord {
  at: number;
  endpoint: string;
  body: string;
  verdict: 'sent' | 'blocked';
  errors: string[];
  status?: number;
}
export class EgressBlocked extends Error {
  constructor(public errors: string[]) { super(`egress blocked: ${errors.join('; ')}`); }
}
export class Offline extends Error { constructor() { super('offline'); } }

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
  const body = JSON.stringify(payload);
  const v = validateOutbound(endpoint, payload);
  if (!v.ok) {
    record({ at: Date.now(), endpoint, body, verdict: 'blocked', errors: v.errors });
    throw new EgressBlocked(v.errors);
  }
  if (!net.online) throw new Offline();
  let res: Response;
  try {
    res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  } catch { throw new Offline(); }
  record({ at: Date.now(), endpoint, body, verdict: 'sent', errors: [], status: res.status });
  if (!res.ok) throw new Error(`server ${res.status}`);
  return (await res.json()) as T;
}
