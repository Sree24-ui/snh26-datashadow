import type { DerivedRequest } from './contract.js';

// ponytail: localStorage outbox. Ceiling: ~5 MB and main-thread sync; IndexedDB if bodies ever grow.
const KEY = 'datashadow-outbox';
export const outbox = {
  all: (): DerivedRequest[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as DerivedRequest[]; } catch { return []; } },
  push(r: DerivedRequest) { localStorage.setItem(KEY, JSON.stringify([...this.all(), r])); },
  clear() { localStorage.removeItem(KEY); },
  set(rs: DerivedRequest[]) { localStorage.setItem(KEY, JSON.stringify(rs)); },
};
