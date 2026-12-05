import { BANDS, type DerivedRequest, type DerivedResponse } from './contract.js';

/**
 * Server-held policy table (the reason this computation is remote: the bank's rules are not
 * shipped to the browser). It sees only bands, never the raw profile.
 */
export function scoreBands(r: DerivedRequest): DerivedResponse {
  const dti = BANDS.dtiBand.indexOf(r.dtiBand); // 0 best .. 3 worst
  const inc = BANDS.incomeBand.indexOf(r.incomeBand);
  const age = BANDS.ageBand.indexOf(r.ageBand);
  const loan = BANDS.loanBand.indexOf(r.loanBand);
  const risk = dti * 2 + Math.max(0, loan - inc) * 2 + (age === 0 || age === 3 ? 1 : 0) + (r.tenureBand === '>20y' ? 1 : 0);
  const eligibility = risk <= 2 ? 'likely' : risk <= 5 ? 'review' : 'unlikely';
  const base = 9.5 + risk * 0.75;
  return { eligibility, rateLow: round1(base), rateHigh: round1(base + 1.5) };
}
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---- linear risk score: the server-held weights are applied to ENCRYPTED features ----
// Feature order: income/1e5, debt/1e5, loan/1e6, age/100, tenure/360 (see compute.features).
export const RISK_WEIGHTS = [-0.9, 3.0, 0.8, -0.4, 0.6] as const;
export const RISK_BIAS = 0.3;
export const RISK_THRESHOLDS: [number, number] = [0.5, 1.2];
export const riskPlain = (x: readonly number[]) => RISK_BIAS + RISK_WEIGHTS.reduce((a, w, i) => a + w * (x[i] ?? 0), 0);
export const riskLabel = (s: number, t: readonly [number, number] = RISK_THRESHOLDS) => (s < t[0] ? 'low' : s < t[1] ? 'medium' : 'high');
