import type { DerivedResponse } from '../src/contract.js';
import type { DerivedRequest } from '../src/contract.js';
import { scoreBands } from '../src/scoring.js';
import { validateOutbound } from '../src/validate.js';

/** Test-mode only (HARNESS=1): keeps every body the server received so the harness can inspect it. */
export const received: string[] = [];

export function handleDerived(raw: string): { status: number; body: DerivedResponse | { error: string[] } } {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { status: 400, body: { error: ['invalid json'] } }; }
  const v = validateOutbound('/api/derived', parsed);
  if (!v.ok) return { status: 422, body: { error: v.errors } };
  if (process.env.HARNESS === '1') received.push(raw);
  return { status: 200, body: scoreBands(parsed as DerivedRequest) };
}
