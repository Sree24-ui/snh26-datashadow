import type { DerivedResponse } from './contract.js';

/**
 * The one authoritative result rule. Three independent checks feed it:
 *   policy        the bank's band table, run on the server on coarse bands (/api/derived)
 *   risk          the linear risk score, run on the server on ciphertext and decrypted here (/api/encrypted)
 *   affordability FOIR = (new EMI + existing repayments) / income, computed here from exact figures
 * Each maps to the same three-step scale, and the outcome is the most conservative of the three.
 * So the outcome can never say "likely" next to a high risk score or an unaffordable EMI; the parts that
 * decided it are named. If the policy or risk part is missing there is no outcome, only what is known.
 *
 * Boundaries (lower class includes the edge):
 *   policy        server table, likely | review | unlikely
 *   risk          score < 0.5 low → likely; < 1.2 medium → review; otherwise high → unlikely (thresholds come from the server)
 *   affordability FOIR ≤ 0.40 → likely; ≤ 0.55 → review; otherwise unlikely
 */
export type Outcome = DerivedResponse['eligibility'];
export type RiskLabel = 'low' | 'medium' | 'high';
export type Part = 'policy' | 'risk' | 'affordability';

export const FOIR_LIMITS = [0.4, 0.55] as const;
const SCALE: readonly Outcome[] = ['likely', 'review', 'unlikely'];

export const riskLabel = (s: number, t: readonly [number, number]): RiskLabel => (s < t[0] ? 'low' : s < t[1] ? 'medium' : 'high');
export const riskOutcome = (r: RiskLabel): Outcome => SCALE[['low', 'medium', 'high'].indexOf(r)]!;
export const foirOutcome = (foir: number): Outcome => (foir <= FOIR_LIMITS[0] ? 'likely' : foir <= FOIR_LIMITS[1] ? 'review' : 'unlikely');
export const foir = (emi: number, debt: number, income: number) => (emi + debt) / income;
/** A FOIR as a whole percentage for display. Above 10 (1,000%) it says so instead of printing an 11-digit number (audit FN-09);
 *  NaN, ±Infinity and negatives are not shares of income, so they are never printed as one. */
export const formatShare = (f: number): string =>
  !Number.isFinite(f) || f < 0 ? 'not available' : f > 10 ? 'more than 1,000%' : `${Math.round(f * 100).toLocaleString('en-IN')}%`;

export interface Parts { policy: Outcome | null; risk: RiskLabel | null; foir: number | null }
export type ResultDecision =
  | { status: 'final'; outcome: Outcome; decidedBy: Part[]; parts: Record<Part, Outcome> }
  | { status: 'incomplete'; missing: Part[] };

export function decide(p: Parts): ResultDecision {
  const missing: Part[] = [];
  if (p.policy === null) missing.push('policy');
  if (p.risk === null) missing.push('risk');
  if (p.foir === null || !Number.isFinite(p.foir) || p.foir < 0) missing.push('affordability');
  if (missing.length) return { status: 'incomplete', missing };
  const parts: Record<Part, Outcome> = { policy: p.policy!, risk: riskOutcome(p.risk!), affordability: foirOutcome(p.foir!) };
  const worst = Math.max(...Object.values(parts).map((o) => SCALE.indexOf(o)));
  return { status: 'final', outcome: SCALE[worst]!, decidedBy: (Object.keys(parts) as Part[]).filter((k) => SCALE.indexOf(parts[k]) === worst), parts };
}
