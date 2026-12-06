import type { DerivedRequest } from './contract.js';
import { validateOutbound } from './validate.js';

// One slot, not a list: a queued request exists only to confirm the result on screen, so only the latest
// profile's bands are worth sending. A list sent every stale and duplicate profile on reconnect (4 requests, 3 identical).
// ponytail: localStorage so the harness can inspect it; cleared on page load (main.ts), because after a reload there is
// no profile on screen for the answer, and sending bands with no purpose is exactly what this app avoids.
const KEY = 'datashadow-outbox';
export const outbox = {
  /** The queued request, or null. A stored value that is not a valid bands body is ignored. */
  get(): DerivedRequest | null {
    try {
      const [r] = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown[];
      return r !== undefined && validateOutbound('/api/derived', r).ok ? (r as DerivedRequest) : null;
    } catch { return null; }
  },
  set(r: DerivedRequest) { localStorage.setItem(KEY, JSON.stringify([r])); },
  clear() { localStorage.setItem(KEY, '[]'); },
};
